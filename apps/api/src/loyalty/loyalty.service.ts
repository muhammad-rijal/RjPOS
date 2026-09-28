import { Injectable, NotFoundException, BadRequestException, Inject } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import {
  UpdateLoyaltyConfigDto,
  AdjustCustomerPointsDto,
  EvaluateTierCycleDto,
  LoyaltyTransactionType,
  LoyaltyPeriodType,
} from './loyalty.dto';

@Injectable()
export class LoyaltyService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Retrieves or initializes loyalty configuration for the organization.
   */
  async getConfig(organizationId: string) {
    let config = await this.prisma.loyaltyProgramConfig.findUnique({
      where: { organizationId },
    });

    if (!config) {
      config = await this.prisma.loyaltyProgramConfig.create({
        data: {
          organizationId,
          isActive: true,
          earnRateAmount: 10000,
          earnPoints: 1,
          redeemRateValue: 100,
          minRedeemPoints: 10,
          maxRedeemPercent: 100,
          evaluationPeriodType: LoyaltyPeriodType.YEARLY_CALENDAR as any,
          periodEndMonth: 12,
          periodEndDay: 31,
        },
      });
    }

    return config;
  }

  /**
   * Updates loyalty configuration for the organization.
   */
  async updateConfig(organizationId: string, dto: UpdateLoyaltyConfigDto) {
    await this.getConfig(organizationId);

    return this.prisma.loyaltyProgramConfig.update({
      where: { organizationId },
      data: {
        ...dto,
        evaluationPeriodType: dto.evaluationPeriodType ? (dto.evaluationPeriodType as any) : undefined,
      },
    });
  }

  /**
   * Computes potential points to earn based on spend amount and customer's tier multiplier.
   */
  async calculatePointsToEarn(
    organizationId: string,
    spendAmount: number,
    customerId?: string,
  ): Promise<number> {
    const config = await this.getConfig(organizationId);
    if (!config.isActive || spendAmount <= 0) return 0;

    let multiplier = 1.0;
    if (customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: customerId },
        include: { memberLevel: true },
      });
      if (customer?.memberLevel?.pointMultiplier) {
        multiplier = customer.memberLevel.pointMultiplier;
      }
    }

    const basePoints = Math.floor(spendAmount / config.earnRateAmount) * config.earnPoints;
    return Math.round(basePoints * multiplier * 100) / 100;
  }

  /**
   * Awards points on completed order, updates dual ledger, and triggers auto-upgrade if threshold met.
   */
  async awardOrderPoints(
    organizationId: string,
    customerId: string,
    salesOrderId: string,
    orderNumber: string,
    spendAmount: number,
  ) {
    const config = await this.getConfig(organizationId);
    if (!config.isActive) return null;

    const pointsToEarn = await this.calculatePointsToEarn(organizationId, spendAmount, customerId);
    if (pointsToEarn <= 0) return null;

    return this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUniqueOrThrow({
        where: { id: customerId },
        include: { memberLevel: true },
      });

      const newRedeemable = customer.redeemablePoints + pointsToEarn;
      const newTierPeriod = customer.tierPeriodPoints + pointsToEarn;
      const newTotalEarned = customer.totalEarnedPoints + pointsToEarn;

      // 1. Record EARN transaction in ledger
      await tx.loyaltyPointLedger.create({
        data: {
          organizationId,
          customerId,
          salesOrderId,
          type: LoyaltyTransactionType.EARN as any,
          points: pointsToEarn,
          pointBalanceAfter: newRedeemable,
          tierPeriodBalanceAfter: newTierPeriod,
          referenceDocNumber: orderNumber,
          notes: `Earned ${pointsToEarn} points from order ${orderNumber} (Spend: Rp ${spendAmount})`,
        },
      });

      // 2. Check for Immediate Tier Auto-Upgrade
      let upgradedMemberLevelId = customer.memberLevelId;
      const allTiers = await tx.memberLevel.findMany({
        where: { organizationId },
        orderBy: { tierOrder: 'asc' },
      });

      // Find highest tier where upgradeMinPoints is satisfied by newTierPeriod
      const eligibleTiers = allTiers.filter(
        (t) => t.upgradeMinPoints > 0 && newTierPeriod >= t.upgradeMinPoints,
      );

      if (eligibleTiers.length > 0) {
        // Pick the tier with highest tierOrder
        const highestEligible = eligibleTiers[eligibleTiers.length - 1];
        if (
          highestEligible &&
          (!customer.memberLevel ||
            highestEligible.tierOrder > (customer.memberLevel.tierOrder || 0))
        ) {
          upgradedMemberLevelId = highestEligible.id;

          // Record TIER_UPGRADE in ledger
          await tx.loyaltyPointLedger.create({
            data: {
              organizationId,
              customerId,
              salesOrderId,
              type: LoyaltyTransactionType.TIER_UPGRADE as any,
              points: 0,
              pointBalanceAfter: newRedeemable,
              tierPeriodBalanceAfter: newTierPeriod,
              referenceDocNumber: orderNumber,
              notes: `Auto-upgraded to tier '${highestEligible.name}' (Achieved ${newTierPeriod} points >= ${highestEligible.upgradeMinPoints})`,
            },
          });
        }
      }

      // 3. Update customer ledger balances and level
      return tx.customer.update({
        where: { id: customerId },
        data: {
          redeemablePoints: newRedeemable,
          tierPeriodPoints: newTierPeriod,
          totalEarnedPoints: newTotalEarned,
          loyaltyPoints: Math.round(newRedeemable), // backward compat
          memberLevelId: upgradedMemberLevelId,
        },
      });
    });
  }

  /**
   * Redeems customer points for order discount / tender, deducting from redeemable balance.
   */
  async redeemPoints(
    organizationId: string,
    customerId: string,
    salesOrderId: string | null,
    orderNumber: string,
    pointsToRedeem: number,
  ): Promise<{ discountAmount: number; remainingPoints: number }> {
    const config = await this.getConfig(organizationId);
    if (!config.isActive) {
      throw new BadRequestException('Loyalty program is not active');
    }

    if (pointsToRedeem <= 0) {
      throw new BadRequestException('Points to redeem must be greater than 0');
    }

    if (pointsToRedeem < config.minRedeemPoints) {
      throw new BadRequestException(`Minimum points to redeem is ${config.minRedeemPoints}`);
    }

    const customer = await this.prisma.customer.findUniqueOrThrow({
      where: { id: customerId },
    });

    if (customer.redeemablePoints < pointsToRedeem) {
      throw new BadRequestException(
        `Insufficient points balance. Available: ${customer.redeemablePoints}, Requested: ${pointsToRedeem}`,
      );
    }

    const discountAmount = pointsToRedeem * config.redeemRateValue;

    await this.prisma.$transaction(async (tx) => {
      const newRedeemable = customer.redeemablePoints - pointsToRedeem;
      const newLifetimeRedeemed = customer.lifetimeRedeemedPoints + pointsToRedeem;

      // 1. Record REDEEM transaction in ledger
      await tx.loyaltyPointLedger.create({
        data: {
          organizationId,
          customerId,
          salesOrderId: salesOrderId || undefined,
          type: LoyaltyTransactionType.REDEEM as any,
          points: -pointsToRedeem,
          pointBalanceAfter: newRedeemable,
          tierPeriodBalanceAfter: customer.tierPeriodPoints, // Does NOT reduce tier period points!
          referenceDocNumber: orderNumber,
          notes: `Redeemed ${pointsToRedeem} points for Rp ${discountAmount} discount on order ${orderNumber}`,
        },
      });

      // 2. Update Customer redeemable balance
      await tx.customer.update({
        where: { id: customerId },
        data: {
          redeemablePoints: newRedeemable,
          lifetimeRedeemedPoints: newLifetimeRedeemed,
          loyaltyPoints: Math.round(newRedeemable),
        },
      });
    });

    return {
      discountAmount,
      remainingPoints: customer.redeemablePoints - pointsToRedeem,
    };
  }

  /**
   * Manual points adjustment by admin / supervisor with audit log.
   */
  async adjustPoints(organizationId: string, customerId: string, dto: AdjustCustomerPointsDto) {
    const customer = await this.prisma.customer.findUniqueOrThrow({
      where: { id: customerId, organizationId },
    });

    return this.prisma.$transaction(async (tx) => {
      const newRedeemable = Math.max(0, customer.redeemablePoints + dto.points);
      const newTierPeriod = dto.affectTierPeriodPoints
        ? Math.max(0, customer.tierPeriodPoints + dto.points)
        : customer.tierPeriodPoints;

      await tx.loyaltyPointLedger.create({
        data: {
          organizationId,
          customerId,
          type: dto.type as any,
          points: dto.points,
          pointBalanceAfter: newRedeemable,
          tierPeriodBalanceAfter: newTierPeriod,
          notes: dto.notes || `Manual point adjustment of ${dto.points} points`,
        },
      });

      return tx.customer.update({
        where: { id: customerId },
        data: {
          redeemablePoints: newRedeemable,
          tierPeriodPoints: newTierPeriod,
          loyaltyPoints: Math.round(newRedeemable),
        },
      });
    });
  }

  /**
   * Evaluates periodic cycle (e.g. End of Year / 31 Dec) for all customers or specific customer:
   * - If tierPeriodPoints >= currentTier.maintainMinPoints: Tier maintained, period points reset.
   * - If tierPeriodPoints < currentTier.maintainMinPoints: Tier downgraded to fallback tier, period points reset.
   */
  async evaluatePeriodicTierCycle(organizationId: string, dto: EvaluateTierCycleDto) {
    const where: any = { organizationId };
    if (dto.customerId) {
      where.id = dto.customerId;
    }

    const customers = await this.prisma.customer.findMany({
      where,
      include: { memberLevel: true },
    });

    const allTiers = await this.prisma.memberLevel.findMany({
      where: { organizationId },
      orderBy: { tierOrder: 'asc' },
    });

    const defaultTier = allTiers.find((t) => t.isDefault) || allTiers[0];
    const results: Array<{
      customerId: string;
      customerName: string;
      oldTier: string;
      newTier: string;
      action: 'MAINTAINED' | 'DOWNGRADED' | 'UPGRADED' | 'NO_CHANGE';
      tierPeriodPoints: number;
    }> = [];

    await this.prisma.$transaction(async (tx) => {
      for (const cust of customers) {
        const currentTier = cust.memberLevel;
        if (!currentTier) continue;

        let newLevelId = currentTier.id;
        let action: 'MAINTAINED' | 'DOWNGRADED' | 'UPGRADED' | 'NO_CHANGE' = 'NO_CHANGE';
        let actionType: LoyaltyTransactionType = LoyaltyTransactionType.TIER_MAINTAIN;

        if (currentTier.maintainMinPoints > 0) {
          if (cust.tierPeriodPoints >= currentTier.maintainMinPoints) {
            action = 'MAINTAINED';
            actionType = LoyaltyTransactionType.TIER_MAINTAIN;
          } else {
            // Did not meet maintain threshold -> Downgrade
            action = 'DOWNGRADED';
            actionType = LoyaltyTransactionType.TIER_DOWNGRADE;

            // Find fallback tier: either explicit downgradeLevelId or lower tier by tierOrder
            if (currentTier.downgradeLevelId) {
              newLevelId = currentTier.downgradeLevelId;
            } else {
              const lowerTiers = allTiers.filter((t) => t.tierOrder < currentTier.tierOrder);
              if (lowerTiers.length > 0 && lowerTiers[lowerTiers.length - 1]) {
                newLevelId = lowerTiers[lowerTiers.length - 1]!.id;
              } else if (defaultTier) {
                newLevelId = defaultTier.id;
              }
            }
          }
        }

        const resolvedNewTier = allTiers.find((t) => t.id === newLevelId) || currentTier;

        // Log ledger entry
        await tx.loyaltyPointLedger.create({
          data: {
            organizationId,
            customerId: cust.id,
            type: actionType as any,
            points: 0,
            pointBalanceAfter: cust.redeemablePoints,
            tierPeriodBalanceAfter: 0, // Reset for new period
            notes: `Period cycle evaluation: ${action} from '${currentTier.name}' to '${resolvedNewTier.name}'. Points in period: ${cust.tierPeriodPoints} (Maintain threshold: ${currentTier.maintainMinPoints})`,
          },
        });

        // Reset tierPeriodPoints for next period cycle while keeping redeemable points intact!
        await tx.customer.update({
          where: { id: cust.id },
          data: {
            memberLevelId: newLevelId,
            tierPeriodPoints: 0,
            tierPeriodStartDate: new Date(),
          },
        });

        results.push({
          customerId: cust.id,
          customerName: cust.name,
          oldTier: currentTier.name,
          newTier: resolvedNewTier.name,
          action,
          tierPeriodPoints: cust.tierPeriodPoints,
        });
      }
    });

    return {
      evaluatedCount: results.length,
      evaluatedAt: new Date(),
      results,
    };
  }

  /**
   * Retrieves full loyalty summary for a customer with tier progression status.
   */
  async getCustomerLoyaltySummary(organizationId: string, customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId, organizationId },
      include: {
        memberLevel: true,
        loyaltyLedgers: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
      },
    });

    if (!customer) {
      throw new NotFoundException(`Customer with ID '${customerId}' not found`);
    }

    const config = await this.getConfig(organizationId);

    // Fetch all tiers to determine next tier and points needed
    const allTiers = await this.prisma.memberLevel.findMany({
      where: { organizationId },
      orderBy: { tierOrder: 'asc' },
    });

    const currentTierOrder = customer.memberLevel?.tierOrder || 0;
    const nextTier = allTiers.find((t) => t.tierOrder > currentTierOrder);

    const pointsNeededForUpgrade = nextTier
      ? Math.max(0, nextTier.upgradeMinPoints - customer.tierPeriodPoints)
      : 0;

    const pointsNeededToMaintain = customer.memberLevel?.maintainMinPoints
      ? Math.max(0, customer.memberLevel.maintainMinPoints - customer.tierPeriodPoints)
      : 0;

    const redeemValueEquivalent = customer.redeemablePoints * config.redeemRateValue;

    return {
      customer: {
        id: customer.id,
        code: customer.code,
        name: customer.name,
        currentTier: customer.memberLevel?.name || 'Standard',
        tierMultiplier: customer.memberLevel?.pointMultiplier || 1.0,
      },
      dualLedger: {
        tierPeriodPoints: customer.tierPeriodPoints,
        redeemablePoints: customer.redeemablePoints,
        totalEarnedPoints: customer.totalEarnedPoints,
        lifetimeRedeemedPoints: customer.lifetimeRedeemedPoints,
        redeemValueEquivalent,
        currency: 'IDR',
      },
      tierProgress: {
        currentTier: customer.memberLevel?.name || 'Standard',
        nextTier: nextTier?.name || null,
        pointsNeededForUpgrade,
        maintainThreshold: customer.memberLevel?.maintainMinPoints || 0,
        pointsNeededToMaintain,
        isMaintainTargetReached: pointsNeededToMaintain === 0,
      },
      programConfig: {
        earnRate: `Rp ${config.earnRateAmount} = ${config.earnPoints} point(s)`,
        redeemRate: `1 point = Rp ${config.redeemRateValue}`,
        minRedeemPoints: config.minRedeemPoints,
      },
      recentLedgers: customer.loyaltyLedgers,
    };
  }

  /**
   * Retrieves loyalty point ledgers with filtering.
   */
  async getLedgers(organizationId: string, query: { customerId?: string; type?: string; limit?: number }) {
    const where: any = { organizationId };
    if (query.customerId) where.customerId = query.customerId;
    if (query.type) where.type = query.type;

    return this.prisma.loyaltyPointLedger.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit ? Number(query.limit) : 50,
      include: {
        customer: { select: { id: true, code: true, name: true } },
      },
    });
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { ConditionRuleGroup, ConditionRule } from './promotions.dto';

export interface EvaluationContext {
  organizationId: string;
  outletId?: string;
  salesChannelId?: string;
  salesChannelType?: string;
  customerId?: string;
  memberLevelId?: string;
  voucherCode?: string;
  diningType?: string;
  isDelivery?: boolean;
  subtotal: number;
  totalQuantity: number;
  excludedPromotionIds?: string[];
  forcedPromotionIds?: string[];
  lines: Array<{
    lineId?: string;
    productId: string;
    categoryId?: string;
    quantity: number;
    unitPrice: number;
    subtotal: number;
  }>;
}

@Injectable()
export class DomainEvaluatorService {
  private readonly logger = new Logger(DomainEvaluatorService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Resolves a category and all its recursive descendants.
   * e.g., if parent is "Makanan", returns ["cat_makanan_id", "cat_bakso_id", "cat_nasgor_id", ...]
   */
  async getCategoryAndDescendantIds(organizationId: string, parentCategoryId: string): Promise<string[]> {
    const allCategories = await this.prisma.category.findMany({
      where: { organizationId },
      select: { id: true, parentId: true },
    });

    const resultIds = new Set<string>();
    resultIds.add(parentCategoryId);

    let addedMore = true;
    while (addedMore) {
      addedMore = false;
      for (const cat of allCategories) {
        if (cat.parentId && resultIds.has(cat.parentId) && !resultIds.has(cat.id)) {
          resultIds.add(cat.id);
          addedMore = true;
        }
      }
    }

    return Array.from(resultIds);
  }

  /**
   * Evaluates a custom condition rule group against the given evaluation context.
   */
  async evaluateDomain(
    domain: ConditionRuleGroup | null | undefined,
    context: EvaluationContext,
  ): Promise<{ isMatch: boolean; failureReason?: string }> {
    if (!domain || !domain.rules || domain.rules.length === 0) {
      return { isMatch: true };
    }

    const matchType = domain.match || 'ALL';

    if (matchType === 'ALL') {
      for (const ruleOrGroup of domain.rules) {
        if ('match' in ruleOrGroup) {
          // Nested group
          const subResult = await this.evaluateDomain(ruleOrGroup as ConditionRuleGroup, context);
          if (!subResult.isMatch) {
            return subResult;
          }
        } else {
          // Single rule
          const ruleResult = await this.evaluateSingleRule(ruleOrGroup as ConditionRule, context);
          if (!ruleResult.isMatch) {
            return ruleResult;
          }
        }
      }
      return { isMatch: true };
    } else {
      // match === 'ANY' (OR)
      let matchedAny = false;
      let lastFailureReason = 'None of the OR conditions were met';

      for (const ruleOrGroup of domain.rules) {
        if ('match' in ruleOrGroup) {
          const subResult = await this.evaluateDomain(ruleOrGroup as ConditionRuleGroup, context);
          if (subResult.isMatch) {
            matchedAny = true;
            break;
          }
          lastFailureReason = subResult.failureReason ?? lastFailureReason;
        } else {
          const ruleResult = await this.evaluateSingleRule(ruleOrGroup as ConditionRule, context);
          if (ruleResult.isMatch) {
            matchedAny = true;
            break;
          }
          lastFailureReason = ruleResult.failureReason ?? lastFailureReason;
        }
      }

      return matchedAny ? { isMatch: true } : { isMatch: false, failureReason: lastFailureReason };
    }
  }

  /**
   * Evaluates a single condition rule.
   */
  private async evaluateSingleRule(
    rule: ConditionRule,
    context: EvaluationContext,
  ): Promise<{ isMatch: boolean; failureReason?: string }> {
    const { field, operator, value } = rule;

    switch (field) {
      case 'voucher_code': {
        const inputVoucher = (context.voucherCode || '').trim().toUpperCase();
        const expectedVoucher = String(value || '').trim().toUpperCase();
        const isMatch = operator === '=' ? inputVoucher === expectedVoucher : inputVoucher !== expectedVoucher;
        return isMatch
          ? { isMatch: true }
          : { isMatch: false, failureReason: `Voucher code '${inputVoucher}' does not match required '${expectedVoucher}'` };
      }

      case 'category_id': {
        if (operator === 'child_of') {
          const targetParentId = String(value);
          const descendantCategoryIds = await this.getCategoryAndDescendantIds(context.organizationId, targetParentId);
          const hasMatchingItem = context.lines.some(
            (l) => l.categoryId && descendantCategoryIds.includes(l.categoryId),
          );
          return hasMatchingItem
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart contains no products in category tree of '${targetParentId}'` };
        } else if (operator === 'in') {
          const targetIds = Array.isArray(value) ? value : [value];
          const hasMatchingItem = context.lines.some((l) => l.categoryId && targetIds.includes(l.categoryId));
          return hasMatchingItem
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart contains no products in specified categories` };
        } else if (operator === 'not_in') {
          const targetIds = Array.isArray(value) ? value : [value];
          const hasNonExcluded = context.lines.some((l) => !l.categoryId || !targetIds.includes(l.categoryId));
          return hasNonExcluded
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart contains only products in excluded categories` };
        } else if (operator === '=') {
          const hasMatchingItem = context.lines.some((l) => l.categoryId === value);
          return hasMatchingItem
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart contains no products in category '${value}'` };
        }
        break;
      }

      case 'product_id': {
        if (operator === 'in') {
          const targetIds = Array.isArray(value) ? value : [value];
          const hasMatchingItem = context.lines.some((l) => targetIds.includes(l.productId));
          return hasMatchingItem
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart contains none of the required products` };
        } else if (operator === 'not_in') {
          const targetIds = Array.isArray(value) ? value : [value];
          const hasNonExcluded = context.lines.some((l) => !targetIds.includes(l.productId));
          return hasNonExcluded
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart only contains excluded products` };
        } else if (operator === '=') {
          const hasMatchingItem = context.lines.some((l) => l.productId === value);
          return hasMatchingItem
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart does not contain required product '${value}'` };
        } else if (operator === '!=') {
          const hasNonExcluded = context.lines.some((l) => l.productId !== value);
          return hasNonExcluded
            ? { isMatch: true }
            : { isMatch: false, failureReason: `Cart only contains excluded product '${value}'` };
        }
        break;
      }

      case 'category_subtotal': {
        let targetCategoryIds: string[] = [];
        let requiredAmount = typeof value === 'number' ? value : Number(value?.amount ?? 0);

        if (typeof value === 'object' && value?.categoryId) {
          targetCategoryIds = await this.getCategoryAndDescendantIds(context.organizationId, value.categoryId);
        }

        let catSubtotal = 0;
        if (targetCategoryIds.length > 0) {
          catSubtotal = context.lines
            .filter((l) => l.categoryId && targetCategoryIds.includes(l.categoryId))
            .reduce((sum, l) => sum + l.subtotal, 0);
        } else {
          catSubtotal = context.subtotal;
        }

        const isMatch = this.compareNumeric(catSubtotal, operator, requiredAmount);
        return isMatch
          ? { isMatch: true }
          : {
              isMatch: false,
              failureReason: `Category subtotal (Rp ${catSubtotal}) does not satisfy ${operator} Rp ${requiredAmount}`,
            };
      }

      case 'category_quantity': {
        let targetCategoryIds: string[] = [];
        let requiredQty = typeof value === 'number' ? value : Number(value?.quantity ?? 0);

        if (typeof value === 'object' && value?.categoryId) {
          targetCategoryIds = await this.getCategoryAndDescendantIds(context.organizationId, value.categoryId);
        }

        const catQty = context.lines
          .filter((l) => targetCategoryIds.length === 0 || (l.categoryId && targetCategoryIds.includes(l.categoryId)))
          .reduce((sum, l) => sum + l.quantity, 0);

        const isMatch = this.compareNumeric(catQty, operator, requiredQty);
        return isMatch
          ? { isMatch: true }
          : { isMatch: false, failureReason: `Category quantity (${catQty}) does not satisfy ${operator} ${requiredQty}` };
      }

      case 'subtotal':
      case 'total_amount': {
        const isMatch = this.compareNumeric(context.subtotal, operator, Number(value));
        return isMatch
          ? { isMatch: true }
          : { isMatch: false, failureReason: `Subtotal Rp ${context.subtotal} does not meet condition ${operator} Rp ${value}` };
      }

      case 'sales_channel_type': {
        const channelType = context.salesChannelType ?? 'STORE';
        const isMatch = Array.isArray(value) ? value.includes(channelType) : channelType === value;
        return isMatch
          ? { isMatch: true }
          : { isMatch: false, failureReason: `Sales channel '${channelType}' is not in allowed channel types` };
      }

      case 'member_level_id': {
        const memberLevelId = context.memberLevelId ?? '';
        const isMatch = Array.isArray(value) ? value.includes(memberLevelId) : memberLevelId === value;
        return isMatch
          ? { isMatch: true }
          : { isMatch: false, failureReason: `Customer member tier '${memberLevelId}' is not eligible` };
      }

      case 'outlet_id': {
        const outletId = context.outletId ?? '';
        const isMatch = Array.isArray(value) ? value.includes(outletId) : outletId === value;
        return isMatch
          ? { isMatch: true }
          : { isMatch: false, failureReason: `Outlet '${outletId}' is not in eligible outlets` };
      }

      default: {
        this.logger.warn(`Unknown condition field: ${field}`);
        return { isMatch: true };
      }
    }

    return { isMatch: true };
  }

  private compareNumeric(actual: number, operator: string, expected: number): boolean {
    switch (operator) {
      case '=':
        return actual === expected;
      case '!=':
        return actual !== expected;
      case '>':
        return actual > expected;
      case '>=':
        return actual >= expected;
      case '<':
        return actual < expected;
      case '<=':
        return actual <= expected;
      default:
        return actual >= expected;
    }
  }
}

import {
  IsString,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsEnum,
  Min,
  Max,
} from 'class-validator';

export enum LoyaltyPeriodType {
  YEARLY_CALENDAR = 'YEARLY_CALENDAR',
  ROLLING_MONTHS = 'ROLLING_MONTHS',
  MONTHLY = 'MONTHLY',
  CUSTOM = 'CUSTOM',
}

export enum LoyaltyTransactionType {
  EARN = 'EARN',
  REDEEM = 'REDEEM',
  EXPIRE = 'EXPIRE',
  TIER_UPGRADE = 'TIER_UPGRADE',
  TIER_DOWNGRADE = 'TIER_DOWNGRADE',
  TIER_MAINTAIN = 'TIER_MAINTAIN',
  MANUAL_ADJUSTMENT = 'MANUAL_ADJUSTMENT',
}

export class UpdateLoyaltyConfigDto {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1)
  earnRateAmount?: number; // e.g. Rp 10.000 spend

  @IsOptional()
  @IsNumber()
  @Min(0.1)
  earnPoints?: number; // e.g. 1 point

  @IsOptional()
  @IsNumber()
  @Min(1)
  redeemRateValue?: number; // e.g. 1 point = Rp 100

  @IsOptional()
  @IsNumber()
  @Min(0)
  minRedeemPoints?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(100)
  maxRedeemPercent?: number;

  @IsOptional()
  @IsEnum(LoyaltyPeriodType)
  evaluationPeriodType?: LoyaltyPeriodType;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(12)
  periodEndMonth?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(31)
  periodEndDay?: number;
}

export class AdjustCustomerPointsDto {
  @IsNumber()
  points!: number; // Positive or negative

  @IsEnum(LoyaltyTransactionType)
  type!: LoyaltyTransactionType;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  affectTierPeriodPoints?: boolean;
}

export class EvaluateTierCycleDto {
  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  asOfDate?: Date | string;
}

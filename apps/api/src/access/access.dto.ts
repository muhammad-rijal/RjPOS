import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

export enum UserStatusEnum {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  SUSPENDED = 'SUSPENDED',
}

export class CreateUserDto {
  @ApiProperty({ type: String, example: 'staff@rjpos.local', description: 'User email address' })
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ type: String, example: 'Budi Santoso', description: 'Display name' })
  @IsString()
  @IsNotEmpty()
  displayName!: string;

  @ApiProperty({ type: String, example: 'Test.12345678', description: 'Initial password' })
  @IsString()
  @IsNotEmpty()
  password!: string;

  @ApiPropertyOptional({ enum: UserStatusEnum, default: UserStatusEnum.ACTIVE })
  @IsEnum(UserStatusEnum)
  @IsOptional()
  status?: UserStatusEnum;

  @ApiPropertyOptional({ type: [String], description: 'Assigned Role IDs' })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  roleIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Assigned Outlet IDs' })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  outletIds?: string[];

  @ApiPropertyOptional({ type: String, description: 'Designated Default Outlet ID' })
  @IsString()
  @IsOptional()
  defaultOutletId?: string;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Enable 2FA / OTP verification for this user' })
  @IsOptional()
  twoFactorEnabled?: boolean;

  @ApiPropertyOptional({ type: String, example: '123456', description: '4-6 digit numeric supervisor/authorization PIN' })
  @IsString()
  @IsOptional()
  pin?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ type: String, example: 'budi.updated@rjpos.local' })
  @IsEmail()
  @IsOptional()
  email?: string;

  @ApiPropertyOptional({ type: String, example: 'Budi Santoso Updated' })
  @IsString()
  @IsOptional()
  displayName?: string;

  @ApiPropertyOptional({ type: String, example: 'NewPass.12345678' })
  @IsString()
  @IsOptional()
  password?: string;

  @ApiPropertyOptional({ type: String, example: '123456', description: 'Update 4-6 digit supervisor PIN' })
  @IsString()
  @IsOptional()
  pin?: string;

  @ApiPropertyOptional({ enum: UserStatusEnum })
  @IsEnum(UserStatusEnum)
  @IsOptional()
  status?: UserStatusEnum;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  roleIds?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  outletIds?: string[];

  @ApiPropertyOptional({ type: String, description: 'Designated Default Outlet ID' })
  @IsString()
  @IsOptional()
  defaultOutletId?: string;

  @ApiPropertyOptional({ type: Boolean, description: 'Enable 2FA / OTP verification for this user' })
  @IsOptional()
  twoFactorEnabled?: boolean;
}

export class CreateRoleDto {
  @ApiProperty({ type: String, example: 'CASHIER_ROLE', description: 'Unique role code identifier' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ type: String, example: 'Kasir Utama', description: 'Role name' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ type: [String], description: 'Permission IDs assigned to this role' })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  permissionIds?: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ type: String, example: 'Kasir Senior' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  permissionIds?: string[];
}

export class AuditQueryDto {
  @ApiPropertyOptional({ type: Number, example: 1, default: 1 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  page?: number;

  @ApiPropertyOptional({ type: Number, example: 50, default: 50 })
  @IsInt()
  @Min(1)
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @ApiPropertyOptional({ type: String, example: 'auth.login.success', description: 'Filter by audit action substring' })
  @IsString()
  @IsOptional()
  action?: string;

  @ApiPropertyOptional({ type: String, example: 'User', description: 'Filter by entity type' })
  @IsString()
  @IsOptional()
  entityType?: string;

  @ApiPropertyOptional({ type: String, description: 'Filter by actor User ID' })
  @IsString()
  @IsOptional()
  actorUserId?: string;

  @ApiPropertyOptional({ type: String, example: '2026-01-01', description: 'Start date filter (ISO string)' })
  @IsString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ type: String, example: '2026-12-31', description: 'End date filter (ISO string)' })
  @IsString()
  @IsOptional()
  endDate?: string;
}

export class PurgeAuditDto {
  @ApiPropertyOptional({ type: Number, example: 90, default: 90, description: 'Retention cutoff in days (logs older than retentionDays will be purged)' })
  @IsInt()
  @Min(1)
  @IsOptional()
  retentionDays?: number;
}

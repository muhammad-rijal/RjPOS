import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsNotEmpty, IsOptional, IsString, Length } from 'class-validator';

export class LoginDto {
  @ApiProperty({ type: String, example: 'admin@rjpos.local', description: 'User login email' })
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({ type: String, example: 'Test.12345678', description: 'User login password' })
  @IsString()
  @IsNotEmpty()
  password!: string;

  @ApiPropertyOptional({ type: String, description: 'Trusted device token saved in client storage' })
  @IsString()
  @IsOptional()
  deviceToken?: string;
}

export class RefreshDto {
  @ApiProperty({ type: String, description: 'Refresh token obtained during login' })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class VerifyLoginOtpDto {
  @ApiProperty({ type: String, description: 'Temporary token received from step 1 login' })
  @IsString()
  @IsNotEmpty()
  tempToken!: string;

  @ApiProperty({ type: String, example: '123456', description: '6-digit OTP code received via email' })
  @IsString()
  @Length(6, 6)
  otpCode!: string;

  @ApiPropertyOptional({ type: Boolean, default: false, description: 'Remember this device for 30 days' })
  @IsBoolean()
  @IsOptional()
  rememberDevice?: boolean;

  @ApiPropertyOptional({ type: String, example: 'Chrome on Windows', description: 'Client device label' })
  @IsString()
  @IsOptional()
  deviceName?: string;
}

export class ResendOtpDto {
  @ApiProperty({ type: String, description: 'Temporary token received from step 1 login' })
  @IsString()
  @IsNotEmpty()
  tempToken!: string;
}

export class RequestTransactionalOtpDto {
  @ApiProperty({ type: String, example: 'CREDIT_NOTE_REFUND', description: 'Purpose or operation identifier' })
  @IsString()
  @IsNotEmpty()
  action!: string;

  @ApiPropertyOptional({ type: String, example: 'Otorisasi Refund Kasir Rp 500.000', description: 'Action details' })
  @IsString()
  @IsOptional()
  details?: string;
}

export class VerifyTransactionalOtpDto {
  @ApiProperty({ type: String, example: '123456', description: '6-digit OTP code' })
  @IsString()
  @Length(6, 6)
  otpCode!: string;

  @ApiProperty({ type: String, example: 'CREDIT_NOTE_REFUND', description: 'Purpose or operation identifier' })
  @IsString()
  @IsNotEmpty()
  action!: string;
}

export class UpdateProfileDto {
  @ApiPropertyOptional({ type: String, example: 'Budi Santoso', description: 'User display name' })
  @IsString()
  @IsOptional()
  displayName?: string;

  @ApiPropertyOptional({ type: String, example: 'id', description: 'Preferred language code (id / en)' })
  @IsString()
  @IsOptional()
  preferredLanguage?: string;
}

export class ChangePasswordDto {
  @ApiProperty({ type: String, example: 'OldPassword.123', description: 'Current password' })
  @IsString()
  @IsNotEmpty()
  oldPassword!: string;

  @ApiProperty({ type: String, example: 'NewStrongPassword.123', description: 'New password' })
  @IsString()
  @IsNotEmpty()
  newPassword!: string;
}

export class ChangePinDto {
  @ApiPropertyOptional({ type: String, description: 'Current password or current PIN' })
  @IsString()
  @IsOptional()
  currentPasswordOrPin?: string;

  @ApiProperty({ type: String, example: '123456', description: 'New 4-6 digit numeric PIN' })
  @IsString()
  @Length(4, 6)
  newPin!: string;
}

export class VerifySupervisorPinDto {
  @ApiProperty({ type: String, example: '123456', description: '4-6 digit numeric supervisor PIN' })
  @IsString()
  @IsNotEmpty()
  pin!: string;

  @ApiPropertyOptional({ type: String, description: 'Outlet ID for outlet-scoped supervisor validation' })
  @IsString()
  @IsOptional()
  outletId?: string;

  @ApiPropertyOptional({ type: String, description: 'Action type for authorization check (e.g. VOID, REFUND, CASH_DISCREPANCY)' })
  @IsString()
  @IsOptional()
  actionType?: string;
}


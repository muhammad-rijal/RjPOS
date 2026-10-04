import { Body, Controller, Get, Headers, Inject, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  ChangePinDto,
  LoginDto,
  RefreshDto,
  RequestTransactionalOtpDto,
  ResendOtpDto,
  UpdateProfileDto,
  VerifyLoginOtpDto,
  VerifySupervisorPinDto,
  VerifyTransactionalOtpDto,
} from './auth.dto';
import { JwtAuthGuard, type AuthenticatedRequest } from './jwt-auth.guard';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post('login')
  @ApiOperation({ summary: 'Login user with email and password, returning tokens or 2FA OTP challenge' })
  @ApiBody({ type: LoginDto })
  login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Headers('x-device-token') headerDeviceToken?: string,
  ) {
    const deviceToken = dto.deviceToken || headerDeviceToken;
    return this.authService.login(dto.email, dto.password, request.ip ?? 'unknown', deviceToken);
  }

  @Post('login/verify-otp')
  @ApiOperation({ summary: 'Verify 6-digit 2FA login OTP code to complete authentication' })
  @ApiBody({ type: VerifyLoginOtpDto })
  verifyLoginOtp(@Body() dto: VerifyLoginOtpDto, @Req() request: Request) {
    const userAgent = request.headers['user-agent'] || 'Unknown Browser';
    return this.authService.verifyLoginOtp(dto, request.ip ?? 'unknown', userAgent);
  }

  @Post('login/resend-otp')
  @ApiOperation({ summary: 'Resend 2FA login OTP code to user email' })
  @ApiBody({ type: ResendOtpDto })
  resendLoginOtp(@Body() dto: ResendOtpDto) {
    return this.authService.resendLoginOtp(dto);
  }

  @Post('otp/request-transactional')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Request OTP authorization code for sensitive operational actions' })
  @ApiBody({ type: RequestTransactionalOtpDto })
  requestTransactionalOtp(
    @Req() request: AuthenticatedRequest,
    @Body() dto: RequestTransactionalOtpDto,
  ) {
    return this.authService.requestTransactionalOtp(request.user.sub, dto);
  }

  @Post('otp/verify-transactional')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Verify OTP authorization code for sensitive operations' })
  @ApiBody({ type: VerifyTransactionalOtpDto })
  verifyTransactionalOtp(
    @Req() request: AuthenticatedRequest,
    @Body() dto: VerifyTransactionalOtpDto,
  ) {
    return this.authService.verifyTransactionalOtp(request.user.sub, dto);
  }

  @Post('refresh')
  @ApiOperation({ summary: 'Refresh JWT access token using a valid refresh token' })
  @ApiBody({ type: RefreshDto })
  refresh(@Body() dto: RefreshDto) {
    return this.authService.refresh(dto.refreshToken);
  }

  @Post('logout')
  @ApiOperation({ summary: 'Logout user and revoke refresh token' })
  @ApiBody({ type: RefreshDto })
  async logout(@Body() dto: RefreshDto): Promise<{ success: true }> {
    await this.authService.logout(dto.refreshToken);
    return { success: true };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get profile details of current authenticated user' })
  getCurrentUser(@Req() request: AuthenticatedRequest) {
    return { user: request.user };
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Get full profile, permissions, outlets, and roles of current user' })
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.authService.getProfile(request.user.sub);
  }

  @Put('profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Update user display name and preferred language' })
  @ApiBody({ type: UpdateProfileDto })
  updateProfile(@Req() request: AuthenticatedRequest, @Body() dto: UpdateProfileDto) {
    return this.authService.updateProfile(request.user.sub, dto);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Change password with verification of old password' })
  @ApiBody({ type: ChangePasswordDto })
  changePassword(@Req() request: AuthenticatedRequest, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(request.user.sub, dto);
  }

  @Post('change-pin')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Set or update 4-6 digit numeric supervisor/cashier PIN' })
  @ApiBody({ type: ChangePinDto })
  changePin(@Req() request: AuthenticatedRequest, @Body() dto: ChangePinDto) {
    return this.authService.changePin(request.user.sub, dto);
  }

  @Post('verify-supervisor-pin')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Verify supervisor PIN for POS overrides and authorizations' })
  @ApiBody({ type: VerifySupervisorPinDto })
  verifySupervisorPin(@Req() request: AuthenticatedRequest, @Body() dto: VerifySupervisorPinDto) {
    return this.authService.verifySupervisorPin(request.user.organizationId, request.user.sub, dto);
  }
}


import { HttpException, HttpStatus, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { OtpPurpose } from '../generated/prisma-rbac/client';
import {
  RequestTransactionalOtpDto,
  ResendOtpDto,
  VerifyLoginOtpDto,
  VerifyTransactionalOtpDto,
} from './auth.dto';

export type LoginResult = {
  accessToken: string;
  refreshToken: string;
  deviceToken?: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    organizationId: string;
    preferredLanguage?: string;
    defaultOutletId?: string | null;
    roles?: string[];
    permissions?: string[];
  };
};

export type LoginOtpChallenge = {
  requireOtp: true;
  tempToken: string;
  maskedEmail: string;
  expiresInSeconds: number;
};

@Injectable()
export class AuthService {
  private readonly failedLogins = new Map<string, { attempts: number; resetAt: number }>();
  private readonly resendThrottle = new Map<string, number>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(MailService) private readonly mailService: MailService,
  ) {}

  async login(
    email: string,
    password: string,
    clientKey = 'unknown',
    deviceToken?: string,
  ): Promise<LoginResult | LoginOtpChallenge> {
    this.assertLoginRate(clientKey, email);
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    if (!user || user.status !== 'ACTIVE' || !(await argon2.verify(user.passwordHash, password))) {
      this.recordFailedLogin(clientKey, email);
      if (user) {
        await this.auditService.record({
          organizationId: user.organizationId,
          actorUserId: user.id,
          action: 'auth.login.failed',
          entityType: 'User',
          entityId: user.id,
        });
      }
      throw new UnauthorizedException('Invalid email or password');
    }

    this.failedLogins.delete(this.loginKey(clientKey, email));

    // Determine 2FA policy
    const smtpConfig = await this.prisma.smtpConfig.findUnique({
      where: { organizationId: user.organizationId },
    });

    const roleCodes = user.roles.map((r) => r.role.code.toUpperCase());
    const isAdminRole = roleCodes.some((code) =>
      ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'HEAD', 'STORE_MANAGER', 'MANAGER'].includes(code),
    );

    const twoFactorMode = smtpConfig?.twoFactorMode || 'DISABLED';
    let is2FaRequired = false;

    if (twoFactorMode === 'DISABLED') {
      is2FaRequired = false;
    } else if (twoFactorMode === 'ENFORCED_ALL') {
      is2FaRequired = true;
    } else if (twoFactorMode === 'ENFORCED_ADMIN' && isAdminRole) {
      is2FaRequired = true;
    } else if (twoFactorMode === 'OPTIONAL' && user.twoFactorEnabled) {
      is2FaRequired = true;
    }

    // Check trusted device bypass if 2FA is required
    if (is2FaRequired && deviceToken) {
      const tokenHash = this.hashToken(deviceToken);
      const trustedDevice = await this.prisma.trustedDevice.findFirst({
        where: {
          userId: user.id,
          deviceToken: tokenHash,
          expiresAt: { gt: new Date() },
        },
      });

      if (trustedDevice) {
        is2FaRequired = false;
      }
    }

    // If 2FA is required, issue OTP challenge
    if (is2FaRequired) {
      const otpExpiryMinutes = smtpConfig?.otpExpiryMinutes || 10;
      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();

      // Invalidate existing active login OTPs for this user
      await this.prisma.userOtp.updateMany({
        where: {
          userId: user.id,
          purpose: OtpPurpose.LOGIN_2FA,
          usedAt: null,
        },
        data: { usedAt: new Date() },
      });

      // Save new OTP
      await this.prisma.userOtp.create({
        data: {
          userId: user.id,
          code: otpCode,
          purpose: OtpPurpose.LOGIN_2FA,
          expiresAt: new Date(Date.now() + otpExpiryMinutes * 60 * 1000),
        },
      });

      // Send OTP email
      await this.mailService.sendLoginOtpEmail({
        organizationId: user.organizationId,
        toEmail: user.email,
        recipientName: user.displayName,
        otpCode,
        expiryMinutes: otpExpiryMinutes,
      });

      const tempToken = await this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          organizationId: user.organizationId,
          purpose: '2FA_LOGIN',
        },
        { expiresIn: `${otpExpiryMinutes}m` },
      );

      await this.auditService.record({
        organizationId: user.organizationId,
        actorUserId: user.id,
        action: 'auth.2fa.otp_issued',
        entityType: 'User',
        entityId: user.id,
      });

      return {
        requireOtp: true,
        tempToken,
        maskedEmail: this.maskEmail(user.email),
        expiresInSeconds: otpExpiryMinutes * 60,
      };
    }

    // Standard login flow (2FA disabled or trusted device bypass)
    await this.auditService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'auth.login.success',
      entityType: 'User',
      entityId: user.id,
    });

    const payload = {
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
    };

    return this.createSession(payload, user);
  }

  async verifyLoginOtp(
    dto: VerifyLoginOtpDto,
    clientIp = 'unknown',
    userAgent = 'unknown',
  ): Promise<LoginResult> {
    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(dto.tempToken);
    } catch {
      throw new UnauthorizedException('Sesi login telah kedaluwarsa, silakan login kembali');
    }

    if (payload.purpose !== '2FA_LOGIN' || !payload.sub) {
      throw new UnauthorizedException('Token verifikasi tidak valid');
    }

    const userId = payload.sub;
    const otpCodeInput = dto.otpCode.trim();

    const activeOtp = await this.prisma.userOtp.findFirst({
      where: {
        userId,
        purpose: OtpPurpose.LOGIN_2FA,
        code: otpCodeInput,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!activeOtp) {
      throw new UnauthorizedException('Kode OTP salah atau telah kedaluwarsa');
    }

    // Mark OTP as used
    await this.prisma.userOtp.update({
      where: { id: activeOtp.id },
      data: { usedAt: new Date() },
    });

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Akun pengguna tidak aktif');
    }

    let rawDeviceToken: string | undefined;

    // Handle Trusted Device if user checked "Ingat Perangkat Ini"
    if (dto.rememberDevice) {
      const smtpConfig = await this.prisma.smtpConfig.findUnique({
        where: { organizationId: user.organizationId },
      });
      const trustedDays = smtpConfig?.trustedDeviceDays || 30;

      rawDeviceToken = randomBytes(32).toString('hex');
      const hashedDeviceToken = this.hashToken(rawDeviceToken);

      await this.prisma.trustedDevice.create({
        data: {
          userId: user.id,
          deviceToken: hashedDeviceToken,
          deviceName: dto.deviceName || 'Web Browser',
          ipAddress: clientIp,
          userAgent: userAgent.slice(0, 255),
          expiresAt: new Date(Date.now() + trustedDays * 24 * 60 * 60 * 1000),
        },
      });
    }

    await this.auditService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'auth.2fa.verified',
      entityType: 'User',
      entityId: user.id,
      metadata: { rememberDevice: !!dto.rememberDevice },
    });

    const sessionPayload = {
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
    };

    const session = await this.createSession(sessionPayload, user);
    if (rawDeviceToken) {
      session.deviceToken = rawDeviceToken;
    }

    return session;
  }

  async resendLoginOtp(dto: ResendOtpDto): Promise<{ success: boolean; message: string }> {
    let payload: any;
    try {
      payload = await this.jwtService.verifyAsync(dto.tempToken, { ignoreExpiration: true });
    } catch {
      throw new UnauthorizedException('Sesi verifikasi tidak valid, silakan ulangi login');
    }

    if (payload.purpose !== '2FA_LOGIN' || !payload.sub) {
      throw new UnauthorizedException('Token verifikasi tidak valid');
    }

    const userId = payload.sub;
    const now = Date.now();
    const lastResend = this.resendThrottle.get(userId) || 0;
    if (now - lastResend < 30 * 1000) {
      throw new HttpException('Mohon tunggu 30 detik sebelum meminta kode OTP baru', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.resendThrottle.set(userId, now);

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Akun pengguna tidak ditemukan');
    }

    const smtpConfig = await this.prisma.smtpConfig.findUnique({
      where: { organizationId: user.organizationId },
    });
    const otpExpiryMinutes = smtpConfig?.otpExpiryMinutes || 10;
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();

    // Invalidate old OTPs
    await this.prisma.userOtp.updateMany({
      where: { userId: user.id, purpose: OtpPurpose.LOGIN_2FA, usedAt: null },
      data: { usedAt: new Date() },
    });

    // Create new OTP
    await this.prisma.userOtp.create({
      data: {
        userId: user.id,
        code: otpCode,
        purpose: OtpPurpose.LOGIN_2FA,
        expiresAt: new Date(Date.now() + otpExpiryMinutes * 60 * 1000),
      },
    });

    // Send email
    await this.mailService.sendLoginOtpEmail({
      organizationId: user.organizationId,
      toEmail: user.email,
      recipientName: user.displayName,
      otpCode,
      expiryMinutes: otpExpiryMinutes,
    });

    return {
      success: true,
      message: `Kode OTP baru telah dikirimkan ke email ${this.maskEmail(user.email)}`,
    };
  }

  async requestTransactionalOtp(
    userId: string,
    dto: RequestTransactionalOtpDto,
  ): Promise<{ success: boolean; maskedEmail: string; message: string }> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const smtpConfig = await this.prisma.smtpConfig.findUnique({
      where: { organizationId: user.organizationId },
    });

    const otpExpiryMinutes = smtpConfig?.otpExpiryMinutes || 10;
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();

    // Invalidate existing transactional OTPs for this user
    await this.prisma.userOtp.updateMany({
      where: { userId: user.id, purpose: OtpPurpose.TRANSACTION_AUTHORIZATION, usedAt: null },
      data: { usedAt: new Date() },
    });

    await this.prisma.userOtp.create({
      data: {
        userId: user.id,
        code: otpCode,
        purpose: OtpPurpose.TRANSACTION_AUTHORIZATION,
        referenceId: dto.action,
        expiresAt: new Date(Date.now() + otpExpiryMinutes * 60 * 1000),
      },
    });

    await this.mailService.sendTransactionalOtpEmail({
      organizationId: user.organizationId,
      toEmail: user.email,
      recipientName: user.displayName,
      otpCode,
      actionDescription: dto.details || dto.action,
      expiryMinutes: otpExpiryMinutes,
    });

    return {
      success: true,
      maskedEmail: this.maskEmail(user.email),
      message: `Kode otorisasi telah dikirimkan ke email ${this.maskEmail(user.email)}`,
    };
  }

  async verifyTransactionalOtp(
    userId: string,
    dto: VerifyTransactionalOtpDto,
  ): Promise<{ success: boolean; authorized: boolean }> {
    const otpCodeInput = dto.otpCode.trim();

    const activeOtp = await this.prisma.userOtp.findFirst({
      where: {
        userId,
        purpose: OtpPurpose.TRANSACTION_AUTHORIZATION,
        code: otpCodeInput,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
    });

    if (!activeOtp) {
      throw new UnauthorizedException('Kode OTP otorisasi tidak valid atau telah kedaluwarsa');
    }

    await this.prisma.userOtp.update({
      where: { id: activeOtp.id },
      data: { usedAt: new Date() },
    });

    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    await this.auditService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'auth.transactional_otp.verified',
      entityType: 'UserOtp',
      entityId: activeOtp.id,
      metadata: { action: dto.action },
    });

    return { success: true, authorized: true };
  }

  private maskEmail(email: string): string {
    if (!email || !email.includes('@')) return email || '';
    const parts = email.split('@');
    const name = parts[0] || '';
    const domain = parts[1] || '';
    if (name.length <= 2) return `${name.charAt(0)}*@${domain}`;
    return `${name.charAt(0)}${'*'.repeat(name.length - 2)}${name.charAt(name.length - 1)}@${domain}`;
  }

  private assertLoginRate(clientKey: string, email: string): void {
    const attempt = this.failedLogins.get(this.loginKey(clientKey, email));
    if (attempt && attempt.resetAt > Date.now() && attempt.attempts >= 5) {
      throw new HttpException('Too many login attempts', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private recordFailedLogin(clientKey: string, email: string): void {
    const key = this.loginKey(clientKey, email);
    const existing = this.failedLogins.get(key);
    const next =
      !existing || existing.resetAt <= Date.now()
        ? { attempts: 1, resetAt: Date.now() + 15 * 60 * 1000 }
        : { attempts: existing.attempts + 1, resetAt: existing.resetAt };
    this.failedLogins.set(key, next);
  }

  private loginKey(clientKey: string, email?: string): string {
    return `${clientKey}:${(email || 'unknown').toLowerCase()}`;
  }

  async refresh(refreshToken: string): Promise<LoginResult> {
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash: this.hashToken(refreshToken) },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.userSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    return this.createSession(
      {
        sub: session.user.id,
        email: session.user.email,
        organizationId: session.user.organizationId,
      },
      session.user,
    );
  }

  async logout(refreshToken: string): Promise<void> {
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash: this.hashToken(refreshToken) },
      include: { user: true },
    });
    await this.prisma.userSession.updateMany({
      where: { tokenHash: this.hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (session) {
      await this.auditService.record({
        organizationId: session.user.organizationId,
        actorUserId: session.userId,
        action: 'auth.logout',
        entityType: 'UserSession',
        entityId: session.id,
      });
    }
  }

  private async createSession(
    payload: { sub: string; email: string; organizationId: string },
    user: {
      id: string;
      email: string;
      displayName: string;
      organizationId: string;
      preferredLanguage?: string;
    },
  ): Promise<LoginResult> {
    const refreshToken = randomBytes(32).toString('hex');

    await this.prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });

    const userWithRoles = await this.prisma.user.findUnique({
      where: { id: user.id },
      include: {
        roles: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
          },
        },
      },
    });

    const roles = userWithRoles?.roles.map(({ role }) => role.code) || [];
    const permissions = [
      ...new Set(
        userWithRoles?.roles.flatMap(({ role }) => role.permissions.map(({ permission }) => permission.code)) || [],
      ),
    ];

    return {
      accessToken: await this.jwtService.signAsync(payload),
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        organizationId: user.organizationId,
        preferredLanguage: user.preferredLanguage || 'id',
        defaultOutletId: userWithRoles?.defaultOutletId || null,
        roles,
        permissions,
      },
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        organization: { select: { id: true, name: true, code: true } },
        roles: { include: { role: true } },
        outletAccess: { include: { outlet: true } },
        defaultOutlet: true,
      },
    });

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      preferredLanguage: user.preferredLanguage || 'id',
      status: user.status,
      twoFactorEnabled: user.twoFactorEnabled,
      hasPin: Boolean(user.pinHash),
      defaultOutletId: user.defaultOutletId,
      defaultOutlet: user.defaultOutlet
        ? { id: user.defaultOutlet.id, code: user.defaultOutlet.code, name: user.defaultOutlet.name }
        : null,
      organization: user.organization,
      roles: user.roles.map((r) => ({ id: r.role.id, code: r.role.code, name: r.role.name })),
      outlets: user.outletAccess.map((o) => ({
        id: o.outlet.id,
        code: o.outlet.code,
        name: o.outlet.name,
        isDefault: o.outlet.id === user.defaultOutletId,
      })),
      createdAt: user.createdAt,
    };
  }

  async updateProfile(userId: string, dto: { displayName?: string; preferredLanguage?: string }) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const data: any = {};
    if (dto.displayName !== undefined) data.displayName = dto.displayName.trim();
    if (dto.preferredLanguage !== undefined) data.preferredLanguage = dto.preferredLanguage.trim();

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
    });

    await this.auditService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'auth.profile.update',
      entityType: 'User',
      entityId: user.id,
      metadata: { fieldsUpdated: Object.keys(data) },
    });

    return {
      id: updated.id,
      displayName: updated.displayName,
      preferredLanguage: updated.preferredLanguage,
    };
  }

  async changePassword(userId: string, dto: { oldPassword: string; newPassword: string }) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const isOldValid = await argon2.verify(user.passwordHash, dto.oldPassword);
    if (!isOldValid) {
      throw new UnauthorizedException('Password saat ini (lama) tidak sesuai');
    }

    if (!dto.newPassword || dto.newPassword.length < 8) {
      throw new UnauthorizedException('Password baru minimal harus 8 karakter');
    }

    const newHash = await argon2.hash(dto.newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });

    await this.auditService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'auth.password.change',
      entityType: 'User',
      entityId: user.id,
    });

    return { success: true, message: 'Password akun Anda berhasil diperbarui!' };
  }

  async changePin(userId: string, dto: { currentPasswordOrPin?: string; newPin: string }) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (user.pinHash && dto.currentPasswordOrPin) {
      const isPinMatch = await argon2.verify(user.pinHash, dto.currentPasswordOrPin).catch(() => false);
      const isPassMatch = await argon2.verify(user.passwordHash, dto.currentPasswordOrPin).catch(() => false);
      if (!isPinMatch && !isPassMatch) {
        throw new UnauthorizedException('PIN lama atau password verifikasi tidak sesuai');
      }
    }

    if (!dto.newPin || !/^\d{4,6}$/.test(dto.newPin)) {
      throw new UnauthorizedException('PIN baru harus berupa 4 hingga 6 digit angka');
    }

    const newPinHash = await argon2.hash(dto.newPin);
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash: newPinHash },
    });

    await this.auditService.record({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'auth.pin.change',
      entityType: 'User',
      entityId: user.id,
    });

    return { success: true, message: 'PIN otorisasi supervisor/kasir berhasil diperbarui!' };
  }

  async verifySupervisorPin(
    organizationId: string,
    actorUserId: string,
    dto: { pin: string; outletId?: string; actionType?: string },
  ) {
    const rawPin = dto.pin?.trim();
    if (!rawPin) {
      throw new UnauthorizedException('PIN supervisor wajib diisi');
    }

    // ANM-32: selaras dengan CompanyService.verifyRolePin (peran approver bawaan) + ANM-30: akses outlet.
    const allowedRoleCodes = ['OWNER', 'SUPER_ADMIN', 'ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'];
    const allOutletRoleCodes = ['OWNER', 'SUPER_ADMIN', 'ADMIN'];

    const candidateUsers = await this.prisma.user.findMany({
      where: {
        organizationId,
        status: 'ACTIVE',
        pinHash: { not: null },
        roles: { some: { role: { code: { in: allowedRoleCodes } } } },
      },
      include: {
        roles: { include: { role: true } },
        outletAccess: { select: { outletId: true } },
      },
    });

    let matchedSupervisor: any = null;
    for (const cand of candidateUsers) {
      if (!cand.pinHash) continue;
      const isMatch = await argon2.verify(cand.pinHash, rawPin).catch(() => false);
      if (!isMatch) continue;
      const userRoles = cand.roles.map((r) => r.role.code.toUpperCase());
      const outletOk =
        !dto.outletId ||
        userRoles.some((code) => allOutletRoleCodes.includes(code)) ||
        cand.outletAccess.some((a) => a.outletId === dto.outletId);
      if (outletOk) {
        matchedSupervisor = cand;
        break;
      }
    }

    if (!matchedSupervisor) {
      throw new UnauthorizedException(
        'PIN tidak valid atau pengguna bukan pemberi persetujuan yang berwenang untuk outlet ini.',
      );
    }

    await this.auditService.record({
      organizationId,
      actorUserId,
      action: 'auth.supervisor_pin.verified',
      entityType: 'User',
      entityId: matchedSupervisor.id,
      metadata: { supervisorId: matchedSupervisor.id, supervisorName: matchedSupervisor.displayName, actionType: dto.actionType },
    });

    return {
      valid: true,
      supervisor: {
        id: matchedSupervisor.id,
        displayName: matchedSupervisor.displayName,
        email: matchedSupervisor.email,
        roles: matchedSupervisor.roles.map((r: any) => r.role.code),
      },
    };
  }

  private hashToken(token?: string): string {
    if (!token) return '';
    return createHash('sha256').update(token).digest('hex');
  }
}

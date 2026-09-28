import { Inject, Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Retrieves active SMTP configuration for the organization.
   */
  async getSmtpConfig(organizationId: string) {
    return this.prisma.smtpConfig.findUnique({
      where: { organizationId },
    });
  }

  /**
   * Creates a Nodemailer Transporter based on database config or environment fallback.
   */
  private async createTransporter(organizationId?: string) {
    if (organizationId) {
      const config = await this.getSmtpConfig(organizationId);
      if (config && config.host && config.fromEmail) {
        return {
          transporter: nodemailer.createTransport({
            host: config.host,
            port: config.port,
            secure: config.secure || config.port === 465,
            auth: config.username && config.password ? {
              user: config.username,
              pass: config.password,
            } : undefined,
          }),
          fromName: config.fromName || 'RjPOS System',
          fromEmail: config.fromEmail,
        };
      }
    }

    // Environment fallback
    const host = process.env.SMTP_HOST;
    const port = parseInt(process.env.SMTP_PORT || '587', 10);
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;
    const fromEmail = process.env.SMTP_FROM || 'noreply@rjpos.local';
    const fromName = process.env.SMTP_FROM_NAME || 'RjPOS Security';

    if (host) {
      return {
        transporter: nodemailer.createTransport({
          host,
          port,
          secure: port === 465,
          auth: user && pass ? { user, pass } : undefined,
        }),
        fromName,
        fromEmail,
      };
    }

    return null;
  }

  /**
   * Sends a test email to verify SMTP settings.
   */
  async sendTestEmail(organizationId: string, testRecipientEmail: string) {
    const transportInfo = await this.createTransporter(organizationId);
    if (!transportInfo) {
      throw new Error('Konfigurasi SMTP belum diatur untuk organisasi ini.');
    }

    const { transporter, fromName, fromEmail } = transportInfo;

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px; background-color: #FFFFFF;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h2 style="color: #0284C7; margin: 0;">RjPOS Notification</h2>
          <p style="color: #64748B; font-size: 14px; margin: 4px 0 0;">Pengujian Konfigurasi Email SMTP</p>
        </div>
        <div style="background-color: #F0FDF4; border: 1px solid #BBF7D0; border-radius: 8px; padding: 16px; margin-bottom: 20px;">
          <h3 style="color: #166534; margin: 0 0 8px; font-size: 16px;">✓ Pengujian SMTP Berhasil!</h3>
          <p style="color: #15803D; font-size: 13px; margin: 0; line-height: 1.5;">
            Server email RjPOS berhasil terhubung dengan host SMTP dan berhasil mengirimkan pesan pengujian ini.
          </p>
        </div>
        <div style="font-size: 12px; color: #94A3B8; border-top: 1px solid #E2E8F0; padding-top: 16px; text-align: center;">
          Email ini dikirim secara otomatis oleh sistem RjPOS pada ${new Date().toLocaleString('id-ID')}.
        </div>
      </div>
    `;

    return transporter.sendMail({
      from: `"${fromName}" <${fromEmail}>`,
      to: testRecipientEmail,
      subject: `[RjPOS] Uji Coba Konfigurasi Email SMTP Berhasil`,
      html: htmlContent,
    });
  }

  /**
   * Sends 2FA / Login verification OTP email.
   */
  async sendLoginOtpEmail(params: {
    organizationId: string;
    toEmail: string;
    recipientName: string;
    otpCode: string;
    expiryMinutes: number;
  }) {
    const { organizationId, toEmail, recipientName, otpCode, expiryMinutes } = params;

    this.logger.log(`[2FA OTP] Generated login code for ${toEmail}: ${otpCode} (Valid for ${expiryMinutes}m)`);

    const transportInfo = await this.createTransporter(organizationId);

    if (!transportInfo) {
      this.logger.warn(`SMTP not configured. OTP for ${toEmail} logged only: ${otpCode}`);
      return { simulated: true, otpCode };
    }

    const { transporter, fromName, fromEmail } = transportInfo;

    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 32px 24px; border: 1px solid #E2E8F0; border-radius: 16px; background-color: #FFFFFF;">
        <div style="text-align: center; margin-bottom: 28px;">
          <div style="display: inline-block; padding: 8px 16px; background-color: #E0F2FE; border-radius: 20px; color: #0284C7; font-weight: 800; font-size: 14px; margin-bottom: 12px;">
            🔒 RjPOS Security
          </div>
          <h2 style="color: #0F172A; margin: 0; font-size: 22px; font-weight: 800;">Kode Verifikasi Login (2FA)</h2>
          <p style="color: #64748B; font-size: 14px; margin: 6px 0 0;">Halo <strong>${recipientName}</strong>, gunakan kode di bawah ini untuk menyelesaikan proses login.</p>
        </div>

        <div style="background: linear-gradient(135deg, #F8FAFC, #F1F5F9); border: 2px dashed #0284C7; border-radius: 12px; padding: 24px; text-align: center; margin-bottom: 24px;">
          <span style="font-size: 12px; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 1px; display: block; margin-bottom: 8px;">KODE OTP 6-DIGIT ANDA</span>
          <div style="font-size: 38px; font-weight: 900; letter-spacing: 8px; color: #0284C7; font-family: 'Courier New', Courier, monospace;">
            ${otpCode}
          </div>
          <span style="font-size: 12px; color: #EF4444; font-weight: 600; display: block; margin-top: 8px;">
            ⏱️ Berlaku selama ${expiryMinutes} menit
          </span>
        </div>

        <div style="background-color: #FEF3C7; border-left: 4px solid #F59E0B; padding: 12px 16px; border-radius: 6px; margin-bottom: 24px;">
          <p style="color: #92400E; font-size: 12.5px; margin: 0; line-height: 1.5;">
            <strong>Peringatan Keamanan:</strong> Jangan berikan kode ini kepada siapa pun termasuk tim teknis atau manajemen RjPOS.
          </p>
        </div>

        <div style="font-size: 12px; color: #94A3B8; border-top: 1px solid #F1F5F9; padding-top: 16px; text-align: center; line-height: 1.5;">
          Jika Anda tidak merasa mencoba login ke akun ini, segera amankan akun Anda atau hubungi Administrator sistem RjPOS.<br>
          &copy; ${new Date().getFullYear()} RjPOS Retail Platform.
        </div>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: toEmail,
        subject: `[RjPOS] ${otpCode} adalah Kode Verifikasi Login 2FA Anda`,
        html: htmlContent,
      });
      return { simulated: false, success: true };
    } catch (err: any) {
      this.logger.error(`Failed to dispatch 2FA email to ${toEmail}: ${err.message}`);
      return { simulated: true, error: err.message, otpCode };
    }
  }

  /**
   * Sends transactional authorization OTP email.
   */
  async sendTransactionalOtpEmail(params: {
    organizationId: string;
    toEmail: string;
    recipientName: string;
    otpCode: string;
    actionDescription: string;
    expiryMinutes: number;
  }) {
    const { organizationId, toEmail, recipientName, otpCode, actionDescription, expiryMinutes } = params;

    this.logger.log(`[Transactional OTP] Code for ${toEmail} (${actionDescription}): ${otpCode}`);

    const transportInfo = await this.createTransporter(organizationId);
    if (!transportInfo) {
      return { simulated: true, otpCode };
    }

    const { transporter, fromName, fromEmail } = transportInfo;

    const htmlContent = `
      <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; border: 1px solid #E2E8F0; border-radius: 12px; background-color: #FFFFFF;">
        <div style="text-align: center; margin-bottom: 20px;">
          <h2 style="color: #0F172A; margin: 0; font-size: 20px;">Otorisasi Transaksi Berisiko</h2>
          <p style="color: #64748B; font-size: 13px; margin: 4px 0 0;">Halo <strong>${recipientName}</strong>, diperlukan otorisasi untuk: <strong>${actionDescription}</strong></p>
        </div>

        <div style="background-color: #F8FAFC; border: 1px solid #CBD5E1; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 20px;">
          <span style="font-size: 12px; color: #64748B; display: block; margin-bottom: 6px;">KODE OTORISASI</span>
          <div style="font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #DC2626; font-family: monospace;">
            ${otpCode}
          </div>
          <span style="font-size: 12px; color: #64748B; margin-top: 6px; display: block;">Berlaku ${expiryMinutes} menit</span>
        </div>

        <p style="font-size: 12px; color: #94A3B8; text-align: center; margin: 0;">
          Email otorisasi otomatis RjPOS &bull; ${new Date().toLocaleString('id-ID')}
        </p>
      </div>
    `;

    try {
      await transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: toEmail,
        subject: `[RjPOS Otorisasi] Kode OTP untuk ${actionDescription}`,
        html: htmlContent,
      });
      return { simulated: false, success: true };
    } catch (err: any) {
      return { simulated: true, error: err.message, otpCode };
    }
  }
}

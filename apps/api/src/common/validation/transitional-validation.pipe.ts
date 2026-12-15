import {
  type ArgumentMetadata,
  BadRequestException,
  Logger,
  ValidationPipe,
  type ValidationPipeOptions,
} from '@nestjs/common';

/**
 * ANM-25: ValidationPipe masa transisi.
 *
 * Selama API dijalankan langsung dari source dengan `tsx`, metadata dekorator tidak dipancarkan
 * sehingga DTO tidak pernah divalidasi. Setelah runtime pindah ke hasil `tsc` (dist), validasi aktif.
 * Agar payload frontend lama yang membawa field ekstra (mis. `id`, `createdAt`) tidak tiba-tiba gagal:
 *  - pelanggaran aturan nyata (tipe salah, wajib kosong, di luar batas) -> tetap ditolak 400;
 *  - HANYA field tidak dikenal -> dibuang (whitelist) dan dicatat sebagai peringatan di log,
 *    supaya DTO yang belum lengkap bisa ditemukan & diperbaiki.
 * Setelah log bersih, ganti kembali ke ValidationPipe biasa dengan `forbidNonWhitelisted: true`.
 */
export class TransitionalValidationPipe extends ValidationPipe {
  private readonly logger = new Logger('ValidationPipe');
  private readonly lenient: ValidationPipe;

  constructor(options: ValidationPipeOptions = {}) {
    super({ ...options, whitelist: true, forbidNonWhitelisted: true });
    this.lenient = new ValidationPipe({ ...options, whitelist: true, forbidNonWhitelisted: false });
  }

  override async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    try {
      return await super.transform(value, metadata);
    } catch (err) {
      if (err instanceof BadRequestException) {
        const raw = (err.getResponse() as { message?: unknown })?.message;
        const messages = (Array.isArray(raw) ? raw : [raw]).filter((m): m is string => typeof m === 'string');
        const target = `${metadata.type}:${metadata.metatype?.name ?? 'unknown'}`;
        const onlyUnknownFields = messages.length > 0 && messages.every((m) => m.endsWith('should not exist'));

        if (onlyUnknownFields) {
          this.logger.warn(`[ANM-25] Field tidak dikenal dibuang pada ${target}: ${messages.join('; ')}`);
          return this.lenient.transform(value, metadata);
        }
        this.logger.warn(`[ANM-25] Payload ditolak pada ${target}: ${messages.join('; ')}`);
      }
      throw err;
    }
  }
}

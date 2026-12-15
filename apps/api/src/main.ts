import { config as configDotenv } from 'dotenv';
import { resolve } from 'node:path';
configDotenv({ path: resolve(__dirname, '../../../.env') });
configDotenv();

import { Controller, Get, Inject, Module } from '@nestjs/common';
import { TransitionalValidationPipe } from './common/validation/transitional-validation.pipe';
import * as express from 'express';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import type { HealthResponse } from '@rjpos/contracts';
import { DatabaseModule } from './database/database.module';
import { PrismaService } from './database/prisma.service';
import { AuthModule } from './auth/auth.module';
import { AuditModule } from './audit/audit.module';
import { AccessModule } from './access/access.module';
import { CompanyModule } from './company/company.module';
import { CatalogModule } from './catalog/catalog.module';
import { ContactsModule } from './contacts/contacts.module';
import { InventoryModule } from './inventory/inventory.module';
import { PosModule } from './pos/pos.module';
import { FinanceModule } from './finance/finance.module';
import { PromotionsModule } from './promotions/promotions.module';
import { LoyaltyModule } from './loyalty/loyalty.module';
import { BomModule } from './bom/bom.module';
import { RestaurantModule } from './restaurant/restaurant.module';
import { MailModule } from './mail/mail.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { CorrelationIdMiddleware } from './common/middleware/correlation-id.middleware';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';

@Controller('health')
class HealthController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get()
  async getHealth(): Promise<HealthResponse> {
    await this.prisma.$queryRaw`SELECT 1`;

    return {
      status: 'ok',
      service: 'rjpos-api',
      timestamp: new Date().toISOString(),
      database: 'up',
    };
  }
}

@Module({
  imports: [
    DatabaseModule,
    AuditModule,
    MailModule,
    AuthModule,
    AccessModule,
    CompanyModule,
    CatalogModule,
    ContactsModule,
    InventoryModule,
    PosModule,
    FinanceModule,
    PromotionsModule,
    LoyaltyModule,
    BomModule,
    RestaurantModule,
  ],
  controllers: [HealthController],
})
class AppModule {}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  // 0. Raise body-parser limits for base64 image uploads (product images, outlet logos)
  app.use(express.json({ limit: '25mb' }));
  app.use(express.urlencoded({ limit: '25mb', extended: true }));

  // 1. Correlation ID Middleware
  const correlationMiddleware = new CorrelationIdMiddleware();
  app.use((req: any, res: any, next: any) => correlationMiddleware.use(req, res, next));

  // 2. Structured JSON HTTP Logging Interceptor
  app.useGlobalInterceptors(new LoggingInterceptor());

  // 3. Secure HTTP Headers with Helmet
  app.use(
    helmet({
      contentSecurityPolicy: process.env.NODE_ENV === 'production' ? undefined : false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  // 2. Strict CORS Allowlist
  const configuredOrigins = process.env.WEB_ORIGIN
    ? process.env.WEB_ORIGIN.split(',').map((s) => s.trim())
    : [];
  const allowedOrigins = [
    ...configuredOrigins,
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost',
    'http://127.0.0.1',
    'http://localhost:80',
    'http://127.0.0.1:80',
    'http://localhost:3006',
    'http://127.0.0.1:3006',
  ];

  app.enableCors({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      // Allow requests with no origin (like mobile apps, curl, postman, or server-to-server)
      if (!origin) return callback(null, true);

      if (
        allowedOrigins.includes(origin) ||
        origin.startsWith('http://localhost') ||
        origin.startsWith('http://127.0.0.1') ||
        process.env.NODE_ENV === 'development'
      ) {
        callback(null, true);
      } else {
        callback(new Error(`CORS origin ${origin} not allowed`));
      }
    },
    credentials: true,
  });

  // 3. Global Payload Validation Pipe
  // ANM-25: validasi DTO hanya aktif bila API dijalankan dari hasil `tsc` (dist), karena `tsx`
  // tidak memancarkan metadata dekorator. Pipe transisi: aturan nyata ditolak 400, field tak dikenal
  // dibuang + dicatat di log (lihat transitional-validation.pipe.ts).
  app.useGlobalPipes(
    new TransitionalValidationPipe({
      transform: true,
      disableErrorMessages: false,
    }),
  );
  if (typeof Reflect.getMetadata === 'function' && Reflect.getMetadata('design:paramtypes', HealthController) === undefined) {
    console.warn('[ANM-25] PERINGATAN: metadata dekorator tidak tersedia (API dijalankan dengan tsx dari source?). Validasi DTO TIDAK aktif. Jalankan dari hasil build: npm --workspace apps/api run build && npm --workspace apps/api run start');
  }

  // 4. Global Exception Filter & Error Sanitization
  app.useGlobalFilters(new GlobalExceptionFilter());

  // 5. OpenAPI Swagger Documentation
  const swaggerConfig = new DocumentBuilder()
    .setTitle('RjPOS REST API')
    .setDescription('RjPOS Multi-Outlet Retail & Point-of-Sale System REST API Documentation')
    .setVersion('0.1.0')
    .addBearerAuth(
      { type: 'http', scheme: 'bearer', bearerFormat: 'JWT', in: 'header' },
      'bearer',
    )
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs-json',
  });

  await app.listen(process.env.PORT ?? 3001);
}

void bootstrap();

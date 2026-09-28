import { Module } from '@nestjs/common';
import { ContactsService } from './contacts.service';
import { ContactsController } from './contacts.controller';
import { DatabaseModule } from '../database/database.module';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { SensitiveDataInterceptor } from '../common/security/sensitive-data.interceptor';

@Module({
  imports: [AuthModule, DatabaseModule, AuditModule],
  controllers: [ContactsController],
  providers: [ContactsService, SensitiveDataInterceptor],
  exports: [ContactsService, SensitiveDataInterceptor],
})
export class ContactsModule {}

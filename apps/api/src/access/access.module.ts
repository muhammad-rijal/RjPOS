import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { AccessController } from './access.controller';
import { AccessService } from './access.service';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AccessController],
  providers: [AccessService],
})
export class AccessModule {}

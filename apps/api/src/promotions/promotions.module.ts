import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { DomainEvaluatorService } from './domain-evaluator.service';
import { PromotionsService } from './promotions.service';
import { PromotionsController } from './promotions.controller';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [PromotionsController],
  providers: [DomainEvaluatorService, PromotionsService],
  exports: [DomainEvaluatorService, PromotionsService],
})
export class PromotionsModule {}

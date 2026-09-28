import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { LoyaltyService } from './loyalty.service';
import {
  UpdateLoyaltyConfigDto,
  AdjustCustomerPointsDto,
  EvaluateTierCycleDto,
} from './loyalty.dto';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';

@ApiTags('Loyalty & Membership')
@ApiBearerAuth('bearer')
@Controller('loyalty')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LoyaltyController {
  constructor(
    @Inject(LoyaltyService) private readonly loyaltyService: LoyaltyService,
  ) {}

  @Get('config')
  @RequirePermissions('loyalty.view')
  @ApiOperation({ summary: 'Get organization loyalty program configuration' })
  getConfig(@Req() req: AuthenticatedRequest) {
    return this.loyaltyService.getConfig(req.user.organizationId);
  }

  @Put('config')
  @RequirePermissions('loyalty.manage')
  @ApiOperation({ summary: 'Update organization loyalty program configuration' })
  updateConfig(
    @Req() req: AuthenticatedRequest,
    @Body() dto: UpdateLoyaltyConfigDto,
  ) {
    return this.loyaltyService.updateConfig(req.user.organizationId, dto);
  }

  @Get('customers/:id/summary')
  @RequirePermissions('loyalty.view')
  @ApiOperation({ summary: 'Get customer loyalty summary with dual ledger & tier progression' })
  getCustomerLoyaltySummary(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.loyaltyService.getCustomerLoyaltySummary(req.user.organizationId, id);
  }

  @Post('customers/:id/adjust-points')
  @RequirePermissions('loyalty.manage')
  @ApiOperation({ summary: 'Manual point adjustment with audit logging' })
  @HttpCode(HttpStatus.OK)
  adjustCustomerPoints(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: AdjustCustomerPointsDto,
  ) {
    return this.loyaltyService.adjustPoints(req.user.organizationId, id, dto);
  }

  @Post('evaluate-cycle')
  @RequirePermissions('loyalty.manage')
  @ApiOperation({ summary: 'Evaluate periodic tier progression, maintenance & auto-downgrade (M5-007)' })
  @HttpCode(HttpStatus.OK)
  evaluatePeriodicTierCycle(
    @Req() req: AuthenticatedRequest,
    @Body() dto: EvaluateTierCycleDto,
  ) {
    return this.loyaltyService.evaluatePeriodicTierCycle(req.user.organizationId, dto);
  }

  @Get('ledgers')
  @RequirePermissions('loyalty.view')
  @ApiOperation({ summary: 'List loyalty point transaction audit ledger' })
  getLedgers(
    @Req() req: AuthenticatedRequest,
    @Query('customerId') customerId?: string,
    @Query('type') type?: string,
    @Query('limit') limit?: number,
  ) {
    return this.loyaltyService.getLedgers(req.user.organizationId, { customerId, type, limit });
  }
}

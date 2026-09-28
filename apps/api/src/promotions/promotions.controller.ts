import {
  Body,
  Controller,
  Delete,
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
import { PromotionsService } from './promotions.service';
import {
  CreatePromotionDto,
  UpdatePromotionDto,
  PromotionQueryDto,
  SimulatePromotionDto,
  GenerateVoucherBatchDto,
} from './promotions.dto';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';

@ApiTags('Promotions')
@ApiBearerAuth('bearer')
@Controller('promotions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PromotionsController {
  constructor(
    @Inject(PromotionsService) private readonly promotionsService: PromotionsService,
  ) {}

  @Post()
  @RequirePermissions('promotion.manage')
  @ApiOperation({ summary: 'Create a new promotion or voucher rule' })
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthenticatedRequest, @Body() dto: CreatePromotionDto) {
    return this.promotionsService.create(req.user.organizationId, dto);
  }

  @Post('batch')
  @RequirePermissions('promotion.manage')
  @ApiOperation({ summary: 'Generate a batch of unique voucher codes with uniform rules' })
  @HttpCode(HttpStatus.CREATED)
  generateBatch(@Req() req: AuthenticatedRequest, @Body() dto: GenerateVoucherBatchDto) {
    return this.promotionsService.generateBatch(req.user.organizationId, dto);
  }

  @Get()
  @RequirePermissions('promotion.view')
  @ApiOperation({ summary: 'List and filter promotions' })
  findAll(@Req() req: AuthenticatedRequest, @Query() query: PromotionQueryDto) {
    return this.promotionsService.findAll(req.user.organizationId, query);
  }

  @Post('simulate')
  @RequirePermissions('promotion.view')
  @ApiOperation({ summary: 'Simulate promotion calculation on arbitrary cart payload (M5-008)' })
  @HttpCode(HttpStatus.OK)
  simulate(@Req() req: AuthenticatedRequest, @Body() dto: SimulatePromotionDto) {
    return this.promotionsService.simulate(req.user.organizationId, dto);
  }

  @Get('active')
  @RequirePermissions('promotion.view')
  @ApiOperation({ summary: 'List currently active promotions' })
  findActive(
    @Req() req: AuthenticatedRequest,
    @Query('outletId') outletId?: string,
    @Query('salesChannelId') salesChannelId?: string,
  ) {
    return this.promotionsService.findActive(req.user.organizationId, outletId, salesChannelId);
  }

  @Get(':id')
  @RequirePermissions('promotion.view')
  @ApiOperation({ summary: 'Get promotion detail' })
  findOne(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.promotionsService.findOne(req.user.organizationId, id);
  }

  @Put(':id')
  @RequirePermissions('promotion.manage')
  @ApiOperation({ summary: 'Update promotion or voucher rule' })
  update(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdatePromotionDto,
  ) {
    return this.promotionsService.update(req.user.organizationId, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('promotion.manage')
  @ApiOperation({ summary: 'Deactivate promotion' })
  remove(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.promotionsService.remove(req.user.organizationId, id);
  }
}

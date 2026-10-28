import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import { BomService } from './bom.service';
import {
  BomQueryDto,
  CreateBomDto,
  CreateManufacturingOrderDto,
  ManufacturingOrderQueryDto,
  UpdateBomDto,
} from './bom.dto';

@ApiTags('Bill of Materials & Manufacturing')
@ApiBearerAuth('bearer')
@Controller('bom')
@UseGuards(JwtAuthGuard)
export class BomController {
  constructor(@Inject(BomService) private readonly bomService: BomService) {}

  // =========================================================================
  // MANUFACTURING ORDERS (Placed before :id routes to avoid param collision)
  // =========================================================================

  @Get('manufacturing-orders')
  @RequirePermissions('inventory.bom.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List Manufacturing Orders (Produksi Dapur / WIP)' })
  listManufacturingOrders(
    @Req() request: AuthenticatedRequest,
    @Query() query: ManufacturingOrderQueryDto,
  ) {
    return this.bomService.listManufacturingOrders(request.user.organizationId, {
      ...query,
      outletId: query.outletId || request.user.activeOutletId || undefined,
      warehouseId: query.warehouseId || request.user.activeWarehouseId || undefined,
    });
  }

  @Get('manufacturing-orders/:id')
  @RequirePermissions('inventory.bom.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get Manufacturing Order details' })
  getManufacturingOrder(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.bomService.getManufacturingOrder(request.user.organizationId, id);
  }

  @Post('manufacturing-orders')
  @RequirePermissions('inventory.bom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create and optionally execute a Manufacturing Order' })
  @ApiBody({ type: CreateManufacturingOrderDto })
  createManufacturingOrder(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateManufacturingOrderDto,
  ) {
    return this.bomService.createManufacturingOrder(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Post('manufacturing-orders/:id/complete')
  @RequirePermissions('inventory.bom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Complete a DRAFT Manufacturing Order and record stock/lot movements' })
  completeManufacturingOrder(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.bomService.completeManufacturingOrder(
      request.user.organizationId,
      request.user.sub,
      id,
    );
  }

  @Post('manufacturing-orders/:id/cancel')
  @RequirePermissions('inventory.bom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Cancel a DRAFT Manufacturing Order' })
  cancelManufacturingOrder(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.bomService.cancelManufacturingOrder(
      request.user.organizationId,
      request.user.sub,
      id,
    );
  }

  // =========================================================================
  // BILL OF MATERIALS (KIT & MANUFACTURE)
  // =========================================================================

  @Get()
  @RequirePermissions('inventory.bom.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List Bill of Materials (KiT & Manufacture)' })
  listBoms(@Req() request: AuthenticatedRequest, @Query() query: BomQueryDto) {
    return this.bomService.listBoms(request.user.organizationId, {
      ...query,
      outletId: query.outletId || request.user.activeOutletId || undefined,
      warehouseId: query.warehouseId || request.user.activeWarehouseId || undefined,
    });
  }

  @Get(':id')
  @RequirePermissions('inventory.bom.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get Bill of Material details by ID' })
  getBom(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('outletId') outletId?: string,
  ) {
    return this.bomService.getBom(
      request.user.organizationId,
      id,
      warehouseId || request.user.activeWarehouseId,
      outletId || request.user.activeOutletId,
    );
  }

  @Post()
  @RequirePermissions('inventory.bom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new Bill of Material (KiT or Manufacture)' })
  @ApiBody({ type: CreateBomDto })
  createBom(@Req() request: AuthenticatedRequest, @Body() dto: CreateBomDto) {
    return this.bomService.createBom(request.user.organizationId, request.user.sub, dto);
  }

  @Put(':id')
  @RequirePermissions('inventory.bom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update an existing Bill of Material' })
  @ApiBody({ type: UpdateBomDto })
  updateBom(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateBomDto,
  ) {
    return this.bomService.updateBom(request.user.organizationId, request.user.sub, id, dto);
  }

  @Delete(':id')
  @RequirePermissions('inventory.bom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete or deactivate a Bill of Material' })
  deleteBom(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.bomService.deleteBom(request.user.organizationId, request.user.sub, id);
  }
}


import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { OutletAccessService } from '../auth/outlet-access.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import { RestaurantService } from './restaurant.service';
import {
  BatchUpdateTableLayoutDto,
  BumpKdsTicketDto,
  CheckInReservationDto,
  CreateKitchenStationDto,
  CreateRestaurantReservationDto,
  CreateRestaurantSectionDto,
  CreateRestaurantTableDto,
  FoodWasteLogQueryDto,
  KdsTicketQueryDto,
  KitchenStationQueryDto,
  MergeTablesDto,
  RestaurantReservationQueryDto,
  RestaurantSectionQueryDto,
  RestaurantTableQueryDto,
  SplitBillDto,
  ToggleMenuSoldOutDto,
  TransferTableDto,
  UpdateKdsItemStatusDto,
  UpdateKitchenStationDto,
  UpdateReservationStatusDto,
  UpdateRestaurantReservationDto,
  UpdateRestaurantSectionDto,
  UpdateRestaurantTableDto,
  UpdateTableStatusDto,
  VoidKdsItemDto,
} from './restaurant.dto';

@ApiTags('Restaurant Floor Plan & Kitchen Stations')
@ApiBearerAuth('bearer')
@Controller('restaurant')
@UseGuards(JwtAuthGuard)
export class RestaurantController {
  constructor(
    @Inject(RestaurantService) private readonly restaurantService: RestaurantService,
    @Inject(OutletAccessService) private readonly outletAccess: OutletAccessService,
  ) {}

  // =========================================================================
  // 1. RESTAURANT SECTIONS (AREA / LANTAI)
  // =========================================================================

  @Get('sections')
  @ApiOperation({ summary: 'List restaurant sections (floors / dining areas) for an outlet' })
  listSections(
    @Req() request: AuthenticatedRequest,
    @Query() query: RestaurantSectionQueryDto,
  ) {
    return this.restaurantService.listSections(request.user.organizationId, {
      ...query,
      outletId: query.outletId || request.user.activeOutletId || undefined,
    });
  }

  @Post('sections')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a restaurant dining section / floor' })
  @ApiBody({ type: CreateRestaurantSectionDto })
  createSection(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateRestaurantSectionDto,
  ) {
    return this.restaurantService.createSection(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Put('sections/:id')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update a restaurant dining section' })
  @ApiBody({ type: UpdateRestaurantSectionDto })
  updateSection(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateRestaurantSectionDto,
  ) {
    return this.restaurantService.updateSection(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Delete('sections/:id')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete an empty restaurant dining section' })
  deleteSection(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.restaurantService.deleteSection(
      request.user.organizationId,
      request.user.sub,
      id,
    );
  }

  // =========================================================================
  // 2. RESTAURANT TABLES & VISUAL FLOOR PLAN EDITOR
  // =========================================================================

  @Get('tables')
  @ApiOperation({ summary: 'List restaurant tables with coordinates and occupancy status' })
  listTables(
    @Req() request: AuthenticatedRequest,
    @Query() query: RestaurantTableQueryDto,
  ) {
    return this.restaurantService.listTables(request.user.organizationId, {
      ...query,
      outletId: query.outletId || request.user.activeOutletId || undefined,
    });
  }

  @Post('tables/seed-starter')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Generate starter sections & floor plan tables for a restaurant outlet' })
  seedStarterFloorPlan(
    @Req() request: AuthenticatedRequest,
    @Body() body: { outletId?: string },
  ) {
    const outletId = body?.outletId || request.user.activeOutletId;
    if (!outletId) {
      throw new BadRequestException('Pilih Cabang / Outlet terlebih dahulu');
    }
    return this.restaurantService.seedStarterFloorPlan(
      request.user.organizationId,
      request.user.sub,
      outletId,
    );
  }

  @Put('tables/layout/batch')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Batch save visual floor plan table positions & dimensions' })
  @ApiBody({ type: BatchUpdateTableLayoutDto })
  batchUpdateTableLayout(
    @Req() request: AuthenticatedRequest,
    @Body() dto: BatchUpdateTableLayoutDto,
  ) {
    return this.restaurantService.batchUpdateTableLayout(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Post('tables')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a restaurant table' })
  @ApiBody({ type: CreateRestaurantTableDto })
  createTable(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateRestaurantTableDto,
  ) {
    return this.restaurantService.createTable(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Post('tables/transfer')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'M12-020: Transfer active order & cart from Source Table to Target Table' })
  @ApiBody({ type: TransferTableDto })
  transferTable(
    @Req() request: AuthenticatedRequest,
    @Body() dto: TransferTableDto,
  ) {
    return this.restaurantService.transferTable(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Post('tables/merge')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'M12-021: Merge multiple source tables into a master table' })
  @ApiBody({ type: MergeTablesDto })
  mergeTables(
    @Req() request: AuthenticatedRequest,
    @Body() dto: MergeTablesDto,
  ) {
    return this.restaurantService.mergeTables(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Post('tables/split-bill')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'M12-022: Split active order by item or evenly into separate bills' })
  @ApiBody({ type: SplitBillDto })
  splitBill(
    @Req() request: AuthenticatedRequest,
    @Body() dto: SplitBillDto,
  ) {
    return this.restaurantService.splitBill(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Put('tables/:id/status')
  @Patch('tables/:id/status')
  @ApiOperation({ summary: 'Update table operational status (Available, Cleaning, Reserved, Blocked)' })
  @ApiBody({ type: UpdateTableStatusDto })
  updateTableStatus(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateTableStatusDto,
  ) {
    return this.restaurantService.updateTableStatus(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Put('tables/:id')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update a restaurant table' })
  @ApiBody({ type: UpdateRestaurantTableDto })
  updateTable(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateRestaurantTableDto,
  ) {
    return this.restaurantService.updateTable(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Delete('tables/:id')
  @RequirePermissions('restaurant.tables.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete or archive a restaurant table' })
  deleteTable(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.restaurantService.deleteTable(
      request.user.organizationId,
      request.user.sub,
      id,
    );
  }

  // =========================================================================
  // 3. KITCHEN STATIONS & MENU ROUTING (M12-016, M12-017)
  // =========================================================================

  @Get('stations')
  @ApiOperation({ summary: 'List kitchen/bar stations for an outlet' })
  listStations(
    @Req() request: AuthenticatedRequest,
    @Query() query: KitchenStationQueryDto,
  ) {
    return this.restaurantService.listStations(request.user.organizationId, {
      ...query,
      outletId: query.outletId || request.user.activeOutletId || undefined,
    });
  }

  @Get('stations/preview-routing')
  @ApiOperation({ summary: 'Simulate & preview which kitchen station(s) each menu product routes to' })
  previewOutletRouting(
    @Req() request: AuthenticatedRequest,
    @Query('outletId') queryOutletId?: string,
  ) {
    const outletId = queryOutletId || request.user.activeOutletId;
    if (!outletId) {
      throw new BadRequestException('Pilih Cabang / Outlet terlebih dahulu');
    }
    return this.restaurantService.previewOutletRouting(
      request.user.organizationId,
      outletId,
    );
  }

  @Post('stations/seed-starter')
  @RequirePermissions('restaurant.stations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Generate starter kitchen stations (Hot Kitchen, Bar, Checker) for an outlet' })
  seedStarterStations(
    @Req() request: AuthenticatedRequest,
    @Body() body: { outletId?: string },
  ) {
    const outletId = body?.outletId || request.user.activeOutletId;
    if (!outletId) {
      throw new BadRequestException('Pilih Cabang / Outlet terlebih dahulu');
    }
    return this.restaurantService.seedStarterStations(
      request.user.organizationId,
      request.user.sub,
      outletId,
    );
  }

  @Get('stations/:id')
  @ApiOperation({ summary: 'Get kitchen station details by ID' })
  getStation(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.restaurantService.getStation(request.user.organizationId, id);
  }

  @Post('stations')
  @RequirePermissions('restaurant.stations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a kitchen/bar station with warehouse & menu routing rules' })
  @ApiBody({ type: CreateKitchenStationDto })
  createStation(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateKitchenStationDto,
  ) {
    return this.restaurantService.createStation(
      request.user.organizationId,
      request.user.sub,
      dto,
    );
  }

  @Put('stations/:id')
  @RequirePermissions('restaurant.stations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update a kitchen/bar station' })
  @ApiBody({ type: UpdateKitchenStationDto })
  updateStation(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateKitchenStationDto,
  ) {
    return this.restaurantService.updateStation(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Delete('stations/:id')
  @RequirePermissions('restaurant.stations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete or deactivate a kitchen/bar station' })
  deleteStation(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.restaurantService.deleteStation(
      request.user.organizationId,
      request.user.sub,
      id,
    );
  }

  @Post('stations/:id/ping')
  @RequirePermissions('restaurant.stations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Probe TCP socket connection to station network printer without printing' })
  pingStation(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.restaurantService.pingStation(
      request.user.organizationId,
      id,
    );
  }

  @Post('stations/:id/test-print')
  @RequirePermissions('restaurant.stations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Send a test print slip to station network thermal printer' })
  testPrintStation(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.restaurantService.testPrintStation(
      request.user.organizationId,
      id,
    );
  }

  // =========================================================================
  // 4. KITCHEN DISPLAY SYSTEM (KDS), MENU "86" & FOOD WASTE (M12-018, M12-019)
  // =========================================================================

  @Get('kds/tickets')
  @ApiOperation({ summary: 'List active or completed KDS kitchen tickets with timer & station filter' })
  listKdsTickets(
    @Req() request: AuthenticatedRequest,
    @Query() query: KdsTicketQueryDto,
  ) {
    return this.restaurantService.listKdsTickets(request.user.organizationId, {
      ...query,
      outletId: query.outletId || request.user.activeOutletId || undefined,
    });
  }

  @Put('kds/items/:id/status')
  @ApiOperation({ summary: 'Update KDS item status (NEW -> COOKING -> DONE -> CHECKED) and trigger BoM KiT deduction' })
  @ApiBody({ type: UpdateKdsItemStatusDto })
  updateKdsItemStatus(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateKdsItemStatusDto,
  ) {
    return this.restaurantService.updateKdsItemStatus(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Put('kds/tickets/:id/bump')
  @ApiOperation({ summary: 'Bump all items in a KDS ticket to COOKING, DONE, or CHECKED' })
  @ApiBody({ type: BumpKdsTicketDto })
  bumpKdsTicket(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: BumpKdsTicketDto,
  ) {
    return this.restaurantService.bumpKdsTicket(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Post('kds/items/:id/void')
  @ApiOperation({ summary: 'Void a KDS item with mandatory reason and No-Auto-Restock FoodWasteLog recording' })
  @ApiBody({ type: VoidKdsItemDto })
  voidKdsItem(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: VoidKdsItemDto,
  ) {
    return this.restaurantService.voidKdsItem(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Get('kds/menu-availability')
  @RequirePermissions('restaurant.kds.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List menu items with Sold Out ("86") availability status for an outlet' })
  listMenuAvailability(
    @Req() request: AuthenticatedRequest,
    @Query('outletId') queryOutletId?: string,
    @Query('search') search?: string,
  ) {
    const outletId = queryOutletId || request.user.activeOutletId;
    if (!outletId) {
      throw new BadRequestException('Pilih Cabang / Outlet terlebih dahulu');
    }
    return this.restaurantService.listMenuAvailability(
      request.user.organizationId,
      outletId,
      search,
    );
  }

  @Put('kds/menu-availability/:productId')
  @RequirePermissions('restaurant.kds.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Quick toggle Menu Sold Out ("86 / Habis Hari Ini") for an outlet' })
  @ApiBody({ type: ToggleMenuSoldOutDto })
  toggleMenuSoldOut(
    @Req() request: AuthenticatedRequest,
    @Param('productId') productId: string,
    @Body() dto: ToggleMenuSoldOutDto,
  ) {
    const outletId = dto.outletId || request.user.activeOutletId;
    if (!outletId) {
      throw new BadRequestException('Pilih Cabang / Outlet terlebih dahulu');
    }
    return this.restaurantService.toggleMenuSoldOut(
      request.user.organizationId,
      request.user.sub,
      productId,
      { ...dto, outletId },
    );
  }

  @Get('food-waste')
  @RequirePermissions('restaurant.waste.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List Food Waste Logs (voided cooked items & non-restocked returns)' })
  listFoodWasteLogs(
    @Req() request: AuthenticatedRequest,
    @Query() query: FoodWasteLogQueryDto,
  ) {
    // ANM-24: daftar food waste mengikuti outlet tercentang di Header (dibatasi akses outlet user)
    const outletIds = this.outletAccess.resolveEffectiveOutletIds(request.user, query.outletId);
    return this.restaurantService.listFoodWasteLogs(request.user.organizationId, {
      ...query,
      outletId: undefined,
      outletIds,
    });
  }

  // =========================================================================
  // 5. RESTAURANT TABLE RESERVATIONS
  // =========================================================================

  @Get('reservations')
  @RequirePermissions('restaurant.reservations.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List restaurant table reservations' })
  listReservations(
    @Req() request: AuthenticatedRequest,
    @Query() query: RestaurantReservationQueryDto,
  ) {
    // ANM-24: daftar reservasi mengikuti outlet tercentang di Header (dibatasi akses outlet user)
    const outletIds = this.outletAccess.resolveEffectiveOutletIds(request.user, query.outletId);
    return this.restaurantService.listReservations(request.user.organizationId, {
      ...query,
      outletId: undefined,
      outletIds,
    });
  }

  @Post('reservations')
  @RequirePermissions('restaurant.reservations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a restaurant table reservation' })
  @ApiBody({ type: CreateRestaurantReservationDto })
  createReservation(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateRestaurantReservationDto,
  ) {
    const outletId = dto.outletId || request.user.activeOutletId;
    if (!outletId) {
      throw new BadRequestException('Pilih Cabang / Outlet terlebih dahulu');
    }
    return this.restaurantService.createReservation(
      request.user.organizationId,
      request.user.sub,
      { ...dto, outletId },
    );
  }

  @Get('reservations/:id')
  @RequirePermissions('restaurant.reservations.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get reservation details by ID' })
  getReservationById(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.restaurantService.getReservationById(request.user.organizationId, id);
  }

  @Put('reservations/:id')
  @RequirePermissions('restaurant.reservations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update reservation details' })
  @ApiBody({ type: UpdateRestaurantReservationDto })
  updateReservation(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateRestaurantReservationDto,
  ) {
    return this.restaurantService.updateReservation(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Put('reservations/:id/status')
  @RequirePermissions('restaurant.reservations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update reservation status (CONFIRMED, SEATED, CANCELLED, NO_SHOW)' })
  @ApiBody({ type: UpdateReservationStatusDto })
  updateReservationStatus(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateReservationStatusDto,
  ) {
    return this.restaurantService.updateReservationStatus(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }

  @Post('reservations/:id/check-in')
  @RequirePermissions('restaurant.reservations.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Check-in reservation guests, seat to table and set table OCCUPIED' })
  @ApiBody({ type: CheckInReservationDto })
  checkInReservation(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CheckInReservationDto,
  ) {
    return this.restaurantService.checkInReservation(
      request.user.organizationId,
      request.user.sub,
      id,
      dto,
    );
  }
}



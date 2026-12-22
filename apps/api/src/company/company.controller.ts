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
import { CompanyService } from './company.service';
import { ContactsService } from '../contacts/contacts.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import {
  CreateOutletDto,
  CreateRegisterDto,
  CreateWarehouseDto,
  GenerateNumberDto,
  PosAuthPolicyDto,
  TestSmtpDto,
  UpdateApprovalSettingsDto,
  UpdateCompanyDto,
  UpdateOutletDto,
  UpdateRegisterDto,
  UpdateSequenceDto,
  UpdateWarehouseDto,
  UpsertSmtpConfigDto,
} from './company.dto';
import {
  CreatePaymentMethodDto,
  CreatePaymentTermDto,
  CreateSalesChannelDto,
  CreateTaxDto,
  UpdatePaymentMethodDto,
  UpdatePaymentTermDto,
  UpdateSalesChannelDto,
  UpdateTaxDto,
} from '../contacts/contacts.dto';

@ApiTags('Company')
@ApiBearerAuth('bearer')
@Controller('company')
@UseGuards(JwtAuthGuard)
export class CompanyController {
  constructor(
    @Inject(CompanyService) private readonly companyService: CompanyService,
    @Inject(ContactsService) private readonly contactsService: ContactsService,
  ) {}

  @Get('supervisors')
  @ApiOperation({ summary: 'List users with supervisor / admin authorization roles for PIN approval' })
  listSupervisors(@Req() request: AuthenticatedRequest, @Query('roles') roles?: string) {
    const roleList = roles ? roles.split(',').map((r) => r.trim()) : undefined;
    return this.companyService.listSupervisors(request.user.sub, roleList);
  }

  @Get('profile')
  @RequirePermissions('company.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get organization company profile' })
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.companyService.getCompanyProfile(request.user.sub);
  }

  @Put('profile')
  @RequirePermissions('company.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update organization company profile (name, currency, timezone, address, phone)' })
  @ApiBody({ type: UpdateCompanyDto })
  updateProfile(
    @Req() request: AuthenticatedRequest,
    @Body() dto: UpdateCompanyDto,
  ) {
    return this.companyService.updateCompanyProfile(request.user.sub, dto);
  }

  @Get('outlets')
  @ApiOperation({ summary: 'List organization outlets' })
  listOutlets(@Req() request: AuthenticatedRequest) {
    return this.companyService.listOutlets(request.user.sub);
  }

  @Post('outlets')
  @RequirePermissions('outlet.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new outlet' })
  @ApiBody({ type: CreateOutletDto })
  createOutlet(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateOutletDto,
  ) {
    return this.companyService.createOutlet(request.user.sub, dto);
  }

  @Put('outlets/:id')
  @RequirePermissions('outlet.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update existing outlet' })
  @ApiBody({ type: UpdateOutletDto })
  updateOutlet(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateOutletDto,
  ) {
    return this.companyService.updateOutlet(request.user.sub, id, dto);
  }

  @Delete('outlets/:id')
  @RequirePermissions('outlet.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete outlet' })
  deleteOutlet(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.companyService.deleteOutlet(request.user.sub, id);
  }

  @Get('warehouses')
  @ApiOperation({ summary: 'List organization warehouses' })
  listWarehouses(
    @Req() request: AuthenticatedRequest,
    @Query('outletId') outletId?: string,
  ) {
    return this.companyService.listWarehouses(request.user.sub, {
      outletId,
      effectiveOutletIds: request.user.effectiveOutletIds,
    });
  }

  @Post('warehouses')
  @RequirePermissions('warehouse.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new warehouse' })
  @ApiBody({ type: CreateWarehouseDto })
  createWarehouse(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateWarehouseDto,
  ) {
    return this.companyService.createWarehouse(request.user.sub, dto);
  }

  @Put('warehouses/:id')
  @RequirePermissions('warehouse.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update existing warehouse' })
  @ApiBody({ type: UpdateWarehouseDto })
  updateWarehouse(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateWarehouseDto,
  ) {
    return this.companyService.updateWarehouse(request.user.sub, id, dto);
  }

  @Delete('warehouses/:id')
  @RequirePermissions('warehouse.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete warehouse' })
  deleteWarehouse(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.companyService.deleteWarehouse(request.user.sub, id);
  }

  @Get('registers')
  @ApiOperation({ summary: 'List POS registers by outlet' })
  listRegisters(
    @Req() request: AuthenticatedRequest,
    @Query('outletId') outletId?: string,
  ) {
    return this.companyService.listRegisters(
      request.user.sub,
      outletId,
      request.user.effectiveOutletIds,
    );
  }

  @Post('registers')
  @RequirePermissions('register.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new POS register' })
  @ApiBody({ type: CreateRegisterDto })
  createRegister(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateRegisterDto,
  ) {
    return this.companyService.createRegister(request.user.sub, dto);
  }

  @Put('registers/:id')
  @RequirePermissions('register.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update existing POS register' })
  @ApiBody({ type: UpdateRegisterDto })
  updateRegister(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateRegisterDto,
  ) {
    return this.companyService.updateRegister(request.user.sub, id, dto);
  }

  @Delete('registers/:id')
  @RequirePermissions('register.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete POS register' })
  deleteRegister(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.companyService.deleteRegister(request.user.sub, id);
  }

  @Get('numbering-sequences')
  @RequirePermissions('numbering.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List document sequence generators (INVOICE, PO, GRN, etc.)' })
  listSequences(@Req() request: AuthenticatedRequest) {
    return this.companyService.listDocumentSequences(request.user.sub);
  }

  @Put('numbering-sequences/:id')
  @RequirePermissions('numbering.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update document sequence format, prefix, suffix, and reset cycle' })
  @ApiBody({ type: UpdateSequenceDto })
  updateSequence(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateSequenceDto,
  ) {
    return this.companyService.updateDocumentSequence(request.user.sub, id, dto);
  }

  @Post('numbering-sequences/next')
  @RequirePermissions('numbering.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Generate next document sequence number for a document type' })
  @ApiBody({ type: GenerateNumberDto })
  generateNextNumber(
    @Req() request: AuthenticatedRequest,
    @Body() dto: GenerateNumberDto,
  ) {
    return this.companyService.generateNextNumber(request.user.sub, dto);
  }

  @Post('numbering-sequences/init-defaults')
  @RequirePermissions('numbering.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Initialize missing default document sequences for active outlets' })
  initDefaultSequences(
    @Req() request: AuthenticatedRequest,
    @Query('outletId') outletId?: string,
  ) {
    return this.companyService.initDefaultSequences(request.user.sub, outletId);
  }

  // =========================================================================
  // TAXES (Company Aliases)
  // =========================================================================

  @Get('taxes')
  @RequirePermissions('tax.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List tax rates with optional scope filter (SALES, PURCHASE, BOTH)' })
  listTaxes(
    @Req() req: AuthenticatedRequest,
    @Query('scope') scope?: 'SALES' | 'PURCHASE' | 'BOTH',
  ) {
    return this.contactsService.listTaxes(req.user.organizationId, scope);
  }

  @Get('taxes/:id')
  @RequirePermissions('tax.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get tax details by ID' })
  getTax(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.getTax(req.user.organizationId, id);
  }

  @Post('taxes')
  @RequirePermissions('tax.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new tax rate' })
  @ApiBody({ type: CreateTaxDto })
  createTax(@Req() req: AuthenticatedRequest, @Body() dto: CreateTaxDto) {
    return this.contactsService.createTax(req.user.organizationId, req.user.sub, dto);
  }

  @Put('taxes/:id')
  @RequirePermissions('tax.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update tax rate' })
  @ApiBody({ type: UpdateTaxDto })
  updateTax(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateTaxDto,
  ) {
    return this.contactsService.updateTax(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('taxes/:id')
  @RequirePermissions('tax.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete tax rate' })
  deleteTax(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.deleteTax(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // PAYMENT TERMS (Company Aliases)
  // =========================================================================

  @Get('payment-terms')
  @RequirePermissions('payment-term.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List payment terms' })
  listPaymentTerms(@Req() req: AuthenticatedRequest) {
    return this.contactsService.listPaymentTerms(req.user.organizationId);
  }

  @Get('payment-terms/:id')
  @RequirePermissions('payment-term.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get payment term by ID' })
  getPaymentTerm(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.getPaymentTerm(req.user.organizationId, id);
  }

  @Post('payment-terms')
  @RequirePermissions('payment-term.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new payment term' })
  @ApiBody({ type: CreatePaymentTermDto })
  createPaymentTerm(@Req() req: AuthenticatedRequest, @Body() dto: CreatePaymentTermDto) {
    return this.contactsService.createPaymentTerm(req.user.organizationId, req.user.sub, dto);
  }

  @Put('payment-terms/:id')
  @RequirePermissions('payment-term.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update payment term' })
  @ApiBody({ type: UpdatePaymentTermDto })
  updatePaymentTerm(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdatePaymentTermDto,
  ) {
    return this.contactsService.updatePaymentTerm(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('payment-terms/:id')
  @RequirePermissions('payment-term.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete payment term' })
  deletePaymentTerm(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.deletePaymentTerm(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // PAYMENT METHODS (Company Aliases)
  // =========================================================================

  @Get('payment-methods')
  @ApiOperation({ summary: 'List payment methods' })
  listPaymentMethods(@Req() req: AuthenticatedRequest) {
    return this.contactsService.listPaymentMethods(req.user.organizationId);
  }

  @Get('payment-methods/:id')
  @RequirePermissions('payment-method.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get payment method by ID' })
  getPaymentMethod(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.getPaymentMethod(req.user.organizationId, id);
  }

  @Post('payment-methods')
  @RequirePermissions('payment-method.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create payment method' })
  @ApiBody({ type: CreatePaymentMethodDto })
  createPaymentMethod(@Req() req: AuthenticatedRequest, @Body() dto: CreatePaymentMethodDto) {
    return this.contactsService.createPaymentMethod(req.user.organizationId, req.user.sub, dto);
  }

  @Put('payment-methods/:id')
  @RequirePermissions('payment-method.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update payment method' })
  @ApiBody({ type: UpdatePaymentMethodDto })
  updatePaymentMethod(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdatePaymentMethodDto,
  ) {
    return this.contactsService.updatePaymentMethod(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('payment-methods/:id')
  @RequirePermissions('payment-method.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete payment method' })
  deletePaymentMethod(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.deletePaymentMethod(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // SALES CHANNELS & ORDER TYPES (Company Aliases)
  // =========================================================================

  @Get('sales-channels')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List sales channels' })
  listSalesChannels(@Req() req: AuthenticatedRequest) {
    return this.contactsService.listSalesChannels(req.user.organizationId);
  }

  @Get('order-types')
  @ApiOperation({ summary: 'List order types (alias for sales channels)' })
  listOrderTypes(@Req() req: AuthenticatedRequest) {
    return this.contactsService.listSalesChannels(req.user.organizationId);
  }

  @Get('sales-channels/:id')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get sales channel by ID' })
  getSalesChannel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.getSalesChannel(req.user.organizationId, id);
  }

  @Get('order-types/:id')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get order type by ID' })
  getOrderType(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.getSalesChannel(req.user.organizationId, id);
  }

  @Post('sales-channels')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create sales channel' })
  @ApiBody({ type: CreateSalesChannelDto })
  createSalesChannel(@Req() req: AuthenticatedRequest, @Body() dto: CreateSalesChannelDto) {
    return this.contactsService.createSalesChannel(req.user.organizationId, req.user.sub, dto);
  }

  @Post('order-types')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create order type' })
  @ApiBody({ type: CreateSalesChannelDto })
  createOrderType(@Req() req: AuthenticatedRequest, @Body() dto: CreateSalesChannelDto) {
    return this.contactsService.createSalesChannel(req.user.organizationId, req.user.sub, dto);
  }

  @Put('sales-channels/:id')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update sales channel' })
  @ApiBody({ type: UpdateSalesChannelDto })
  updateSalesChannel(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateSalesChannelDto,
  ) {
    return this.contactsService.updateSalesChannel(req.user.organizationId, req.user.sub, id, dto);
  }

  @Put('order-types/:id')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update order type' })
  @ApiBody({ type: UpdateSalesChannelDto })
  updateOrderType(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateSalesChannelDto,
  ) {
    return this.contactsService.updateSalesChannel(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('sales-channels/:id')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete sales channel' })
  deleteSalesChannel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.deleteSalesChannel(req.user.organizationId, req.user.sub, id);
  }

  @Delete('order-types/:id')
  @RequirePermissions('sales-channel.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete order type' })
  deleteOrderType(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contactsService.deleteSalesChannel(req.user.organizationId, req.user.sub, id);
  }

  @Get('approval-settings')
  @RequirePermissions('company.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get granular authorization and tier approval policy per outlet' })
  getApprovalSettings(
    @Req() req: AuthenticatedRequest,
    @Query('outletId') outletId?: string,
  ) {
    return this.companyService.getApprovalSettings(req.user.sub, outletId);
  }

  @Put('approval-settings')
  @RequirePermissions('company.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update granular authorization and tier approval policy per outlet' })
  updateApprovalSettings(
    @Req() req: AuthenticatedRequest,
    @Body() body: UpdateApprovalSettingsDto,
  ) {
    return this.companyService.updateApprovalSettings(req.user.sub, body);
  }

  @Get('pos-authorization')
  @RequirePermissions('company.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get POS Terminal role-based authorization policy' })
  getPosAuthorization(@Req() req: AuthenticatedRequest, @Query('outletId') outletId?: string) {
    return this.companyService.getPosAuthSettings(req.user.sub, outletId);
  }

  @Put('pos-authorization')
  @RequirePermissions('company.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update POS Terminal role-based authorization policy' })
  updatePosAuthorization(@Req() req: AuthenticatedRequest, @Body() policy: PosAuthPolicyDto) {
    return this.companyService.updatePosAuthSettings(req.user.sub, policy);
  }

  // -------------------------------------------------------------------------
  // SMTP CONFIGURATION & 2FA / OTP POLICY
  // -------------------------------------------------------------------------

  @Get('smtp-config')
  @RequirePermissions('company.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get organization email SMTP settings and 2FA policy' })
  getSmtpConfig(@Req() req: AuthenticatedRequest) {
    return this.companyService.getSmtpSettings(req.user.sub);
  }

  @Put('smtp-config')
  @RequirePermissions('company.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update organization email SMTP settings and 2FA policy' })
  @ApiBody({ type: UpsertSmtpConfigDto })
  updateSmtpConfig(@Req() req: AuthenticatedRequest, @Body() dto: UpsertSmtpConfigDto) {
    return this.companyService.upsertSmtpSettings(req.user.sub, dto);
  }

  @Post('smtp-config/test')
  @RequirePermissions('company.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Send a test email using organization SMTP settings' })
  @ApiBody({ type: TestSmtpDto })
  testSmtpConfig(@Req() req: AuthenticatedRequest, @Body() dto: TestSmtpDto) {
    return this.companyService.testSmtpSettings(req.user.sub, dto);
  }
}

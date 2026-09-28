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
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContactsService } from './contacts.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import { SensitiveDataInterceptor } from '../common/security/sensitive-data.interceptor';
import {
  AdjustLoyaltyDto,
  CreateCustomerDto,
  CreateMemberLevelDto,
  CreatePaymentMethodDto,
  CreatePaymentTermDto,
  CreateSalesChannelDto,
  CreateSupplierDto,
  CreateTaxDto,
  CustomerQueryDto,
  SupplierQueryDto,
  UpdateCustomerDto,
  UpdateMemberLevelDto,
  UpdatePaymentMethodDto,
  UpdatePaymentTermDto,
  UpdateSalesChannelDto,
  UpdateSupplierDto,
  UpdateTaxDto,
} from './contacts.dto';

@ApiTags('Contacts')
@ApiBearerAuth('bearer')
@Controller('contacts')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@UseInterceptors(SensitiveDataInterceptor)
export class ContactsController {
  constructor(@Inject(ContactsService) private readonly contacts: ContactsService) {}

  // =========================================================================
  // MEMBER LEVELS
  // =========================================================================

  @Get('member-levels')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'List customer member levels' })
  listMemberLevels(@Req() req: AuthenticatedRequest) {
    return this.contacts.listMemberLevels(req.user.organizationId);
  }

  @Get('member-levels/:id')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Get member level details by ID' })
  getMemberLevel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.getMemberLevel(req.user.organizationId, id);
  }

  @Post('member-levels')
  @RequirePermissions('member-level.manage')
  @ApiOperation({ summary: 'Create a new member level' })
  @ApiBody({ type: CreateMemberLevelDto })
  createMemberLevel(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateMemberLevelDto,
  ) {
    return this.contacts.createMemberLevel(req.user.organizationId, req.user.sub, dto);
  }

  @Put('member-levels/:id')
  @RequirePermissions('member-level.manage')
  @ApiOperation({ summary: 'Update member level' })
  @ApiBody({ type: UpdateMemberLevelDto })
  updateMemberLevel(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateMemberLevelDto,
  ) {
    return this.contacts.updateMemberLevel(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('member-levels/:id')
  @RequirePermissions('member-level.manage')
  @ApiOperation({ summary: 'Delete member level' })
  deleteMemberLevel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.deleteMemberLevel(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // CUSTOMERS
  // =========================================================================

  @Get('customers')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'List customers with search, status, member level filters (Sensitive fields masked for unauthorized users)' })
  listCustomers(@Req() req: AuthenticatedRequest, @Query() query: CustomerQueryDto) {
    return this.contacts.listCustomers(req.user.organizationId, query);
  }

  @Get('customers/:id')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Get customer details by ID (Sensitive fields masked for unauthorized users)' })
  getCustomer(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.getCustomer(req.user.organizationId, id);
  }

  @Post('customers')
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Create a new customer master record' })
  @ApiBody({ type: CreateCustomerDto })
  createCustomer(@Req() req: AuthenticatedRequest, @Body() dto: CreateCustomerDto) {
    return this.contacts.createCustomer(req.user.organizationId, req.user.sub, dto);
  }

  @Put('customers/:id')
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Update existing customer' })
  @ApiBody({ type: UpdateCustomerDto })
  updateCustomer(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.contacts.updateCustomer(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('customers/:id')
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Delete customer' })
  deleteCustomer(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.deleteCustomer(req.user.organizationId, req.user.sub, id);
  }

  @Post('customers/:id/archive')
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Archive customer' })
  archiveCustomer(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.archiveCustomer(req.user.organizationId, req.user.sub, id);
  }

  @Post('customers/:id/unarchive')
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Unarchive customer' })
  unarchiveCustomer(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.unarchiveCustomer(req.user.organizationId, req.user.sub, id);
  }

  @Post('customers/:id/loyalty')
  @RequirePermissions('customer.manage')
  @ApiOperation({ summary: 'Adjust customer loyalty points (add/deduct)' })
  @ApiBody({ type: AdjustLoyaltyDto })
  adjustLoyaltyPoints(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: AdjustLoyaltyDto,
  ) {
    return this.contacts.adjustLoyaltyPoints(req.user.organizationId, req.user.sub, id, dto);
  }

  @Post('customers/:id/check-credit')
  @RequirePermissions('customer.view')
  @ApiOperation({ summary: 'Check customer credit limit and TOP purchase eligibility' })
  checkCredit(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() body: { amount?: number; supervisorPin?: string },
  ) {
    return this.contacts.checkCreditEligibility(
      req.user.organizationId,
      id,
      body.amount ?? 0,
      { supervisorPin: body.supervisorPin },
    );
  }

  // =========================================================================
  // PAYMENT TERMS
  // =========================================================================

  @Get('payment-terms')
  @RequirePermissions('payment-term.manage')
  @ApiOperation({ summary: 'List payment terms (e.g. NET30, Cash)' })
  listPaymentTerms(@Req() req: AuthenticatedRequest) {
    return this.contacts.listPaymentTerms(req.user.organizationId);
  }

  @Get('payment-terms/:id')
  @RequirePermissions('payment-term.manage')
  @ApiOperation({ summary: 'Get payment term details by ID' })
  getPaymentTerm(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.getPaymentTerm(req.user.organizationId, id);
  }

  @Post('payment-terms')
  @RequirePermissions('payment-term.manage')
  @ApiOperation({ summary: 'Create a new payment term' })
  @ApiBody({ type: CreatePaymentTermDto })
  createPaymentTerm(@Req() req: AuthenticatedRequest, @Body() dto: CreatePaymentTermDto) {
    return this.contacts.createPaymentTerm(req.user.organizationId, req.user.sub, dto);
  }

  @Put('payment-terms/:id')
  @RequirePermissions('payment-term.manage')
  @ApiOperation({ summary: 'Update payment term' })
  @ApiBody({ type: UpdatePaymentTermDto })
  updatePaymentTerm(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdatePaymentTermDto,
  ) {
    return this.contacts.updatePaymentTerm(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('payment-terms/:id')
  @RequirePermissions('payment-term.manage')
  @ApiOperation({ summary: 'Delete payment term' })
  deletePaymentTerm(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.deletePaymentTerm(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // SUPPLIERS
  // =========================================================================

  @Get('suppliers')
  @RequirePermissions('supplier.view')
  @ApiOperation({ summary: 'List suppliers with search and status filter (Sensitive fields masked for unauthorized users)' })
  listSuppliers(@Req() req: AuthenticatedRequest, @Query() query: SupplierQueryDto) {
    return this.contacts.listSuppliers(req.user.organizationId, query);
  }

  @Get('suppliers/:id')
  @RequirePermissions('supplier.view')
  @ApiOperation({ summary: 'Get supplier details by ID (Sensitive fields masked for unauthorized users)' })
  getSupplier(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.getSupplier(req.user.organizationId, id);
  }

  @Post('suppliers')
  @RequirePermissions('supplier.manage')
  @ApiOperation({ summary: 'Create a new supplier master record' })
  @ApiBody({ type: CreateSupplierDto })
  createSupplier(@Req() req: AuthenticatedRequest, @Body() dto: CreateSupplierDto) {
    return this.contacts.createSupplier(req.user.organizationId, req.user.sub, dto);
  }

  @Put('suppliers/:id')
  @RequirePermissions('supplier.manage')
  @ApiOperation({ summary: 'Update existing supplier' })
  @ApiBody({ type: UpdateSupplierDto })
  updateSupplier(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.contacts.updateSupplier(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('suppliers/:id')
  @RequirePermissions('supplier.manage')
  @ApiOperation({ summary: 'Delete supplier' })
  deleteSupplier(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.deleteSupplier(req.user.organizationId, req.user.sub, id);
  }

  @Post('suppliers/:id/archive')
  @RequirePermissions('supplier.manage')
  @ApiOperation({ summary: 'Archive supplier' })
  archiveSupplier(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.archiveSupplier(req.user.organizationId, req.user.sub, id);
  }

  @Post('suppliers/:id/unarchive')
  @RequirePermissions('supplier.manage')
  @ApiOperation({ summary: 'Unarchive supplier' })
  unarchiveSupplier(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.unarchiveSupplier(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // PAYMENT METHODS
  // =========================================================================

  @Get('payment-methods')
  @RequirePermissions('payment-method.manage')
  @ApiOperation({ summary: 'List payment methods (Cash, Card, Transfer, E-Wallet)' })
  listPaymentMethods(@Req() req: AuthenticatedRequest) {
    return this.contacts.listPaymentMethods(req.user.organizationId);
  }

  @Get('payment-methods/:id')
  @RequirePermissions('payment-method.manage')
  @ApiOperation({ summary: 'Get payment method details by ID' })
  getPaymentMethod(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.getPaymentMethod(req.user.organizationId, id);
  }

  @Post('payment-methods')
  @RequirePermissions('payment-method.manage')
  @ApiOperation({ summary: 'Create a new payment method' })
  @ApiBody({ type: CreatePaymentMethodDto })
  createPaymentMethod(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreatePaymentMethodDto,
  ) {
    return this.contacts.createPaymentMethod(req.user.organizationId, req.user.sub, dto);
  }

  @Put('payment-methods/:id')
  @RequirePermissions('payment-method.manage')
  @ApiOperation({ summary: 'Update payment method' })
  @ApiBody({ type: UpdatePaymentMethodDto })
  updatePaymentMethod(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdatePaymentMethodDto,
  ) {
    return this.contacts.updatePaymentMethod(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('payment-methods/:id')
  @RequirePermissions('payment-method.manage')
  @ApiOperation({ summary: 'Delete payment method' })
  deletePaymentMethod(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.deletePaymentMethod(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // TAXES
  // =========================================================================

  @Get('taxes')
  @RequirePermissions('tax.manage')
  @ApiOperation({ summary: 'List tax rates with optional scope filter (SALES, PURCHASE, BOTH)' })
  listTaxes(
    @Req() req: AuthenticatedRequest,
    @Query('scope') scope?: 'SALES' | 'PURCHASE' | 'BOTH',
  ) {
    return this.contacts.listTaxes(req.user.organizationId, scope);
  }

  @Get('taxes/:id')
  @RequirePermissions('tax.manage')
  @ApiOperation({ summary: 'Get tax details by ID' })
  getTax(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.getTax(req.user.organizationId, id);
  }

  @Post('taxes')
  @RequirePermissions('tax.manage')
  @ApiOperation({ summary: 'Create a new tax rate' })
  @ApiBody({ type: CreateTaxDto })
  createTax(@Req() req: AuthenticatedRequest, @Body() dto: CreateTaxDto) {
    return this.contacts.createTax(req.user.organizationId, req.user.sub, dto);
  }

  @Put('taxes/:id')
  @RequirePermissions('tax.manage')
  @ApiOperation({ summary: 'Update tax rate' })
  @ApiBody({ type: UpdateTaxDto })
  updateTax(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateTaxDto,
  ) {
    return this.contacts.updateTax(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('taxes/:id')
  @RequirePermissions('tax.manage')
  @ApiOperation({ summary: 'Delete tax rate' })
  deleteTax(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.deleteTax(req.user.organizationId, req.user.sub, id);
  }

  // =========================================================================
  // SALES CHANNELS / ORDER TYPES
  // =========================================================================

  @Get('sales-channels')
  @RequirePermissions('sales-channel.manage')
  @ApiOperation({ summary: 'List sales channels & order types (Store, Shopee, Tokopedia, TikTok Shop, Lazada)' })
  listSalesChannels(@Req() req: AuthenticatedRequest) {
    return this.contacts.listSalesChannels(req.user.organizationId);
  }

  @Get('sales-channels/:id')
  @RequirePermissions('sales-channel.manage')
  @ApiOperation({ summary: 'Get sales channel details by ID' })
  getSalesChannel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.getSalesChannel(req.user.organizationId, id);
  }

  @Post('sales-channels')
  @RequirePermissions('sales-channel.manage')
  @ApiOperation({ summary: 'Create a new sales channel or order type' })
  @ApiBody({ type: CreateSalesChannelDto })
  createSalesChannel(@Req() req: AuthenticatedRequest, @Body() dto: CreateSalesChannelDto) {
    return this.contacts.createSalesChannel(req.user.organizationId, req.user.sub, dto);
  }

  @Put('sales-channels/:id')
  @RequirePermissions('sales-channel.manage')
  @ApiOperation({ summary: 'Update sales channel name, markup percent/amount, or linked tax' })
  @ApiBody({ type: UpdateSalesChannelDto })
  updateSalesChannel(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateSalesChannelDto,
  ) {
    return this.contacts.updateSalesChannel(req.user.organizationId, req.user.sub, id, dto);
  }

  @Delete('sales-channels/:id')
  @RequirePermissions('sales-channel.manage')
  @ApiOperation({ summary: 'Delete sales channel' })
  deleteSalesChannel(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.contacts.deleteSalesChannel(req.user.organizationId, req.user.sub, id);
  }
}

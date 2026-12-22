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
import { CatalogService } from './catalog.service';
import { PricingService } from './pricing.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import {
  AdjustValuationCostDto,
  ApplyRoundingDto,
  CalculateLineItemDto,
  CopyProductOutletFieldDto,
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductAttributeDto,
  CreateProductAttributeValueDto,
  CreateProductDto,
  CreateUomConversionDto,
  CreateUomStandardConversionDto,
  UpdateUomStandardConversionDto,
  CreateUomDto,
  ImportProductsDto,
  ProductQueryDto,
  ProductVariantQueryDto,
  UpdateBrandDto,
  UpdateCategoryDto,
  UpdateProductAttributeDto,
  UpdateProductAttributeValueDto,
  UpdateProductDto,
  UpdateProductVariantDto,
  UpdateUomDto,
  UpsertProductOutletPriceDto,
  UpsertProductWarehouseDto,
  UpsertVariantOutletPriceDto,
  AdjustVariantValuationCostDto,
} from './catalog.dto';

@ApiTags('Catalog')
@ApiBearerAuth('bearer')
@Controller('catalog')
@UseGuards(JwtAuthGuard)
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalogService: CatalogService,
    @Inject(PricingService) private readonly pricingService: PricingService,
  ) {}

  // ----------------------------------------------------
  // CATEGORIES
  // ----------------------------------------------------

  @Get('categories')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List product categories hierarchy' })
  listCategories(@Req() request: AuthenticatedRequest) {
    return this.catalogService.listCategories(request.user.sub);
  }

  @Post('categories')
  @RequirePermissions('category.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new product category' })
  @ApiBody({ type: CreateCategoryDto })
  createCategory(@Req() request: AuthenticatedRequest, @Body() dto: CreateCategoryDto) {
    return this.catalogService.createCategory(request.user.sub, dto);
  }

  @Put('categories/:id')
  @RequirePermissions('category.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update product category' })
  @ApiBody({ type: UpdateCategoryDto })
  updateCategory(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.catalogService.updateCategory(request.user.sub, id, dto);
  }

  @Delete('categories/:id')
  @RequirePermissions('category.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete product category' })
  deleteCategory(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.deleteCategory(request.user.sub, id);
  }

  // ----------------------------------------------------
  // BRANDS
  // ----------------------------------------------------

  @Get('brands')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List product brands' })
  listBrands(@Req() request: AuthenticatedRequest) {
    return this.catalogService.listBrands(request.user.sub);
  }

  @Post('brands')
  @RequirePermissions('brand.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new brand' })
  @ApiBody({ type: CreateBrandDto })
  createBrand(@Req() request: AuthenticatedRequest, @Body() dto: CreateBrandDto) {
    return this.catalogService.createBrand(request.user.sub, dto);
  }

  @Put('brands/:id')
  @RequirePermissions('brand.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update brand' })
  @ApiBody({ type: UpdateBrandDto })
  updateBrand(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateBrandDto,
  ) {
    return this.catalogService.updateBrand(request.user.sub, id, dto);
  }

  @Delete('brands/:id')
  @RequirePermissions('brand.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete brand' })
  deleteBrand(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.deleteBrand(request.user.sub, id);
  }

  // ----------------------------------------------------
  // UOMS
  // ----------------------------------------------------

  @Get('uoms')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List Units of Measurement (UOMs)' })
  listUoms(@Req() request: AuthenticatedRequest) {
    return this.catalogService.listUoms(request.user.sub);
  }

  @Post('uoms')
  @RequirePermissions('uom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new UOM' })
  @ApiBody({ type: CreateUomDto })
  createUom(@Req() request: AuthenticatedRequest, @Body() dto: CreateUomDto) {
    return this.catalogService.createUom(request.user.sub, dto);
  }

  @Put('uoms/:id')
  @RequirePermissions('uom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update UOM' })
  @ApiBody({ type: UpdateUomDto })
  updateUom(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateUomDto,
  ) {
    return this.catalogService.updateUom(request.user.sub, id, dto);
  }

  @Delete('uoms/:id')
  @RequirePermissions('uom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete UOM' })
  deleteUom(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.deleteUom(request.user.sub, id);
  }

  // ----------------------------------------------------
  // UOM STANDARD CONVERSIONS (faktor acuan untuk form konversi produk)
  // ----------------------------------------------------

  @Get('uom-standard-conversions')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List standard UOM conversion factors (e.g. 1 KG = 1000 GRAM)' })
  listUomStandardConversions(@Req() request: AuthenticatedRequest) {
    return this.catalogService.listUomStandardConversions(request.user.sub);
  }

  @Post('uom-standard-conversions/seed-defaults')
  @RequirePermissions('uom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Add common standard factors for existing UOM codes (KG-GRAM, LITER-ML, LUSIN-PCS, ...)' })
  seedDefaultUomStandardConversions(@Req() request: AuthenticatedRequest) {
    return this.catalogService.seedDefaultUomStandardConversions(request.user.sub);
  }

  @Post('uom-standard-conversions')
  @RequirePermissions('uom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a standard UOM conversion factor' })
  @ApiBody({ type: CreateUomStandardConversionDto })
  createUomStandardConversion(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateUomStandardConversionDto,
  ) {
    return this.catalogService.createUomStandardConversion(request.user.sub, dto);
  }

  @Put('uom-standard-conversions/:id')
  @RequirePermissions('uom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update a standard UOM conversion factor' })
  @ApiBody({ type: UpdateUomStandardConversionDto })
  updateUomStandardConversion(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateUomStandardConversionDto,
  ) {
    return this.catalogService.updateUomStandardConversion(request.user.sub, id, dto);
  }

  @Delete('uom-standard-conversions/:id')
  @RequirePermissions('uom.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete a standard UOM conversion factor' })
  deleteUomStandardConversion(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.deleteUomStandardConversion(request.user.sub, id);
  }

  // ----------------------------------------------------
  // PRODUCTS
  // ----------------------------------------------------

  @Get('products')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List products with search, category, brand filters, and pagination' })
  listProducts(@Req() request: AuthenticatedRequest, @Query() query: ProductQueryDto) {
    return this.catalogService.listProducts(request.user.sub, {
      ...query,
      warehouseId: query.warehouseId || request.user.activeWarehouseId || undefined,
      outletId: query.outletId || request.user.activeOutletId || undefined,
      effectiveOutletIds: request.user.effectiveOutletIds,
    } as any);
  }

  @Get('products/by-barcode/:barcode')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Lookup product by barcode scan' })
  getProductByBarcode(
    @Req() request: AuthenticatedRequest,
    @Param('barcode') barcode: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('outletId') outletId?: string,
  ) {
    return this.catalogService.getProductByBarcode(
      request.user.sub,
      barcode,
      warehouseId || request.user.activeWarehouseId,
      outletId || request.user.activeOutletId,
    );
  }

  @Get('products/:id')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get product details by ID' })
  getProductById(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.catalogService.getProductById(request.user.sub, id, warehouseId);
  }

  @Post('products')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new product master record' })
  @ApiBody({ type: CreateProductDto })
  createProduct(@Req() request: AuthenticatedRequest, @Body() dto: CreateProductDto) {
    return this.catalogService.createProduct(request.user.sub, dto);
  }

  @Put('products/:id')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update existing product master record' })
  @ApiBody({ type: UpdateProductDto })
  updateProduct(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
  ) {
    return this.catalogService.updateProduct(request.user.sub, id, dto);
  }

  @Post('products/:id/archive')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Archive product' })
  archiveProduct(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.archiveProduct(request.user.sub, id);
  }

  @Post('products/:id/unarchive')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Unarchive product' })
  unarchiveProduct(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.unarchiveProduct(request.user.sub, id);
  }

  @Delete('products/:id')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete product' })
  deleteProduct(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.deleteProduct(request.user.sub, id);
  }

  // ----------------------------------------------------
  // WAREHOUSE-SPECIFIC PRICES, COSTS, TAXES
  // ----------------------------------------------------

  @Get('products/:id/warehouses')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get product warehouse-specific price, cost, tax overrides' })
  getProductWarehouseSettings(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.getProductWarehouseSettings(request.user.sub, id);
  }

  @Put('products/:id/warehouses/:warehouseId')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Upsert warehouse-specific price, cost, tax, and rack location for a product' })
  @ApiBody({ type: UpsertProductWarehouseDto })
  upsertProductWarehouse(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('warehouseId') warehouseId: string,
    @Body() dto: UpsertProductWarehouseDto,
  ) {
    return this.catalogService.upsertProductWarehouse(request.user.sub, id, warehouseId, dto);
  }

  // ----------------------------------------------------
  // OUTLET-SPECIFIC PRICES, COSTS, TAXES & ACTIVE STATUS
  // ----------------------------------------------------

  @Get('products/:id/outlet-prices')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get product outlet-specific prices, costs, taxes, and active status' })
  getProductOutletPrices(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.getProductOutletPrices(request.user.sub, id);
  }

  @Put('products/:id/outlet-prices/:outletId')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Upsert outlet-specific prices, costs, taxes, and active status' })
  @ApiBody({ type: UpsertProductOutletPriceDto })
  upsertProductOutletPrice(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('outletId') outletId: string,
    @Body() dto: UpsertProductOutletPriceDto,
  ) {
    return this.catalogService.upsertProductOutletPrice(request.user.sub, id, outletId, dto);
  }

  @Post('products/:id/outlet-prices/copy-field')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Copy a specific field (price, cost, tax, min, max, active) from one outlet to all other outlets' })
  @ApiBody({ type: CopyProductOutletFieldDto })
  copyOutletFieldToAll(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CopyProductOutletFieldDto,
  ) {
    return this.catalogService.copyOutletFieldToAll(request.user.sub, id, dto);
  }

  @Post('products/:id/outlet-prices/:outletId/adjust-valuation')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Adjust product unit valuation cost for an outlet and record stock movement' })
  @ApiBody({ type: AdjustValuationCostDto })
  adjustProductValuation(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('outletId') outletId: string,
    @Body() dto: AdjustValuationCostDto,
  ) {
    return this.catalogService.adjustProductValuation(request.user.sub, id, outletId, dto);
  }

  // ----------------------------------------------------
  // UOM CONVERSIONS
  // ----------------------------------------------------

  @Post('products/:id/uom-conversions')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Add UOM conversion ratio for a product (e.g. 1 BOX = 24 PCS)' })
  @ApiBody({ type: CreateUomConversionDto })
  addUomConversion(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CreateUomConversionDto,
  ) {
    return this.catalogService.addUomConversion(request.user.sub, id, dto);
  }

  @Delete('uom-conversions/:id')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Remove UOM conversion ratio' })
  removeUomConversion(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.removeUomConversion(request.user.sub, id);
  }

  // ----------------------------------------------------
  // PRICING & TAX CALCULATION ENGINE
  // ----------------------------------------------------

  @Post('pricing/calculate-line')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Calculate line item selling price, sales channel markup, and tax' })
  @ApiBody({ type: CalculateLineItemDto })
  calculateLineItem(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CalculateLineItemDto,
  ) {
    return this.pricingService.calculateLineItem(request.user.organizationId, dto);
  }

  @Post('pricing/rounding')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Apply payment rounding (NEAREST, UP, DOWN) to an invoice total' })
  @ApiBody({ type: ApplyRoundingDto })
  applyRounding(@Body() dto: ApplyRoundingDto) {
    return this.pricingService.applyRounding(dto);
  }

  // ----------------------------------------------------
  // IMPORT & EXPORT
  // ----------------------------------------------------

  @Get('products-export')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Export all products as JSON for CSV/Excel download' })
  exportProducts(@Req() request: AuthenticatedRequest) {
    return this.catalogService.exportProducts(request.user.sub);
  }

  @Post('products-import')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Batch import products with strict row-by-row validation' })
  @ApiBody({ type: ImportProductsDto })
  importProducts(@Req() request: AuthenticatedRequest, @Body() dto: ImportProductsDto) {
    return this.catalogService.importProducts(request.user.sub, dto.items);
  }

  // ----------------------------------------------------
  // PRODUCT ATTRIBUTES & VALUES
  // ----------------------------------------------------

  @Get('attributes')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List all product attributes with values' })
  listAttributes(@Req() request: AuthenticatedRequest) {
    return this.catalogService.listAttributes(request.user.sub);
  }

  @Get('attributes/:id')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get attribute details by ID' })
  getAttributeById(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.getAttributeById(request.user.sub, id);
  }

  @Post('attributes')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create new product attribute' })
  createAttribute(@Req() request: AuthenticatedRequest, @Body() dto: CreateProductAttributeDto) {
    return this.catalogService.createAttribute(request.user.sub, dto);
  }

  @Put('attributes/:id')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update product attribute' })
  updateAttribute(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateProductAttributeDto,
  ) {
    return this.catalogService.updateAttribute(request.user.sub, id, dto);
  }

  @Delete('attributes/:id')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete product attribute' })
  deleteAttribute(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.deleteAttribute(request.user.sub, id);
  }

  @Post('attributes/:id/values')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Add a new value to product attribute' })
  addAttributeValue(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CreateProductAttributeValueDto,
  ) {
    return this.catalogService.addAttributeValue(request.user.sub, id, dto);
  }

  @Put('attributes/:id/values/:valId')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update an attribute value' })
  updateAttributeValue(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('valId') valId: string,
    @Body() dto: UpdateProductAttributeValueDto,
  ) {
    return this.catalogService.updateAttributeValue(request.user.sub, id, valId, dto);
  }

  @Delete('attributes/:id/values/:valId')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete an attribute value' })
  deleteAttributeValue(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('valId') valId: string,
  ) {
    return this.catalogService.deleteAttributeValue(request.user.sub, id, valId);
  }

  // ----------------------------------------------------
  // PRODUCT VARIANTS
  // ----------------------------------------------------

  @Get('variants')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List and filter product variants matrix' })
  listVariants(@Req() request: AuthenticatedRequest, @Query() query: ProductVariantQueryDto) {
    return this.catalogService.listVariants(request.user.sub, query);
  }

  @Get('variants/:id')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get single product variant details' })
  getVariantById(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.getVariantById(request.user.sub, id);
  }

  @Put('variants/:id')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update product variant (barcode, photo, cost, active)' })
  updateVariant(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateProductVariantDto,
  ) {
    return this.catalogService.updateVariant(request.user.sub, id, dto);
  }

  @Get('variants/:id/outlets')
  @RequirePermissions('product.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get outlet-specific prices and valuation HPP for a product variant' })
  getVariantOutletPrices(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.catalogService.getVariantOutletPrices(request.user.sub, id);
  }

  @Put('variants/:id/outlets/:outletId')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Upsert outlet-specific price and valuation HPP for a product variant' })
  upsertVariantOutletPrice(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('outletId') outletId: string,
    @Body() dto: UpsertVariantOutletPriceDto,
  ) {
    return this.catalogService.upsertVariantOutletPrice(request.user.sub, id, outletId, dto);
  }

  @Post('variants/:id/outlets/:outletId/valuation')
  @RequirePermissions('product.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Adjust valuation HPP for a product variant with stock movement recording' })
  adjustVariantValuation(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('outletId') outletId: string,
    @Body() dto: AdjustVariantValuationCostDto,
  ) {
    return this.catalogService.adjustVariantValuation(request.user.sub, id, outletId, dto);
  }
}


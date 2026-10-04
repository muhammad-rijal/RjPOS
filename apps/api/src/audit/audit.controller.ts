import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuditService } from './audit.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';

@ApiTags('Audit Logs')
@ApiBearerAuth('bearer')
@Controller('audit-logs')
@UseGuards(JwtAuthGuard)
export class AuditController {
  constructor(
    @Inject(AuditService) private readonly auditService: AuditService,
  ) {}

  @Get()
  @RequirePermissions('audit.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Query system audit logs with filters and pagination' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'action', required: false, type: String })
  @ApiQuery({ name: 'entityType', required: false, type: String })
  @ApiQuery({ name: 'actorUserId', required: false, type: String })
  @ApiQuery({ name: 'startDate', required: false, type: String })
  @ApiQuery({ name: 'endDate', required: false, type: String })
  list(
    @Req() req: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('action') action?: string,
    @Query('entityType') entityType?: string,
    @Query('actorUserId') actorUserId?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
  ) {
    return this.auditService.findAll(req.user.organizationId, {
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
      search,
      action,
      entityType,
      actorUserId,
      startDate,
      endDate,
    });
  }

  @Get('filters')
  @RequirePermissions('audit.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get available filter options for audit logs' })
  getFilterOptions(@Req() req: AuthenticatedRequest) {
    return this.auditService.getFilterOptions(req.user.organizationId);
  }

  @Get('retention-stats')
  @RequirePermissions('audit.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get audit logs retention statistics and age breakdown' })
  getRetentionStats(@Req() req: AuthenticatedRequest) {
    return this.auditService.getRetentionStats(req.user.organizationId);
  }

  @Post('purge')
  @RequirePermissions('audit.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Purge audit logs older than specified retention days' })
  purgeLogs(
    @Req() req: AuthenticatedRequest,
    @Body() body: { retentionDays: number },
  ) {
    return this.auditService.purgeOldLogs(req.user.organizationId, Number(body.retentionDays) || 90, req.user.sub);
  }
}


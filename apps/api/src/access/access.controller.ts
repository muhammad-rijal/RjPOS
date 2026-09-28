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
import { AccessService } from './access.service';
import { JwtAuthGuard, type AuthenticatedRequest } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermissions } from '../auth/require-permissions.decorator';
import {
  AuditQueryDto,
  CreateRoleDto,
  CreateUserDto,
  PurgeAuditDto,
  UpdateRoleDto,
  UpdateUserDto,
} from './access.dto';

@ApiTags('Access')
@ApiBearerAuth('bearer')
@Controller('access')
@UseGuards(JwtAuthGuard)
export class AccessController {
  constructor(@Inject(AccessService) private readonly accessService: AccessService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get current user roles, permissions, and outlet access scopes' })
  getMyAccess(@Req() request: AuthenticatedRequest) {
    return this.accessService.getMyAccess(request.user.sub);
  }

  @Get('audit')
  @RequirePermissions('audit.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Get system audit logs with pagination and filters' })
  getAuditLogs(
    @Req() request: AuthenticatedRequest,
    @Query() query: AuditQueryDto,
  ) {
    return this.accessService.getAuditLogs(request.user.sub, query);
  }

  @Post('audit/purge')
  @RequirePermissions('audit.purge')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Purge old audit logs based on retention policy days' })
  @ApiBody({ type: PurgeAuditDto })
  purgeAuditLogs(
    @Req() request: AuthenticatedRequest,
    @Body() dto: PurgeAuditDto,
  ) {
    return this.accessService.purgeAuditLogs(request.user.sub, dto);
  }

  @Get('permissions')
  @RequirePermissions('role.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List all system permissions' })
  listPermissions(@Req() request: AuthenticatedRequest) {
    return this.accessService.listPermissions(request.user.sub);
  }

  @Get('users')
  @RequirePermissions('user.view')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List organization users' })
  listUsers(@Req() request: AuthenticatedRequest) {
    return this.accessService.listUsers(request.user.sub);
  }

  @Post('users')
  @RequirePermissions('user.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new user with roles and outlet assignments' })
  @ApiBody({ type: CreateUserDto })
  createUser(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateUserDto,
  ) {
    return this.accessService.createUser(request.user.sub, dto);
  }

  @Put('users/:id')
  @RequirePermissions('user.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update existing user profile, status, or role assignments' })
  @ApiBody({ type: UpdateUserDto })
  updateUser(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.accessService.updateUser(request.user.sub, id, dto);
  }

  @Delete('users/:id')
  @RequirePermissions('user.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete or deactivate user' })
  deleteUser(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.accessService.deleteUser(request.user.sub, id);
  }

  @Get('roles')
  @RequirePermissions('role.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'List organization roles' })
  listRoles(@Req() request: AuthenticatedRequest) {
    return this.accessService.listRoles(request.user.sub);
  }

  @Post('roles')
  @RequirePermissions('role.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Create a new role with assigned permissions' })
  @ApiBody({ type: CreateRoleDto })
  createRole(
    @Req() request: AuthenticatedRequest,
    @Body() dto: CreateRoleDto,
  ) {
    return this.accessService.createRole(request.user.sub, dto);
  }

  @Put('roles/:id')
  @RequirePermissions('role.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Update existing role name or permissions' })
  @ApiBody({ type: UpdateRoleDto })
  updateRole(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.accessService.updateRole(request.user.sub, id, dto);
  }

  @Delete('roles/:id')
  @RequirePermissions('role.manage')
  @UseGuards(PermissionsGuard)
  @ApiOperation({ summary: 'Delete role' })
  deleteRole(
    @Req() request: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.accessService.deleteRole(request.user.sub, id);
  }
}

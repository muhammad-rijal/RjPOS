import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { AuditService } from '../../audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  sanitizeCustomerData,
  sanitizeSupplierData,
} from './data-classification';

@Injectable()
export class SensitiveDataInterceptor implements NestInterceptor {
  constructor(
    @Inject(AuditService) private readonly auditService: AuditService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const req = context.switchToHttp().getRequest();
    const user = req.user;
    const path = req.url ?? '';

    let permissions = new Set<string>();
    if (user?.sub) {
      const userRoles = await this.prisma.userRole.findMany({
        where: { userId: user.sub },
        include: { role: { include: { permissions: { include: { permission: true } } } } },
      });
      permissions = new Set(
        userRoles.flatMap((ur) => ur.role.permissions.map((p) => p.permission.code)),
      );
    }

    const isCustomerRoute = path.includes('/contacts/customers');
    const isSupplierRoute = path.includes('/contacts/suppliers');

    const hasCustomerSensitivePermission = permissions.has('customer.view_sensitive');
    const hasSupplierSensitivePermission = permissions.has('supplier.view_sensitive');

    return next.handle().pipe(
      map((data) => {
        if (!data) return data;

        // Process Customer Data
        if (isCustomerRoute) {
          if (hasCustomerSensitivePermission && user?.organizationId) {
            // Log audit access event for viewing unmasked sensitive customer data
            void this.auditService.record({
              organizationId: user.organizationId,
              actorUserId: user.sub,
              action: 'SENSITIVE_DATA_ACCESSED',
              entityType: 'Customer',
              metadata: { path, unmaskedAccess: true },
            });
          }

          if (Array.isArray(data)) {
            return data.map((item) => sanitizeCustomerData(item, hasCustomerSensitivePermission));
          }
          if (data.data && Array.isArray(data.data)) {
            return {
              ...data,
              data: data.data.map((item: any) => sanitizeCustomerData(item, hasCustomerSensitivePermission)),
            };
          }
          return sanitizeCustomerData(data, hasCustomerSensitivePermission);
        }

        // Process Supplier Data
        if (isSupplierRoute) {
          if (hasSupplierSensitivePermission && user?.organizationId) {
            // Log audit access event for viewing unmasked sensitive supplier data
            void this.auditService.record({
              organizationId: user.organizationId,
              actorUserId: user.sub,
              action: 'SENSITIVE_DATA_ACCESSED',
              entityType: 'Supplier',
              metadata: { path, unmaskedAccess: true },
            });
          }

          if (Array.isArray(data)) {
            return data.map((item) => sanitizeSupplierData(item, hasSupplierSensitivePermission));
          }
          if (data.data && Array.isArray(data.data)) {
            return {
              ...data,
              data: data.data.map((item: any) => sanitizeSupplierData(item, hasSupplierSensitivePermission)),
            };
          }
          return sanitizeSupplierData(data, hasSupplierSensitivePermission);
        }

        return data;
      }),
    );
  }
}

export enum DataClassification {
  PUBLIC = 'PUBLIC',
  INTERNAL = 'INTERNAL',
  CONFIDENTIAL = 'CONFIDENTIAL',
  RESTRICTED = 'RESTRICTED',
}

export function maskPhone(phone?: string | null): string | null {
  if (!phone) return null;
  const str = phone.trim();
  if (str.length <= 6) return '****';
  const first = str.slice(0, 4);
  const last = str.slice(-3);
  return `${first}****${last}`;
}

export function maskEmail(email?: string | null): string | null {
  if (!email) return null;
  const parts = email.trim().split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return '****@****';
  const name = parts[0];
  const domain = parts[1];
  if (name.length <= 2) return `${name.slice(0, 1)}***@${domain}`;
  return `${name.slice(0, 2)}***@${domain}`;
}

export function maskTaxId(taxId?: string | null): string | null {
  if (!taxId) return null;
  const str = taxId.trim();
  if (str.length <= 6) return '****';
  return `${str.slice(0, 6)}.***.***`;
}

export function sanitizeCustomerData<T extends Record<string, any>>(
  customer: T,
  hasSensitivePermission: boolean,
): T {
  if (hasSensitivePermission) return customer;

  return {
    ...customer,
    phone: customer.phone ? maskPhone(customer.phone) : customer.phone,
    email: customer.email ? maskEmail(customer.email) : customer.email,
    creditLimit: 0,
  };
}

export function sanitizeSupplierData<T extends Record<string, any>>(
  supplier: T,
  hasSensitivePermission: boolean,
): T {
  if (hasSensitivePermission) return supplier;

  return {
    ...supplier,
    phone: supplier.phone ? maskPhone(supplier.phone) : supplier.phone,
    email: supplier.email ? maskEmail(supplier.email) : supplier.email,
    taxId: supplier.taxId ? maskTaxId(supplier.taxId) : supplier.taxId,
  };
}

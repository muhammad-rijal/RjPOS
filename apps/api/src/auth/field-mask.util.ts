/**
 * Masks sensitive fields in an object or array of objects if user does not possess required permission.
 */
export function maskSensitiveFields<T extends Record<string, any>>(
  data: T | T[],
  sensitiveFields: (keyof T)[],
  userPermissions: string[],
  requiredPermission: string,
  maskValue: any = null
): T | T[] {
  const hasAccess = userPermissions.includes(requiredPermission);

  const applyMask = (item: T): T => {
    if (hasAccess) return item;
    const maskedItem = { ...item };
    for (const field of sensitiveFields) {
      if (field in maskedItem) {
        maskedItem[field] = maskValue;
      }
    }
    return maskedItem;
  };

  if (Array.isArray(data)) {
    return data.map(applyMask);
  }
  return applyMask(data);
}

'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api';
import { safeLocalStorage } from './safe-storage';

export interface UserRole {
  id: string;
  code: string;
  name: string;
}

export type OutletType = 'RETAIL' | 'RESTAURANT';
export type RestaurantPaymentTiming = 'PAY_LATER' | 'PAY_FIRST';
export type ServiceChargeScope = 'DINE_IN_ONLY' | 'DINE_IN_AND_TAKEAWAY';
export type TaxCalculationBase = 'AFTER_SERVICE_CHARGE' | 'BEFORE_SERVICE_CHARGE';

export interface UserOutlet {
  id: string;
  code: string;
  name: string;
  timezone?: string;
  logoUrl?: string;
  address?: string;
  phone?: string;
  email?: string;
  socialMedia?: string;
  promoMediaUrl?: string;
  promoMediaType?: string;
  promoBannerText?: string;
  enableCustomerRating?: boolean;
  customerRatingTimeoutSeconds?: number;
  outletType?: OutletType;
  restaurantPaymentTiming?: RestaurantPaymentTiming;
  enableServiceCharge?: boolean;
  serviceChargeRate?: number;
  serviceChargeScope?: ServiceChargeScope;
  taxCalculationBase?: TaxCalculationBase;
}

export interface UserWarehouse {
  id: string;
  code: string;
  name: string;
  outletId: string;
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  organizationId: string;
  defaultOutletId?: string | null;
  roles: UserRole[];
  permissions: string[];
  outlets?: UserOutlet[];
}

export interface LoginOtpResult {
  requireOtp: true;
  tempToken: string;
  maskedEmail: string;
  expiresInSeconds: number;
}

export interface AuthContextType {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  activeOutlet: UserOutlet | null;
  activeWarehouse: UserWarehouse | null;
  outlets: UserOutlet[];
  warehouses: UserWarehouse[];
  login: (email: string, password: string) => Promise<LoginOtpResult | { requireOtp: false }>;
  verifyLoginOtp: (params: {
    tempToken: string;
    otpCode: string;
    rememberDevice?: boolean;
    deviceName?: string;
  }) => Promise<void>;
  resendLoginOtp: (tempToken: string) => Promise<{ success: boolean; message: string }>;
  logout: () => Promise<void>;
  selectedOutletIds: string[];
  setSelectedOutletIds: (ids: string[]) => void;
  toggleSelectedOutlet: (outletId: string) => void;
  setActiveOutlet: (outlet: UserOutlet) => void;
  setActiveWarehouse: (warehouse: UserWarehouse) => void;
  hasPermission: (permissionCode: string) => boolean;
  getBrandLogo: (customLogoUrl?: string | null) => string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const DEFAULT_BRAND_LOGO = '/logo-rjpos.png';

// Sanitize objects to prevent heavy data (e.g. large base64 images) from exceeding the 5MB localStorage quota
function sanitizeOutletForStorage(outlet: UserOutlet | null): UserOutlet | null {
  if (!outlet) return null;
  return {
    id: outlet.id,
    code: outlet.code,
    name: outlet.name,
    timezone: outlet.timezone,
    outletType: outlet.outletType || 'RETAIL',
    restaurantPaymentTiming: outlet.restaurantPaymentTiming || 'PAY_LATER',
    enableServiceCharge: outlet.enableServiceCharge ?? false,
    serviceChargeRate: outlet.serviceChargeRate ?? 0,
    serviceChargeScope: outlet.serviceChargeScope || 'DINE_IN_ONLY',
    taxCalculationBase: outlet.taxCalculationBase || 'AFTER_SERVICE_CHARGE',
    logoUrl: outlet.logoUrl && outlet.logoUrl.startsWith('data:') && outlet.logoUrl.length > 2048
      ? undefined
      : outlet.logoUrl,
  };
}

function sanitizeWarehouseForStorage(wh: UserWarehouse | null): UserWarehouse | null {
  if (!wh) return null;
  return {
    id: wh.id,
    code: wh.code,
    name: wh.name,
    outletId: wh.outletId,
  };
}

function sanitizeUserForStorage(u: AuthUser | null): AuthUser | null {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    organizationId: u.organizationId,
    defaultOutletId: u.defaultOutletId,
    roles: u.roles,
    permissions: u.permissions,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [outlets, setOutlets] = useState<UserOutlet[]>([]);
  const [warehouses, setWarehouses] = useState<UserWarehouse[]>([]);
  const [activeOutlet, setActiveOutletState] = useState<UserOutlet | null>(null);
  const [activeWarehouse, setActiveWarehouseState] = useState<UserWarehouse | null>(null);
  const [selectedOutletIds, setSelectedOutletIdsState] = useState<string[]>([]);

  const router = useRouter();

  // Load initial session on mount
  useEffect(() => {
    const safetyTimer = setTimeout(() => {
      setIsLoading((prev) => {
        if (prev) {
          console.warn('Auth initialization reached safety timeout (3.5s). Releasing loading screen.');
          return false;
        }
        return false;
      });
    }, 3500);

    try {
      const storedToken = safeLocalStorage.getItem('rjpos_access_token');
      const storedUser = safeLocalStorage.getItem('rjpos_user');
      const storedOutlet = safeLocalStorage.getItem('rjpos_active_outlet');
      const storedWarehouse = safeLocalStorage.getItem('rjpos_active_warehouse');
      const storedSelectedOutlets = safeLocalStorage.getItem('rjpos_selected_outlet_ids');

      if (storedToken && storedUser) {
        setToken(storedToken);
        const parsedUser = JSON.parse(storedUser);
        setUser(parsedUser);

        if (storedOutlet) {
          try {
            setActiveOutletState(JSON.parse(storedOutlet));
          } catch {}
        }
        if (storedWarehouse) {
          try {
            setActiveWarehouseState(JSON.parse(storedWarehouse));
          } catch {}
        }
        if (storedSelectedOutlets) {
          try {
            setSelectedOutletIdsState(JSON.parse(storedSelectedOutlets));
          } catch {}
        }

        // Fetch user's outlets & warehouses
        fetchUserResources();
      } else {
        setIsLoading(false);
      }
    } catch (e) {
      console.error('Failed to load local auth state', e);
      setIsLoading(false);
    }

    return () => clearTimeout(safetyTimer);
  }, []);

  const fetchUserResources = async () => {
    try {
      let resolvedDefaultOutletId = user?.defaultOutletId;
      // Sync access & roles
      try {
        const accessData = await api.get<{
          roles: string[];
          permissions: string[];
          outlets: UserOutlet[];
          defaultOutletId?: string | null;
        }>('/access/me');

        if (accessData && user) {
          resolvedDefaultOutletId = accessData.defaultOutletId || user.defaultOutletId;
          const updatedUser: AuthUser = {
            ...user,
            defaultOutletId: resolvedDefaultOutletId,
            roles: (accessData.roles || []).map((r) => ({ id: r, code: r, name: r })),
            permissions: accessData.permissions || [],
          };
          setUser(updatedUser);
          safeLocalStorage.setItem('rjpos_user', JSON.stringify(sanitizeUserForStorage(updatedUser)));
        }
      } catch (accessErr) {
        console.warn('Could not sync user access info:', accessErr);
      }

      // Fetch outlets
      const outletsData = await api.get<UserOutlet[]>('/company/outlets');
      if (Array.isArray(outletsData)) {
        setOutlets(outletsData);
        setActiveOutletState((prev) => {
          const matchedPrev = prev ? outletsData.find((o) => o.id === prev.id) : null;
          if (!matchedPrev && outletsData.length > 0) {
            const userDefault = resolvedDefaultOutletId
              ? outletsData.find((o) => o.id === resolvedDefaultOutletId)
              : null;
            const defaultOutlet = userDefault || outletsData[0] || null;
            safeLocalStorage.setItem('rjpos_active_outlet', JSON.stringify(sanitizeOutletForStorage(defaultOutlet)));
            return defaultOutlet;
          }
          if (matchedPrev) {
            safeLocalStorage.setItem('rjpos_active_outlet', JSON.stringify(sanitizeOutletForStorage(matchedPrev)));
            return matchedPrev;
          }
          return prev;
        });

        // Initialize selectedOutletIds if empty or invalid
        setSelectedOutletIdsState((prev) => {
          const validSelected = (prev || []).filter((id) => outletsData.some((o) => o.id === id));
          if (validSelected.length > 0) return validSelected;
          const initialIds = outletsData.map((o) => o.id);
          safeLocalStorage.setItem('rjpos_selected_outlet_ids', JSON.stringify(initialIds));
          return initialIds;
        });
      }

      // Fetch warehouses (and merge with warehouses embedded in outletsData so all allowed outlets' warehouses are always present)
      const warehousesData = await api.get<UserWarehouse[]>('/company/warehouses').catch(() => []);
      const outletEmbeddedWarehouses: UserWarehouse[] = Array.isArray(outletsData)
        ? outletsData.flatMap((o: any) =>
            Array.isArray(o.warehouses)
              ? o.warehouses.map((w: any) => ({
                  id: w.id,
                  code: w.code,
                  name: w.name,
                  outletId: w.outletId || o.id,
                }))
              : [],
          )
        : [];
      const whMap = new Map<string, UserWarehouse>();
      outletEmbeddedWarehouses.forEach((w) => whMap.set(w.id, w));
      if (Array.isArray(warehousesData)) {
        warehousesData.forEach((w) => whMap.set(w.id, w));
      }
      const mergedWarehouses = Array.from(whMap.values());
      if (mergedWarehouses.length > 0) {
        setWarehouses(mergedWarehouses);
        setActiveWarehouseState((prev) => {
          const isValid = prev && mergedWarehouses.some((w) => w.id === prev.id);
          if (!isValid && mergedWarehouses.length > 0) {
            const defaultWh = mergedWarehouses[0] || null;
            safeLocalStorage.setItem('rjpos_active_warehouse', JSON.stringify(sanitizeWarehouseForStorage(defaultWh)));
            return defaultWh;
          }
          return prev;
        });
      }
    } catch (err) {
      console.warn('Could not pre-fetch outlets/warehouses on init:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (email: string, password: string): Promise<LoginOtpResult | { requireOtp: false }> => {
    try {
      const deviceToken = safeLocalStorage.getItem('rjpos_device_token') || undefined;
      const response = await api.post<any>('/auth/login', { email, password, deviceToken });

      // If 2FA OTP challenge is triggered
      if (response && response.requireOtp === true) {
        return {
          requireOtp: true,
          tempToken: response.tempToken,
          maskedEmail: response.maskedEmail,
          expiresInSeconds: response.expiresInSeconds,
        };
      }

      const { accessToken, user: rawUser, deviceToken: newDeviceToken } = response;

      if (newDeviceToken) {
        safeLocalStorage.setItem('rjpos_device_token', newDeviceToken);
      }

      // Normalise roles & permissions
      const authUser: AuthUser = {
        id: rawUser.id,
        email: rawUser.email,
        displayName: rawUser.displayName,
        organizationId: rawUser.organizationId,
        defaultOutletId: rawUser.defaultOutletId || null,
        roles: Array.isArray(rawUser.roles)
          ? rawUser.roles.map((r: any) =>
              typeof r === 'string' ? { id: r, code: r, name: r } : r,
            )
          : [],
        permissions: Array.isArray(rawUser.permissions) ? rawUser.permissions : [],
      };

      safeLocalStorage.setItem('rjpos_access_token', accessToken);
      safeLocalStorage.setItem('rjpos_user', JSON.stringify(sanitizeUserForStorage(authUser)));

      setToken(accessToken);
      setUser(authUser);

      // Fetch assigned outlets/warehouses
      await fetchUserResources();

      router.push('/');
      return { requireOtp: false };
    } catch (error) {
      throw error;
    }
  };

  const verifyLoginOtp = async (params: {
    tempToken: string;
    otpCode: string;
    rememberDevice?: boolean;
    deviceName?: string;
  }) => {
    try {
      const response = await api.post<any>('/auth/login/verify-otp', params);
      const { accessToken, user: rawUser, deviceToken } = response;

      if (deviceToken) {
        safeLocalStorage.setItem('rjpos_device_token', deviceToken);
      }

      const authUser: AuthUser = {
        id: rawUser.id,
        email: rawUser.email,
        displayName: rawUser.displayName,
        organizationId: rawUser.organizationId,
        defaultOutletId: rawUser.defaultOutletId || null,
        roles: Array.isArray(rawUser.roles)
          ? rawUser.roles.map((r: any) =>
              typeof r === 'string' ? { id: r, code: r, name: r } : r,
            )
          : [],
        permissions: Array.isArray(rawUser.permissions) ? rawUser.permissions : [],
      };

      safeLocalStorage.setItem('rjpos_access_token', accessToken);
      safeLocalStorage.setItem('rjpos_user', JSON.stringify(sanitizeUserForStorage(authUser)));

      setToken(accessToken);
      setUser(authUser);

      await fetchUserResources();
      router.push('/');
    } catch (error) {
      throw error;
    }
  };

  const resendLoginOtp = async (tempToken: string) => {
    return api.post<{ success: boolean; message: string }>('/auth/login/resend-otp', { tempToken });
  };

  const logout = async () => {
    try {
      if (token) {
        await api.post('/auth/logout', {}).catch(() => {});
      }
    } finally {
      safeLocalStorage.removeItem('rjpos_access_token');
      safeLocalStorage.removeItem('rjpos_user');
      safeLocalStorage.removeItem('rjpos_active_outlet');
      safeLocalStorage.removeItem('rjpos_active_warehouse');
      safeLocalStorage.removeItem('rjpos_selected_outlet_ids');
      setToken(null);
      setUser(null);
      setActiveOutletState(null);
      setActiveWarehouseState(null);
      setSelectedOutletIdsState([]);
      router.push('/login');
    }
  };

  const setSelectedOutletIds = (ids: string[]) => {
    setSelectedOutletIdsState(ids);
    safeLocalStorage.setItem('rjpos_selected_outlet_ids', JSON.stringify(ids));

    // If active outlet is not among selected, choose first selected
    if (activeOutlet && ids.length > 0 && !ids.includes(activeOutlet.id)) {
      const newActive = outlets.find((o) => o.id === ids[0]);
      if (newActive) {
        setActiveOutletState(newActive);
        safeLocalStorage.setItem('rjpos_active_outlet', JSON.stringify(sanitizeOutletForStorage(newActive)));
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('rjpos:outlet-changed', {
        detail: { activeOutlet, activeWarehouse, selectedOutletIds: ids }
      }));
    }
  };

  const toggleSelectedOutlet = (outletId: string) => {
    const isCurrentlySelected = selectedOutletIds.includes(outletId);
    let nextIds: string[];

    if (isCurrentlySelected) {
      if (selectedOutletIds.length <= 1) {
        // Keep at least 1 outlet selected
        return;
      }
      nextIds = selectedOutletIds.filter((id) => id !== outletId);
      // If we uncheck the active outlet, move active to first remaining
      if (activeOutlet?.id === outletId) {
        const nextActive = outlets.find((o) => o.id === nextIds[0]);
        if (nextActive) {
          setActiveOutletState(nextActive);
          safeLocalStorage.setItem('rjpos_active_outlet', JSON.stringify(sanitizeOutletForStorage(nextActive)));
        }
      }
    } else {
      nextIds = [...selectedOutletIds, outletId];
    }

    setSelectedOutletIdsState(nextIds);
    safeLocalStorage.setItem('rjpos_selected_outlet_ids', JSON.stringify(nextIds));

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('rjpos:outlet-changed', {
        detail: { activeOutlet, activeWarehouse, selectedOutletIds: nextIds }
      }));
    }
  };

  const setActiveOutlet = (outlet: UserOutlet) => {
    setActiveOutletState(outlet);
    safeLocalStorage.setItem('rjpos_active_outlet', JSON.stringify(sanitizeOutletForStorage(outlet)));

    // Ensure active outlet is also included in selectedOutletIds
    let updatedSelected = selectedOutletIds;
    if (!selectedOutletIds.includes(outlet.id)) {
      updatedSelected = [...selectedOutletIds, outlet.id];
      setSelectedOutletIdsState(updatedSelected);
      safeLocalStorage.setItem('rjpos_selected_outlet_ids', JSON.stringify(updatedSelected));
    }

    // Filter matching warehouse for this outlet if exists
    const matchingWh = warehouses.find((w) => w.outletId === outlet.id);
    if (matchingWh) {
      setActiveWarehouseState(matchingWh);
      safeLocalStorage.setItem('rjpos_active_warehouse', JSON.stringify(sanitizeWarehouseForStorage(matchingWh)));
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('rjpos:outlet-changed', {
        detail: { activeOutlet: outlet, activeWarehouse: matchingWh || activeWarehouse, selectedOutletIds: updatedSelected }
      }));
    }
  };

  const setActiveWarehouse = (warehouse: UserWarehouse) => {
    setActiveWarehouseState(warehouse);
    safeLocalStorage.setItem('rjpos_active_warehouse', JSON.stringify(sanitizeWarehouseForStorage(warehouse)));
  };

  const hasPermission = useCallback(
    (permissionCode: string): boolean => {
      if (!user) return false;

      // Check roles for administrative roles
      if (user.roles && Array.isArray(user.roles)) {
        const isManagerOrAdmin = user.roles.some((r: any) => {
          const code = typeof r === 'string' ? r : (r?.code || r?.name || '');
          return ['SUPER_ADMIN', 'ADMIN', 'OWNER', 'STORE_MANAGER', 'MANAGER'].includes(
            code.toUpperCase(),
          );
        });
        if (isManagerOrAdmin) return true;
      }

      // Check explicit permissions
      if (user.permissions && Array.isArray(user.permissions)) {
        if (user.permissions.includes('*')) return true;
        if (user.permissions.includes(permissionCode)) return true;
      }

      // Default fallback: if no granular roles/permissions are populated, allow access
      if ((!user.roles || user.roles.length === 0) && (!user.permissions || user.permissions.length === 0)) {
        return true;
      }

      return false;
    },
    [user],
  );

  /**
   * Resolves brand logo: warehouse logo if uploaded, otherwise fallback to RjPOS logo.
   */
  const getBrandLogo = useCallback(
    (customLogoUrl?: string | null): string => {
      if (customLogoUrl && customLogoUrl.trim() !== '') {
        return customLogoUrl;
      }
      if (activeOutlet?.logoUrl && activeOutlet.logoUrl.trim() !== '') {
        return activeOutlet.logoUrl;
      }
      return DEFAULT_BRAND_LOGO;
    },
    [activeOutlet],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        activeOutlet,
        activeWarehouse,
        outlets,
        warehouses,
        login,
        verifyLoginOtp,
        resendLoginOtp,
        logout,
        selectedOutletIds,
        setSelectedOutletIds,
        toggleSelectedOutlet,
        setActiveOutlet,
        setActiveWarehouse,
        hasPermission,
        getBrandLogo,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

'use client';

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ModalPortal } from '@/components/common/Modal';
import { ConfirmationModal } from '@/components/common/ConfirmationModal';
import { Pagination } from '@/components/common/Pagination';
import { useToast } from '@/lib/toast-context';

interface TaxItem {
  id: string;
  code: string;
  name: string;
  rate: number;
  type: string;
  scope?: 'SALES' | 'PURCHASE' | 'BOTH';
  isDefault: boolean;
}

interface PaymentMethodItem {
  id: string;
  code: string;
  name: string;
  type: string;
  isActive: boolean;
}

interface PaymentTermItem {
  id: string;
  code: string;
  name: string;
  dueDays?: number;
  days?: number;
  discountPercent?: number;
  discountDays?: number;
  isDefault?: boolean;
}

interface OrderTypeItem {
  id: string;
  code: string;
  name: string;
  basePriceMode?: 'BASE_ONLY' | 'BASE_PLUS_TAKEAWAY_FEE';
  markupPercent?: number;
  markupPercentage?: number;
  markupAmount: number;
}

export interface DocumentSequenceItem {
  id: string;
  organizationId: string;
  outletId?: string | null;
  docType: string;
  prefix: string;
  suffix?: string | null;
  currentSeq: number;
  seqLength: number;
  resetCycle: 'DAILY' | 'MONTHLY' | 'YEARLY' | 'NEVER';
  lastResetAt?: string;
  createdAt?: string;
  updatedAt?: string;
  outlet?: {
    id: string;
    code: string;
    name: string;
  } | null;
}

const DEFAULT_ROLES = [
  { code: 'ADMIN', name: 'Administrator' },
  { code: 'ADMIN_HEAD', name: 'Admin Head (Kantor Pusat)' },
  { code: 'ADMIN_OUTLET', name: 'Admin Outlet (Kepala Cabang)' },
  { code: 'SUPERVISOR', name: 'Supervisor Outlet' },
  { code: 'FINANCE', name: 'Finance' },
  { code: 'ACCOUNTING', name: 'Accounting' },
  { code: 'PROCUREMENT', name: 'Purchasing & Pengadaan' },
  { code: 'WAREHOUSE', name: 'Staff Gudang' },
  { code: 'CASHIER', name: 'Kasir' },
];

const DEFAULT_APPROVAL_SETTINGS = {
  useCustom: true,
  poApproval: {
    required: true,
    mode: 'ROLE',
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'PROCUREMENT'],
    thresholdAmount: 5000000,
  },
  poBillVoid: {
    required: true,
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'FINANCE', 'ACCOUNTING'],
  },
  purchaseReturn: {
    required: true,
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'SUPERVISOR', 'WAREHOUSE', 'PROCUREMENT'],
  },
  stockAdjustment: {
    required: true,
    mode: 'PIN_ROLE',
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
  },
  topTransaction: {
    required: true,
    mode: 'PIN_ROLE',
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'FINANCE'],
  },
  topInvoiceVoid: {
    required: true,
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'FINANCE', 'ACCOUNTING'],
  },
  salesReturn: {
    required: true,
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR', 'WAREHOUSE'],
  },
  creditNote: {
    required: true,
    allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
  },
  posAuth: {
    voidRefund: {
      required: true,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
    },
    openSession: {
      required: false,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
    },
    closeSession: {
      required: false,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
    },
    discrepancyOnly: {
      required: true,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
    },
    cashAdjust: {
      required: false,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
    },
  },
  stockRequisition: {
    requesterApproval: {
      required: true,
      mode: 'PIN_ROLE',
      requirePin: true,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
    },
    senderApproval: {
      required: true,
      mode: 'ROLE',
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'WAREHOUSE', 'SUPERVISOR'],
    },
  },
  interBranchReturn: {
    storeValidation: {
      required: true,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR'],
    },
    dcValidation: {
      required: true,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'WAREHOUSE', 'SUPERVISOR'],
    },
  },
  deliveryFailure: {
    reportFailure: {
      required: true,
      allowedRoleCodes: ['ADMIN', 'ADMIN_HEAD', 'WAREHOUSE', 'SUPERVISOR'],
    },
  },
};

function sanitizeApprovalSettings(raw: any, fallback = DEFAULT_APPROVAL_SETTINGS) {
  if (!raw) return fallback;
  return {
    useCustom: raw.useCustom !== undefined ? !!raw.useCustom : (raw.outletId && raw.outletId !== 'ALL' ? false : true),
    poApproval: {
      required: raw.poApproval?.required ?? raw.poApproval?.enabled ?? fallback.poApproval.required,
      mode: raw.poApproval?.mode ?? fallback.poApproval.mode,
      allowedRoleCodes: Array.isArray(raw.poApproval?.allowedRoleCodes) ? raw.poApproval.allowedRoleCodes : fallback.poApproval.allowedRoleCodes,
      thresholdAmount: Number(raw.poApproval?.thresholdAmount ?? raw.poApproval?.minAmount ?? fallback.poApproval.thresholdAmount),
    },
    poBillVoid: {
      required: raw.poBillVoid?.required ?? fallback.poBillVoid.required,
      allowedRoleCodes: Array.isArray(raw.poBillVoid?.allowedRoleCodes) ? raw.poBillVoid.allowedRoleCodes : fallback.poBillVoid.allowedRoleCodes,
    },
    purchaseReturn: {
      required: raw.purchaseReturn?.required ?? fallback.purchaseReturn.required,
      allowedRoleCodes: Array.isArray(raw.purchaseReturn?.allowedRoleCodes) ? raw.purchaseReturn.allowedRoleCodes : fallback.purchaseReturn.allowedRoleCodes,
    },
    stockAdjustment: {
      required: raw.stockAdjustment?.required ?? raw.stockAdjustment?.requirePin ?? fallback.stockAdjustment.required,
      mode: raw.stockAdjustment?.mode ?? fallback.stockAdjustment.mode,
      allowedRoleCodes: Array.isArray(raw.stockAdjustment?.allowedRoleCodes) ? raw.stockAdjustment.allowedRoleCodes : fallback.stockAdjustment.allowedRoleCodes,
    },
    topTransaction: {
      required: raw.topTransaction?.required ?? raw.topTransaction?.requirePin ?? fallback.topTransaction.required,
      mode: raw.topTransaction?.mode ?? fallback.topTransaction.mode,
      allowedRoleCodes: Array.isArray(raw.topTransaction?.allowedRoleCodes) ? raw.topTransaction.allowedRoleCodes : fallback.topTransaction.allowedRoleCodes,
    },
    topInvoiceVoid: {
      required: raw.topInvoiceVoid?.required ?? fallback.topInvoiceVoid.required,
      allowedRoleCodes: Array.isArray(raw.topInvoiceVoid?.allowedRoleCodes) ? raw.topInvoiceVoid.allowedRoleCodes : fallback.topInvoiceVoid.allowedRoleCodes,
    },
    salesReturn: {
      required: raw.salesReturn?.required ?? fallback.salesReturn.required,
      allowedRoleCodes: Array.isArray(raw.salesReturn?.allowedRoleCodes) ? raw.salesReturn.allowedRoleCodes : fallback.salesReturn.allowedRoleCodes,
    },
    creditNote: {
      required: raw.creditNote?.required ?? fallback.creditNote?.required ?? true,
      allowedRoleCodes: Array.isArray(raw.creditNote?.allowedRoleCodes) ? raw.creditNote.allowedRoleCodes : (fallback.creditNote?.allowedRoleCodes ?? ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR']),
    },
    posAuth: {
      voidRefund: {
        required: raw.posAuth?.voidRefund?.required ?? raw.posAuth?.requirePinForVoidRefund ?? fallback.posAuth.voidRefund.required,
        allowedRoleCodes: Array.isArray(raw.posAuth?.voidRefund?.allowedRoleCodes) ? raw.posAuth.voidRefund.allowedRoleCodes : fallback.posAuth.voidRefund.allowedRoleCodes,
      },
      openSession: {
        required: raw.posAuth?.openSession?.required ?? raw.posAuth?.requirePinForOpenShift ?? fallback.posAuth.openSession.required,
        allowedRoleCodes: Array.isArray(raw.posAuth?.openSession?.allowedRoleCodes) ? raw.posAuth.openSession.allowedRoleCodes : fallback.posAuth.openSession.allowedRoleCodes,
      },
      closeSession: {
        required: raw.posAuth?.closeSession?.required ?? raw.posAuth?.requirePinForCloseShift ?? fallback.posAuth.closeSession.required,
        allowedRoleCodes: Array.isArray(raw.posAuth?.closeSession?.allowedRoleCodes) ? raw.posAuth.closeSession.allowedRoleCodes : fallback.posAuth.closeSession.allowedRoleCodes,
      },
      discrepancyOnly: {
        required: raw.posAuth?.discrepancyOnly?.required ?? raw.posAuth?.requirePinForCashDiscrepancy ?? fallback.posAuth.discrepancyOnly.required,
        allowedRoleCodes: Array.isArray(raw.posAuth?.discrepancyOnly?.allowedRoleCodes) ? raw.posAuth.discrepancyOnly.allowedRoleCodes : fallback.posAuth.discrepancyOnly.allowedRoleCodes,
      },
      cashAdjust: {
        required: raw.posAuth?.cashAdjust?.required ?? fallback.posAuth.cashAdjust?.required ?? false,
        allowedRoleCodes: Array.isArray(raw.posAuth?.cashAdjust?.allowedRoleCodes) ? raw.posAuth.cashAdjust.allowedRoleCodes : (fallback.posAuth.cashAdjust?.allowedRoleCodes ?? ['ADMIN', 'ADMIN_HEAD', 'ADMIN_OUTLET', 'SUPERVISOR']),
      },
    },
    stockRequisition: {
      requesterApproval: {
        required: raw.stockRequisition?.requesterApproval?.required ?? fallback.stockRequisition.requesterApproval.required,
        mode: raw.stockRequisition?.requesterApproval?.mode ?? fallback.stockRequisition.requesterApproval.mode,
        requirePin: raw.stockRequisition?.requesterApproval?.requirePin ?? fallback.stockRequisition.requesterApproval.requirePin,
        allowedRoleCodes: Array.isArray(raw.stockRequisition?.requesterApproval?.allowedRoleCodes)
          ? raw.stockRequisition.requesterApproval.allowedRoleCodes
          : fallback.stockRequisition.requesterApproval.allowedRoleCodes,
      },
      senderApproval: {
        required: raw.stockRequisition?.senderApproval?.required ?? fallback.stockRequisition.senderApproval.required,
        mode: raw.stockRequisition?.senderApproval?.mode ?? fallback.stockRequisition.senderApproval.mode,
        allowedRoleCodes: Array.isArray(raw.stockRequisition?.senderApproval?.allowedRoleCodes)
          ? raw.stockRequisition.senderApproval.allowedRoleCodes
          : fallback.stockRequisition.senderApproval.allowedRoleCodes,
      },
    },
    interBranchReturn: {
      storeValidation: {
        required: raw.interBranchReturn?.storeValidation?.required ?? fallback.interBranchReturn.storeValidation.required,
        allowedRoleCodes: Array.isArray(raw.interBranchReturn?.storeValidation?.allowedRoleCodes)
          ? raw.interBranchReturn.storeValidation.allowedRoleCodes
          : fallback.interBranchReturn.storeValidation.allowedRoleCodes,
      },
      dcValidation: {
        required: raw.interBranchReturn?.dcValidation?.required ?? fallback.interBranchReturn.dcValidation.required,
        allowedRoleCodes: Array.isArray(raw.interBranchReturn?.dcValidation?.allowedRoleCodes)
          ? raw.interBranchReturn.dcValidation.allowedRoleCodes
          : fallback.interBranchReturn.dcValidation.allowedRoleCodes,
      },
    },
    deliveryFailure: {
      reportFailure: {
        required: raw.deliveryFailure?.reportFailure?.required ?? fallback.deliveryFailure.reportFailure.required,
        allowedRoleCodes: Array.isArray(raw.deliveryFailure?.reportFailure?.allowedRoleCodes)
          ? raw.deliveryFailure.reportFailure.allowedRoleCodes
          : fallback.deliveryFailure.reportFailure.allowedRoleCodes,
      },
    },
  };
}

export default function SettingsPage() {
  const { t, locale } = useI18n();

  const [activeTab, setActiveTab] = useState<'profile' | 'taxes' | 'payments' | 'terms' | 'channels' | 'approvals' | 'security' | 'sequences'>('profile');
  const [loading, setLoading] = useState(true);

  // Company Profile & Global Policies State (Inherit Global Company Policy)
  const [companyProfile, setCompanyProfile] = useState<{
    id: string;
    code: string;
    name: string;
    currency: string;
    timezone: string;
    address: string;
    phone: string;
    blockNegativeStock: boolean;
    allocationPolicy: 'FIFO' | 'FEFO' | 'LIFO';
  }>({
    id: '',
    code: '',
    name: '',
    currency: 'IDR',
    timezone: 'Asia/Makassar',
    address: '',
    phone: '',
    blockNegativeStock: true,
    allocationPolicy: 'FIFO',
  });
  const [isSavingCompanyProfile, setIsSavingCompanyProfile] = useState(false);

  // SMTP & 2FA Security State
  const [smtpForm, setSmtpForm] = useState({
    host: '',
    port: 587,
    secure: false,
    username: '',
    password: '',
    fromEmail: '',
    fromName: 'RjPOS Security',
    twoFactorMode: 'DISABLED',
    topOtpEnabled: false,
    otpExpiryMinutes: 10,
    trustedDeviceDays: 30,
  });
  const [testRecipientEmail, setTestRecipientEmail] = useState('');
  const [isTestingSmtp, setIsTestingSmtp] = useState(false);
  const [isSavingSmtp, setIsSavingSmtp] = useState(false);

  // Available Roles for Multiple Selection
  const [availableRoles, setAvailableRoles] = useState<Array<{ code: string; name: string }>>(DEFAULT_ROLES);
  const [outlets, setOutlets] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [selectedOutletId, setSelectedOutletId] = useState<string>('ALL');
  const [isSavingApprovals, setIsSavingApprovals] = useState<boolean>(false);

  // Unified Approval & Authorization settings state (Per Outlet / Global)
  const [approvalSettings, setApprovalSettings] = useState(DEFAULT_APPROVAL_SETTINGS);

  // Data states
  const [taxes, setTaxes] = useState<TaxItem[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodItem[]>([]);
  const [paymentTerms, setPaymentTerms] = useState<PaymentTermItem[]>([]);
  const [orderTypes, setOrderTypes] = useState<OrderTypeItem[]>([]);
  const [sequences, setSequences] = useState<DocumentSequenceItem[]>([]);

  // Pagination states for settings tables
  const [taxesPage, setTaxesPage] = useState(1);
  const [taxesPageSize, setTaxesPageSize] = useState(10);
  const [paymentMethodsPage, setPaymentMethodsPage] = useState(1);
  const [paymentMethodsPageSize, setPaymentMethodsPageSize] = useState(10);
  const [paymentTermsPage, setPaymentTermsPage] = useState(1);
  const [paymentTermsPageSize, setPaymentTermsPageSize] = useState(10);
  const [channelsPage, setChannelsPage] = useState(1);
  const [channelsPageSize, setChannelsPageSize] = useState(10);
  const [sequencesPage, setSequencesPage] = useState(1);
  const [sequencesPageSize, setSequencesPageSize] = useState(10);

  // Sequence Filter & Editing states (UAT-MD-006)
  const [sequenceFilterOutlet, setSequenceFilterOutlet] = useState<string>('ALL');
  const [sequenceFilterDocType, setSequenceFilterDocType] = useState<string>('ALL');
  const [sequenceSearch, setSequenceSearch] = useState<string>('');
  const [editingSequence, setEditingSequence] = useState<DocumentSequenceItem | null>(null);
  const [sequenceModalOpen, setSequenceModalOpen] = useState(false);
  const [isSavingSequence, setIsSavingSequence] = useState(false);
  const [isInitializingSequences, setIsInitializingSequences] = useState(false);
  const [sequenceForm, setSequenceForm] = useState<{
    prefix: string;
    suffix: string;
    seqLength: number;
    resetCycle: 'DAILY' | 'MONTHLY' | 'YEARLY' | 'NEVER';
    currentSeq: number;
  }>({
    prefix: '',
    suffix: '',
    seqLength: 5,
    resetCycle: 'MONTHLY',
    currentSeq: 0,
  });

  // Editing Item IDs
  const [editingTaxId, setEditingTaxId] = useState<string | null>(null);
  const [editingPmId, setEditingPmId] = useState<string | null>(null);
  const [editingTermId, setEditingTermId] = useState<string | null>(null);
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);

  // Modal states
  const [taxModalOpen, setTaxModalOpen] = useState(false);
  const [taxForm, setTaxForm] = useState<{
    code: string;
    name: string;
    rate: number;
    type: 'EXCLUSIVE' | 'INCLUSIVE';
    scope: 'SALES' | 'PURCHASE' | 'BOTH';
    isDefault: boolean;
  }>({
    code: '',
    name: '',
    rate: 11,
    type: 'EXCLUSIVE',
    scope: 'BOTH',
    isDefault: false,
  });

  const [pmModalOpen, setPmModalOpen] = useState(false);
  const [pmForm, setPmForm] = useState<{ code: string; name: string; type: string; isActive: boolean }>({
    code: '',
    name: '',
    type: 'CASH',
    isActive: true,
  });

  const [termModalOpen, setTermModalOpen] = useState(false);
  const [termForm, setTermForm] = useState({ code: '', name: '', days: 30, isDefault: false });

  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [channelForm, setChannelForm] = useState<{
    code: string;
    name: string;
    basePriceMode: 'BASE_ONLY' | 'BASE_PLUS_TAKEAWAY_FEE';
    markupPercentage: number;
    markupAmount: number;
  }>({ code: '', name: '', basePriceMode: 'BASE_ONLY', markupPercentage: 0, markupAmount: 0 });

  // Confirmation Modal state
  const [deleteConfirmState, setDeleteConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: async () => {},
  });
  const [isDeleting, setIsDeleting] = useState(false);

  const { toast } = useToast();

  const showNotification = (type: 'success' | 'error', message: string) => {
    if (type === 'success') toast.success(message);
    else toast.error(message);
  };

  useEffect(() => {
    const handleOutletChanged = () => {
      loadAllSettings();
    };
    window.addEventListener('rjpos:outlet-changed', handleOutletChanged);
    return () => window.removeEventListener('rjpos:outlet-changed', handleOutletChanged);
  }, []);

  // Load All Settings Data
  const loadAllSettings = async () => {
    setLoading(true);
    try {
      const [taxRes, pmRes, termRes, otRes, rolesRes, appRes, smtpRes, outRes, seqRes, profileRes] = await Promise.all([
        api.get<TaxItem[]>('/company/taxes'),
        api.get<PaymentMethodItem[]>('/company/payment-methods'),
        api.get<PaymentTermItem[]>('/company/payment-terms'),
        api.get<OrderTypeItem[]>('/company/order-types'),
        // ANM-27: endpoint daftar peran ada di /access/roles (bukan /company/roles)
        api.get<any[]>('/access/roles').catch(() => []),
        api.get<any>('/company/approval-settings?outletId=ALL').catch(() => null),
        api.get<any>('/company/smtp-config').catch(() => null),
        api.get<any[]>('/company/outlets').catch(() => []),
        api.get<DocumentSequenceItem[]>('/company/numbering-sequences').catch(() => []),
        api.get<any>('/company/profile').catch(() => null),
      ]);
      setTaxes(taxRes || []);
      setPaymentMethods(pmRes || []);
      setPaymentTerms(termRes || []);
      setOrderTypes(otRes || []);
      setOutlets(outRes || []);
      setSequences(seqRes || []);

      if (profileRes) {
        setCompanyProfile({
          id: profileRes.id || '',
          code: profileRes.code || '',
          name: profileRes.name || '',
          currency: profileRes.currency || 'IDR',
          timezone: profileRes.timezone || 'Asia/Makassar',
          address: profileRes.address || '',
          phone: profileRes.phone || '',
          blockNegativeStock: profileRes.blockNegativeStock ?? true,
          allocationPolicy: profileRes.allocationPolicy || 'FIFO',
        });
      }

      if (smtpRes) {
        setSmtpForm({
          host: smtpRes.host || '',
          port: smtpRes.port || 587,
          secure: !!smtpRes.secure,
          username: smtpRes.username || '',
          password: smtpRes.password || '',
          fromEmail: smtpRes.fromEmail || '',
          fromName: smtpRes.fromName || 'RjPOS Security',
          twoFactorMode: smtpRes.twoFactorMode || 'DISABLED',
          topOtpEnabled: !!smtpRes.topOtpEnabled,
          otpExpiryMinutes: smtpRes.otpExpiryMinutes || 10,
          trustedDeviceDays: smtpRes.trustedDeviceDays || 30,
        });
      }

      if (rolesRes && rolesRes.length > 0) {
        const fetched = rolesRes.map((r: any) => ({ code: r.code, name: r.name || r.code }));
        // ANM-32: hanya peran yang benar-benar ada (tanpa kode bawaan fiktif)
        setAvailableRoles(fetched);
      }

      if (appRes) {
        applyAvailableRoles(appRes);
        setApprovalSettings((prev) => sanitizeApprovalSettings(appRes, prev));
      }
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal memuat data pengaturan' : 'Failed to load settings'));
    } finally {
      setLoading(false);
    }
  };

  // ANM-32: approval-settings mengembalikan daftar peran organisasi; dipakai untuk pemilih approver
  const applyAvailableRoles = (res: any) => {
    if (Array.isArray(res?.availableRoles) && res.availableRoles.length > 0) {
      setAvailableRoles(res.availableRoles.map((r: any) => ({ code: r.code, name: r.name || r.code })));
    }
  };

  const loadApprovalSettingsForOutlet = async (outletId: string) => {
    setSelectedOutletId(outletId);
    try {
      const res: any = await api.get(`/company/approval-settings?outletId=${outletId}`);
      if (res) {
        applyAvailableRoles(res);
        setApprovalSettings((prev) => sanitizeApprovalSettings(res, prev));
      }
    } catch {
      // fallback
    }
  };

  const handleSaveApprovalSettings = async () => {
    setIsSavingApprovals(true);
    try {
      await api.put('/company/approval-settings', {
        outletId: selectedOutletId,
        ...sanitizeApprovalSettings(approvalSettings),
      });
      const outletName = selectedOutletId === 'ALL'
        ? (locale === 'id' ? 'Semua Outlet (Default)' : 'All Outlets (Default)')
        : outlets.find((o) => o.id === selectedOutletId)?.name || 'Outlet';
      showNotification('success', locale === 'id'
        ? `Pengaturan otorisasi & tier approval untuk "${outletName}" berhasil disimpan!`
        : `Authorization & approval tier settings for "${outletName}" successfully saved!`);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan pengaturan otorisasi' : 'Failed to save authorization settings'));
    } finally {
      setIsSavingApprovals(false);
    }
  };

  const handleSaveCompanyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingCompanyProfile(true);
    try {
      await api.put('/company/profile', {
        name: companyProfile.name,
        currency: companyProfile.currency,
        timezone: companyProfile.timezone,
        address: companyProfile.address,
        phone: companyProfile.phone,
        blockNegativeStock: companyProfile.blockNegativeStock,
        allocationPolicy: companyProfile.allocationPolicy,
      });
      showNotification('success', locale === 'id' ? 'Profil & Kebijakan Perusahaan berhasil disimpan!' : 'Company profile & global policies saved successfully!');
    } catch (err: any) {
      showNotification('error', err?.message || (locale === 'id' ? 'Gagal menyimpan profil perusahaan' : 'Failed to save company profile'));
    } finally {
      setIsSavingCompanyProfile(false);
    }
  };

  const handleSaveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSmtp(true);
    try {
      await api.put('/company/smtp-config', smtpForm);
      showNotification('success', 'Konfigurasi SMTP & Kebijakan 2FA berhasil disimpan!');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan konfigurasi SMTP' : 'Failed to save SMTP configuration'));
    } finally {
      setIsSavingSmtp(false);
    }
  };

  const handleTestSmtp = async () => {
    if (!testRecipientEmail || !testRecipientEmail.includes('@')) {
      showNotification('error', (locale === 'id' ? 'Masukkan alamat email penerima uji coba yang valid' : 'Enter a valid test recipient email address'));
      return;
    }

    setIsTestingSmtp(true);
    try {
      const res = await api.post<any>('/company/smtp-config/test', { testRecipientEmail });
      showNotification('success', res?.message || 'Email uji coba berhasil dikirim!');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal mengirim email uji coba. Periksa host, port, dan kredensial.' : 'Failed to send test email. Check host, port, and credentials.'));
    } finally {
      setIsTestingSmtp(false);
    }
  };

  useEffect(() => {
    loadAllSettings();
  }, []);

  // Document Sequence Helpers & Handlers (UAT-MD-006)
  const getDocTypeInfo = (docType: string) => {
    switch (docType) {
      case 'SALES_INVOICE':
        return {
          label: locale === 'id' ? 'Faktur Penjualan (INV)' : 'Sales Invoice (INV)',
          icon: '🧾',
          desc: locale === 'id' ? 'Penomoran transaksi kasir POS dan faktur penjualan' : 'POS sales and invoice numbering',
        };
      case 'PURCHASE_ORDER':
        return {
          label: locale === 'id' ? 'Pesanan Pembelian (PO)' : 'Purchase Order (PO)',
          icon: '📦',
          desc: locale === 'id' ? 'Penomoran pesanan pengadaan barang ke supplier' : 'Supplier procurement purchase order numbering',
        };
      case 'STOCK_TRANSFER':
        return {
          label: locale === 'id' ? 'Transfer Antar-Outlet / Gudang' : 'Stock Transfer',
          icon: '🔄',
          desc: locale === 'id' ? 'Surat jalan mutasi barang antar cabang' : 'Inter-branch stock transfer note numbering',
        };
      case 'STOCK_ADJUSTMENT':
        return {
          label: locale === 'id' ? 'Penyesuaian Stok (Adjustment)' : 'Stock Adjustment',
          icon: '⚖️',
          desc: locale === 'id' ? 'Berita acara penyesuaian selisih/kerusakan barang' : 'Stock variance and damage adjustment numbering',
        };
      case 'STOCK_OPNAME':
        return {
          label: locale === 'id' ? 'Stock Opname Fisik' : 'Stock Opname',
          icon: '📋',
          desc: locale === 'id' ? 'Dokumen perhitungan fisik berkala inventori' : 'Periodic physical inventory count numbering',
        };
      case 'STOCK_RECEIPT':
        return {
          label: locale === 'id' ? 'Penerimaan Barang (GRN)' : 'Goods Receipt (GRN)',
          icon: '📥',
          desc: locale === 'id' ? 'Bukti penerimaan barang masuk dari supplier' : 'Supplier goods receipt note numbering',
        };
      case 'CREDIT_NOTE':
        return {
          label: locale === 'id' ? 'Nota Kredit Retur (CN)' : 'Credit Note (CN)',
          icon: '💳',
          desc: locale === 'id' ? 'Dokumen pengembalian dana/kredit piutang pelanggan' : 'Customer refund and credit memo numbering',
        };
      case 'SALES_RETURN':
        return {
          label: locale === 'id' ? 'Retur Penjualan Kasir' : 'Sales Return',
          icon: '↩️',
          desc: locale === 'id' ? 'Bukti pengembalian barang dari kasir' : 'Cashier sales item return document',
        };
      default:
        return {
          label: docType,
          icon: '📄',
          desc: locale === 'id' ? 'Dokumen transaksi internal' : 'Internal transaction document',
        };
    }
  };

  const getResetCycleLabel = (cycle: string) => {
    switch (cycle) {
      case 'MONTHLY':
        return {
          label: locale === 'id' ? 'Bulanan (Tiap Tgl 1)' : 'Monthly (Every 1st)',
          desc: locale === 'id' ? 'Nomor kembali ke 1 setiap awal bulan baru' : 'Resets to 1 every new month',
          badgeClass: 'badge-primary',
        };
      case 'YEARLY':
        return {
          label: locale === 'id' ? 'Tahunan (Tiap 1 Jan)' : 'Yearly (Every Jan 1st)',
          desc: locale === 'id' ? 'Nomor kembali ke 1 setiap awal tahun baru' : 'Resets to 1 every new year',
          badgeClass: 'badge-success',
        };
      case 'DAILY':
        return {
          label: locale === 'id' ? 'Harian (Tiap Hari)' : 'Daily (Every Day)',
          desc: locale === 'id' ? 'Nomor kembali ke 1 setiap pergantian hari' : 'Resets to 1 every midnight',
          badgeClass: 'badge-warning',
        };
      case 'NEVER':
      default:
        return {
          label: locale === 'id' ? 'Tidak Pernah Reset' : 'Never Reset',
          desc: locale === 'id' ? 'Nomor terus berlanjut tanpa batas waktu' : 'Continuous sequential numbers',
          badgeClass: 'badge-neutral',
        };
    }
  };

  const calculatePreviewNumber = (prefix: string, suffix: string, seqLength: number, seqNum: number, outletCode: string, docType: string) => {
    const now = new Date();
    const year = now.getFullYear().toString();
    const yy = year.slice(-2);
    const month = (now.getMonth() + 1).toString().padStart(2, '0');
    const day = now.getDate().toString().padStart(2, '0');
    const padded = (seqNum || 1).toString().padStart(Math.max(1, Math.min(10, seqLength || 5)), '0');

    let result = (prefix || '')
      .replace(/\{YYYY\}/g, year)
      .replace(/\{YY\}/g, yy)
      .replace(/\{MM\}/g, month)
      .replace(/\{DD\}/g, day)
      .replace(/\{outletCode\}/g, outletCode || 'STORE')
      .replace(/\{docType\}/g, docType || 'DOC');

    return result + padded + (suffix || '');
  };

  const handleEditSequence = (seq: DocumentSequenceItem) => {
    setEditingSequence(seq);
    setSequenceForm({
      prefix: seq.prefix,
      suffix: seq.suffix || '',
      seqLength: seq.seqLength || 5,
      resetCycle: seq.resetCycle || 'MONTHLY',
      currentSeq: seq.currentSeq || 0,
    });
    setSequenceModalOpen(true);
  };

  const handleSaveSequence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSequence) return;
    setIsSavingSequence(true);
    try {
      await api.put(`/company/numbering-sequences/${editingSequence.id}`, {
        prefix: sequenceForm.prefix,
        suffix: sequenceForm.suffix || null,
        seqLength: Number(sequenceForm.seqLength),
        resetCycle: sequenceForm.resetCycle,
        currentSeq: Number(sequenceForm.currentSeq),
      });
      showNotification('success', locale === 'id' ? 'Pola penomoran dokumen berhasil diperbarui!' : 'Document sequence updated successfully!');
      setSequenceModalOpen(false);
      setEditingSequence(null);
      const res = await api.get<DocumentSequenceItem[]>('/company/numbering-sequences');
      setSequences(res || []);
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan penomoran dokumen' : 'Failed to save document sequence'));
    } finally {
      setIsSavingSequence(false);
    }
  };

  const handleInitDefaultSequences = async () => {
    setIsInitializingSequences(true);
    try {
      const url = sequenceFilterOutlet !== 'ALL'
        ? `/company/numbering-sequences/init-defaults?outletId=${sequenceFilterOutlet}`
        : '/company/numbering-sequences/init-defaults';
      const res = await api.post<DocumentSequenceItem[]>(url);
      setSequences(res || []);
      showNotification('success', locale === 'id' ? 'Format penomoran dokumen default berhasil dibuat!' : 'Default document sequence formats initialized!');
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal membuat penomoran default' : 'Failed to initialize default sequences'));
    } finally {
      setIsInitializingSequences(false);
    }
  };

  // Tax Handlers (Add, Edit, Delete)
  const handleEditTax = (tx: TaxItem) => {
    setEditingTaxId(tx.id);
    setTaxForm({
      code: tx.code,
      name: tx.name,
      rate: tx.rate,
      type: (tx.type as 'EXCLUSIVE' | 'INCLUSIVE') || 'EXCLUSIVE',
      scope: tx.scope || 'BOTH',
      isDefault: tx.isDefault || false,
    });
    setTaxModalOpen(true);
  };

  const handleSaveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingTaxId) {
        await api.put(`/company/taxes/${editingTaxId}`, {
          name: taxForm.name,
          rate: Number(taxForm.rate),
          type: taxForm.type,
          scope: taxForm.scope,
          isDefault: taxForm.isDefault,
        });
        showNotification('success', 'Pajak berhasil diperbarui');
      } else {
        await api.post('/company/taxes', {
          code: taxForm.code,
          name: taxForm.name,
          rate: Number(taxForm.rate),
          type: taxForm.type,
          scope: taxForm.scope,
          isDefault: taxForm.isDefault,
        });
        showNotification('success', 'Pajak berhasil ditambahkan');
      }
      setTaxModalOpen(false);
      setEditingTaxId(null);
      loadAllSettings();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan pajak' : 'Failed to save tax'));
    }
  };

  const handleDeleteTax = (tx: TaxItem) => {
    setDeleteConfirmState({
      isOpen: true,
      title: locale === 'id' ? 'Hapus Tarif Pajak' : 'Delete Tax Rate',
      message: locale === 'id'
        ? `Apakah Anda yakin ingin menghapus konfigurasi pajak "${tx.name}" (${tx.code})? Tindakan ini tidak dapat dibatalkan.`
        : `Are you sure you want to delete tax rate "${tx.name}" (${tx.code})? This action cannot be undone.`,
      onConfirm: async () => {
        setIsDeleting(true);
        try {
          await api.delete(`/company/taxes/${tx.id}`);
          showNotification('success', locale === 'id' ? `Pajak "${tx.name}" berhasil dihapus` : `Tax "${tx.name}" deleted successfully`);
          setDeleteConfirmState((prev) => ({ ...prev, isOpen: false }));
          loadAllSettings();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus pajak' : 'Failed to delete tax'));
        } finally {
          setIsDeleting(false);
        }
      },
    });
  };

  // Payment Method Handlers (Add, Edit, Delete)
  const handleEditPaymentMethod = (pm: PaymentMethodItem) => {
    setEditingPmId(pm.id);
    setPmForm({
      code: pm.code,
      name: pm.name,
      type: pm.type || 'CASH',
      isActive: pm.isActive !== undefined ? pm.isActive : true,
    });
    setPmModalOpen(true);
  };

  const handleSavePaymentMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingPmId) {
        await api.put(`/company/payment-methods/${editingPmId}`, {
          name: pmForm.name,
          type: pmForm.type,
          isActive: pmForm.isActive,
        });
        showNotification('success', 'Metode pembayaran berhasil diperbarui');
      } else {
        await api.post('/company/payment-methods', {
          code: pmForm.code,
          name: pmForm.name,
          type: pmForm.type,
          isActive: pmForm.isActive,
        });
        showNotification('success', 'Metode pembayaran berhasil ditambahkan');
      }
      setPmModalOpen(false);
      setEditingPmId(null);
      loadAllSettings();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan metode pembayaran' : 'Failed to save payment method'));
    }
  };

  const handleDeletePaymentMethod = (pm: PaymentMethodItem) => {
    setDeleteConfirmState({
      isOpen: true,
      title: locale === 'id' ? 'Hapus Metode Pembayaran' : 'Delete Payment Method',
      message: locale === 'id'
        ? `Apakah Anda yakin ingin menghapus metode pembayaran "${pm.name}" (${pm.code})? Tindakan ini tidak dapat dibatalkan.`
        : `Are you sure you want to delete payment method "${pm.name}" (${pm.code})? This action cannot be undone.`,
      onConfirm: async () => {
        setIsDeleting(true);
        try {
          await api.delete(`/company/payment-methods/${pm.id}`);
          showNotification('success', locale === 'id' ? `Metode pembayaran "${pm.name}" berhasil dihapus` : `Payment method "${pm.name}" deleted successfully`);
          setDeleteConfirmState((prev) => ({ ...prev, isOpen: false }));
          loadAllSettings();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus metode pembayaran' : 'Failed to delete payment method'));
        } finally {
          setIsDeleting(false);
        }
      },
    });
  };

  // Payment Term Handlers (Add, Edit, Delete)
  const handleEditPaymentTerm = (pt: PaymentTermItem) => {
    setEditingTermId(pt.id);
    setTermForm({
      code: pt.code,
      name: pt.name,
      days: pt.dueDays !== undefined ? pt.dueDays : (pt.days || 0),
      isDefault: pt.isDefault || false,
    });
    setTermModalOpen(true);
  };

  const handleSavePaymentTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingTermId) {
        await api.put(`/company/payment-terms/${editingTermId}`, {
          name: termForm.name,
          dueDays: Number(termForm.days),
          days: Number(termForm.days),
        });
        showNotification('success', 'Syarat pembayaran berhasil diperbarui');
      } else {
        await api.post('/company/payment-terms', {
          code: termForm.code,
          name: termForm.name,
          dueDays: Number(termForm.days),
          days: Number(termForm.days),
          isDefault: termForm.isDefault,
        });
        showNotification('success', 'Syarat pembayaran berhasil ditambahkan');
      }
      setTermModalOpen(false);
      setEditingTermId(null);
      loadAllSettings();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan syarat pembayaran' : 'Failed to save payment term'));
    }
  };

  const handleDeletePaymentTerm = (pt: PaymentTermItem) => {
    setDeleteConfirmState({
      isOpen: true,
      title: locale === 'id' ? 'Hapus Syarat Pembayaran' : 'Delete Payment Term',
      message: locale === 'id'
        ? `Apakah Anda yakin ingin menghapus syarat pembayaran "${pt.name}" (${pt.code})? Tindakan ini tidak dapat dibatalkan.`
        : `Are you sure you want to delete payment term "${pt.name}" (${pt.code})? This action cannot be undone.`,
      onConfirm: async () => {
        setIsDeleting(true);
        try {
          await api.delete(`/company/payment-terms/${pt.id}`);
          showNotification('success', locale === 'id' ? `Syarat pembayaran "${pt.name}" berhasil dihapus` : `Payment term "${pt.name}" deleted successfully`);
          setDeleteConfirmState((prev) => ({ ...prev, isOpen: false }));
          loadAllSettings();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus syarat pembayaran' : 'Failed to delete payment term'));
        } finally {
          setIsDeleting(false);
        }
      },
    });
  };

  // Sales Channel Handlers (Add, Edit, Delete)
  const handleEditChannel = (ot: OrderTypeItem) => {
    setEditingChannelId(ot.id);
    setChannelForm({
      code: ot.code,
      name: ot.name,
      basePriceMode: ot.basePriceMode || 'BASE_ONLY',
      markupPercentage: ot.markupPercent !== undefined ? ot.markupPercent : (ot.markupPercentage || 0),
      markupAmount: ot.markupAmount || 0,
    });
    setChannelModalOpen(true);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingChannelId) {
        await api.put(`/company/order-types/${editingChannelId}`, {
          name: channelForm.name,
          basePriceMode: channelForm.basePriceMode,
          markupPercent: Number(channelForm.markupPercentage),
          markupAmount: Number(channelForm.markupAmount),
          markupPercentage: Number(channelForm.markupPercentage),
        });
        showNotification('success', 'Channel penjualan berhasil diperbarui');
      } else {
        await api.post('/company/order-types', {
          code: channelForm.code,
          name: channelForm.name,
          basePriceMode: channelForm.basePriceMode,
          markupPercent: Number(channelForm.markupPercentage),
          markupAmount: Number(channelForm.markupAmount),
          markupPercentage: Number(channelForm.markupPercentage),
        });
        showNotification('success', 'Channel penjualan berhasil ditambahkan');
      }
      setChannelModalOpen(false);
      setEditingChannelId(null);
      loadAllSettings();
    } catch (err: any) {
      showNotification('error', err.message || (locale === 'id' ? 'Gagal menyimpan channel penjualan' : 'Failed to save sales channel'));
    }
  };

  const handleDeleteChannel = (ot: OrderTypeItem) => {
    setDeleteConfirmState({
      isOpen: true,
      title: locale === 'id' ? 'Hapus Channel Penjualan' : 'Delete Sales Channel',
      message: locale === 'id'
        ? `Apakah Anda yakin ingin menghapus channel penjualan "${ot.name}" (${ot.code})? Tindakan ini tidak dapat dibatalkan.`
        : `Are you sure you want to delete sales channel "${ot.name}" (${ot.code})? This action cannot be undone.`,
      onConfirm: async () => {
        setIsDeleting(true);
        try {
          await api.delete(`/company/order-types/${ot.id}`);
          showNotification('success', locale === 'id' ? `Channel penjualan "${ot.name}" berhasil dihapus` : `Sales channel "${ot.name}" deleted successfully`);
          setDeleteConfirmState((prev) => ({ ...prev, isOpen: false }));
          loadAllSettings();
        } catch (err: any) {
          showNotification('error', err.message || (locale === 'id' ? 'Gagal menghapus channel penjualan' : 'Failed to delete sales channel'));
        } finally {
          setIsDeleting(false);
        }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', paddingBottom: '80px', width: '100%', minHeight: '100%' }}>
      {/* Page Header */}
      <div className="page-header-container">
        <div>
          <h1 style={{ fontSize: '24px', marginBottom: '4px' }}>{t('settings.title')}</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-muted)' }}>{t('settings.subtitle')}</p>
        </div>
      </div>

      {/* Settings Tab Navigation (Responsive Horizontal Scroll) */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '8px', overflowX: 'auto', WebkitOverflowScrolling: 'touch', whiteSpace: 'nowrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={`btn ${activeTab === 'profile' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {locale === 'id' ? 'Profil & Kebijakan Global' : 'Profile & Global Policies'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('taxes')}
          className={`btn ${activeTab === 'taxes' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {t('settings.tabTaxes')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('payments')}
          className={`btn ${activeTab === 'payments' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {t('settings.tabPaymentMethods')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('terms')}
          className={`btn ${activeTab === 'terms' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {t('settings.tabPaymentTerms')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('channels')}
          className={`btn ${activeTab === 'channels' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {t('settings.tabSalesChannels')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('approvals')}
          className={`btn ${activeTab === 'approvals' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {locale === 'id' ? 'Otorisasi & Tier Approval' : 'Approvals & Authorization'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('security')}
          className={`btn ${activeTab === 'security' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {locale === 'id' ? 'Keamanan & Email SMTP' : 'Security & SMTP Email'}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sequences')}
          className={`btn ${activeTab === 'sequences' ? 'btn-primary' : 'btn-ghost'}`}
        >
          {locale === 'id' ? 'Penomoran Dokumen' : 'Document Sequences'}
        </button>
      </div>

      {loading && (
        <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
          {t('common.loading')}
        </div>
      )}

      {/* TAB 0: COMPANY PROFILE & GLOBAL POLICIES */}
      {!loading && activeTab === 'profile' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Header Explanation Banner */}
          <div
            style={{
              padding: '16px 20px',
              borderRadius: 'var(--radius-md)',
              background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.08) 0%, rgba(14, 165, 233, 0.08) 100%)',
              border: '1.5px solid rgba(37, 99, 235, 0.25)',
              display: 'flex',
              gap: '14px',
              alignItems: 'flex-start',
            }}
          >
            <div>
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-main)' }}>
                {locale === 'id'
                  ? 'Kebijakan Standar Perusahaan (Inherit Global Company Policy)'
                  : 'Global Company Policies & Profile'}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                {locale === 'id'
                  ? 'Pengaturan di bawah ini menjadi acuan dasar bagi seluruh cabang/outlet dan produk yang menggunakan opsi "Ikuti Kebijakan Global Perusahaan" (Inherit Global Company Policy). Jika suatu outlet atau produk diatur khusus (Override), maka aturan khusus tersebut yang akan berlaku.'
                  : 'The settings below serve as the master policy inherited by all outlets and catalog items set to "Inherit Global Company Policy". Specific outlet or product overrides take precedence.'}
              </p>
              
              {/* Visual 3-Tier Hierarchy pill cards */}
              <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  {locale === 'id' ? 'Hirarki Evaluasi Stok Minus:' : 'Evaluation Order:'}
                </span>
                <span className="badge badge-neutral" style={{ fontSize: '11px', padding: '4px 8px' }}>
                  {locale === 'id' ? '1️⃣ Kebijakan Outlet (Override)' : '1️⃣ Outlet Policy (Override)'}
                </span>
                <span className="badge badge-neutral" style={{ fontSize: '11px', padding: '4px 8px' }}>
                  {locale === 'id' ? '2️⃣ Kebijakan Produk (Override)' : '2️⃣ Product Policy (Override)'}
                </span>
                <span className="badge badge-primary" style={{ fontSize: '11px', padding: '4px 8px', fontWeight: 700 }}>
                  {locale === 'id' ? "3️⃣ Global Company Policy (Setting Ini)" : "3️⃣ Global Company Policy (This Setting)"}
                </span>
              </div>
            </div>
          </div>

          <form onSubmit={handleSaveCompanyProfile}>
            <div className="grid-2" style={{ gap: '20px', marginBottom: '20px' }}>
              {/* Card 1: Company Profile Identity */}
              <div className="card" style={{ height: '100%', margin: 0 }}>
                <div className="card-header" style={{ paddingBottom: '12px', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                      {locale === 'id' ? 'Identitas & Profil Organisasi' : 'Organization Profile'}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                      {locale === 'id' ? 'Informasi legalitas dan identitas utama perusahaan' : 'Main company identity and locale'}
                    </p>
                  </div>
                  <span className="badge badge-primary" style={{ fontFamily: 'monospace' }}>
                    {companyProfile.code || 'ORG'}
                  </span>
                </div>

                <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                  <div className="form-group">
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      {locale === 'id' ? 'Nama Perusahaan / Organisasi' : 'Company Name'} <span style={{ color: 'var(--color-danger)' }}>*</span>
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      value={companyProfile.name}
                      onChange={(e) => setCompanyProfile((p) => ({ ...p, name: e.target.value }))}
                      required
                    />
                  </div>

                  <div className="grid-2" style={{ gap: '12px' }}>
                    <div className="form-group">
                      <label className="form-label" style={{ fontWeight: 600 }}>
                        {locale === 'id' ? 'Mata Uang Utama' : 'Base Currency'}
                      </label>
                      <input
                        type="text"
                        className="form-control"
                        value={companyProfile.currency}
                        onChange={(e) => setCompanyProfile((p) => ({ ...p, currency: e.target.value }))}
                        placeholder="IDR"
                      />
                    </div>

                    <div className="form-group">
                      <label className="form-label" style={{ fontWeight: 600 }}>
                        {locale === 'id' ? 'Zona Waktu' : 'Default Timezone'}
                      </label>
                      <select
                        className="form-select"
                        value={companyProfile.timezone}
                        onChange={(e) => setCompanyProfile((p) => ({ ...p, timezone: e.target.value }))}
                      >
                        <option value="Asia/Makassar">Asia/Makassar (WITA - UTC+8) [Default]</option>
                        <option value="Asia/Jakarta">Asia/Jakarta (WIB - UTC+7)</option>
                        <option value="Asia/Jayapura">Asia/Jayapura (WIT - UTC+9)</option>
                        <option value="UTC">UTC (Universal Time)</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group">
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      {locale === 'id' ? 'Nomor Telepon Kantor' : 'Office Phone'}
                    </label>
                    <input
                      type="text"
                      className="form-control"
                      value={companyProfile.phone}
                      onChange={(e) => setCompanyProfile((p) => ({ ...p, phone: e.target.value }))}
                      placeholder="021-..."
                    />
                  </div>

                  <div className="form-group">
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      {locale === 'id' ? 'Alamat Kantor Pusat' : 'Headquarters Address'}
                    </label>
                    <textarea
                      className="form-control"
                      rows={3}
                      value={companyProfile.address}
                      onChange={(e) => setCompanyProfile((p) => ({ ...p, address: e.target.value }))}
                      placeholder={locale === 'id' ? "Alamat kantor pusat..." : "Head office address..."}
                    />
                  </div>
                </div>
              </div>

              {/* Card 2: Global Policies (Negative Stock & Allocation) */}
              <div className="card" style={{ height: '100%', margin: 0 }}>
                <div className="card-header" style={{ paddingBottom: '12px', borderBottom: '1px solid var(--border-subtle)' }}>
                  <div>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                      {locale === 'id' ? 'Kebijakan Operasional & Inventaris' : 'Inventory & Sales Policies'}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                      {locale === 'id'
                        ? 'Pengaturan default yang diwarisi seluruh cabang (Inherited Defaults)'
                        : 'Default policies inherited across all branches'}
                    </p>
                  </div>
                </div>

                <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
                  {/* Negative Stock Policy */}
                  <div
                    style={{
                      padding: '14px 16px',
                      borderRadius: '8px',
                      border: companyProfile.blockNegativeStock
                        ? '1.5px solid rgba(16, 185, 129, 0.4)'
                        : '1.5px solid rgba(245, 158, 11, 0.4)',
                      background: companyProfile.blockNegativeStock
                        ? 'var(--color-success-bg)'
                        : 'var(--color-warning-bg)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <label style={{ fontWeight: 700, fontSize: '14px', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{companyProfile.blockNegativeStock ? '🛡️' : '⚠️'}</span>
                        {locale === 'id' ? 'Kebijakan Stok Minus Global (Negative Stock)' : 'Global Negative Stock Policy'}
                      </label>
                      <span
                        className={`badge ${companyProfile.blockNegativeStock ? 'badge-success' : 'badge-warning'}`}
                        style={{ fontSize: '11px', fontWeight: 700 }}
                      >
                        {companyProfile.blockNegativeStock
                          ? (locale === 'id' ? 'BLOKIR (BLOCK)' : 'BLOCK NEGATIVE')
                          : (locale === 'id' ? 'IZINKAN (ALLOW)' : 'ALLOW NEGATIVE')}
                      </span>
                    </div>

                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px', lineHeight: 1.4 }}>
                      {locale === 'id'
                        ? 'Tentukan perlakuan transaksi saat sisa stok fisik di sistem 0 atau tidak mencukupi untuk semua outlet & produk yang menggunakan mode "Inherit Global Company Policy".'
                        : 'Define whether transactions are blocked or permitted when on-hand stock is insufficient for inherited entities.'}
                    </p>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                          cursor: 'pointer',
                          padding: '10px 12px',
                          borderRadius: '6px',
                          background: companyProfile.blockNegativeStock ? 'var(--color-success-bg)' : 'var(--bg-canvas)',
                          border: companyProfile.blockNegativeStock ? '1px solid var(--color-success)' : '1px solid var(--border-subtle)',
                        }}
                      >
                        <input
                          type="radio"
                          name="blockNegativeStock"
                          checked={companyProfile.blockNegativeStock === true}
                          onChange={() => setCompanyProfile((p) => ({ ...p, blockNegativeStock: true }))}
                          style={{ marginTop: '3px' }}
                        />
                        <div>
                          <strong style={{ fontSize: '13px', display: 'block', color: 'var(--text-main)' }}>
                            {locale === 'id' ? 'Blokir Transaksi jika Stok 0 / Tidak Mencukupi (Default Aman & Rekomendasi)' : 'Block Transactions on Insufficient Stock (Recommended)'}
                          </strong>
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            {locale === 'id'
                              ? 'Kasir POS dan transaksi pengeluaran barang akan ditolak jika stok fisik kosong. Melindungi akurasi data HPP dan saldo gudang.'
                              : 'POS sales and stock issues will be halted if available stock is zero, preserving inventory valuation accuracy.'}
                          </span>
                        </div>
                      </label>

                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '10px',
                          cursor: 'pointer',
                          padding: '10px 12px',
                          borderRadius: '6px',
                          background: !companyProfile.blockNegativeStock ? 'var(--color-warning-bg)' : 'var(--bg-canvas)',
                          border: !companyProfile.blockNegativeStock ? '1px solid var(--color-warning)' : '1px solid var(--border-subtle)',
                        }}
                      >
                        <input
                          type="radio"
                          name="blockNegativeStock"
                          checked={companyProfile.blockNegativeStock === false}
                          onChange={() => setCompanyProfile((p) => ({ ...p, blockNegativeStock: false }))}
                          style={{ marginTop: '3px' }}
                        />
                        <div>
                          <strong style={{ fontSize: '13px', display: 'block', color: 'var(--text-main)' }}>
                            {locale === 'id' ? 'Izinkan Transaksi Saat Stok Kosong / Minus' : 'Allow Transactions on Insufficient Stock'}
                          </strong>
                          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                            {locale === 'id'
                              ? 'Kasir POS tetap dapat menjual barang meskipun stok di sistem 0. Saldo stok akan menjadi minus hingga stok masuk atau opname dicatat.'
                              : 'POS cashiers may continue selling goods even if on-hand count is 0. Stock balance turns negative until restocked.'}
                          </span>
                        </div>
                      </label>
                    </div>
                  </div>

                  {/* Stock Allocation Policy */}
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      {locale === 'id' ? 'Metode Alokasi Lot Stok Default' : 'Default Lot Allocation Policy'}
                    </label>
                    <select
                      className="form-select"
                      value={companyProfile.allocationPolicy}
                      onChange={(e) => setCompanyProfile((p) => ({ ...p, allocationPolicy: e.target.value as any }))}
                    >
                      <option value="FIFO">{locale === 'id' ? "FIFO (First In First Out - Masuk Pertama Keluar Pertama)" : "FIFO (First In First Out)"}</option>
                      <option value="FEFO">{locale === 'id' ? "FEFO (First Expired First Out - Kedaluwarsa Terdekat Keluar Pertama)" : "FEFO (First Expired First Out)"}</option>
                      <option value="LIFO">{locale === 'id' ? "LIFO (Last In First Out - Masuk Terakhir Keluar Pertama)" : "LIFO (Last In First Out)"}</option>
                    </select>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                      {locale === 'id'
                        ? 'Digunakan saat mengalokasikan batch/lot barang pada penjualan dan pengeluaran gudang.'
                        : 'Applied when automatically issuing lots/batches in sales and inventory movements.'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSavingCompanyProfile}
                style={{ minWidth: '180px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                <span>{isSavingCompanyProfile ? (locale === 'id' ? 'Menyimpan...' : 'Saving...') : (locale === 'id' ? 'Simpan Profil & Kebijakan' : 'Save Profile & Policies')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 1: TAXES */}
      {!loading && activeTab === 'taxes' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? 'Pajak Pertambahan Nilai (PPN / PB1)' : 'Value Added Tax (VAT / Sales Tax)'}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' 
                  ? 'Atur tarif pajak dan mode kalkulasi Inclusive (Sudah Termasuk Pajak) vs Exclusive (Pajak Ditambahkan di Luar Harga).'
                  : 'Configure tax rates and calculation modes: Inclusive (Tax Included in Price) vs Exclusive (Tax Added on Top).'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingTaxId(null);
                setTaxForm({ code: `TAX-${Date.now().toString().slice(-4)}`, name: '', rate: 11, type: 'EXCLUSIVE', scope: 'BOTH', isDefault: false });
                setTaxModalOpen(true);
              }}
              className="btn btn-primary btn-sm"
            >
              {locale === 'id' ? "+ Tambah Pajak" : "+ Add Tax"}
            </button>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'Kode' : 'Code'}</th>
                  <th>{locale === 'id' ? 'Nama Pajak' : 'Tax Name'}</th>
                  <th>{locale === 'id' ? 'Kategori Pajak' : 'Tax Category'}</th>
                  <th>{locale === 'id' ? 'Tarif (%)' : 'Rate (%)'}</th>
                  <th>{locale === 'id' ? 'Tipe Perhitungan' : 'Calculation Type'}</th>
                  <th>{locale === 'id' ? 'Status Default' : 'Default Status'}</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {taxes.slice((taxesPage - 1) * taxesPageSize, taxesPage * taxesPageSize).map((tx) => (
                  <tr key={tx.id}>
                    <td><strong>{tx.code}</strong></td>
                    <td>{tx.name}</td>
                    <td>
                      {tx.scope === 'SALES' && (
                        <span className="badge" style={{ backgroundColor: '#E0F2FE', color: '#0369A1', fontWeight: 700 }}>
                          {locale === 'id' ? "Penjualan (Sales)" : "Sales"}
                        </span>
                      )}
                      {tx.scope === 'PURCHASE' && (
                        <span className="badge" style={{ backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontWeight: 700 }}>
                          {locale === 'id' ? "Pembelian (Purchase)" : "Purchase"}
                        </span>
                      )}
                      {(!tx.scope || tx.scope === 'BOTH') && (
                        <span className="badge" style={{ backgroundColor: '#DCFCE7', color: '#166534', fontWeight: 700 }}>
                          Keduanya (Sales & Purchase)
                        </span>
                      )}
                    </td>
                    <td><span className="badge badge-primary">{tx.rate}%</span></td>
                    <td>
                      <span className="badge badge-neutral">
                        {tx.type === 'INCLUSIVE' ? (locale === 'id' ? 'Inclusive (Termasuk Harga)' : 'Inclusive (Included in Price)') : (locale === 'id' ? 'Exclusive (Di Luar Harga)' : 'Exclusive (Added to Price)')}
                      </span>
                    </td>
                    <td>
                      {tx.isDefault ? (
                        <span className="badge badge-success">{locale === 'id' ? 'Default Sistem' : 'System Default'}</span>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>-</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '4px 8px', fontSize: '12px' }}
                          onClick={() => handleEditTax(tx)}
                          title={locale === 'id' ? 'Edit Pajak' : 'Edit Tax'}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '4px 8px', fontSize: '12px', color: 'var(--color-danger)' }}
                          onClick={() => handleDeleteTax(tx)}
                          title={locale === 'id' ? 'Hapus Pajak' : 'Delete Tax'}
                        >
                          {locale === 'id' ? "Hapus" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {taxes.length > 0 && (
            <Pagination
              currentPage={taxesPage}
              totalItems={taxes.length}
              pageSize={taxesPageSize}
              onPageChange={setTaxesPage}
              onPageSizeChange={setTaxesPageSize}
              itemLabel={locale === 'id' ? 'pajak' : 'taxes'}
            />
          )}
        </div>
      )}

      {/* TAB 2: PAYMENT METHODS */}
      {activeTab === 'payments' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? "Metode Pembayaran Kasir (Tender Types)" : "Cashier Payment Methods (Tender Types)"}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Aktifkan tender pembayaran multi-metode (Cash, EDC Card, QRIS Dinamis/Statis, Transfer Bank)." : "Enable multi-method payment tenders (Cash, EDC Card, Dynamic/Static QRIS, Bank Transfer)."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingPmId(null);
                setPmForm({ code: `PM-${Date.now().toString().slice(-4)}`, name: '', type: 'CASH', isActive: true });
                setPmModalOpen(true);
              }}
              className="btn btn-primary btn-sm"
            >
              {locale === 'id' ? "+ Tambah Metode" : "+ Add Method"}
            </button>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'Kode' : 'Code'}</th>
                  <th>{locale === 'id' ? 'Nama Metode Pembayaran' : 'Payment Method Name'}</th>
                  <th>{locale === 'id' ? 'Kategori Tender' : 'Tender Category'}</th>
                  <th>{locale === 'id' ? 'Status' : 'Status'}</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {paymentMethods.slice((paymentMethodsPage - 1) * paymentMethodsPageSize, paymentMethodsPage * paymentMethodsPageSize).map((pm) => (
                  <tr key={pm.id}>
                    <td><strong>{pm.code}</strong></td>
                    <td>{pm.name}</td>
                    <td><span className="badge badge-neutral">{pm.type}</span></td>
                    <td>
                      {pm.isActive ? (
                        <span className="badge badge-success">{t('common.active')}</span>
                      ) : (
                        <span className="badge badge-danger">{t('common.inactive')}</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '4px 8px', fontSize: '12px' }}
                          onClick={() => handleEditPaymentMethod(pm)}
                          title={locale === 'id' ? 'Edit Metode' : 'Edit Method'}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '4px 8px', fontSize: '12px', color: 'var(--color-danger)' }}
                          onClick={() => handleDeletePaymentMethod(pm)}
                          title={locale === 'id' ? 'Hapus Metode' : 'Delete Method'}
                        >
                          {locale === 'id' ? "Hapus" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {paymentMethods.length > 0 && (
            <Pagination
              currentPage={paymentMethodsPage}
              totalItems={paymentMethods.length}
              pageSize={paymentMethodsPageSize}
              onPageChange={setPaymentMethodsPage}
              onPageSizeChange={setPaymentMethodsPageSize}
              itemLabel={locale === 'id' ? 'metode pembayaran' : 'payment methods'}
            />
          )}
        </div>
      )}

      {/* TAB 3: PAYMENT TERMS */}
      {activeTab === 'terms' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? "Syarat Pembayaran & Jatuh Tempo (Payment Terms)" : "Payment Terms & Due Dates"}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Konfigurasi durasi termin kredit (Cash, NET 7 Hari, NET 30 Hari) untuk pelanggan kredit dan supplier." : "Configure credit term durations (Cash, NET 7 Days, NET 30 Days) for credit customers and suppliers."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingTermId(null);
                setTermForm({ code: `NET-${Date.now().toString().slice(-3)}`, name: '', days: 30, isDefault: false });
                setTermModalOpen(true);
              }}
              className="btn btn-primary btn-sm"
            >
              {locale === 'id' ? "+ Tambah Syarat Bayar" : "+ Add Payment Term"}
            </button>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'Kode' : 'Code'}</th>
                  <th>{locale === 'id' ? 'Nama Termin' : 'Term Name'}</th>
                  <th>{locale === 'id' ? 'Durasi Hari' : 'Duration (Days)'}</th>
                  <th>{locale === 'id' ? 'Status Default' : 'Default Status'}</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {paymentTerms.slice((paymentTermsPage - 1) * paymentTermsPageSize, paymentTermsPage * paymentTermsPageSize).map((pt) => {
                  const daysVal = pt.dueDays !== undefined ? pt.dueDays : (pt.days || 0);
                  return (
                    <tr key={pt.id}>
                      <td><strong>{pt.code}</strong></td>
                      <td>{pt.name}</td>
                      <td><span className="badge badge-primary">{daysVal} {locale === 'id' ? 'Hari' : 'Days'}</span></td>
                      <td>
                        {pt.isDefault ? (
                          <span className="badge badge-success">Default</span>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--text-subtle)' }}>-</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '4px 8px', fontSize: '12px' }}
                            onClick={() => handleEditPaymentTerm(pt)}
                            title={locale === 'id' ? "Edit Syarat Bayar" : "Edit Payment Term"}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '4px 8px', fontSize: '12px', color: 'var(--color-danger)' }}
                            onClick={() => handleDeletePaymentTerm(pt)}
                            title={locale === 'id' ? 'Hapus Syarat Bayar' : 'Delete Payment Term'}
                          >
                            {locale === 'id' ? "Hapus" : "Delete"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {paymentTerms.length > 0 && (
            <Pagination
              currentPage={paymentTermsPage}
              totalItems={paymentTerms.length}
              pageSize={paymentTermsPageSize}
              onPageChange={setPaymentTermsPage}
              onPageSizeChange={setPaymentTermsPageSize}
              itemLabel={locale === 'id' ? 'syarat bayar' : 'payment terms'}
            />
          )}
        </div>
      )}

      {/* TAB 4: SALES CHANNELS / ORDER TYPES */}
      {activeTab === 'channels' && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 style={{ fontSize: '18px' }}>{locale === 'id' ? "Channel Penjualan & Markup Harga" : "Sales Channels & Price Markup"}</h2>
              <p style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {locale === 'id' ? "Konfigurasi markup harga otomatis berdasarkan channel penjualan (Dine In, Take Away, ShopeeFood, GrabFood)." : "Configure automatic price markup per sales channel (Dine In, Take Away, ShopeeFood, GrabFood)."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingChannelId(null);
                setChannelForm({ code: `CH-${Date.now().toString().slice(-4)}`, name: '', basePriceMode: 'BASE_ONLY', markupPercentage: 0, markupAmount: 0 });
                setChannelModalOpen(true);
              }}
              className="btn btn-primary btn-sm"
            >
              {locale === 'id' ? "+ Tambah Channel" : "+ Add Channel"}
            </button>
          </div>

          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{locale === 'id' ? 'Kode' : 'Code'}</th>
                  <th>{locale === 'id' ? 'Nama Channel Penjualan' : 'Sales Channel Name'}</th>
                  <th>{locale === 'id' ? 'Basis Harga Markup' : 'Base Price Mode'}</th>
                  <th>{locale === 'id' ? 'Markup Persentase (%)' : 'Markup Percentage (%)'}</th>
                  <th>{locale === 'id' ? 'Markup Nominal (Rp)' : 'Markup Amount (Rp)'}</th>
                  <th style={{ width: '140px', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {orderTypes.slice((channelsPage - 1) * channelsPageSize, channelsPage * channelsPageSize).map((ot) => {
                  const markupPct = ot.markupPercent !== undefined ? ot.markupPercent : (ot.markupPercentage || 0);
                  const markupAmt = ot.markupAmount || 0;
                  return (
                    <tr key={ot.id}>
                      <td><strong>{ot.code}</strong></td>
                      <td>{ot.name}</td>
                      <td>
                        {ot.basePriceMode === 'BASE_PLUS_TAKEAWAY_FEE' ? (
                          <span className="badge" style={{ backgroundColor: 'var(--color-warning-bg)', color: 'var(--color-warning-text)', fontWeight: 700 }}>
                            {locale === 'id' ? 'Harga Dasar + Kemasan Takeaway' : 'Base + Takeaway Fee'}
                          </span>
                        ) : (
                          <span className="badge badge-neutral">
                            {locale === 'id' ? 'Harga Dasar Saja' : 'Base Price Only'}
                          </span>
                        )}
                      </td>
                      <td>
                        {markupPct > 0 ? (
                          <span className="badge badge-warning">+{markupPct}%</span>
                        ) : markupPct < 0 ? (
                          <span className="badge badge-success">{markupPct}%</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>0%</span>
                        )}
                      </td>
                      <td>
                        {markupAmt > 0 ? (
                          <span className="badge badge-warning">+Rp {markupAmt.toLocaleString()}</span>
                        ) : markupAmt < 0 ? (
                          <span className="badge badge-success">-Rp {Math.abs(markupAmt).toLocaleString()}</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>Rp 0</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '4px 8px', fontSize: '12px' }}
                            onClick={() => handleEditChannel(ot)}
                            title="Edit Channel"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            style={{ padding: '4px 8px', fontSize: '12px', color: 'var(--color-danger)' }}
                            onClick={() => handleDeleteChannel(ot)}
                            title={locale === 'id' ? 'Hapus Channel' : 'Delete Channel'}
                          >
                            {locale === 'id' ? "Hapus" : "Delete"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {orderTypes.length > 0 && (
            <Pagination
              currentPage={channelsPage}
              totalItems={orderTypes.length}
              pageSize={channelsPageSize}
              onPageChange={setChannelsPage}
              onPageSizeChange={setChannelsPageSize}
              itemLabel={locale === 'id' ? 'channel' : 'channels'}
            />
          )}
        </div>
      )}

      {/* TAB 5: APPROVALS & AUTHORIZATION TIERS */}
      {!loading && activeTab === 'approvals' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Top Control Card: Outlet Selector & Global Save */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
              <div>
                <h2 style={{ fontSize: '18px', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {locale === 'id' ? 'Konfigurasi Otorisasi & Tier Approval Per Outlet' : 'Authorization & Multi-Tier Approvals by Outlet'}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                  {locale === 'id'
                    ? 'Tentukan role/jabatan yang berhak menyetujui Purchase Order (PO), penyesuaian stok, transaksi piutang (TOP), serta otorisasi terminal kasir.'
                    : 'Configure authorized roles for Purchase Order (PO) approvals, inventory adjustments, credit sales (TOP), and POS cashier terminal authorizations.'}
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {locale === 'id' ? 'Target Outlet:' : 'Target Outlet:'}
                  </label>
                  <select
                    className="form-select"
                    style={{ minWidth: '220px', fontWeight: 600 }}
                    value={selectedOutletId}
                    onChange={(e) => loadApprovalSettingsForOutlet(e.target.value)}
                  >
                    <option value="ALL">{locale === 'id' ? 'Semua Outlet (Default Organisasi)' : 'All Outlets (Organization Default)'}</option>
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.code})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveApprovalSettings}
                  disabled={isSavingApprovals}
                >
                  {isSavingApprovals
                    ? (locale === 'id' ? 'Menyimpan...' : 'Saving...')
                    : (locale === 'id' ? 'Simpan Pengaturan Otorisasi' : 'Save Authorization Settings')}
                </button>
              </div>
            </div>

            <div style={{ marginTop: '14px', padding: '10px 14px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span>ℹ️</span>
              <span>
                {locale === 'id' ? 'Saat ini mengonfigurasi: ' : 'Currently configuring: '}
                <strong style={{ color: 'var(--color-primary)' }}>
                  {selectedOutletId === 'ALL'
                    ? (locale === 'id'
                        ? 'Default Global Organisasi (Berlaku untuk semua outlet yang tidak memiliki setting khusus)'
                        : 'Organization Global Default (Applies to all outlets without specific overrides)')
                    : (locale === 'id'
                        ? `Outlet Spesifik: ${outlets.find((o) => o.id === selectedOutletId)?.name || selectedOutletId}`
                        : `Specific Outlet: ${outlets.find((o) => o.id === selectedOutletId)?.name || selectedOutletId}`)}
                </strong>
              </span>
            </div>
          </div>

          {/* Helper Function for Role Multi Select */}
          {(() => {
            const cur = sanitizeApprovalSettings(approvalSettings);
            const isLocked = selectedOutletId !== 'ALL' && !cur.useCustom;

            const renderRoleSelector = (
              selectedRoles: string[],
              onChange: (roles: string[]) => void,
              title = locale === 'id' ? 'Pilih Role yang Berhak Memberi Otorisasi:' : 'Select Authorized Roles:',
              disabled = false
            ) => {
              const toggleRole = (code: string) => {
                if (disabled) return;
                if (selectedRoles.includes(code)) {
                  onChange(selectedRoles.filter((c) => c !== code));
                } else {
                  onChange([...selectedRoles, code]);
                }
              };

              return (
                <div style={{ marginTop: '10px', opacity: disabled ? 0.65 : 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)' }}>{title}</span>
                    {!disabled && (
                      <div style={{ display: 'flex', gap: '6px', fontSize: '11px' }}>
                        <button
                          type="button"
                          onClick={() => onChange(availableRoles.map((r) => r.code))}
                          style={{ background: 'none', border: 'none', color: 'var(--color-primary)', cursor: 'pointer', padding: 0 }}
                        >
                          {locale === 'id' ? 'Pilih Semua' : 'Select All'}
                        </button>
                        <span style={{ color: 'var(--border-subtle)' }}>|</span>
                        <button
                          type="button"
                          onClick={() => onChange([])}
                          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
                        >
                          {locale === 'id' ? 'Hapus Semua' : 'Clear All'}
                        </button>
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {availableRoles.map((r) => {
                      const isSelected = selectedRoles.includes(r.code);
                      return (
                        <button
                          key={r.code}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleRole(r.code)}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '16px',
                            fontSize: '11px',
                            fontWeight: isSelected ? 600 : 400,
                            border: isSelected ? '1px solid var(--color-primary)' : '1px solid var(--border-subtle)',
                            background: isSelected ? 'rgba(14, 165, 233, 0.15)' : 'var(--bg-canvas)',
                            color: isSelected ? 'var(--color-primary)' : 'var(--text-muted)',
                            cursor: disabled ? 'not-allowed' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span>{isSelected ? '✓' : '+'}</span>
                          <span>{r.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            };

            return (
              <div>
                {/* Outlet Mode Selector Banner (Hanya muncul jika memilih outlet spesifik) */}
                {selectedOutletId !== 'ALL' && (
                  <div
                    style={{
                      marginBottom: '20px',
                      padding: '16px 20px',
                      background: cur.useCustom ? 'rgba(14, 165, 233, 0.08)' : 'var(--bg-subtle)',
                      borderRadius: 'var(--radius-md)',
                      border: cur.useCustom ? '1.5px solid rgba(14, 165, 233, 0.4)' : '1px solid var(--border-subtle)',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '14px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '18px' }}>{cur.useCustom ? '⚙️' : '🌐'}</span>
                          <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                            {locale === 'id'
                              ? `Mode Pengaturan: ${outlets.find((o) => o.id === selectedOutletId)?.name || 'Outlet'}`
                              : `Configuration Mode: ${outlets.find((o) => o.id === selectedOutletId)?.name || 'Outlet'}`}
                          </h4>
                          <span
                            className="badge"
                            style={{
                              fontSize: '11px',
                              padding: '2px 8px',
                              borderRadius: '12px',
                              background: cur.useCustom ? 'rgba(14, 165, 233, 0.2)' : 'rgba(100, 116, 139, 0.2)',
                              color: cur.useCustom ? 'var(--color-primary)' : 'var(--text-muted)',
                            }}
                          >
                            {cur.useCustom
                              ? (locale === 'id' ? 'Pengaturan Khusus Outlet' : 'Outlet Custom Override')
                              : (locale === 'id' ? 'Mewarisi Default Perusahaan' : 'Inherits Company Default')}
                          </span>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                          {locale === 'id'
                            ? 'Pilih apakah outlet ini menggunakan konfigurasi standar perusahaan atau memiliki hak otorisasi tersendiri.'
                            : 'Select whether this outlet follows company standard defaults or maintains dedicated custom authorization rules.'}
                        </p>
                      </div>

                      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, useCustom: false };
                            })
                          }
                          className={`btn ${!cur.useCustom ? 'btn-primary' : 'btn-outline'}`}
                          style={{ fontSize: '12px', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                          {locale === 'id' ? 'Ikuti Default Perusahaan' : 'Follow Company Default'}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, useCustom: true };
                            })
                          }
                          className={`btn ${cur.useCustom ? 'btn-primary' : 'btn-outline'}`}
                          style={{ fontSize: '12px', padding: '8px 16px', display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                          {locale === 'id' ? 'Gunakan Settingan Outlet Khusus' : 'Use Custom Outlet Settings'}
                        </button>
                      </div>
                    </div>

                    {!cur.useCustom && (
                      <div
                        style={{
                          marginTop: '14px',
                          padding: '10px 14px',
                          background: 'var(--bg-canvas)',
                          borderRadius: '6px',
                          fontSize: '12px',
                          color: 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          border: '1px dashed var(--border-subtle)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span>
                            {locale === 'id'
                              ? 'Nilai di bawah ini adalah preview dari pengaturan default perusahaan. Form terkunci untuk menghindari perubahan tidak sengaja.'
                              : 'The values below preview company default settings. The form is locked to prevent accidental modifications.'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, useCustom: true };
                            })
                          }
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--color-primary)',
                            cursor: 'pointer',
                            fontSize: '12px',
                            fontWeight: 700,
                            textDecoration: 'underline',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {locale === 'id' ? 'Buka Kunci / Edit Khusus Outlet Ini →' : 'Unlock / Edit Specifically for This Outlet →'}
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '20px' }}>
                  {/* ======================================================== */}
                  {/* SEKSI 1: PEMBELIAN & HUTANG DAGANG (PROCUREMENT & AP)    */}
                  {/* ======================================================== */}
                  <div style={{ gridColumn: '1 / -1', marginTop: '8px', marginBottom: '-6px' }}>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {locale === 'id' ? 'Pembelian & Hutang Dagang (Procurement & AP)' : 'Procurement & Accounts Payable (AP)'}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                      {locale === 'id'
                        ? 'Pemisahan kewenangan antara Otorisasi Pembelian, Finansial Tagihan (Accounting), dan Penanganan Fisik Barang (Operasional Gudang).'
                        : 'Segregation of duties between Purchasing Authorization, Vendor Billing Finance (Accounting), and Physical Goods Movement (Warehouse Operations).'}
                    </p>
                  </div>

                  {/* 1.1: PO Approval Tier (Purchasing / Manager) */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-primary" style={{ fontSize: '10px' }}>PURCHASING</span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Approval Purchase Order (PO)' : 'Purchase Order (PO) Approval'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi persetujuan pesanan pembelian PO kepada supplier sebelum penerimaan barang (GRN).'
                              : 'Authorization to approve purchase orders to suppliers before goods receipt (GRN).'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.poApproval.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, poApproval: { ...s.poApproval, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.poApproval.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        <div className="form-group">
                          <label className="form-label" style={{ fontWeight: 600 }}>
                            {locale === 'id' ? 'Batas Nominal Wajib Approval (Threshold Rp)' : 'Mandatory Approval Threshold (IDR)'}
                          </label>
                          <input
                            type="number"
                            disabled={isLocked}
                            className="form-input"
                            placeholder={locale === 'id' ? '0 = Seluruh nominal wajib approval' : '0 = All order amounts require approval'}
                            value={cur.poApproval.thresholdAmount}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, poApproval: { ...s.poApproval, thresholdAmount: parseFloat(e.target.value) || 0 } };
                              })
                            }
                          />
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                            {locale === 'id'
                              ? 'PO dengan total di atas nominal ini wajib disetujui oleh role terpilih.'
                              : 'Purchase orders equal to or above this amount must be approved by designated roles.'}
                          </p>
                        </div>

                        {renderRoleSelector(
                          cur.poApproval.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, poApproval: { ...s.poApproval, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Menyetujui PO:' : 'Roles Authorized to Approve PO:',
                          isLocked
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '16px', padding: '8px 12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Staf purchasing dapat membuat draft PO, namun hanya role di atas yang dapat menekan tombol Approve.'
                        : 'Purchasing staff can create draft POs, but only designated roles above can click Approve.'}
                    </div>
                  </div>

                  {/* 1.2: Batal Tagihan Vendor / Void Bill AP (Team Accounting) */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-warning" style={{ fontSize: '10px' }}>ACCOUNTING</span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Batal Tagihan Vendor (Void Bill / AP)' : 'Void Vendor Bill / AP Payment'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi pembatalan dokumen Faktur Pembelian (Vendor Bill) dan pelunasan Hutang Dagang (AP).'
                              : 'Authorization for voiding vendor bills and accounts payable payment allocations.'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.poBillVoid.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, poBillVoid: { ...s.poBillVoid, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.poBillVoid.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          {locale === 'id'
                            ? 'Membatalkan tagihan vendor resmi wajib diverifikasi menggunakan PIN Supervisor dari role Accounting / Finance berikut:'
                            : 'Voiding official vendor bills requires verification using a supervisor PIN from the following Accounting / Finance roles:'}
                        </p>

                        {renderRoleSelector(
                          cur.poBillVoid.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, poBillVoid: { ...s.poBillVoid, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Memberi PIN Batal Tagihan (AP):' : 'Roles Authorized for AP Void PIN:',
                          isLocked
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '16px', padding: '8px 12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Mengamankan buku besar hutang dagang dari pembatalan tagihan sepihak tanpa persetujuan tim akuntansi.'
                        : 'Safeguards accounts payable ledger against unilateral bill cancellations without accounting approval.'}
                    </div>
                  </div>

                  {/* 1.3: Retur Pembelian ke Supplier (Team Operation & Gudang) */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-success" style={{ fontSize: '10px' }}>
                              {locale === 'id' ? 'OPERASIONAL / GUDANG' : 'OPERATIONS / WAREHOUSE'}
                            </span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Retur Pembelian ke Supplier (Purchase Return)' : 'Supplier Purchase Return'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi pengembalian fisik barang cacat/rusak ke vendor & pengurangan stok gudang.'
                              : 'Authorization for returning defective goods to vendors and warehouse inventory deduction.'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.purchaseReturn.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, purchaseReturn: { ...s.purchaseReturn, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.purchaseReturn.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          {locale === 'id'
                            ? 'Penerbitan Nota Retur Pembelian dan pengeluaran fisik barang dari gudang wajib diotorisasi oleh role berikut:'
                            : 'Issuing purchase return notes and physically dispatching items from warehouse requires authorization from:'}
                        </p>

                        {renderRoleSelector(
                          cur.purchaseReturn.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, purchaseReturn: { ...s.purchaseReturn, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Mengotorisasi Retur Pembelian:' : 'Roles Authorized for Purchase Return:',
                          isLocked
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '16px', padding: '8px 12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Memastikan barang yang keluar untuk retur fisik telah diverifikasi oleh kepala gudang/operasional.'
                        : 'Ensures goods dispatched for return have been verified by warehouse/operations supervisors.'}
                    </div>
                  </div>

                  {/* ======================================================== */}
                  {/* SEKSI 2: PENJUALAN & PIUTANG PELANGGAN (SALES & AR)      */}
                  {/* ======================================================== */}
                  <div style={{ gridColumn: '1 / -1', marginTop: '16px', marginBottom: '-6px' }}>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {locale === 'id' ? 'Penjualan & Piutang Pelanggan (Sales & AR)' : 'Sales & Accounts Receivable (AR)'}
                    </h3>
                    <p style={{ fontSize: '12px', color: 'var(--text-muted)', margin: '2px 0 0' }}>
                      {locale === 'id'
                        ? 'Pemisahan kewenangan antara Penjualan Komersial, Pembatalan Faktur Piutang (Accounting), dan Retur Fisik Barang (Operasional).'
                        : 'Segregation of duties between Commercial Sales, Invoice Void Accounting, and Physical Goods Returns (Operations).'}
                    </p>
                  </div>

                  {/* 2.1: Transaksi TOP / Kredit (Sales & Commercial) */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-primary" style={{ fontSize: '10px' }}>SALES</span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Transaksi TOP (Penjualan Kredit / Tempo)' : 'Customer Credit / Term of Payment (TOP)'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi PIN Supervisor saat penerbitan pesanan penjualan bertempo / kredit pelanggan.'
                              : 'Supervisor PIN authorization for orders issued on customer payment terms (TOP) or credit limit override.'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.topTransaction.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, topTransaction: { ...s.topTransaction, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.topTransaction.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          {locale === 'id'
                            ? 'Checkout pesanan kredit pelanggan TOP wajib diverifikasi menggunakan PIN dari salah satu role berikut:'
                            : 'Checking out credit term sales orders requires PIN authorization from one of the following roles:'}
                        </p>

                        {renderRoleSelector(
                          cur.topTransaction.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, topTransaction: { ...s.topTransaction, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Memberi PIN Otorisasi TOP:' : 'Roles Authorized for TOP PIN Authorization:',
                          isLocked
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '16px', padding: '8px 12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Mengontrol risiko piutang dagang tak tertagih dengan validasi otorisasi dari pejabat berwenang.'
                        : 'Mitigates uncollectible debt exposure through authorized supervisor oversight.'}
                    </div>
                  </div>

                  {/* 2.2: Batal Faktur Penjualan / Void Sales Invoice (Team Accounting) */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-warning" style={{ fontSize: '10px' }}>ACCOUNTING</span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Batal Faktur Penjualan (Void Invoice / AR)' : 'Void Sales Invoice / AR Payment'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi pembatalan dokumen Faktur Penjualan resmi dan pencatatan Piutang Dagang (AR).'
                              : 'Authorization for voiding official sales invoices and accounts receivable settlement records.'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.topInvoiceVoid.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, topInvoiceVoid: { ...s.topInvoiceVoid, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.topInvoiceVoid.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          {locale === 'id'
                            ? 'Membatalkan Faktur Penjualan TOP resmi wajib diverifikasi menggunakan PIN dari role Accounting berikut:'
                            : 'Canceling official sales invoices and AR records requires PIN verification from the following Accounting roles:'}
                        </p>

                        {renderRoleSelector(
                          cur.topInvoiceVoid.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, topInvoiceVoid: { ...s.topInvoiceVoid, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Memberi PIN Batal Faktur (AR):' : 'Roles Authorized for Invoice Void PIN:',
                          isLocked
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '16px', padding: '8px 12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Menjamin integritas piutang dan pencatatan audit trail pembatalan dokumen invoice resmi.'
                        : 'Guarantees receivable ledger integrity and audit trail for official invoice cancellations.'}
                    </div>
                  </div>

                  {/* 2.3: Retur Penjualan & Nota Kredit (Team Operation & Gudang) */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-success" style={{ fontSize: '10px' }}>
                              {locale === 'id' ? 'OPERASIONAL / GUDANG' : 'OPERATIONS / WAREHOUSE'}
                            </span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Retur Penjualan (Sales Return)' : 'Customer Sales Return'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi retur pesanan backoffice (SO TOP / penjualan langsung): penerimaan kembali barang dari pelanggan & pengembalian stok ke gudang. Retur transaksi kasir POS diatur di kartu Void Transaksi & Retur Kasir.'
                              : 'Authorization for returns of back-office orders (credit SO / direct sale): accepting items back and restocking. Returns of POS cashier transactions follow the Transaction Void & Cashier Return card.'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.salesReturn.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, salesReturn: { ...s.salesReturn, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.salesReturn.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          {locale === 'id'
                            ? 'Penerbitan Nota Retur Penjualan dan restock fisik barang ke gudang wajib diotorisasi oleh role berikut:'
                            : 'Issuing sales return notes and restocking warehouse inventory requires authorization from:'}
                        </p>

                        {renderRoleSelector(
                          cur.salesReturn.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, salesReturn: { ...s.salesReturn, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Mengotorisasi Retur Penjualan:' : 'Roles Authorized for Sales Return:',
                          isLocked
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '16px', padding: '8px 12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Memastikan kondisi fisik barang yang diretur telah dicek oleh tim operasional gudang sebelum stok dipulihkan.'
                        : 'Ensures returned item physical condition is verified by warehouse team before restock.'}
                    </div>
                  </div>

                  {/* 2.4: Nota Kredit Pelanggan */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-warning" style={{ fontSize: '10px' }}>
                              {locale === 'id' ? 'KEUANGAN / PIUTANG' : 'FINANCE / RECEIVABLES'}
                            </span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Nota Kredit Pelanggan' : 'Customer Credit Note'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Persetujuan nota kredit (potongan/koreksi piutang pelanggan). Bila aktif, hanya role berikut yang dapat menyetujui langsung; pengguna lain wajib PIN dari role tersebut. Bila nonaktif, pemegang izin keuangan dapat menyetujui tanpa PIN.'
                              : 'Approval of credit notes (customer receivable reductions/corrections). When active, only the roles below can approve directly; other users need a PIN from one of these roles. When inactive, finance permission holders can approve without a PIN.'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.creditNote.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, creditNote: { ...s.creditNote, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.creditNote.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        {renderRoleSelector(
                          cur.creditNote.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, creditNote: { ...s.creditNote, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Menyetujui Nota Kredit:' : 'Roles Authorized to Approve Credit Notes:',
                          isLocked
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ======================================================== */}
                  {/* SEKSI 3: INVENTORY & MANAJEMEN STOK GUDANG               */}
                  {/* ======================================================== */}
                  <div style={{ gridColumn: '1 / -1', marginTop: '16px', marginBottom: '-6px' }}>
                    <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {locale === 'id' ? 'Manajemen Stok & Fisik Barang (Inventory Operations)' : 'Inventory & Physical Stock Operations'}
                    </h3>
                  </div>

                  {/* 3.1: Stock Adjustment PIN */}
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', opacity: isLocked ? 0.75 : 1 }}>
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '8px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span className="badge badge-success" style={{ fontSize: '10px' }}>
                              {locale === 'id' ? 'GUDANG & LOGISTIK' : 'WAREHOUSE & LOGISTICS'}
                            </span>
                            <h4 style={{ fontSize: '15px', fontWeight: 700, margin: 0 }}>
                              {locale === 'id' ? 'Penyesuaian Stok & Opname (Stock Adjustment)' : 'Stock Adjustment & Opname PIN'}
                            </h4>
                          </div>
                          <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi PIN Supervisor saat koreksi barang rusak/hilang/hasil stok opname.'
                              : 'Supervisor PIN authorization for damaged/lost inventory corrections or stock opname variance.'}
                          </p>
                        </div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.stockAdjustment.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return { ...s, stockAdjustment: { ...s.stockAdjustment, required: e.target.checked } };
                              })
                            }
                            style={{ width: '16px', height: '16px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600 }}>
                            {cur.stockAdjustment.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                          </span>
                        </label>
                      </div>

                      <div style={{ marginTop: '12px' }}>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px' }}>
                          {locale === 'id'
                            ? 'Setiap mutasi stok manual dan koreksi stok opname wajib memasukkan PIN otorisasi dari salah satu role berikut:'
                            : 'Every manual inventory adjustment and opname reconciliation requires PIN authorization from:'}
                        </p>

                        {renderRoleSelector(
                          cur.stockAdjustment.allowedRoleCodes,
                          (roles) =>
                            setApprovalSettings((prev) => {
                              const s = sanitizeApprovalSettings(prev);
                              return { ...s, stockAdjustment: { ...s.stockAdjustment, allowedRoleCodes: roles } };
                            }),
                          locale === 'id' ? 'Role yang Berhak Memberi PIN Koreksi Stok:' : 'Roles Authorized for Stock Adjustment PIN:',
                          isLocked
                        )}
                      </div>
                    </div>

                    <div style={{ marginTop: '16px', padding: '8px 12px', background: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                      {locale === 'id'
                        ? 'Mencegah kecurangan atau manipulasi quantity stok fisik tanpa otorisasi penanggung jawab gudang/toko.'
                        : 'Prevents inventory manipulation or shrinkage cover-ups without store/warehouse manager approval.'}
                    </div>
                  </div>

                  {/* ======================================================== */}
                  {/* SEKSI 4: KASIR & TERMINAL POS (FRONTLINER)               */}
                  {/* ======================================================== */}
                  <div className="card" style={{ gridColumn: '1 / -1', marginTop: '10px', opacity: isLocked ? 0.75 : 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span className="badge badge-neutral" style={{ fontSize: '10px' }}>POS FRONTLINER</span>
                          <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                            {locale === 'id' ? 'Otorisasi Terminal Kasir Retail (POS Policy)' : 'Retail POS Terminal Authorization (POS Policy)'}
                          </h3>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                          {locale === 'id'
                            ? 'Konfigurasi otorisasi instan di kasir toko (Void kasir cepat, refund langsung di kasir, buka/tutup shift, dan selisih kas).'
                            : 'Configure instant point-of-sale cashier authorizations (quick void, refunds, opening/closing shifts, and cash variance).'}
                        </p>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', marginTop: '12px' }}>
                      {/* Policy Card 1: Void & Refund */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: isLocked ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.posAuth.voidRefund.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  posAuth: {
                                    ...s.posAuth,
                                    voidRefund: { ...s.posAuth.voidRefund, required: e.target.checked },
                                  },
                                };
                              })
                            }
                          />
                          <span>1. {locale === 'id' ? 'Void Transaksi & Retur Kasir' : 'Transaction Void & Cashier Return'}</span>
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', marginLeft: '22px' }}>
                          {locale === 'id'
                            ? 'Memerlukan PIN / Otorisasi Supervisor untuk void transaksi kasir dan retur atas transaksi kasir POS. Pengguna tanpa izin peran Void (pos.void) / Retur (pos.return) selalu wajib PIN meskipun kebijakan ini nonaktif.'
                            : 'Requires Supervisor PIN authorization to void cashier transactions and to return items from POS cashier transactions. Users without the Void (pos.void) / Return (pos.return) role permission always need a PIN, even when this policy is inactive.'}
                        </p>
                        {cur.posAuth.voidRefund.required && (
                          <div style={{ marginLeft: '22px' }}>
                            {renderRoleSelector(
                              cur.posAuth.voidRefund.allowedRoleCodes,
                              (roles) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    posAuth: {
                                      ...s.posAuth,
                                      voidRefund: { ...s.posAuth.voidRefund, allowedRoleCodes: roles },
                                    },
                                  };
                                }),
                              locale === 'id' ? 'Role yang berhak otorisasi Void & Retur:' : 'Roles authorized for Void & Refund:',
                              isLocked
                            )}
                          </div>
                        )}
                      </div>

                      {/* Policy Card 2: Open Shift / Session */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: isLocked ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.posAuth.openSession.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  posAuth: {
                                    ...s.posAuth,
                                    openSession: { ...s.posAuth.openSession, required: e.target.checked },
                                  },
                                };
                              })
                            }
                          />
                          <span>2. {locale === 'id' ? 'Buka Sesi Kasir (Open Shift)' : 'Open Cashier Shift (Open Shift)'}</span>
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', marginLeft: '22px' }}>
                          {locale === 'id'
                            ? 'Wajib otorisasi supervisor sebelum kasir dapat membuka modal awal & memulai shift baru.'
                            : 'Requires supervisor authorization before cashier can input opening float and start shift.'}
                        </p>
                        {cur.posAuth.openSession.required && (
                          <div style={{ marginLeft: '22px' }}>
                            {renderRoleSelector(
                              cur.posAuth.openSession.allowedRoleCodes,
                              (roles) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    posAuth: {
                                      ...s.posAuth,
                                      openSession: { ...s.posAuth.openSession, allowedRoleCodes: roles },
                                    },
                                  };
                                }),
                              locale === 'id' ? 'Role yang berhak otorisasi Buka Shift:' : 'Roles authorized for Open Shift:',
                              isLocked
                            )}
                          </div>
                        )}
                      </div>

                      {/* Policy Card 3: Close Shift / Session */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: isLocked ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.posAuth.closeSession.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  posAuth: {
                                    ...s.posAuth,
                                    closeSession: { ...s.posAuth.closeSession, required: e.target.checked },
                                  },
                                };
                              })
                            }
                          />
                          <span>3. {locale === 'id' ? 'Tutup Sesi Kasir (Close Shift / X-Report)' : 'Close Cashier Shift (Close Shift / X-Report)'}</span>
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', marginLeft: '22px' }}>
                          {locale === 'id'
                            ? 'Wajib otorisasi supervisor pada setiap proses penutupan shift kasir.'
                            : 'Requires supervisor authorization on all cashier shift closing procedures.'}
                        </p>
                        {cur.posAuth.closeSession.required && (
                          <div style={{ marginLeft: '22px' }}>
                            {renderRoleSelector(
                              cur.posAuth.closeSession.allowedRoleCodes,
                              (roles) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    posAuth: {
                                      ...s.posAuth,
                                      closeSession: { ...s.posAuth.closeSession, allowedRoleCodes: roles },
                                    },
                                  };
                                }),
                              locale === 'id' ? 'Role yang berhak otorisasi Tutup Shift:' : 'Roles authorized for Close Shift:',
                              isLocked
                            )}
                          </div>
                        )}
                      </div>

                      {/* Policy Card 4: Discrepancy Only Shift Close Guard */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: isLocked ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.posAuth.discrepancyOnly.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  posAuth: {
                                    ...s.posAuth,
                                    discrepancyOnly: { ...s.posAuth.discrepancyOnly, required: e.target.checked },
                                  },
                                };
                              })
                            }
                          />
                          <span>4. {locale === 'id' ? 'Selisih Kas Saat Tutup Sesi (Z-Report)' : 'Cash Discrepancy at Session Close (Z-Report)'}</span>
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', marginLeft: '22px' }}>
                          {locale === 'id'
                            ? 'Wajib otorisasi supervisor bila terdapat selisih antara kas fisik di laci dengan sistem.'
                            : 'Mandatory supervisor authorization if physical drawer cash differs from expected system cash.'}
                        </p>
                        {cur.posAuth.discrepancyOnly.required && (
                          <div style={{ marginLeft: '22px' }}>
                            {renderRoleSelector(
                              cur.posAuth.discrepancyOnly.allowedRoleCodes,
                              (roles) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    posAuth: {
                                      ...s.posAuth,
                                      discrepancyOnly: { ...s.posAuth.discrepancyOnly, allowedRoleCodes: roles },
                                    },
                                  };
                                }),
                              locale === 'id' ? 'Role yang berhak otorisasi Selisih Kas:' : 'Roles authorized for Cash Discrepancy:',
                              isLocked
                            )}
                          </div>
                        )}
                      </div>

                      {/* Policy Card 5: Cash In / Cash Out */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: isLocked ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 700 }}>
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={cur.posAuth.cashAdjust.required}
                            onChange={(e) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  posAuth: {
                                    ...s.posAuth,
                                    cashAdjust: { ...s.posAuth.cashAdjust, required: e.target.checked },
                                  },
                                };
                              })
                            }
                          />
                          <span>5. {locale === 'id' ? 'Kas Masuk / Kas Keluar Sesi' : 'Session Cash In / Cash Out'}</span>
                        </label>
                        <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px', marginLeft: '22px' }}>
                          {locale === 'id'
                            ? 'Wajib otorisasi saat mencatat kas masuk/keluar laci (petty cash, tambah modal kembalian). Pelaku dengan role berikut boleh langsung; lainnya wajib PIN.'
                            : 'Requires authorization when recording drawer cash in/out (petty cash, change float). Users with the roles below may proceed directly; others need a PIN.'}
                        </p>
                        {cur.posAuth.cashAdjust.required && (
                          <div style={{ marginLeft: '22px' }}>
                            {renderRoleSelector(
                              cur.posAuth.cashAdjust.allowedRoleCodes,
                              (roles) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    posAuth: {
                                      ...s.posAuth,
                                      cashAdjust: { ...s.posAuth.cashAdjust, allowedRoleCodes: roles },
                                    },
                                  };
                                }),
                              locale === 'id' ? 'Role yang berhak otorisasi Kas Masuk/Keluar:' : 'Roles authorized for Cash In/Out:',
                              isLocked
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ======================================================== */}
                  {/* SEKSI 5: LOGISTIK, PERMINTAAN BARANG & RANTAI PASOK      */}
                  {/* ======================================================== */}
                  <div className="card" style={{ gridColumn: '1 / -1', marginTop: '10px', opacity: isLocked ? 0.75 : 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span className="badge badge-primary" style={{ fontSize: '10px' }}>LOGISTICS & SUPPLY CHAIN</span>
                          <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0 }}>
                            {locale === 'id' ? 'Otorisasi Rantai Pasok, Permintaan Toko ke DC & Retur Cabang' : 'Supply Chain, Store Requisitions & Branch Return Authorization'}
                          </h3>
                        </div>
                        <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                          {locale === 'id'
                            ? 'Konfigurasi otorisasi bertingkat (Dual Role Approval Level 1 Toko & Level 2 DC), validasi ganda retur antar-cabang, dan hak lapor gagal kirim armada.'
                            : 'Configure multi-level dual role approvals (Level 1 Store & Level 2 DC), dual validation for returns, and fleet delivery failure incident reporting.'}
                        </p>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '16px', marginTop: '12px' }}>
                      {/* Sub-Card 1: Permintaan Barang - Level 1 Toko */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                          <div>
                            <span className="badge badge-warning" style={{ fontSize: '9px', marginBottom: '4px' }}>LEVEL 1 APPROVAL</span>
                            <h4 style={{ fontSize: '13px', fontWeight: 700, margin: '2px 0' }}>
                              {locale === 'id' ? 'Supervisor Outlet Peminta' : 'Requester Store Supervisor'}
                            </h4>
                            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                              {locale === 'id'
                                ? 'Persetujuan internal toko peminta sebelum pengajuan diteruskan ke gudang pusat (DC).'
                                : 'Store internal approval before request is forwarded to Distribution Center.'}
                            </p>
                          </div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer' }}>
                            <input
                              type="checkbox"
                              disabled={isLocked}
                              checked={cur.stockRequisition.requesterApproval.required}
                              onChange={(e) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    stockRequisition: {
                                      ...s.stockRequisition,
                                      requesterApproval: { ...s.stockRequisition.requesterApproval, required: e.target.checked },
                                    },
                                  };
                                })
                              }
                            />
                            <span style={{ fontSize: '12px', fontWeight: 600 }}>
                              {cur.stockRequisition.requesterApproval.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                            </span>
                          </label>
                        </div>

                        {cur.stockRequisition.requesterApproval.required && (
                          <div style={{ marginTop: '12px', borderTop: '1px dashed var(--border-subtle)', paddingTop: '10px' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer', marginBottom: '10px' }}>
                              <input
                                type="checkbox"
                                disabled={isLocked}
                                checked={cur.stockRequisition.requesterApproval.requirePin}
                                onChange={(e) =>
                                  setApprovalSettings((prev) => {
                                    const s = sanitizeApprovalSettings(prev);
                                    return {
                                      ...s,
                                      stockRequisition: {
                                        ...s.stockRequisition,
                                        requesterApproval: { ...s.stockRequisition.requesterApproval, requirePin: e.target.checked },
                                      },
                                    };
                                  })
                                }
                              />
                              <span style={{ fontSize: '11.5px', fontWeight: 600 }}>
                                {locale === 'id' ? 'Wajib Masukkan PIN Supervisor Toko' : 'Mandatory Store Supervisor PIN'}
                              </span>
                            </label>

                            {renderRoleSelector(
                              cur.stockRequisition.requesterApproval.allowedRoleCodes,
                              (roles) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    stockRequisition: {
                                      ...s.stockRequisition,
                                      requesterApproval: { ...s.stockRequisition.requesterApproval, allowedRoleCodes: roles },
                                    },
                                  };
                                }),
                              locale === 'id' ? 'Role Berhak Otorisasi Level 1:' : 'Roles Authorized for Level 1:',
                              isLocked
                            )}
                          </div>
                        )}
                      </div>

                      {/* Sub-Card 2: Permintaan Barang - Level 2 DC */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                          <div>
                            <span className="badge badge-primary" style={{ fontSize: '9px', marginBottom: '4px' }}>LEVEL 2 APPROVAL</span>
                            <h4 style={{ fontSize: '13px', fontWeight: 700, margin: '2px 0' }}>
                              {locale === 'id' ? 'Kepala Gudang / Logistik DC' : 'DC Warehouse / Logistics Head'}
                            </h4>
                            <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                              {locale === 'id'
                                ? 'Pemeriksaan stok fisik pusat, alokasi qty disetujui & generate otomatis Dual Document.'
                                : 'DC inventory availability check, approved qty allocation & atomic Dual Document generation.'}
                            </p>
                          </div>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: isLocked ? 'not-allowed' : 'pointer' }}>
                            <input
                              type="checkbox"
                              disabled={isLocked}
                              checked={cur.stockRequisition.senderApproval.required}
                              onChange={(e) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    stockRequisition: {
                                      ...s.stockRequisition,
                                      senderApproval: { ...s.stockRequisition.senderApproval, required: e.target.checked },
                                    },
                                  };
                                })
                              }
                            />
                            <span style={{ fontSize: '12px', fontWeight: 600 }}>
                              {cur.stockRequisition.senderApproval.required ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                            </span>
                          </label>
                        </div>

                        {cur.stockRequisition.senderApproval.required && (
                          <div style={{ marginTop: '12px', borderTop: '1px dashed var(--border-subtle)', paddingTop: '10px' }}>
                            {renderRoleSelector(
                              cur.stockRequisition.senderApproval.allowedRoleCodes,
                              (roles) =>
                                setApprovalSettings((prev) => {
                                  const s = sanitizeApprovalSettings(prev);
                                  return {
                                    ...s,
                                    stockRequisition: {
                                      ...s.stockRequisition,
                                      senderApproval: { ...s.stockRequisition.senderApproval, allowedRoleCodes: roles },
                                    },
                                  };
                                }),
                              locale === 'id' ? 'Role Berhak Otorisasi Level 2 (DC):' : 'Roles Authorized for Level 2 (DC):',
                              isLocked
                            )}
                          </div>
                        )}
                      </div>

                      {/* Sub-Card 3: Retur Barang Antar-Cabang Dual Validation */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <div>
                          <span className="badge badge-neutral" style={{ fontSize: '9px', marginBottom: '4px' }}>DUAL VALIDATION</span>
                          <h4 style={{ fontSize: '13px', fontWeight: 700, margin: '2px 0' }}>
                            {locale === 'id' ? 'Retur Barang Antar-Cabang' : 'Inter-Branch Stock Return'}
                          </h4>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                            {locale === 'id'
                              ? 'Validasi ganda: Toko memotong stok saat kirim retur -> DC menambah stok saat terima fisik retur.'
                              : 'Dual validation: Store deducts stock on return dispatch -> DC adds stock on return physical receipt.'}
                          </p>
                        </div>

                        <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '10px', borderTop: '1px dashed var(--border-subtle)', paddingTop: '10px' }}>
                          {renderRoleSelector(
                            cur.interBranchReturn.storeValidation.allowedRoleCodes,
                            (roles) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  interBranchReturn: {
                                    ...s.interBranchReturn,
                                    storeValidation: { ...s.interBranchReturn.storeValidation, allowedRoleCodes: roles },
                                  },
                                };
                              }),
                            locale === 'id' ? 'Role Validasi Kirim Retur (Toko):' : 'Store Return Dispatch Validation Roles:',
                            isLocked
                          )}

                          {renderRoleSelector(
                            cur.interBranchReturn.dcValidation.allowedRoleCodes,
                            (roles) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  interBranchReturn: {
                                    ...s.interBranchReturn,
                                    dcValidation: { ...s.interBranchReturn.dcValidation, allowedRoleCodes: roles },
                                  },
                                };
                              }),
                            locale === 'id' ? 'Role Validasi Terima Retur (DC):' : 'DC Return Receipt Validation Roles:',
                            isLocked
                          )}
                        </div>
                      </div>

                      {/* Sub-Card 4: Lapor Gagal Kirim Armada */}
                      <div style={{ padding: '14px', background: 'var(--bg-surface)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)' }}>
                        <div>
                          <span className="badge badge-danger" style={{ fontSize: '9px', marginBottom: '4px' }}>INCIDENT REPORT</span>
                          <h4 style={{ fontSize: '13px', fontWeight: 700, margin: '2px 0' }}>
                            {locale === 'id' ? 'Pelaporan Gagal Kirim Armada' : 'Delivery Failure Incident Reporting'}
                          </h4>
                          <p style={{ fontSize: '11px', color: 'var(--text-muted)', margin: 0 }}>
                            {locale === 'id'
                              ? 'Otorisasi pelaporan barang rusak/hilang di jalan sebelum toko menerima, dengan pengembalian otomatis stok ke DC.'
                              : 'Authorize reporting transit incidents before store receipt, auto-returning physical stock to DC.'}
                          </p>
                        </div>

                        <div style={{ marginTop: '12px', borderTop: '1px dashed var(--border-subtle)', paddingTop: '10px' }}>
                          {renderRoleSelector(
                            cur.deliveryFailure.reportFailure.allowedRoleCodes,
                            (roles) =>
                              setApprovalSettings((prev) => {
                                const s = sanitizeApprovalSettings(prev);
                                return {
                                  ...s,
                                  deliveryFailure: {
                                    ...s.deliveryFailure,
                                    reportFailure: { ...s.deliveryFailure.reportFailure, allowedRoleCodes: roles },
                                  },
                                };
                              }),
                            locale === 'id' ? 'Role Berhak Melaporkan Gagal Kirim:' : 'Roles Authorized to Report Delivery Failure:',
                            isLocked
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 6: SECURITY & EMAIL SMTP CONFIGURATION */}
      {!loading && activeTab === 'security' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Card 1: 2FA Authentication Policy */}
          <div className="card">
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h2 style={{ fontSize: '18px', margin: 0 }}>{locale === 'id' ? 'Kebijakan Autentikasi 2-Faktor (2FA / OTP Email)' : 'Two-Factor Authentication Policy (2FA / Email OTP)'}</h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id'
                    ? 'Amankan akses akun login dengan verifikasi kode OTP 6-digit yang dikirimkan langsung ke email resmi pengguna.'
                    : 'Secure account logins with a 6-digit OTP verification code sent directly to the user registered email.'}
                </p>
              </div>
              <span className={`badge ${smtpForm.twoFactorMode === 'DISABLED' ? 'badge-neutral' : 'badge-success'}`}>
                Status: {smtpForm.twoFactorMode === 'DISABLED' ? (locale === 'id' ? '2FA Nonaktif' : '2FA Disabled') : (locale === 'id' ? '2FA Aktif' : '2FA Enabled')}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginTop: '16px' }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Kebijakan Pemberlakuan 2FA *' : '2FA Enforcement Policy *'}
                </label>
                <select
                  className="form-select"
                  value={smtpForm.twoFactorMode}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, twoFactorMode: e.target.value }))}
                >
                  <option value="DISABLED">{locale === 'id' ? 'DISABLED (Nonaktif - Login langsung dengan Password)' : 'DISABLED (Disabled - Standard Password Login)'}</option>
                  <option value="OPTIONAL">{locale === 'id' ? 'OPTIONAL (Opsional - Berdasarkan toggle per-user di Data Pengguna)' : 'OPTIONAL (Optional - Configurable per user)'}</option>
                  <option value="ENFORCED_ADMIN">{locale === 'id' ? 'ENFORCED_ADMIN (Wajib untuk Super Admin, Admin, Owner & Manager)' : 'ENFORCED_ADMIN (Required for Admin, Owner & Manager roles)'}</option>
                  <option value="ENFORCED_ALL">{locale === 'id' ? 'ENFORCED_ALL (Wajib untuk Seluruh Pengguna Organisasi)' : 'ENFORCED_ALL (Enforced for All Organization Users)'}</option>
                </select>
                <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '6px', lineHeight: 1.4 }}>
                  {smtpForm.twoFactorMode === 'DISABLED' && (locale === 'id' ? 'Pengguna masuk hanya dengan email dan password tanpa perlu verifikasi email.' : 'Users sign in with email and password only, without email verification.')}
                  {smtpForm.twoFactorMode === 'OPTIONAL' && (locale === 'id' ? 'Admin dapat mengaktifkan 2FA per individu di menu Pengguna & Hak Akses.' : 'Admins can enable 2FA per user in Users & Access.')}
                  {smtpForm.twoFactorMode === 'ENFORCED_ADMIN' && 'Akun administratif wajib verifikasi OTP, sedangkan kasir/staff operasional login cepat.'}
                  {smtpForm.twoFactorMode === 'ENFORCED_ALL' && (locale === 'id' ? 'Semua staf dan kasir wajib memasukkan kode OTP email pada setiap login baru.' : 'All staff and cashiers must enter an email OTP code on every new login.')}
                </p>
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? "Masa Berlaku Kode OTP (Menit)" : "OTP Code Validity (Minutes)"}
                </label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  className="form-input"
                  value={smtpForm.otpExpiryMinutes}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, otpExpiryMinutes: parseInt(e.target.value) || 10 }))}
                />
                <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? "Waktu kedaluwarsa kode 6-digit sebelum pengguna harus meminta kirim ulang (disarankan 5–15 menit)." : "Expiry time of the 6-digit code before the user must request a resend (5–15 minutes recommended)."}
                </p>
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 700 }}>
                  Masa Berlaku &quot;Ingat Perangkat Ini&quot; (Hari)
                </label>
                <input
                  type="number"
                  min="1"
                  max="90"
                  className="form-input"
                  value={smtpForm.trustedDeviceDays}
                  onChange={(e) => setSmtpForm((p) => ({ ...p, trustedDeviceDays: parseInt(e.target.value) || 30 }))}
                />
                <p style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  Perangkat yang dicentang &quot;Ingat Perangkat Ini&quot; akan melewati verifikasi OTP selama masa ini (disarankan 30 hari).
                </p>
              </div>
            </div>

            {/* TOP OTP Authorization Toggle */}
            <div style={{ marginTop: '20px', padding: '16px', background: 'var(--bg-subtle)', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ fontSize: '14px' }}>{locale === 'id' ? 'Otorisasi OTP Transaksi TOP (Piutang / Tempo)' : 'TOP / Credit Transaction OTP Authorization'}</strong>
                    <span className={`badge ${smtpForm.topOtpEnabled ? 'badge-success' : 'badge-neutral'}`} style={{ fontSize: '11px' }}>
                      {smtpForm.topOtpEnabled ? 'OTP Diaktifkan' : 'OTP Dinonaktifkan (Default)'}
                    </span>
                  </div>
                  <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px', marginBottom: 0 }}>
                    {locale === 'id' ? "Jika diaktifkan, pembuatan faktur penjualan TOP / piutang wajib memverifikasi kode OTP yang dikirim ke email pelanggan. Jika dinonaktifkan (default), faktur TOP dapat langsung diproses tanpa meminta OTP." : "When enabled, creating TOP / receivable sales invoices requires verifying an OTP sent to the customer's email. When disabled (default), TOP invoices are processed directly without OTP."}
                  </p>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', flexShrink: 0 }}>
                  <input
                    type="checkbox"
                    checked={smtpForm.topOtpEnabled}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, topOtpEnabled: e.target.checked }))}
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: '13px', fontWeight: 600 }}>
                    {smtpForm.topOtpEnabled ? (locale === 'id' ? 'Aktif' : 'Active') : (locale === 'id' ? 'Nonaktif' : 'Inactive')}
                  </span>
                </label>
              </div>
            </div>
          </div>

          {/* Card 2: Email SMTP Server Configuration */}
          <div className="card">
            <div className="card-header">
              <div>
                <h2 style={{ fontSize: '18px', margin: 0 }}>{locale === 'id' ? 'Konfigurasi Server Email SMTP' : 'Email SMTP Server Configuration'}</h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? "Pengaturan koneksi SMTP server untuk pengiriman email OTP 2FA, otorisasi transaksi, dan notifikasi sistem." : "SMTP server connection settings for 2FA OTP emails, transaction authorization, and system notifications."}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveSmtp} style={{ marginTop: '16px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
                <div className="form-group">
                  <label className="form-label">SMTP Host / Server Address *</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="smtp.gmail.com / mail.domainanda.com"
                    value={smtpForm.host}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, host: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">SMTP Port *</label>
                  <input
                    type="number"
                    className="form-input"
                    placeholder="587 / 465 / 25"
                    value={smtpForm.port}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, port: parseInt(e.target.value) || 587 }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Username / Login SMTP</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder={locale === 'id' ? "nama@domain.com" : "name@domain.com"}
                    value={smtpForm.username}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, username: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Password / App Password</label>
                  <input
                    type="password"
                    className="form-input"
                    placeholder="••••••••••••••••"
                    value={smtpForm.password}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, password: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Email Pengirim (Sender From Email) *</label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="noreply@rjpos.com"
                    value={smtpForm.fromEmail}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, fromEmail: e.target.value }))}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">{locale === 'id' ? "Nama Pengirim (Sender Display Name)" : "Sender Display Name"}</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="RjPOS Security System"
                    value={smtpForm.fromName}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, fromName: e.target.value }))}
                  />
                </div>
              </div>

              <div style={{ marginTop: '12px', marginBottom: '20px' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px' }}>
                  <input
                    type="checkbox"
                    checked={smtpForm.secure}
                    onChange={(e) => setSmtpForm((p) => ({ ...p, secure: e.target.checked }))}
                  />
                  <span>{locale === 'id' ? 'Gunakan Enkripsi Aman SSL/TLS (Wajib untuk Port 465, uncheck untuk Port 587 STARTTLS)' : 'Use SSL/TLS Secure Encryption (Required for Port 465, uncheck for Port 587 STARTTLS)'}</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', paddingTop: '16px', borderTop: '1px solid var(--border-subtle)' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSavingSmtp}
                >
                  {isSavingSmtp ? 'Menyimpan...' : (locale === 'id' ? 'Simpan Konfigurasi Keamanan & SMTP' : 'Save Security & SMTP Configuration')}
                </button>
              </div>
            </form>
          </div>

          {/* Card 3: Test Email Delivery */}
          <div className="card" style={{ background: 'var(--bg-subtle)' }}>
            <div className="card-header">
              <div>
                <h3 style={{ fontSize: '16px', margin: 0 }}>{locale === 'id' ? "Uji Coba Pengiriman Email (Live SMTP Test)" : "Email Delivery Test (Live SMTP Test)"}</h3>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id' ? "Kirimkan pesan uji coba untuk memverifikasi apakah server SMTP Anda dapat mengirimkan email dengan sukses." : "Send a test message to verify that your SMTP server can deliver email successfully."}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginTop: '14px' }}>
              <input
                type="email"
                className="form-input"
                placeholder={locale === 'id' ? "Masukkan email penerima uji coba (cth: admin@perusahaan.com)" : "Enter test recipient email (e.g. admin@company.com)"}
                style={{ maxWidth: '380px', flex: 1 }}
                value={testRecipientEmail}
                onChange={(e) => setTestRecipientEmail(e.target.value)}
              />
              <button
                type="button"
                onClick={handleTestSmtp}
                disabled={isTestingSmtp}
                className="btn btn-secondary"
              >
                {isTestingSmtp ? 'Mengirim Email...' : (locale === 'id' ? 'Kirim Email Uji Coba' : 'Send Test Email')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 7: DOCUMENT NUMBERING SEQUENCES (UAT-MD-006) */}
      {!loading && activeTab === 'sequences' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card">
            <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <h2 style={{ fontSize: '18px', margin: 0 }}>
                  {locale === 'id' ? 'Format Penomoran Dokumen Transaksi' : 'Transaction Document Numbering Sequences'}
                </h2>
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {locale === 'id'
                    ? 'Atur pola prefix, padding digit, dan siklus reset penomoran otomatis (Bulanan/Tahunan) per outlet untuk faktur kasir, pesanan pembelian, transfer stok, dan nota kredit.'
                    : 'Configure prefix format, padding digits, and automated reset cycles (Monthly/Yearly) per outlet for invoices, POs, and stock transfers.'}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleInitDefaultSequences}
                disabled={isInitializingSequences}
              >
                {isInitializingSequences ? t('common.loading') : (locale === 'id' ? 'Sinkronkan Format Default' : 'Sync Default Sequences')}
              </button>
            </div>

            {/* Variable Tokens Helper Banner */}
            <div style={{ padding: '12px 16px', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-subtle)', margin: '14px 0', fontSize: '12px' }}>
              <span style={{ fontWeight: 700, color: 'var(--brand-ocean)', display: 'block', marginBottom: '6px' }}>
                {locale === 'id' ? 'Variabel Dinamis yang Dapat Digunakan dalam Prefix:' : 'Dynamic Tokens Available in Prefix:'}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                <code style={{ background: 'var(--bg-card)', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', fontWeight: 600 }}>{`{YYYY}`} = {locale === 'id' ? 'Tahun 4-digit (2026)' : '4-digit year (2026)'}</code>
                <code style={{ background: 'var(--bg-card)', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', fontWeight: 600 }}>{`{YY}`} = {locale === 'id' ? 'Tahun 2-digit (26)' : '2-digit year (26)'}</code>
                <code style={{ background: 'var(--bg-card)', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', fontWeight: 600 }}>{`{MM}`} = {locale === 'id' ? 'Bulan 2-digit (01-12)' : '2-digit month (01-12)'}</code>
                <code style={{ background: 'var(--bg-card)', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', fontWeight: 600 }}>{`{DD}`} = {locale === 'id' ? 'Tanggal 2-digit (01-31)' : '2-digit day (01-31)'}</code>
                <code style={{ background: 'var(--bg-card)', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', fontWeight: 600 }}>{`{outletCode}`} = {locale === 'id' ? 'Kode Outlet Cabang' : 'Outlet Code'}</code>
                <code style={{ background: 'var(--bg-card)', padding: '2px 8px', borderRadius: '4px', border: '1px solid var(--border-subtle)', fontWeight: 600 }}>{`{docType}`} = {locale === 'id' ? 'Tipe Dokumen' : 'Document Type'}</code>
              </div>
            </div>

            {/* Filter and Search Controls */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginBottom: '16px', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                {/* Outlet Filter */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Outlet:' : 'Outlet:'}
                  </label>
                  <select
                    className="form-select form-select-sm"
                    style={{ minWidth: '180px', fontSize: '12px' }}
                    value={sequenceFilterOutlet}
                    onChange={(e) => {
                      setSequenceFilterOutlet(e.target.value);
                      setSequencesPage(1);
                    }}
                  >
                    <option value="ALL">{locale === 'id' ? 'Semua Outlet' : 'All Outlets'}</option>
                    {outlets.map((ot) => (
                      <option key={ot.id} value={ot.id}>
                        {ot.name} ({ot.code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Doc Type Filter */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)' }}>
                    {locale === 'id' ? 'Tipe Dokumen:' : 'Doc Type:'}
                  </label>
                  <select
                    className="form-select form-select-sm"
                    style={{ minWidth: '180px', fontSize: '12px' }}
                    value={sequenceFilterDocType}
                    onChange={(e) => {
                      setSequenceFilterDocType(e.target.value);
                      setSequencesPage(1);
                    }}
                  >
                    <option value="ALL">{locale === 'id' ? 'Semua Tipe Dokumen' : 'All Document Types'}</option>
                    <option value="SALES_INVOICE">{locale === 'id' ? "Faktur Penjualan (INV)" : "Sales Invoice (INV)"}</option>
                    <option value="PURCHASE_ORDER">{locale === 'id' ? "Pesanan Pembelian (PO)" : "Purchase Order (PO)"}</option>
                    <option value="STOCK_TRANSFER">{locale === 'id' ? "Transfer Stok (TRF)" : "Stock Transfer (TRF)"}</option>
                    <option value="STOCK_ADJUSTMENT">{locale === 'id' ? "Penyesuaian Stok (ADJ)" : "Stock Adjustment (ADJ)"}</option>
                    <option value="STOCK_OPNAME">{locale === 'id' ? "Stock Opname (OPN)" : "Stock Opname (OPN)"}</option>
                    <option value="STOCK_RECEIPT">{locale === 'id' ? "Penerimaan Barang (GRN)" : "Goods Receipt (GRN)"}</option>
                    <option value="CREDIT_NOTE">{locale === 'id' ? "Nota Kredit (CRN)" : "Credit Note (CRN)"}</option>
                    <option value="SALES_RETURN">{locale === 'id' ? "Retur Penjualan (RET)" : "Sales Return (RET)"}</option>
                  </select>
                </div>
              </div>

              {/* Search */}
              <div style={{ minWidth: '220px', maxWidth: '300px' }}>
                <input
                  type="text"
                  className="form-input form-input-sm"
                  placeholder={locale === 'id' ? 'Cari pola prefix atau dokumen...' : 'Search prefix pattern...'}
                  value={sequenceSearch}
                  onChange={(e) => {
                    setSequenceSearch(e.target.value);
                    setSequencesPage(1);
                  }}
                />
              </div>
            </div>

            {/* Table */}
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{locale === 'id' ? 'Dokumen & Outlet' : 'Document & Outlet'}</th>
                    <th>{locale === 'id' ? 'Pola Format Prefix' : 'Prefix Format'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Panjang Digit' : 'Digits'}</th>
                    <th>{locale === 'id' ? 'Siklus Reset' : 'Reset Cycle'}</th>
                    <th style={{ textAlign: 'center' }}>{locale === 'id' ? 'Nomor Berjalan' : 'Current Seq'}</th>
                    <th>{locale === 'id' ? 'Pratinjau Nomor (Live Preview)' : 'Next Number Preview'}</th>
                    <th style={{ width: '130px', textAlign: 'center' }}>{locale === 'id' ? 'Aksi' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const filtered = sequences.filter((s) => {
                      const matchesOutlet = sequenceFilterOutlet === 'ALL' || s.outletId === sequenceFilterOutlet || (!s.outletId && sequenceFilterOutlet === 'GLOBAL');
                      const matchesDocType = sequenceFilterDocType === 'ALL' || s.docType === sequenceFilterDocType;
                      const matchesSearch =
                        !sequenceSearch.trim() ||
                        s.docType.toLowerCase().includes(sequenceSearch.toLowerCase()) ||
                        s.prefix.toLowerCase().includes(sequenceSearch.toLowerCase()) ||
                        (s.outlet?.name && s.outlet.name.toLowerCase().includes(sequenceSearch.toLowerCase())) ||
                        (s.outlet?.code && s.outlet.code.toLowerCase().includes(sequenceSearch.toLowerCase()));
                      return matchesOutlet && matchesDocType && matchesSearch;
                    });

                    if (filtered.length === 0) {
                      return (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '36px 20px', color: 'var(--text-muted)' }}>
                            <div style={{ fontSize: '28px', marginBottom: '8px' }}>📑</div>
                            <div style={{ fontWeight: 600, fontSize: '14px', marginBottom: '6px' }}>
                              {locale === 'id' ? 'Format Penomoran Belum Tersedia' : 'No document sequences found'}
                            </div>
                            <p style={{ fontSize: '12px', color: 'var(--text-muted)', maxWidth: '420px', margin: '0 auto 16px' }}>
                              {locale === 'id'
                                ? 'Outlet ini belum memiliki konfigurasi pola penomoran dokumen otomatis. Klik tombol di bawah untuk membuat 8 format penomoran standar.'
                                : 'This outlet does not have automated sequence formats yet. Click below to generate 8 standard sequence formats.'}
                            </p>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={handleInitDefaultSequences}
                              disabled={isInitializingSequences}
                            >
                              {isInitializingSequences ? t('common.loading') : (locale === 'id' ? 'Buat Format Penomoran Default Otomatis' : 'Generate Default Sequences')}
                            </button>
                          </td>
                        </tr>
                      );
                    }

                    return filtered
                      .slice((sequencesPage - 1) * sequencesPageSize, sequencesPage * sequencesPageSize)
                      .map((seq) => {
                        const dtInfo = getDocTypeInfo(seq.docType);
                        const rcInfo = getResetCycleLabel(seq.resetCycle);
                        const outletCode = seq.outlet?.code || 'HQ';
                        const previewNum = calculatePreviewNumber(seq.prefix, seq.suffix || '', seq.seqLength, (seq.currentSeq || 0) + 1, outletCode, seq.docType);

                        return (
                          <tr key={seq.id}>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                <span style={{ fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <span>{dtInfo.label}</span>
                                </span>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                  {seq.outlet ? `${seq.outlet.name} (${seq.outlet.code})` : (locale === 'id' ? 'Global Organisasi' : 'Global Organization')}
                                </span>
                              </div>
                            </td>
                            <td>
                              <code style={{ background: 'var(--bg-subtle)', padding: '3px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 600, color: 'var(--text-main)', border: '1px solid var(--border-subtle)' }}>
                                {seq.prefix}
                              </code>
                              {seq.suffix && (
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', marginLeft: '4px' }}>
                                  + Suffix: <code>{seq.suffix}</code>
                                </span>
                              )}
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <span className="badge badge-neutral" style={{ fontWeight: 700 }}>
                                {seq.seqLength} {locale === 'id' ? 'digit' : 'digits'}
                              </span>
                            </td>
                            <td>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                <span className={`badge ${rcInfo.badgeClass}`} style={{ width: 'fit-content', fontSize: '11px', fontWeight: 700 }}>
                                  {rcInfo.label}
                                </span>
                                <span style={{ fontSize: '10.5px', color: 'var(--text-muted)' }}>{rcInfo.desc}</span>
                              </div>
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: 700, fontSize: '13px' }}>
                              #{seq.currentSeq}
                            </td>
                            <td>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '4px 10px', background: 'var(--color-info-bg)', borderRadius: '6px', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                                <span style={{ fontSize: '12px', fontFamily: 'monospace', fontWeight: 700, color: 'var(--brand-ocean)' }}>
                                  {previewNum}
                                </span>
                              </div>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <button
                                type="button"
                                className="btn btn-primary btn-xs"
                                style={{ padding: '5px 10px', fontSize: '11.5px', fontWeight: 700 }}
                                onClick={() => handleEditSequence(seq)}
                              >
                                {locale === 'id' ? 'Atur Format' : 'Configure'}
                              </button>
                            </td>
                          </tr>
                        );
                      });
                  })()}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {(() => {
              const filteredCount = sequences.filter((s) => {
                const matchesOutlet = sequenceFilterOutlet === 'ALL' || s.outletId === sequenceFilterOutlet || (!s.outletId && sequenceFilterOutlet === 'GLOBAL');
                const matchesDocType = sequenceFilterDocType === 'ALL' || s.docType === sequenceFilterDocType;
                const matchesSearch =
                  !sequenceSearch.trim() ||
                  s.docType.toLowerCase().includes(sequenceSearch.toLowerCase()) ||
                  s.prefix.toLowerCase().includes(sequenceSearch.toLowerCase()) ||
                  (s.outlet?.name && s.outlet.name.toLowerCase().includes(sequenceSearch.toLowerCase())) ||
                  (s.outlet?.code && s.outlet.code.toLowerCase().includes(sequenceSearch.toLowerCase()));
                return matchesOutlet && matchesDocType && matchesSearch;
              }).length;

              if (filteredCount <= sequencesPageSize) return null;

              return (
                <div style={{ marginTop: '16px' }}>
                  <Pagination
                    currentPage={sequencesPage}
                    pageSize={sequencesPageSize}
                    totalItems={filteredCount}
                    onPageChange={setSequencesPage}
                    onPageSizeChange={(sz) => {
                      setSequencesPageSize(sz);
                      setSequencesPage(1);
                    }}
                  />
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Modal: Add/Edit Tax */}
      <ModalPortal isOpen={taxModalOpen} onClose={() => { setTaxModalOpen(false); setEditingTaxId(null); }}>
        <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{editingTaxId ? (locale === 'id' ? 'Edit Pengaturan Pajak' : 'Edit Tax Setting') : (locale === 'id' ? 'Tambah Pengaturan Pajak' : 'Add Tax Setting')}</h2>
            <button type="button" onClick={() => { setTaxModalOpen(false); setEditingTaxId(null); }} className="btn btn-ghost btn-sm">✕</button>
          </div>
          <form onSubmit={handleSaveTax}>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Kode Pajak *' : 'Tax Code *'}</label>
              <input
                type="text"
                className="form-input"
                value={taxForm.code}
                onChange={(e) => setTaxForm((p) => ({ ...p, code: e.target.value }))}
                disabled={!!editingTaxId}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Nama Pajak *' : 'Tax Name *'}</label>
              <input
                type="text"
                className="form-input"
                placeholder="PPN 11% / PB1 Resto / PPh 22"
                value={taxForm.name}
                onChange={(e) => setTaxForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Kategori / Cakupan Pajak *' : 'Tax Scope / Category *'}</label>
              <select
                className="form-select"
                value={taxForm.scope}
                onChange={(e) => setTaxForm((p) => ({ ...p, scope: e.target.value as any }))}
              >
                <option value="BOTH">{locale === 'id' ? 'Keduanya (Pajak Penjualan & Pembelian - e.g. PPN 11%)' : 'Both (Sales & Purchase Tax - e.g. VAT 11%)'}</option>
                <option value="SALES">{locale === 'id' ? 'Pajak Penjualan Saja (Sales Tax - e.g. PB1 Resto 10%)' : 'Sales Tax Only (e.g. Restaurant PB1 10%)'}</option>
                <option value="PURCHASE">{locale === 'id' ? 'Pajak Pembelian Saja (Purchase Tax - e.g. PPh 22 1.5%)' : 'Purchase Tax Only (e.g. Income Tax Art 22 1.5%)'}</option>
              </select>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Tarif (%) *' : 'Rate (%) *'}</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  className="form-input"
                  value={taxForm.rate}
                  onChange={(e) => setTaxForm((p) => ({ ...p, rate: parseFloat(e.target.value) || 0 }))}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">{locale === 'id' ? 'Tipe Pajak' : 'Tax Type'}</label>
                <select
                  className="form-select"
                  value={taxForm.type}
                  onChange={(e) => setTaxForm((p) => ({ ...p, type: e.target.value as 'EXCLUSIVE' | 'INCLUSIVE' }))}
                >
                  <option value="EXCLUSIVE">EXCLUSIVE (Ditambah)</option>
                  <option value="INCLUSIVE">INCLUSIVE (Termasuk)</option>
                </select>
              </div>
            </div>
            <div className="form-group">
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={taxForm.isDefault}
                  onChange={(e) => setTaxForm((p) => ({ ...p, isDefault: e.target.checked }))}
                />
                <span style={{ fontSize: '13px' }}>{locale === 'id' ? 'Jadikan Pajak Default Transaksi' : 'Set as Default Transaction Tax'}</span>
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => { setTaxModalOpen(false); setEditingTaxId(null); }} className="btn btn-secondary">{t('common.cancel')}</button>
              <button type="submit" className="btn btn-primary">{editingTaxId ? (locale === 'id' ? 'Perbarui Pajak' : 'Update Tax') : (locale === 'id' ? 'Simpan Pajak' : 'Save Tax')}</button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Add/Edit Payment Method */}
      <ModalPortal isOpen={pmModalOpen} onClose={() => { setPmModalOpen(false); setEditingPmId(null); }}>
        <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{editingPmId ? (locale === 'id' ? 'Edit Metode Pembayaran' : 'Edit Payment Method') : (locale === 'id' ? 'Tambah Metode Pembayaran' : 'Add Payment Method')}</h2>
            <button type="button" onClick={() => { setPmModalOpen(false); setEditingPmId(null); }} className="btn btn-ghost btn-sm">✕</button>
          </div>
          <form onSubmit={handleSavePaymentMethod}>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Kode Metode *' : 'Method Code *'}</label>
              <input
                type="text"
                className="form-input"
                value={pmForm.code}
                onChange={(e) => setPmForm((p) => ({ ...p, code: e.target.value }))}
                disabled={!!editingPmId}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Nama Metode *' : 'Method Name *'}</label>
              <input
                type="text"
                className="form-input"
                placeholder="QRIS Dinamis / BCA Debit"
                value={pmForm.name}
                onChange={(e) => setPmForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Tipe Tender' : 'Tender Type'}</label>
              <select
                className="form-select"
                value={pmForm.type}
                onChange={(e) => setPmForm((p) => ({ ...p, type: e.target.value }))}
              >
                <option value="CASH">{locale === 'id' ? 'Tunai (Cash)' : 'Cash'}</option>
                <option value="CARD">{locale === 'id' ? 'Kartu Debit / Kredit (EDC)' : 'Debit / Credit Card (EDC)'}</option>
                <option value="EWALLET">{locale === 'id' ? 'QRIS / E-Wallet' : 'QRIS / E-Wallet'}</option>
                <option value="TRANSFER">{locale === 'id' ? 'Bank Transfer' : 'Bank Transfer'}</option>
                <option value="OTHER">{locale === 'id' ? 'Lainnya' : 'Other'}</option>
              </select>
            </div>
            <div className="form-group">
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={pmForm.isActive}
                  onChange={(e) => setPmForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span style={{ fontSize: '13px' }}>{locale === 'id' ? 'Status Aktif (Dapat digunakan di Kasir POS)' : 'Active (Available at POS Cashier)'}</span>
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => { setPmModalOpen(false); setEditingPmId(null); }} className="btn btn-secondary">{t('common.cancel')}</button>
              <button type="submit" className="btn btn-primary">{editingPmId ? (locale === 'id' ? 'Perbarui Metode' : 'Update Method') : t('common.save')}</button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Add/Edit Payment Term */}
      <ModalPortal isOpen={termModalOpen} onClose={() => { setTermModalOpen(false); setEditingTermId(null); }}>
        <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{editingTermId ? (locale === 'id' ? 'Edit Syarat Pembayaran' : 'Edit Payment Term') : (locale === 'id' ? 'Tambah Syarat Pembayaran' : 'Add Payment Term')}</h2>
            <button type="button" onClick={() => { setTermModalOpen(false); setEditingTermId(null); }} className="btn btn-ghost btn-sm">✕</button>
          </div>
          <form onSubmit={handleSavePaymentTerm}>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Kode *' : 'Code *'}</label>
              <input
                type="text"
                className="form-input"
                value={termForm.code}
                onChange={(e) => setTermForm((p) => ({ ...p, code: e.target.value }))}
                disabled={!!editingTermId}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Nama Termin *' : 'Term Name *'}</label>
              <input
                type="text"
                className="form-input"
                placeholder={locale === 'id' ? "NET 14 Hari" : "NET 14 Days"}
                value={termForm.name}
                onChange={(e) => setTermForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Jumlah Hari Jatuh Tempo *' : 'Due Days Duration *'}</label>
              <input
                type="number"
                min="0"
                className="form-input"
                value={termForm.days}
                onChange={(e) => setTermForm((p) => ({ ...p, days: parseInt(e.target.value) || 0 }))}
                required
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => { setTermModalOpen(false); setEditingTermId(null); }} className="btn btn-secondary">{t('common.cancel')}</button>
              <button type="submit" className="btn btn-primary">{editingTermId ? (locale === 'id' ? 'Perbarui Syarat' : 'Update Term') : t('common.save')}</button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Add/Edit Sales Channel */}
      <ModalPortal isOpen={channelModalOpen} onClose={() => { setChannelModalOpen(false); setEditingChannelId(null); }}>
        <div className="modal-card" style={{ maxWidth: '440px', margin: 'auto' }}>
          <div className="card-header">
            <h2 style={{ fontSize: '18px' }}>{editingChannelId ? (locale === 'id' ? 'Edit Channel Penjualan' : 'Edit Sales Channel') : (locale === 'id' ? 'Tambah Channel Penjualan' : 'Add Sales Channel')}</h2>
            <button type="button" onClick={() => { setChannelModalOpen(false); setEditingChannelId(null); }} className="btn btn-ghost btn-sm">✕</button>
          </div>
          <form onSubmit={handleSaveChannel}>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Kode Channel *' : 'Channel Code *'}</label>
              <input
                type="text"
                className="form-input"
                value={channelForm.code}
                onChange={(e) => setChannelForm((p) => ({ ...p, code: e.target.value }))}
                disabled={!!editingChannelId}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Nama Channel *' : 'Channel Name *'}</label>
              <input
                type="text"
                className="form-input"
                placeholder="ShopeeFood / GrabFood / Dine In"
                value={channelForm.name}
                onChange={(e) => setChannelForm((p) => ({ ...p, name: e.target.value }))}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">{locale === 'id' ? 'Basis Harga Perhitungan Markup' : 'Base Price Mode for Markup'}</label>
              <select
                className="form-select"
                value={channelForm.basePriceMode}
                onChange={(e) =>
                  setChannelForm((p) => ({
                    ...p,
                    basePriceMode: e.target.value as 'BASE_ONLY' | 'BASE_PLUS_TAKEAWAY_FEE',
                  }))
                }
              >
                <option value="BASE_ONLY">
                  {locale === 'id' ? 'Harga Dasar Saja (BASE_ONLY)' : 'Base Price Only (BASE_ONLY)'}
                </option>
                <option value="BASE_PLUS_TAKEAWAY_FEE">
                  {locale === 'id' ? 'Harga Dasar + Biaya Kemasan Takeaway (BASE_PLUS_TAKEAWAY_FEE)' : 'Base Price + Takeaway Packaging Fee'}
                </option>
              </select>
              <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '4px' }}>
                {locale === 'id'
                  ? 'Pilih "Harga Dasar + Biaya Kemasan Takeaway" untuk channel GoFood/GrabFood/ShopeeFood agar biaya kemasan produk ditambahkan ke harga dasar sebelum dikalikan % markup channel.'
                  : 'Select "Base Price + Takeaway Packaging Fee" for delivery channels so product packaging fee is added before applying channel markup %.'}
              </p>
            </div>
            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Markup (%)</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  className="form-input"
                  value={channelForm.markupPercentage}
                  onChange={(e) => setChannelForm((p) => ({ ...p, markupPercentage: parseFloat(e.target.value) || 0 }))}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Markup (Rp)</label>
                <input
                  type="number"
                  min="0"
                  className="form-input"
                  value={channelForm.markupAmount}
                  onChange={(e) => setChannelForm((p) => ({ ...p, markupAmount: parseFloat(e.target.value) || 0 }))}
                />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '20px', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => { setChannelModalOpen(false); setEditingChannelId(null); }} className="btn btn-secondary">{t('common.cancel')}</button>
              <button type="submit" className="btn btn-primary">{editingChannelId ? (locale === 'id' ? 'Perbarui Channel' : 'Update Channel') : t('common.save')}</button>
            </div>
          </form>
        </div>
      </ModalPortal>

      {/* Modal: Edit Document Sequence (UAT-MD-006) */}
      <ModalPortal isOpen={sequenceModalOpen} onClose={() => { setSequenceModalOpen(false); setEditingSequence(null); }}>
        <div className="modal-card" style={{ maxWidth: '520px', margin: 'auto' }}>
          <div className="card-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h2 style={{ fontSize: '18px', margin: 0 }}>
                {locale === 'id' ? 'Konfigurasi Format Penomoran' : 'Configure Document Numbering'}
              </h2>
              {editingSequence && (
                <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {getDocTypeInfo(editingSequence.docType).label} • {editingSequence.outlet ? `${editingSequence.outlet.name} (${editingSequence.outlet.code})` : (locale === 'id' ? 'Global Organisasi' : 'Global')}
                </p>
              )}
            </div>
            <button type="button" onClick={() => { setSequenceModalOpen(false); setEditingSequence(null); }} className="btn btn-ghost btn-sm">✕</button>
          </div>

          {editingSequence && (
            <form onSubmit={handleSaveSequence}>
              {/* Live Preview Box at Top of Form */}
              <div style={{ padding: '14px', borderRadius: '8px', background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)', marginBottom: '16px' }}>
                <span style={{ fontSize: '11px', textTransform: 'uppercase', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.5px' }}>
                  {locale === 'id' ? 'Pratinjau Nomor Terbit Berikutnya (Live Preview):' : 'Next Generated Number Preview:'}
                </span>
                <div style={{ fontSize: '16px', fontWeight: 700, fontFamily: 'monospace', color: 'var(--brand-ocean)', marginTop: '6px', letterSpacing: '0.5px' }}>
                  {calculatePreviewNumber(
                    sequenceForm.prefix,
                    sequenceForm.suffix,
                    sequenceForm.seqLength,
                    (sequenceForm.currentSeq || 0) + 1,
                    editingSequence.outlet?.code || 'STORE',
                    editingSequence.docType
                  )}
                </div>
              </div>

              {/* Format Prefix Input */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Pola Format Prefix *' : 'Prefix Format *'}
                </label>
                <input
                  type="text"
                  className="form-input"
                  style={{ fontFamily: 'monospace', fontWeight: 600 }}
                  value={sequenceForm.prefix}
                  onChange={(e) => setSequenceForm((p) => ({ ...p, prefix: e.target.value }))}
                  required
                />
                {/* Clickable Token Pills */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>
                    {locale === 'id' ? 'Sisipkan Token:' : 'Insert Token:'}
                  </span>
                  {['{YYYY}', '{YY}', '{MM}', '{DD}', '{outletCode}', '{docType}'].map((token) => (
                    <button
                      key={token}
                      type="button"
                      className="btn btn-ghost btn-xs"
                      style={{ fontSize: '10.5px', padding: '1px 6px', background: 'var(--bg-subtle)', border: '1px solid var(--border-subtle)' }}
                      onClick={() => setSequenceForm((p) => ({ ...p, prefix: p.prefix + token }))}
                    >
                      +{token}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reset Cycle Selector */}
              <div className="form-group" style={{ marginBottom: '14px' }}>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  {locale === 'id' ? 'Siklus Reset Penomoran (Reset Cycle) *' : 'Reset Cycle *'}
                </label>
                <select
                  className="form-select"
                  value={sequenceForm.resetCycle}
                  onChange={(e) => setSequenceForm((p) => ({ ...p, resetCycle: e.target.value as any }))}
                >
                  <option value="MONTHLY">{locale === 'id' ? 'MONTHLY - Reset ke 1 setiap awal bulan baru (Format: /YYYY/MM/)' : 'MONTHLY - Resets to 1 each month'}</option>
                  <option value="YEARLY">{locale === 'id' ? 'YEARLY - Reset ke 1 setiap awal tahun baru (Format: /YYYY/)' : 'YEARLY - Resets to 1 each year'}</option>
                  <option value="DAILY">{locale === 'id' ? 'DAILY - Reset ke 1 setiap hari baru' : 'DAILY - Resets to 1 each day'}</option>
                  <option value="NEVER">{locale === 'id' ? 'NEVER - Terus bertambah tanpa reset' : 'NEVER - Continuous'}</option>
                </select>
              </div>

              {/* Digits Padding Length */}
              <div className="grid-2" style={{ marginBottom: '14px' }}>
                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 700 }}>
                    {locale === 'id' ? 'Panjang Digit (Padding)' : 'Padding Digits'}
                  </label>
                  <select
                    className="form-select"
                    value={sequenceForm.seqLength}
                    onChange={(e) => setSequenceForm((p) => ({ ...p, seqLength: Number(e.target.value) }))}
                  >
                    <option value={3}>3 Digit (001 - 999)</option>
                    <option value={4}>4 Digit (0001 - 9999)</option>
                    <option value={5}>5 Digit (00001 - 99999)</option>
                    <option value={6}>6 Digit (000001 - 999999)</option>
                    <option value={7}>7 Digit (0000001 - 9999999)</option>
                    <option value={8}>8 Digit (00000001 - 99999999)</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 700 }}>
                    {locale === 'id' ? 'Nomor Terakhir (Seq Terkini)' : 'Current Sequence'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    className="form-input"
                    value={sequenceForm.currentSeq}
                    onChange={(e) => setSequenceForm((p) => ({ ...p, currentSeq: parseInt(e.target.value) || 0 }))}
                  />
                </div>
              </div>

              {/* Suffix Input (Optional) */}
              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label className="form-label">
                  {locale === 'id' ? 'Format Akhiran / Suffix (Opsional)' : 'Suffix Format (Optional)'}
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={locale === 'id' ? "Contoh: -ID / -STORE" : "Example: -ID / -STORE"}
                  value={sequenceForm.suffix}
                  onChange={(e) => setSequenceForm((p) => ({ ...p, suffix: e.target.value }))}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  onClick={() => { setSequenceModalOpen(false); setEditingSequence(null); }}
                  className="btn btn-secondary"
                  disabled={isSavingSequence}
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSavingSequence}
                >
                  {isSavingSequence ? t('common.loading') : (locale === 'id' ? 'Simpan Pola Penomoran' : 'Save Sequence Format')}
                </button>
              </div>
            </form>
          )}
        </div>
      </ModalPortal>

      {/* Standardized Deletion Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteConfirmState.isOpen}
        title={deleteConfirmState.title}
        message={deleteConfirmState.message}
        confirmLabel={locale === 'id' ? 'Ya, Hapus Data' : 'Yes, Delete'}
        cancelLabel={locale === 'id' ? 'Batal' : 'Cancel'}
        variant="danger"
        isLoading={isDeleting}
        onConfirm={deleteConfirmState.onConfirm}
        onCancel={() => setDeleteConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
}

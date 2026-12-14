import { useCompanyProfile } from '@/shared/hooks/useCompanyProfile';
import React, { useState, useRef } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { IconBuilding as Building2, IconShieldExclamation as ShieldAlert, IconLoader2 as Loader2, IconDeviceFloppy as Save, IconCloudUpload as UploadCloud, IconX as X } from '@tabler/icons-react';
import { BranchesList } from '../branches/BranchesList';
import { GstSettings, TdsSettings } from './pages/TaxSettings';
import { ContactsSettings } from './pages/ContactsSettings';
import { UsersPage } from './pages/UsersPage';
import { RolesList } from '../roles/RolesList';
import { DocumentNumbering } from './pages/DocumentNumbering';
import { CommissionRulesSettings } from './pages/CommissionRulesSettings';
import { AuditLogsSettings } from './pages/AuditLogs';
import { BankAccountSettings } from './pages/BankAccountSettings';
import { InvoiceBrandingSettings } from './pages/InvoiceBrandingSettings';
import { BackupRestoreCenter } from './BackupRestoreCenter';
import { SecuritySettingsPage } from '../security/SecuritySettingsPage';
import { SubscriptionManager } from './SubscriptionManager';
import { SettingsWorkspace } from './SettingsWorkspace';
import notification from '@/core/services/NotificationService';
import { apiClient } from '../../core/api/apiClient';
import { useSessionStore } from '../auth/stores/sessionStore';
import { useQueryClient } from '@tanstack/react-query';
import { useAsyncForm } from '../../shared/hooks/useAsyncForm';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

const companySchema = z.object({
  companyName: z.string().min(2, 'Company name is too short'),
  legalName: z.string().optional(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  email: z.string().email('Invalid email address').or(z.literal('')),
  phone: z.string().optional(),
  address: z.string().optional(),
  pinCode: z.string().trim().max(20, 'Pincode must be at most 20 characters').regex(/^[A-Za-z0-9\s-]{3,20}$/, 'Invalid Pincode format').optional().or(z.literal('')),
  state: z.string().optional(),
  country: z.string().optional(),
  currency: z.string(),
});

type CompanyFormValues = z.infer<typeof companySchema>;

const profileFieldClass = 'w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 hover:border-slate-400 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 transition-colors';

function CompanyProfile() {
  const { setSession, user, accessToken } = useSessionStore();
  // Define local state ONLY for unsaved logo uploads. 
  // We do not copy API state into here.
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [removeLogoRequested, setRemoveLogoRequested] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: companyData, isLoading, refetch } = useCompanyProfile();
  const companyId = companyData?.id || '';
  const displayLogo = removeLogoRequested
    ? null
    : (logoPreview || companyData?.logo || companyData?.settings?.logoBase64);

  const { register, handleSubmit, formState: { errors } } = useAsyncForm<CompanyFormValues>(
    {
      resolver: zodResolver(companySchema),
      defaultValues: {
        companyName: '',
        legalName: '',
        gstin: '',
        pan: '',
        email: '',
        phone: '',
        address: '',
        pinCode: '',
        state: '',
        country: '',
        currency: 'INR',
      }
    },
    companyData,
    (company: any) => {
      return {
        companyName: company.companyName || '',
        legalName: company.legalName || '',
        gstin: company.gstin || '',
        pan: company.pan || '',
        email: company.email || '',
        phone: company.phone || '',
        address: company.address || '',
        pinCode: company.pinCode || '',
        state: company.state || '',
        country: company.country || '',
        currency: company.currency || 'INR',
      };
    }
  );

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
      notification.error("Unsupported file type. Please upload PNG, JPG, or WEBP.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      notification.error("Image exceeds 5MB limit. Please choose a smaller file.");
      return;
    }

    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
    setRemoveLogoRequested(false);
  };

  const removeLogo = () => {
    setLogoFile(null);
    setLogoPreview(null);
    setRemoveLogoRequested(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const queryClient = useQueryClient();

  const onSubmit = async (values: CompanyFormValues) => {
    setIsSubmitting(true);
    try {
      const formData = new FormData();

      if (logoFile) {
        formData.append('logo', logoFile);
      } else if (removeLogoRequested) {
        formData.append('removeLogo', 'true');
      }

      Object.entries(values).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          formData.append(key, String(val));
        }
      });

      const res = await apiClient.patch<any>('/auth/company', formData);
      notification.success('Workspace profile settings updated successfully');

      queryClient.invalidateQueries({ queryKey: ['company-profile'] });

      const updatedCompany = res?.data || res;
      const newLogoUrl = updatedCompany?.logo || updatedCompany?.settings?.logoBase64 || (removeLogoRequested ? null : displayLogo);

      if (user) {
        setSession({ ...user, companyName: values.companyName, logoBase64: newLogoUrl }, accessToken);
      }

      setLogoFile(null);
      setLogoPreview(null);
      setRemoveLogoRequested(false);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.response?.data?.error?.message || 'Failed to update company profile';
      notification.error(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) return <p role="status">Loading organization profile…</p>;
  if (!companyData) return <LoadError retry={refetch} />;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="bg-white text-slate-900 [color-scheme:light] shadow-sm border border-slate-200 rounded-xl max-w-4xl overflow-hidden">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
          <Building2 className="w-9 h-9 p-2 rounded-lg bg-blue-50 text-blue-600" />
          Organization Profile
        </h2>
        <span className="text-xs font-mono text-slate-600 bg-slate-50 px-2.5 py-1 rounded-md border border-slate-200 break-all">
          ID: {companyId || 'Tenant Context Bound'}
        </span>
      </div>

      <div className="p-4 sm:p-6 space-y-6">
        {/* Logo Upload Section */}
        <div>
          <h3 className="text-sm font-semibold text-slate-900 mb-3">Company Logo</h3>
          <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
            <div className="w-28 h-28 shrink-0 rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center relative overflow-hidden group">
              {displayLogo ? (
                <>
                  <img src={displayLogo} alt="Company Logo" className="w-full h-full object-contain p-2" />
                  <div className="absolute inset-0 bg-white/70 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex items-center justify-center">
                    <button
                      type="button"
                      onClick={removeLogo}
                      className="bg-red-600 text-white p-1.5 rounded-full hover:scale-105 transition-transform"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </>
              ) : (
                <div className="text-center p-4">
                  <UploadCloud className="w-8 h-8 mx-auto text-slate-600 mb-2" />
                  <span className="text-xs text-slate-600">Upload Logo</span>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-2">
              <p className="text-sm text-slate-600">
                Upload your company logo to display on invoices, reports, and the navigation bar.
              </p>
              <p className="text-xs text-slate-600 mb-4">
                Recommended size: 512x512px. Max size: 5MB. Formats: PNG, JPG, WEBP.
              </p>
              <div className="flex gap-3">
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" /> Browse Files
                </button>
              </div>
            </div>
          </div>
        </div>

        <hr className="border-slate-200" />

        {/* Form Fields */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Company Display Name *</label>
            <input type="text" {...register('companyName')} className={profileFieldClass} />
            {errors.companyName && <p className="text-xs text-red-500 mt-1">{errors.companyName.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Legal Entity Registered Name</label>
            <input type="text" {...register('legalName')} className={profileFieldClass} />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">GSTIN / Tax Number</label>
            <input type="text" {...register('gstin')} placeholder="e.g. 27AAAAA1111A1Z1" className={profileFieldClass} />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">PAN / Registration Number</label>
            <input type="text" {...register('pan')} placeholder="e.g. ABCDE1234F" className={profileFieldClass} />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Billing Email Contact</label>
            <input type="email" {...register('email')} className={profileFieldClass} />
            {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Phone Number</label>
            <input type="text" {...register('phone')} className={profileFieldClass} />
          </div>

          <div className="col-span-1 md:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Primary Registered Address</label>
            <textarea {...register('address')} rows={3} className={profileFieldClass + " resize-none"} />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Pincode / ZIP Code</label>
            <input type="text" {...register('pinCode')} placeholder="Enter Pincode" className={profileFieldClass} />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">State / Province</label>
            <input type="text" {...register('state')} className={profileFieldClass} />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">Country</label>
            <input type="text" {...register('country')} className={profileFieldClass} />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1.5">System Base Currency *</label>
            <select {...register('currency')} className={profileFieldClass}>
              <option value="INR">INR (₹) - Indian Rupee</option>
              <option value="USD">USD ($) - US Dollar</option>
              <option value="EUR">EUR (€) - Euro</option>
              <option value="GBP">GBP (£) - British Pound</option>
            </select>
          </div>
        </div>
      </div>

      {/* Form Footer */}
      <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <ShieldAlert className="w-4 h-4 text-blue-600" />
          <span>SaaS isolation active. Changes only affect this organization.</span>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {/* Save button is always active to allow saving logo changes even if form is not dirty */}
          <button
            type="submit"
            disabled={isSubmitting}
            className={`flex-1 sm:flex-none px-6 py-2.5 rounded-lg text-sm font-bold shadow-sm flex items-center justify-center gap-2 transition-all
              ${(!isSubmitting)
                ? 'bg-blue-600 text-white hover:bg-blue-700 cursor-pointer'
                : 'bg-slate-200 text-slate-600 cursor-not-allowed opacity-70'}`}
          >
            {isSubmitting ? (
              <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
            ) : (
              <><Save className="w-4 h-4" /> Save Configuration</>
            )}
          </button>
        </div>
      </div>
    </form>
  );
}

function LoadError({ retry }: { retry: () => void }) {
  return <div role="alert" className="rounded-lg border border-slate-200 bg-white p-5 text-slate-700">
    Unable to load these settings.
    <button type="button" className="ml-3 font-medium text-blue-700 hover:underline" onClick={() => retry()}>Try again</button>
  </div>;
}

function CurrencySettings() {
  const { data: company, isLoading, refetch } = useCompanyProfile();
  if (isLoading) return <p role="status">Loading currency…</p>;
  if (!company) return <LoadError retry={refetch} />;
  return <section className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6">
    <h2 className="text-lg font-semibold">Currencies</h2>
    <p className="my-4 text-sm text-slate-700">Base currency <strong className="ml-3">{company.currency || 'Not set'}</strong></p>
    <Link className="text-sm font-medium text-blue-700 hover:underline" to="/settings?tab=company">Edit base currency in Profile</Link>
  </section>;
}

const panels: Record<string, React.ComponentType> = {
  company: CompanyProfile,
  contacts: ContactsSettings,
  gst: GstSettings,
  tds: TdsSettings,
  branches: BranchesList,
  users: UsersPage,
  roles: RolesList,
  numbering: DocumentNumbering,
  commissions: CommissionRulesSettings,
  'audit-logs': AuditLogsSettings,
  'bank-accounts': BankAccountSettings,
  'invoice-branding': InvoiceBrandingSettings,
  subscription: SubscriptionManager,
  security: SecuritySettingsPage,
  backup: BackupRestoreCenter,
  currencies: CurrencySettings,
};

const unavailable: Record<string, string> = {
  'financial-year': 'Financial Year',
  notifications: 'Email Notifications',
  preferences: 'General Preferences',
  integrations: 'Integrations',
};

export const SettingsPage = () => {
  const [params] = useSearchParams();
  const tab = params.get('tab');
  if (!tab) return <SettingsWorkspace activeTab={null} />;
  if (tab === 'billing') return <Navigate to="/settings?tab=subscription" replace />;

  const Panel = Object.hasOwn(panels, tab) ? panels[tab] : null;
  const title = Object.hasOwn(unavailable, tab) ? unavailable[tab] : null;
  if (!Panel && !title) return <Navigate to="/settings" replace />;

  return (
    <SettingsWorkspace activeTab={tab}>
      {Panel ? <Panel key={tab} /> : (
        <section className="max-w-3xl rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="my-3 text-sm text-slate-600">These settings are not available yet.</p>
          <Link to="/settings" className="text-sm font-medium text-blue-700 hover:underline">Back to all settings</Link>
        </section>
      )}
    </SettingsWorkspace>
  );
};

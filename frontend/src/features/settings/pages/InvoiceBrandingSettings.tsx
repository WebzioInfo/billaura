import { useCompanyProfile } from '@/shared/hooks/useCompanyProfile';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../../core/api/apiClient';
import toast from 'react-hot-toast';
import { IconPalette as Paintbrush, IconFileText as FileText, IconUpload as Upload } from '@tabler/icons-react';

export function InvoiceBrandingSettings() {
  const profile = useCompanyProfile();
  const company = profile.data;
  if (profile.isLoading) return <p role="status">Loading invoice settings…</p>;
  if (!company) return <button type="button" onClick={() => void profile.refetch()}>Retry loading invoice settings</button>;
  return <BrandingForm key={company.id} settings={company.settings ?? {}} />;
}

function BrandingForm({ settings }: { settings: Record<string, any> }) {
  const queryClient = useQueryClient();
  const invoiceConfig = settings.invoiceSettings ?? settings.invoiceConfig ?? {};

  const { register, handleSubmit, watch } = useForm({
    defaultValues: {
      primaryColor: invoiceConfig.primaryColor || '#000000',
      secondaryColor: invoiceConfig.secondaryColor || '#555555',
      fontFamily: invoiceConfig.fontFamily || 'Helvetica',
      templateType: invoiceConfig.templateType || 'classic',
      showQR: invoiceConfig.showQR !== undefined ? invoiceConfig.showQR : true,
      footerNotes: invoiceConfig.footerNotes || '',
    }
  });

  const [isLoading, setIsLoading] = useState(false);
  const [digitalSignature, setDigitalSignature] = useState<string | null>(invoiceConfig.digitalSignatureUrl ?? settings.digitalSignatureUrl ?? null);
  const [companySeal, setCompanySeal] = useState<string | null>(invoiceConfig.companySealUrl ?? settings.companySealUrl ?? null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, setter: React.Dispatch<React.SetStateAction<string | null>>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        toast.error('File must be less than 2MB');
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => toast.error('Unable to read the selected image');
      reader.onload = () => {
        setter(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const onSubmit = async (data: any) => {
    setIsLoading(true);
    try {
      const payload = {
        invoiceConfig: {
          ...invoiceConfig,
          ...data,
          digitalSignatureUrl: digitalSignature,
          companySealUrl: companySeal,
        },
      };
      // Base64 expands image bytes before they reach the API's JSON parser.
      if (new Blob([JSON.stringify(payload)]).size > 2 * 1024 * 1024) {
        toast.error('Branding exceeds the 2 MB request limit. Use smaller signature or seal images.');
        return;
      }
      await apiClient.patch('/auth/company', payload);
      await queryClient.invalidateQueries({ queryKey: ['company-profile'] });
      toast.success('Invoice branding updated');
    } catch {
      toast.error('Failed to update settings');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      <div className="bg-white text-slate-900 border border-slate-200 rounded-xl p-4 sm:p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-6 border-b border-border pb-4">
          <div className="p-2 bg-blue-50 rounded-lg">
            <Paintbrush className="w-5 h-5 text-accent" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Invoice Template & Branding</h2>
            <p className="text-sm text-muted-foreground">Customize how your invoices look to your clients</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          <div className="space-y-4">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2 border-b border-border pb-2"><FileText className="w-4 h-4"/> Layout & Colors</h3>
            
            <div>
              <label htmlFor="branding-templateType" className="block text-sm font-medium text-slate-700 mb-1">Template Style</label>
              <select id="branding-templateType" {...register('templateType')} className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                <option value="classic">Classic GST (Default)</option>
                <option value="modern">Modern Minimal</option>
                <option value="corporate">Corporate Standard</option>
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="branding-primaryColor" className="block text-sm font-medium text-slate-700 mb-1">Primary Color</label>
                <div className="flex items-center gap-2">
                  <input type="color" id="branding-primaryColor" {...register('primaryColor')} className="h-9 w-12 rounded border border-slate-300 bg-white p-1 cursor-pointer" />
                  <span className="text-xs font-mono text-slate-700 uppercase">{watch('primaryColor')}</span>
                </div>
              </div>
              <div>
                <label htmlFor="branding-secondaryColor" className="block text-sm font-medium text-slate-700 mb-1">Secondary Color</label>
                <div className="flex items-center gap-2">
                  <input type="color" id="branding-secondaryColor" {...register('secondaryColor')} className="h-9 w-12 rounded border border-slate-300 bg-white p-1 cursor-pointer" />
                  <span className="text-xs font-mono text-slate-700 uppercase">{watch('secondaryColor')}</span>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="branding-fontFamily" className="block text-sm font-medium text-slate-700 mb-1">Typography / Font</label>
              <select id="branding-fontFamily" {...register('fontFamily')} className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                <option value="Helvetica">Helvetica (Standard)</option>
                <option value="Times-Roman">Times Roman</option>
                <option value="Courier">Courier</option>
              </select>
            </div>

            <div className="flex items-center mt-4">
              <input type="checkbox" id="branding-showQR" {...register('showQR')} className="mr-2 h-4 w-4 rounded border-border bg-background accent-blue-600 cursor-pointer" />
              <label htmlFor="branding-showQR" className="text-sm font-medium text-slate-700 cursor-pointer">Generate & Display Dynamic UPI QR on Invoices</label>
            </div>
            <p className="text-xs text-muted-foreground ml-6">Ensure you have added a default Bank Account with a UPI ID.</p>
          </div>

          <div className="space-y-4">
            <h3 className="font-semibold text-slate-900 flex items-center gap-2 border-b border-border pb-2"><Upload className="w-4 h-4"/> Signatures & Seals</h3>
            
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Authorized Digital Signature</label>
              <div className="flex flex-wrap items-center gap-4">
                {digitalSignature && (
                  <img src={digitalSignature} alt="Signature" className="h-16 w-32 object-contain bg-background border border-border rounded p-1" />
                )}
                <label className="inline-flex items-center gap-2 cursor-pointer bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-2 rounded-md text-sm font-medium border border-blue-200 transition-colors focus-within:ring-2 focus-within:ring-blue-300">
                  <Upload className="w-4 h-4" /> Upload Image
                  <input type="file" accept="image/png, image/jpeg" className="sr-only" onChange={(e) => handleFileUpload(e, setDigitalSignature)} />
                </label>
                {digitalSignature && <button type="button" onClick={() => setDigitalSignature(null)} className="text-xs text-red-500 hover:underline cursor-pointer">Remove</button>}
              </div>
            </div>

            <div className="pt-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Company Seal / Stamp</label>
              <div className="flex flex-wrap items-center gap-4">
                {companySeal && (
                  <img src={companySeal} alt="Seal" className="h-16 w-16 object-contain bg-background border border-border rounded p-1" />
                )}
                <label className="inline-flex items-center gap-2 cursor-pointer bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-2 rounded-md text-sm font-medium border border-blue-200 transition-colors focus-within:ring-2 focus-within:ring-blue-300">
                  <Upload className="w-4 h-4" /> Upload Image
                  <input type="file" accept="image/png, image/jpeg" className="sr-only" onChange={(e) => handleFileUpload(e, setCompanySeal)} />
                </label>
                {companySeal && <button type="button" onClick={() => setCompanySeal(null)} className="text-xs text-red-500 hover:underline cursor-pointer">Remove</button>}
              </div>
            </div>

            <div className="pt-2">
              <label htmlFor="branding-footerNotes" className="block text-sm font-medium text-slate-700 mb-1">Footer Notes / Declaration</label>
              <textarea 
                id="branding-footerNotes" {...register('footerNotes')}
                rows={3}
                placeholder="e.g. Thanks for your business!"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 resize-none"
              />
            </div>

          </div>
        </div>

        <div className="flex justify-end pt-6 mt-6 border-t border-border">
          <button
            type="submit"
            disabled={isLoading}
            className="bg-blue-600 text-white hover:bg-blue-700 px-6 py-2 rounded-lg text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? 'Saving...' : 'Save Branding Settings'}
          </button>
        </div>
      </div>
    </form>
  );
}

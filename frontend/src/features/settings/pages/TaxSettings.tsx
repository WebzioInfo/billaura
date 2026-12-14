import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { IconFileDescription, IconPercentage, IconRefresh } from '@tabler/icons-react';
import { apiClient } from '@/core/api/apiClient';
import { useCompanyProfile } from '@/shared/hooks/useCompanyProfile';

const sections = {
  gst: {
    title: 'Taxes (GST)',
    icon: IconPercentage,
    fields: [
      { key: 'gstin', label: 'GSTIN', placeholder: 'Enter GSTIN' },
      { key: 'state', label: 'Registered state', placeholder: 'Enter state' },
    ],
  },
  tds: {
    title: 'Direct Taxes (TDS)',
    icon: IconFileDescription,
    fields: [{ key: 'pan', label: 'Permanent Account Number (PAN)', placeholder: 'Enter PAN' }],
  },
} as const;

type Section = keyof typeof sections;
type Company = { id: string; companyName: string; gstin?: string; state?: string; pan?: string };

export const GstSettings = () => <TaxSettings section="gst" />;
export const TdsSettings = () => <TaxSettings section="tds" />;

function TaxSettings({ section }: { section: Section }) {
  const { data: company, isLoading, isFetching, refetch } = useCompanyProfile();
  const { title, icon: Icon } = sections[section];

  return (
    <section className="max-w-4xl rounded-xl border border-slate-200 bg-white text-slate-900 shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">
        <Icon className="h-9 w-9 shrink-0 rounded-lg bg-blue-50 p-2 text-blue-700" />
        <div>
          <h2 className="text-lg font-semibold">{title}</h2>
          {company && <p className="text-sm text-slate-600">{company.companyName}</p>}
        </div>
      </header>
      {isLoading ? <p role="status" className="p-5">Loading tax details…</p> : company ? (
        <RegistrationForm key={company.id} company={company} section={section} />
      ) : (
        <div role="alert" className="flex flex-wrap items-center gap-4 p-5 text-sm text-slate-700">
          Unable to load tax details.
          <button type="button" disabled={isFetching} onClick={() => void refetch()}
            className="inline-flex items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 font-medium text-blue-700 hover:bg-blue-100">
            <IconRefresh className="h-4 w-4" /> Retry
          </button>
        </div>
      )}
    </section>
  );
}

function RegistrationForm({ company, section }: { company: Company; section: Section }) {
  const cache = useQueryClient();
  const [changes, setChanges] = useState<Partial<Pick<Company, 'gstin' | 'state' | 'pan'>>>({});
  const save = useMutation({
    mutationFn: async (patch: typeof changes) => {
      const result = await apiClient.patch('/auth/company', patch);
      const updated = result?.data ?? result;
      if (updated?.id !== company.id) throw new Error('Company update could not be verified');
      return updated;
    },
    onSuccess: async () => {
      await cache.invalidateQueries({ queryKey: ['company-profile'] });
      setChanges({});
    },
  });
  const dirty = Object.keys(changes).length > 0;
  return (
    <form onSubmit={event => {
      event.preventDefault();
      if (dirty && !save.isPending) save.mutate(changes);
    }}>
      <div className="space-y-5 p-5 sm:p-6">
        <div>
          <h3 className="font-semibold">{section === 'gst' ? 'GST registration' : 'Tax identification'}</h3>
          <p className="mt-1 text-sm text-slate-600">Changes here also update your organization profile.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2">
          {sections[section].fields.map(({ key, label, placeholder }) => (
            <label key={key} className="text-sm font-medium text-slate-700">
              {label}
              <input type="text" name={key} value={changes[key] ?? company[key] ?? ''} placeholder={placeholder}
                disabled={save.isPending}
                onChange={event => {
                  const value = key === 'state' ? event.target.value : event.target.value.trim().toUpperCase();
                  const next = { ...changes, [key]: value };
                  if (value === (company[key] ?? '')) delete next[key];
                  setChanges(next);
                  save.reset();
                }}
                className="mt-2 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-normal text-slate-900 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            </label>
          ))}
        </div>
      </div>
      <footer className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4 text-sm">
        {save.isError && <p role="alert" className="mr-auto text-red-700">Unable to save tax details. Please try again.</p>}
        {save.isSuccess && <p role="status" className="mr-auto text-emerald-800">Tax details saved.</p>}
        {dirty && <button type="button" disabled={save.isPending} onClick={() => { setChanges({}); save.reset(); }}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium hover:bg-slate-100">Cancel</button>}
        <button type="submit" disabled={!dirty || save.isPending}
          className="rounded-md bg-blue-700 px-4 py-2 font-medium text-white hover:bg-blue-800 disabled:bg-blue-100 disabled:text-blue-800">
          {save.isPending ? 'Saving…' : 'Save changes'}
        </button>
      </footer>
    </form>
  );
}

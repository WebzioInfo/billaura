import { useState } from 'react';
import { IconInfoCircle } from '@tabler/icons-react';
import { readContactPreferences, useContactPreferenceKey, type ContactPreferences } from '../contactPreferences';

export function ContactsSettings() {
  const storageKey = useContactPreferenceKey();
  return <PreferencesForm key={storageKey} storageKey={storageKey} />;
}

function PreferencesForm({ storageKey }: { storageKey: string | null }) {
  const [tab, setTab] = useState<'Preferences' | 'Fields'>('Preferences');
  const [saved, setSaved] = useState(() => readContactPreferences(storageKey));
  const [draft, setDraft] = useState(saved);
  const [message, setMessage] = useState('');
  const dirty = (Object.keys(saved) as (keyof ContactPreferences)[]).some(k => saved[k] !== draft[k]);
  const update = (patch: Partial<ContactPreferences>) => {
    setDraft(prev => ({ ...prev, ...patch }));
    setMessage('');
  };

  const check = (key: Exclude<keyof ContactPreferences, 'customerType'>, label: string, hidden = false) => (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-800">
      <input type="checkbox" checked={draft[key]} onChange={e => update({ [key]: e.target.checked })}
        className="h-4 w-4 shrink-0 cursor-pointer accent-blue-600" />
      <span className={hidden ? 'sr-only' : ''}>{label}</span>
    </label>
  );

  return (
    <form className="flex min-h-full flex-col bg-white text-slate-900" onSubmit={event => {
      event.preventDefault();
      if (!dirty || !storageKey) return;
      try {
        localStorage.setItem(storageKey, JSON.stringify(draft));
        setSaved(draft);
        setMessage('Preferences saved.');
      } catch {
        setMessage('Unable to save. Check browser storage permissions.');
      }
    }}>
      <h1 className="mb-5 text-xl font-semibold tracking-tight">Customers and Vendors</h1>
      <div className="flex gap-7 border-b border-slate-200" role="group" aria-label="Contact settings">
        {(['Preferences', 'Fields'] as const).map(item => (
          <button type="button" key={item} aria-pressed={tab === item} onClick={() => setTab(item)}
            className={'border-b-2 py-2.5 text-sm font-medium ' + (tab === item ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-600 hover:text-blue-700')}>
            {item}
          </button>
        ))}
      </div>
      <div className="max-w-5xl flex-1 divide-y divide-slate-200">
        {tab === 'Preferences' ? <>
          <div className="py-6">{check('allowDuplicates', 'Allow duplicate display names for customers and vendors')}</div>
          <section className="space-y-4 py-6">
            <div>
              <h2 className="text-base font-semibold">Customer and vendor numbers</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">Choose which numbers to show on contact forms.</p>
            </div>
            <div className="space-y-3">
              {check('customerNumbers', 'Show customer numbers')}
              {check('vendorNumbers', 'Show vendor numbers')}
            </div>
            <div className="flex items-start gap-2.5 rounded-lg bg-orange-50 p-4 text-sm leading-6 text-slate-800">
              <IconInfoCircle className="mt-0.5 h-5 w-5 shrink-0 text-orange-600" />
              <p>Numbers are assigned automatically when you save a contact. Hiding them keeps existing numbers and the numbering sequence unchanged.</p>
            </div>
          </section>
          <section className="py-6">
            <h2 className="text-base font-semibold">Default customer type</h2>
            <p className="mb-4 mt-2 text-sm leading-6 text-slate-600">Choose the type selected when you create a customer. You can change it on each new customer form.</p>
            <div className="space-y-3">
              {(['BUSINESS', 'INDIVIDUAL'] as const).map(type => (
                <label key={type} className="flex cursor-pointer items-center gap-2.5 text-sm">
                  <input type="radio" name="customerType" checked={draft.customerType === type}
                    onChange={() => update({ customerType: type })} className="h-4 w-4 accent-blue-600" />
                  {type === 'BUSINESS' ? 'Business' : 'Individual'}
                </label>
              ))}
            </div>
          </section>
        </> : (
          <section className="py-6">
            <h2 className="text-base font-semibold">Required fields</h2>
            <p className="my-3 text-sm text-slate-600">Display name is always required. Choose which additional fields are required when saving a contact.</p>
            <table className="w-full max-w-2xl text-left text-sm">
              <thead><tr>{['Field', 'Customers', 'Vendors'].map(label => <th key={label} className="p-3 font-medium">{label}</th>)}</tr></thead>
              <tbody>
                <tr className="border-b border-slate-200"><td className="p-3">Email address</td><td className="p-3">{check('customerEmail', 'Require customer email', true)}</td><td className="p-3">{check('vendorEmail', 'Require vendor email', true)}</td></tr>
                <tr className="border-b border-slate-200"><td className="p-3">Phone or mobile</td><td className="p-3">{check('customerPhone', 'Require customer phone', true)}</td><td className="p-3">{check('vendorPhone', 'Require vendor phone', true)}</td></tr>
              </tbody>
            </table>
          </section>
        )}
      </div>
      <footer className="sticky -bottom-4 md:-bottom-6 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white py-4">
        <button type="submit" disabled={!dirty || !storageKey} className="rounded-md bg-blue-600 px-5 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">Save</button>
        {dirty && <button type="button" onClick={() => { setDraft(saved); setMessage(''); }} className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50">Cancel</button>}
        <span role="status" className="text-xs text-slate-600">{message || (storageKey ? 'Applies to this organization in this browser.' : 'Select an organization to save preferences.')}</span>
      </footer>
    </form>
  );
}

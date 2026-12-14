import { useSessionStore } from '@/features/auth/stores/sessionStore';
import { apiClient, ensureArray } from '@/core/api/apiClient';

export const contactDefaults = {
  allowDuplicates: true,
  customerNumbers: false,
  vendorNumbers: false,
  customerType: 'BUSINESS' as 'BUSINESS' | 'INDIVIDUAL',
  customerEmail: false,
  customerPhone: false,
  vendorEmail: false,
  vendorPhone: false,
};
export type ContactPreferences = typeof contactDefaults;

export function useContactPreferenceKey() {
  const organization = useSessionStore(s => s.user?.companyId || s.user?.tenantId);
  return organization ? 'billaura:contact-preferences:' + organization : null;
}

export function readContactPreferences(key: string | null): ContactPreferences {
  if (!key) return contactDefaults;
  try {
    const value = JSON.parse(localStorage.getItem(key) || '{}');
    const prefs = { ...contactDefaults };
    for (const k of Object.keys(prefs) as (keyof ContactPreferences)[]) {
      if (k === 'customerType') prefs[k] = value[k] === 'INDIVIDUAL' ? 'INDIVIDUAL' : 'BUSINESS';
      else if (typeof value[k] === 'boolean') prefs[k] = value[k];
    }
    return prefs;
  } catch {
    return contactDefaults;
  }
}

export class ContactValidationError extends Error {}

export async function validateContact(
  prefs: ContactPreferences, vendor: boolean, id: string | undefined,
  name: string, email: string, phone: string,
) {
  if ((vendor ? prefs.vendorEmail : prefs.customerEmail) && !email.trim()) {
    throw new ContactValidationError('Email address is required.');
  }
  if ((vendor ? prefs.vendorPhone : prefs.customerPhone) && !phone.trim()) {
    throw new ContactValidationError('Enter a work phone or mobile number.');
  }
  if (prefs.allowDuplicates) return;

  const search = name.trim();
  let page = 1;
  while (true) {
    const response = await apiClient.get(vendor ? '/vendors' : '/customers', {
      params: vendor ? { search, page, limit: 200 } : { search },
    });
    const rows = ensureArray(response);
    if (rows.some(row => row.id !== id && row.name?.trim().toLowerCase() === search.toLowerCase())) {
      throw new ContactValidationError('This display name is already in use. Choose a different name.');
    }
    if (!vendor || !rows.length || page >= (response.totalPages ?? response.data?.totalPages ?? 1)) break;
    page++;
  }
}

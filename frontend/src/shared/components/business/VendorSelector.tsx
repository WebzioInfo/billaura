import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionStore } from '@/features/auth/stores/sessionStore';
import { Vendor } from '../../../shared/types';
import { SearchableSelect } from '../ui/SearchableSelect';
import { apiClient as api, ensureArray } from '../../../core/api/apiClient';

interface VendorSelectorProps {
  value: string;
  onChange: (value: string, vendor?: any) => void;
  error?: string;
  label?: string;
  required?: boolean;
}

export const VendorSelector = ({ value, onChange, error, label = "Vendor", required = false }: VendorSelectorProps) => {
  const cache = useQueryClient();
  const user = useSessionStore(state => state.user);
  const { data: vendors = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['vendor-selector', user?.companyId, user?.id],
    queryFn: async () => ensureArray<Vendor>(await api.get('/vendors')),
    staleTime: 30_000,
  });
  const fetchVendors = () => { void refetch(); };

  return (
    <SearchableSelect
      label={label}
      value={value}
      onChange={onChange}
      options={vendors}
      mapOption={(v: any) => ({
        label: `${v.name || 'Unnamed'}${v.vendorCode ? ` (${v.vendorCode})` : ''}`,
        value: v.id,
        description: [v.gstNumber || v.gstin, v.phone, v.state].filter(Boolean).join(' • ') || undefined,
        searchKeywords: [v.gstNumber, v.gstin, v.phone, v.email, v.vendorCode, v.customerCode].filter(Boolean),
      })}
      placeholder="Select vendor..."
      searchPlaceholder="Search vendor by name, code, phone, GSTIN..."
      error={error}
      required={required}
      isLoading={isLoading}
      isError={isError}
      onRetry={fetchVendors}
      quickCreateEntity="vendor"
      onQuickCreated={(newVendor) => {
        cache.setQueryData<Vendor[]>(['vendor-selector', user?.companyId, user?.id],
          (prev = []) => [newVendor, ...prev.filter(item => item.id !== newVendor.id)]);
        fetchVendors();
      }}
      allowClear={!required}
    />
  );
};

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionStore } from '@/features/auth/stores/sessionStore';
import { Customer } from '../../../shared/types';
import { SearchableSelect } from '../ui/SearchableSelect';
import { CrmApi } from '../../../features/crm/api/crm.api';
import { ensureArray } from '../../../core/api/apiClient';

interface CustomerSelectorProps {
  value: string;
  onChange: (value: string, customer?: any) => void;
  error?: string;
  label?: string;
  required?: boolean;
}

export const CustomerSelector = ({ value, onChange, error, label = "Customer", required = false }: CustomerSelectorProps) => {
  const cache = useQueryClient();
  const user = useSessionStore(state => state.user);
  const { data: customers = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['customer-selector', user?.companyId, user?.id],
    queryFn: async () => ensureArray<Customer>(await CrmApi.getCustomers()),
    staleTime: 30_000,
  });
  const fetchCustomers = () => { void refetch(); };

  return (
    <SearchableSelect
      label={label}
      value={value}
      onChange={onChange}
      options={customers}
      mapOption={(c: any) => ({
        label: `${c.name || 'Unnamed'}${c.customerCode ? ` (${c.customerCode})` : ''}`,
        value: c.id,
        description: [c.gstNumber || c.gstin, c.phone, c.state].filter(Boolean).join(' • ') || undefined,
        searchKeywords: [c.gstNumber, c.gstin, c.phone, c.email, c.customerCode].filter(Boolean),
      })}
      placeholder="Select customer..."
      searchPlaceholder="Search customer by name, code, GSTIN, phone..."
      error={error}
      required={required}
      isLoading={isLoading}
      isError={isError}
      onRetry={fetchCustomers}
      quickCreateEntity="customer"
      onQuickCreated={(newCust) => {
        cache.setQueryData<Customer[]>(['customer-selector', user?.companyId, user?.id],
          (prev = []) => [newCust, ...prev.filter(item => item.id !== newCust.id)]);
        fetchCustomers();
      }}
      allowClear={!required}
    />
  );
};

import React from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DataTable } from '@/shared/components/ui/data-table/DataTable';
import { SearchableSelect } from '@/shared/components/ui/SearchableSelect';
import { AsyncSelect } from '@/shared/components/ui/AsyncSelect';
import { SearchableMasterDropdown } from '@/shared/components/ui/SearchableMasterDropdown';

const options = Array.from({ length: 200 }, (_, i) => ({
  label: 'Item ' + String(i).padStart(3, '0'), value: String(i),
}));
function Controls() {
  const [value, onChange] = React.useState('');
  const props = { value, onChange, apiPath: '/choices', mapOption: (item: typeof options[number]) => item };
  return <>
    <output>{value}</output>
    <SearchableSelect options={options} value={value} onChange={onChange} placeholder="Local choices" />
    <AsyncSelect {...props} queryKeyPrefix="async" placeholder="Remote choices" />
    <SearchableMasterDropdown {...props} queryKeyPrefix="master" placeholder="Master choices" />
    <DataTable columns={[{ header: 'Name', accessorKey: 'label' }]} data={options}
      searchKey="label" searchPlaceholder="Find row" />
  </>;
}
createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={new QueryClient()}><Controls /></QueryClientProvider>
);

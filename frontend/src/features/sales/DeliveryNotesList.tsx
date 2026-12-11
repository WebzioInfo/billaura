import React, { useMemo, useState } from 'react';
import {
  IconPlus as Plus,
  IconChevronDown as ChevronDown,
  IconTruck as Truck,
  IconCheck as Check,
  IconCircleCheck as CircleCheck,
  IconRotate as RotateCcw,
  IconFileInvoice as FileInvoice,
  IconHelpCircle as HelpCircle,
} from '@tabler/icons-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  StatusBadge,
  DateCell,
} from '@/shared/components/ui';
import { PageContainer, LoadingState } from '@/shared/components/ui/LayoutComponents';
import apiClient from '@/core/api';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

const CHALLAN_STATUS_FILTERS = [
  { id: 'ALL', label: 'All' },
  { id: 'DRAFT', label: 'Draft' },
  { id: 'OPEN', label: 'Open' },
  { id: 'DELIVERED', label: 'Delivered' },
  { id: 'RETURNED', label: 'Returned' },
  { id: 'PARTIALLY_INVOICED', label: 'Partially Invoiced' },
  { id: 'INVOICED', label: 'Invoiced' },
];

export const DeliveryNotesList = () => {
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [filterOpen, setFilterOpen] = useState(false);

  const { data = [], isLoading: loading } = useQuery({
    queryKey: ['delivery-notes'],
    queryFn: async () => {
      const res = await apiClient.get('/delivery-notes');
      const items = res.data?.data ?? res.data ?? [];
      return Array.isArray(items) ? items : [];
    },
  });

  const filteredData = useMemo(() => {
    if (statusFilter === 'ALL') return data;
    return data.filter((item: any) => (item.status || 'OPEN').toUpperCase() === statusFilter);
  }, [data, statusFilter]);

  const activeFilterLabel =
    CHALLAN_STATUS_FILTERS.find((f) => f.id === statusFilter)?.label || 'All';

  return (
    <PageContainer
      maxWidth="7xl"
      className="bg-white text-[#222536] min-h-full"
      isLoading={loading && data.length === 0}
      loadingTitle="Loading Delivery Challans..."
      loadingDescription="Fetching delivery notes and challans..."
    >
      {/* Top Toolbar */}
      <div className="flex items-center justify-between pb-4 border-b border-[#E9EAF5]">
        <div className="relative">
          <button
            type="button"
            onClick={() => setFilterOpen((v) => !v)}
            className="flex items-center gap-1.5 text-[18px] font-medium text-[#222536] hover:text-[#1567E8] cursor-pointer"
          >
            <span>
              {statusFilter === 'ALL'
                ? 'All Delivery Challans'
                : `${activeFilterLabel} Delivery Challans`}
            </span>
            <ChevronDown className="w-4 h-4 text-[#408DFB]" />
          </button>

          {filterOpen && (
            <div className="absolute left-0 mt-2 w-52 bg-white border border-[#E9EAF5] rounded-[8px] shadow-lg py-1.5 z-30">
              {CHALLAN_STATUS_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(f.id);
                    setFilterOpen(false);
                  }}
                  className={`w-full text-left px-3.5 py-2 text-[13px] flex items-center justify-between cursor-pointer ${
                    statusFilter === f.id
                      ? 'bg-[#F2F5FE] text-[#1567E8] font-medium'
                      : 'text-[#21263C] hover:bg-[#F7F7FB]'
                  }`}
                >
                  <span>{f.label}</span>
                  {statusFilter === f.id && <Check className="w-3.5 h-3.5 text-[#408DFB]" />}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => navigate('/delivery-challans/new')}
          className="h-[33px] px-3.5 bg-[#408DFB] hover:bg-[#3078E0] text-white rounded-[5px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Plus className="w-4 h-4" />
          New
        </button>
      </div>

      {loading ? (
        <LoadingState variant="table" />
      ) : filteredData.length === 0 ? (
        <div className="py-10 space-y-12">
          {/* Hero Empty State */}
          <div className="text-center max-w-lg mx-auto space-y-3">
            <h2 className="text-[20px] font-medium text-[#222536]">
              Deliver Goods effectively!
            </h2>
            <p className="text-[13px] text-[#64697D]">
              Create, customize and print professional Delivery Challans
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => navigate('/delivery-challans/new')}
                className="h-[36px] px-5 bg-[#408DFB] hover:bg-[#3078E0] text-white rounded-[5px] text-[13px] font-medium uppercase tracking-[0.03em] cursor-pointer transition-colors"
              >
                Create Delivery Challan
              </button>
            </div>
          </div>

          {/* Life cycle of a Delivery Challan */}
          <div className="border-t border-[#E9EAF5] pt-8 max-w-4xl mx-auto space-y-6">
            <h3 className="text-center text-[15px] font-medium text-[#222536]">
              Life cycle of a Delivery Challan
            </h3>

            {/* Case 1: Relocating Goods */}
            <div className="bg-[#FDFDFD] border border-[#E9EAF5] rounded-[12px] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#64697D]">
                Case 1: Relocating Goods
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[12px] font-medium text-[#21263C]">
                <div className="px-3 py-2 rounded-[6px] bg-[#ECF5FE] border border-[#BFD9FC] flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#408DFB]" />
                  <span>CREATE DELIVERY CHALLAN</span>
                </div>
                <span className="text-[#64697D]">→ CONVERT TO OPEN →</span>
                <div className="px-3 py-2 rounded-[6px] bg-[#F5F3FF] border border-[#DDD6FE] flex items-center gap-2">
                  <HelpCircle className="w-4 h-4 text-[#7C3AED]" />
                  <span>GOODS DELIVERED?</span>
                </div>
                <span className="text-[#64697D]">→</span>
                <div className="flex flex-col gap-2">
                  <div className="px-3 py-1.5 rounded-[6px] bg-[#E6F4EC] border border-[#BBF7D0] flex items-center gap-2 text-[#15803D]">
                    <CircleCheck className="w-4 h-4" />
                    <span>YES: MARK AS DELIVERED</span>
                  </div>
                  <div className="px-3 py-1.5 rounded-[6px] bg-[#FBE7E8] border border-[#FECACA] flex items-center gap-2 text-[#B91C1C]">
                    <RotateCcw className="w-4 h-4" />
                    <span>NO: MARK AS RETURNED</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Case 2: Delivering Goods */}
            <div className="bg-[#FDFDFD] border border-[#E9EAF5] rounded-[12px] p-5 space-y-4">
              <div className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#64697D]">
                Case 2: Delivering Goods
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[12px] font-medium text-[#21263C]">
                <div className="px-3 py-2 rounded-[6px] bg-[#ECF5FE] border border-[#BFD9FC] flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#408DFB]" />
                  <span>CREATE DELIVERY CHALLAN</span>
                </div>
                <span className="text-[#64697D]">→ CONVERT TO OPEN →</span>
                <div className="px-3 py-2 rounded-[6px] bg-[#ECF5FE] border border-[#BFD9FC] flex items-center gap-2 text-[#1567E8]">
                  <FileInvoice className="w-4 h-4" />
                  <span>CONVERT TO INVOICE / PARTIAL</span>
                </div>
                <span className="text-[#64697D]">→</span>
                <div className="px-3 py-2 rounded-[6px] bg-[#E6F4EC] border border-[#BBF7D0] flex items-center gap-2 text-[#15803D]">
                  <CircleCheck className="w-4 h-4" />
                  <span>MARK AS DELIVERED</span>
                </div>
              </div>
            </div>

            {/* Capabilities */}
            <div className="pt-2 space-y-2 text-[13px] text-[#21263C]">
              <div className="font-medium text-[#222536]">
                In the Delivery Challan module, you can:
              </div>
              <ul className="space-y-1.5 text-[#64697D] list-disc pl-5">
                <li>Create delivery challans to accompany your goods when they are in transit.</li>
                <li>Convert a delivery challan into an invoice to charge your customers.</li>
                <li>Mark your delivery challan as returned or record partial returns.</li>
              </ul>
            </div>
          </div>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <tr>
              <TableHead className="pl-6 pr-4">Challan No</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead align="right">Total Items</TableHead>
              <TableHead align="center" className="pr-6 pl-4">
                Status
              </TableHead>
            </tr>
          </TableHeader>
          <TableBody>
            {filteredData.map((item: any) => (
              <TableRow
                key={item.id}
                className="group cursor-pointer"
                onClick={() => navigate(`/delivery-notes/${item.id}`)}
              >
                <TableCell className="pl-6 pr-4 font-medium text-[#222536]">
                  {item.noteNo}
                </TableCell>
                <TableCell>
                  <DateCell value={item.date} />
                </TableCell>
                <TableCell className="font-medium text-[#222536]">
                  {item.businessPartner?.name || '—'}
                </TableCell>
                <TableCell align="right" className="font-medium text-[#222536] tabular-nums">
                  {item.items?.length || 0}
                </TableCell>
                <TableCell align="center" className="pr-6 pl-4">
                  <StatusBadge status={item.status || 'OPEN'} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </PageContainer>
  );
};

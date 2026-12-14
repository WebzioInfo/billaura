import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import notification from '@/core/services/NotificationService';
import apiClient from '@/core/api';
import { Button, Input, Select } from '@/shared/components/ui';
import { IconLoader2 as Loader2, IconDeviceFloppy as Save, IconFileText as FileText } from '@tabler/icons-react';

const DOCUMENT_TYPES = [
  { id: 'TAX_INVOICE', label: 'B2B Sales Invoice', prefix: 'B2BF/' },
  { id: 'RETAIL_INVOICE', label: 'B2C Sales Invoice', prefix: 'B2CF/' },
  { id: 'QUOTATION', label: 'Quotation', prefix: 'QT-{YY}-' },
  { id: 'RECEIPT', label: 'Payment Receipt', prefix: 'REC-{YY}-' },
  { id: 'PURCHASE_ORDER', label: 'Purchase Order', prefix: 'PO-{YY}-' },
  { id: 'BILL', label: 'Purchase Bill', prefix: 'BILL-{YY}-' },
  { id: 'PAYMENT', label: 'Payment Made', prefix: 'PAY-{YY}-' },
  { id: 'JOURNAL', label: 'Journal Entry', prefix: 'JV-{YY}-' },
];

type NumberingProps = {
  invoiceType?: 'TAX_INVOICE' | 'RETAIL_INVOICE' | `INTERNAL:${string}`;
  onSaved?: (nextNumber: string) => void;
};

export const DocumentNumbering = ({ invoiceType, onSaved }: NumberingProps) => {
  const queryClient = useQueryClient();
  const [selectedType, setActiveType] = useState('TAX_INVOICE');
  const activeType = invoiceType ?? selectedType;
  const internal = activeType.startsWith('INTERNAL:');
  const selected = internal ? { prefix: 'INT-', label: 'Internal invoice' } : DOCUMENT_TYPES.find(item => item.id === activeType)!;
  const invoice = internal || activeType === 'TAX_INVOICE' || activeType === 'RETAIL_INVOICE';
  const defaults = {
    prefix: selected.prefix, suffix: invoice ? '/{FY}' : '', padding: invoice ? 1 : 6,
    currentNumber: 0, resetLogic: invoice ? 'FINANCIAL_YEAR' : 'YEARLY', sequenceType: 'SEQUENTIAL',
  };
  const [draft, setFormData] = useState<typeof defaults>();
  const { data: config, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ['sequence-config', activeType],
    queryFn: async () => {
      const res = await apiClient.get(`/sequences/config/${activeType}`);
      const data = res?.data?.data ?? res?.data ?? res;
      if (internal && !data?.nextNumber) throw new Error('Department numbering unavailable');
      if (!data) return defaults;
      return {
        prefix: data.prefix ?? defaults.prefix,
        suffix: data.suffix ?? defaults.suffix,
        padding: data.padding ?? defaults.padding,
        currentNumber: data.currentNumber ?? 0,
        resetLogic: data.resetLogic ?? defaults.resetLogic,
        sequenceType: data.sequenceType ?? 'SEQUENTIAL',
      };
    },
    staleTime: 0,
  });
  const formData = draft ?? config ?? defaults;

  const saveMutation = useMutation({
    mutationFn: async (data: typeof formData) => {
      const res = await apiClient.post(`/sequences/config/${activeType}`, data);
      return res?.data?.data ?? res?.data ?? res;
    },
    onSuccess: async (saved) => {
      notification.success('Sequence settings saved successfully');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sequence-config', activeType] }),
        queryClient.invalidateQueries({ queryKey: ['sales-documents', 'next-number'] }),
      ]);
      setFormData(undefined);
      if (invoiceType && saved?.nextNumber) onSaved?.(saved.nextNumber);
    },
    onError: (err: any) => {
      notification.error(err.response?.data?.message || 'Failed to save sequence settings');
    }
  });

  const generatePreview = () => {
    const { prefix, suffix, padding, currentNumber, sequenceType } = formData;
    const now = new Date();
    const india = new Date(now.getTime() + 330 * 60_000);
    const start = india.getUTCFullYear() - (india.getUTCMonth() < 3 ? 1 : 0);
    const fy = String(start).slice(-2) + '-' + String(start + 1).slice(-2);
    const year = (invoice ? india.getUTCFullYear() : now.getFullYear()).toString();
    const shortYear = year.substring(2);
    const month = ((invoice ? india.getUTCMonth() : now.getMonth()) + 1).toString().padStart(2, '0');

    const formattedPrefix = (prefix || '')
      .replace(/{FY}/g, fy)
      .replace(/{YYYY}/g, year)
      .replace(/{YY}/g, shortYear)
      .replace(/{MM}/g, month);

    const formattedSuffix = (suffix || '')
      .replace(/{FY}/g, fy)
      .replace(/{YYYY}/g, year)
      .replace(/{YY}/g, shortYear)
      .replace(/{MM}/g, month);

    if (sequenceType === 'RANDOM') {
      return `${formattedPrefix}X8F29K${formattedSuffix}`;
    }

    const numStr = (currentNumber + 1).toString().padStart(padding, '0');
    return `${formattedPrefix}${numStr}${formattedSuffix}`;
  };

  const validNumber = Number.isInteger(formData.currentNumber) && formData.currentNumber >= 0 && formData.currentNumber < 2147483647;
  const editor = (
    <div className={invoiceType ? "p-5" : "lg:col-span-3 bg-card border border-border rounded-xl p-6 shadow-sm"}>
      {isError ? (
        <div role="alert" className="text-sm text-slate-700">
          Unable to load {selected.label} settings.
          <button type="button" className="ml-3 text-blue-700" onClick={() => void refetch()}>Retry</button>
        </div>
      ) : isLoading ? (
        <div className="h-48 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <fieldset disabled={saveMutation.isPending || (!!invoiceType && isFetching && !draft)} className={invoiceType ? "space-y-4 min-w-0" : "space-y-8"}>
          {/* Live Preview */}
          <div className="bg-muted/50 p-6 rounded-xl border border-border/50 text-center space-y-2">
            <div className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">{selected.label} · Next number preview</div>
            <div className="text-3xl font-bold text-primary font-mono break-all" aria-live="polite">{validNumber ? generatePreview() : "—"}</div>
            <div className="text-xs text-muted-foreground max-w-md mx-auto mt-2">
              {invoice && <span>{"{FY}"} financial year · </span>}
              {"{YYYY}"} year · {"{YY}"} short year · {"{MM}"} month
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Input
              label="Prefix"
              value={formData.prefix}
              onChange={e => setFormData({ ...formData, prefix: e.target.value })}
              placeholder="e.g. INV-{YY}-"
            />

            <Input
              label="Suffix"
              value={formData.suffix}
              onChange={e => setFormData({ ...formData, suffix: e.target.value })}
              placeholder="e.g. /MUM"
            />

            <Select
              label="Number Padding (Length)"
              value={formData.padding.toString()}
              onChange={e => setFormData({ ...formData, padding: parseInt(e.target.value) })}
              options={[
                { label: 'No padding (1)', value: '1' },
                { label: '2 Digits (01)', value: '2' },
                { label: '3 Digits (001)', value: '3' },
                { label: '4 Digits (0001)', value: '4' },
                { label: '5 Digits (00001)', value: '5' },
                { label: '6 Digits (000001)', value: '6' },
                { label: '7 Digits (0000001)', value: '7' },
              ]}
            />

            <Select
              label="Reset Logic"
              value={formData.resetLogic}
              onChange={e => setFormData({ ...formData, resetLogic: e.target.value })}
              options={[
                ...(invoice ? [{ label: 'Reset Financial Year (April)', value: 'FINANCIAL_YEAR' }] : []),
                { label: 'Never Reset', value: 'NEVER' },
                { label: 'Reset Yearly', value: 'YEARLY' },
                { label: 'Reset Monthly', value: 'MONTHLY' },
              ]}
            />

            <div className="md:col-span-2">
              <Input
                label={invoiceType ? "Next sequence number" : "Current Sequence Value (Last Generated)"}
                type="number"
                aria-label={invoiceType ? "Next sequence number" : "Last generated number"}
                min={invoiceType ? 1 : 0}
                max={invoiceType ? 2147483647 : 2147483646}
                value={Number.isNaN(formData.currentNumber) ? '' : formData.currentNumber + (invoiceType ? 1 : 0)}
                onChange={e => setFormData({ ...formData, currentNumber: e.target.valueAsNumber - (invoiceType ? 1 : 0) })}
                helperText={invoiceType
                  ? "Applies to this series across your organization. Used numbers are skipped. The number is assigned when you save the invoice."
                  : "Enter the last number used. Existing invoice numbers cannot be reused."}
              />
            </div>
          </div>

          {!validNumber && <p role="alert" className="text-sm text-red-700">Enter a whole number from {invoiceType ? '1 to 2147483647' : '0 to 2147483646'}.</p>}
          {saveMutation.isError && <p role="alert" className="text-sm text-red-700">{String((saveMutation.error as any)?.response?.data?.message || 'Could not save numbering rules. Please try again.')}</p>}
          <div className="flex flex-wrap gap-2 justify-end pt-4 border-t border-border">
            {invoiceType && !draft && (
              <Button type="button" variant="secondary" onClick={() => onSaved?.(generatePreview())}>
                {internal ? 'Use department series' : 'Use official series'}
              </Button>
            )}
            <Button
              type="button"
              variant="primary"
              onClick={() => saveMutation.mutate(formData)}
              disabled={!validNumber || saveMutation.isPending || (!!invoiceType && !draft)}
              className="gap-2"
            >
              {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {invoiceType ? "Save and use series" : "Save Sequence Rules"}
            </Button>
          </div>
        </fieldset>
      )}
    </div>
  );
  if (invoiceType) return editor;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground">Document Numbering</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure sequence rules for each document type in your organization.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Document Type Selector */}
        <div className="lg:col-span-1 space-y-2">
          {DOCUMENT_TYPES.map(type => (
            <button
              key={type.id}
              aria-pressed={activeType === type.id}
              disabled={saveMutation.isPending}
              onClick={() => {
                if (activeType !== type.id) {
                  setFormData(undefined);
                  setActiveType(type.id);
                }
              }}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${
                activeType === type.id 
                ? 'bg-primary/10 text-primary border border-primary/20 shadow-sm' 
                : 'hover:bg-muted text-foreground border border-transparent'
              }`}
            >
              <FileText className={`w-4 h-4 ${activeType === type.id ? 'text-primary' : 'text-muted-foreground'}`} />
              <div className="flex-1 text-left text-sm font-medium">{type.label}</div>
            </button>
          ))}
        </div>

        {editor}
      </div>
    </div>
  );
};

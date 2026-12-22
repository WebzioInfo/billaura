import { computeRoundOff } from '@/shared/utils/roundOff';
import { loadAllPaginated } from '@/core/api/paginatedOptions';
import { usePaymentTerms } from '@/shared/hooks/usePaymentTerms';
import { InternalNumber } from '../security/internalAccess';
import { useInternalAccess } from '../security/internalAccess';
import { DocumentNumbering } from '../settings/pages/DocumentNumbering';
import { ledgerOptionsQuery } from '../accounting/accountOptions';
import { useDraftValue } from '@/shared/hooks/useDraftValue';
import { useSessionStore } from "@/features/auth/stores/sessionStore";
import React, { useState, useEffect, useMemo } from 'react';
import { useForm, useFieldArray, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, useSearchParams, useParams } from 'react-router-dom';
import { IconFileText as FileText, IconSettings as Settings, IconX as X, IconRefresh as RefreshCw, IconAlertCircle as AlertCircle, IconInfoCircle as Info, IconHelpCircle as HelpCircle, IconShoppingCart as ShoppingCart, IconChevronDown as ChevronDown, IconPackage as Package } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import apiClient, { ensureArray } from '@/core/api';
import notification from '@/core/services/NotificationService';
import { erpInvalidate } from '@/core/query/erpConsistency';
import { templateService } from '@/features/settings/services/templateService';
import {
  ZohoTransactionForm,
  ZohoItemTable,
  ZohoTotalsBox,
  ZohoFormFooter,
  ZohoAttachmentUploader,
  ZohoItemRow,
  AttachmentFile,
} from '@/shared/components/zoho';
import { SearchableSelect, PageLoader } from '@/shared/components/ui';
import { cn } from '@/lib/utils';

import { STATE_NAMES as INDIAN_STATES, supplyState } from '@/shared/indianStates';

const CURRENCIES = [
  { code: 'INR', symbol: '₹', label: 'Indian Rupee (INR)' },
  { code: 'USD', symbol: '$', label: 'US Dollar (USD)' },
  { code: 'EUR', symbol: '€', label: 'Euro (EUR)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (GBP)' },
];

const invoiceItemSchema = z.object({
  productId: z.string().optional(),
  name: z.string().optional(),
  description: z.string().optional(),
  qty: z.coerce.number().min(0.0001, 'Qty must be greater than zero'),
  rate: z.coerce.number().min(0, 'Rate must be >= 0'),
  taxPercent: z.coerce.number().min(0).default(0),
  discount: z.coerce.number().min(0).default(0),
  discountType: z.enum(['%', 'amount']).optional(),
  taxPreference: z.string().optional(),
  unit: z.string().optional(),
});

const invoiceSchema = z.object({
  invoiceType: z.enum(['B2B', 'B2C', 'NO_TAX']).default('B2B'),
  customerId: z.string().min(1, 'Select a customer'),
  invoiceNo: z.string().optional(),
  salesAccountId: z.string().optional(),
  orderNumber: z.string().optional(),
  referenceNo: z.string().optional(),
  invoiceCategoryId: z.string().optional(),
  taxTreatmentId: z.string().optional(),
  numberingSeriesId: z.string().optional(),
  internalDepartmentId: z.string().optional(),
  taxExemptionReason: z.string().optional(),
  date: z.string().nonempty('Select date'),
  dueDate: z.string().optional(),
  paymentTerms: z.string().default('Due on Receipt'),
  salesperson: z.string().optional(),
  subject: z.string().optional(),
  expectedShipmentDate: z.string().optional(),
  deliveryMethod: z.string().optional(),
  currency: z.string().default('INR'),
  billingAddress: z.string().optional(),
  shippingAddress: z.string().optional(),
  placeOfSupply: z.string().optional(),
  notes: z.string().optional(),
  termsConditions: z.string().optional(),
  adjustment: z.coerce.number().default(0),
  tdsTcsType: z.enum(['NONE', 'TDS', 'TCS']).default('NONE'),
  tdsTcsAmount: z.coerce.number().default(0),
  items: z.array(invoiceItemSchema).min(1, 'At least one line item is required'),
});

type InvoiceFormValues = z.infer<typeof invoiceSchema>;

export type SalesDocumentType =
  | 'INVOICE'
  | 'BILL_OF_SUPPLY'
  | 'EXEMPT_SUPPLY'
  | 'NIL_RATED_INVOICE'
  | 'EXPORT_INVOICE'
  | 'SEZ_INVOICE'
  | 'PROFORMA'
  | 'QUOTATION'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'DELIVERY_CHALLAN'
  | 'SALES_ORDER';

function invoiceDocumentType(type?: string) {
  if (type === 'B2C') return 'RETAIL_INVOICE';
  if (type === 'NO_TAX') return 'BILL_OF_SUPPLY';
  return 'TAX_INVOICE';
}

interface SalesDocumentFormProps {
  initialDocType?: SalesDocumentType;
}

export const SalesDocumentForm: React.FC<SalesDocumentFormProps> = ({
  initialDocType = 'INVOICE',
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);

  const duplicateId = searchParams.get('duplicateId');
  const salesOrderId = searchParams.get('salesOrderId');
  const quotationId = !isEditMode && initialDocType === 'INVOICE' ? searchParams.get('quotationId') : null;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [customerDrawerOpen, setCustomerDrawerOpen] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<'DRAFT' | 'SENT'>('SENT');
  const [docType] = useState<SalesDocumentType>(initialDocType);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [docClassification, setDocClassification] = useState<'OFFICIAL' | 'INTERNAL'>('OFFICIAL');
  const [numMode, setNumMode] = useState<'AUTO' | 'MANUAL'>('AUTO');
  const [numPrefix, setNumPrefix] = useState('B2BF/');
  const [numNext, setNumNext] = useState('1');
  const [manualInvoice, setManualInvoice] = useState(false);
  const [seriesChoice, setSeriesChoice] = useState<{ customerId?: string; type: 'B2B' | 'B2C' }>();
  const [attachedFiles, setAttachedFiles] = useState<AttachmentFile[]>([]);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkSearch, setBulkSearch] = useState('');
  const [selectedBulkIds, setSelectedBulkIds] = useState<string[]>([]);
  const owner = useSessionStore(state => state.user);
  const FORM_STORAGE_KEY = ['billzio_sales_form_draft', owner?.companyId ?? owner?.tenantId, owner?.id, docType].join(':');
  const [insufficientStockModal, setInsufficientStockModal] = useState<{
    items: { name: string; available: number; requested: number; shortage: number }[];
    formData: InvoiceFormValues;
  } | null>(null);

  const templateDocType =
    docType === 'QUOTATION' ? 'quote' :
      docType === 'SALES_ORDER' ? 'sales_order' :
        docType === 'CREDIT_NOTE' ? 'credit_note' :
          docType === 'DELIVERY_CHALLAN' ? 'delivery_challan' : 'invoice';

  const { data: availableTemplates = [] } = useQuery({
    queryKey: ['document-templates', templateDocType],
    queryFn: () => templateService.getTemplates(templateDocType),
  });



  const form = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceSchema) as any,
    defaultValues: {
      invoiceType: 'B2B',
      customerId: '',
      invoiceNo: '',
      salesAccountId: '',
      orderNumber: '',
      referenceNo: '',
      date: new Date().toISOString().split('T')[0],
      dueDate: new Date().toISOString().split('T')[0],
      paymentTerms: 'Due on Receipt',
      salesperson: '',
      subject: '',
      expectedShipmentDate: '',
      deliveryMethod: '',
      currency: 'INR',
      notes: initialDocType === 'SALES_ORDER' ? '' : 'Thanks for your business.',
      termsConditions:
        initialDocType === 'SALES_ORDER'
          ? ''
          : '1. Goods once sold will not be taken back or exchanged.\n2. Interest @ 18% per annum will be charged if payment is not received within due date.',
      adjustment: 0,
      tdsTcsType: 'NONE',
      tdsTcsAmount: 0,
      items: [
        {
          productId: '',
          name: '',
          description: '',
          qty: 1,
          rate: 0,
          taxPercent: 18,
          discount: 0,
          unit: 'Pcs',
        },
      ],
    },
  });

  const {
    register,
    control,
    handleSubmit,
    getValues,
    formState: { errors },
    setValue,
  } = form;

  const { append } = useFieldArray({
    control,
    name: 'items',
  });

  // Master Data Queries
  const { data: meData, isLoading: meLoading } = useQuery<any>({
    queryKey: ['auth', 'me'],
    queryFn: () => apiClient.get('/auth/me'),
    staleTime: 5 * 60 * 1000,
  });

  const { data: customersData, isLoading: custLoading } = useQuery<any>({
    queryKey: ['customers'],
    queryFn: () => apiClient.get('/customers'),
    staleTime: 5 * 60 * 1000,
  });

  const { data: productsData, isLoading: prodLoading } = useQuery<any>({
    queryKey: ['products'],
    queryFn: () => loadAllPaginated('/products'),
    staleTime: 5 * 60 * 1000,
  });

  const { data: employeesData } = useQuery<any>({
    queryKey: ['hr', 'employees'],
    queryFn: () => apiClient.get('/hr/employees').catch(() => ({ data: [] })),
    staleTime: 5 * 60 * 1000,
  });

  useQuery<any>({
    queryKey: ['invoice-categories'],
    queryFn: () => apiClient.get('/invoice-config/categories').catch(() => []),
    staleTime: 5 * 60 * 1000,
  });

  const { data: revenueAccountsData = [] } = useQuery<any[]>({
    ...ledgerOptionsQuery,
    select: rows => rows.filter(row => row.category === 'REVENUE'),
  });

  const watchedValues = useWatch({ control });
  const unlocked = useInternalAccess(state => Boolean(state.token));
  const newInvoice = docType === 'INVOICE' && !isEditMode;
  const internalId = unlocked && newInvoice ? watchedValues.internalDepartmentId : undefined;
  useEffect(() => {
    if (!unlocked && watchedValues.internalDepartmentId) {
      setValue('internalDepartmentId', '');
      setValue('invoiceNo', '');
      setManualInvoice(false);
    }
  }, [unlocked, watchedValues.internalDepartmentId, setValue]);
  const [departmentChoice, setDepartmentChoice] = useState('');
  const [numberTab, setNumberTab] = useState<'Official' | 'Internal'>('Official');
  const departments = useQuery({
    queryKey: ['invoice-departments', owner?.companyId ?? owner?.tenantId, owner?.id],
    enabled: unlocked && newInvoice,
    queryFn: async () => {
      const res = await apiClient.get<any>('/sequences/invoice-departments');
      const rows = res?.data?.data ?? res?.data ?? res;
      if (!Array.isArray(rows)) throw new Error('Unable to load departments');
      return rows as { id: string; name: string }[];
    },
  });
  const previewType = docType === 'INVOICE' ? invoiceDocumentType(watchedValues.invoiceType) : docType;

  const { data: nextNoData, isLoading: nextNoLoading, refetch: refetchNextNo } = useQuery<any>({
    queryKey: ['sales-documents', 'next-number', previewType, internalId],
    queryFn: async () => {
      if (internalId) {
        const res = await apiClient.get<any>('/sequences/config/INTERNAL:' + encodeURIComponent(internalId));
        const series = res?.data?.data ?? res?.data ?? res;
        return { ...series, prefix: series.resolvedPrefix };
      }
      let endpoint = '/sales/invoices/next-number';
      const params = new URLSearchParams();
      if (docType === 'QUOTATION') endpoint = '/sales/quotations/next-number';
      else if (docType === 'SALES_ORDER') endpoint = '/sales-orders/next-number';
      else {
        params.set('type', previewType);
        const queryStr = params.toString();
        if (queryStr) endpoint += `?${queryStr}`;
      }
      const res = await apiClient.get<any>(endpoint);
      return res?.data?.data || res?.data || res;
    },
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
    enabled: !isEditMode,
  });

  const products = useMemo(() => ensureArray(productsData), [productsData]);
  const employees = useMemo(() => ensureArray(employeesData), [employeesData]);
  const revenueAccounts = useMemo(() => ensureArray(revenueAccountsData), [revenueAccountsData]);

  const companyProfile = useMemo(() => {
    return meData?.company || meData?.data?.company || null;
  }, [meData]);

  // Draft fetch if in edit mode
  const { data: draftData, isLoading: draftLoading } = useQuery<any>({
    queryKey: ['sales-draft-edit', id, docType],
    queryFn: async () => {
      if (!id) return null;
      let endpoint = `/sales/invoices/${id}`;
      if (docType === 'SALES_ORDER') endpoint = `/sales-orders/${id}`;
      const res = await apiClient.get<any>(endpoint);
      return res?.data?.data || res?.data || res;
    },
    enabled: !!id,
    staleTime: 0,
  });

  const quoteQuery = useQuery({
    queryKey: ['quotation-conversion', owner?.companyId ?? owner?.tenantId, quotationId],
    enabled: Boolean(quotationId),
    queryFn: async () => {
      const res = await apiClient.get<any>(`/sales/quotations/${encodeURIComponent(quotationId!)}`);
      const quote = res?.data?.data ?? res?.data ?? res;
      if (quote?.id !== quotationId) throw new Error('Unable to load the source quotation.');
      if (['CONVERTED', 'INVOICED'].includes(quote.status)) {
        throw new Error('This quotation has already been converted into an invoice.');
      }
      return quote;
    },
  });
  const quote = quoteQuery.data;
  const quoteCustomer = quote?.businessPartner;
  const customers = useMemo(() => {
    const rows = ensureArray(customersData);
    return quoteCustomer && !rows.some(row => row.id === quoteCustomer.id) ? [quoteCustomer, ...rows] : rows;
  }, [customersData, quoteCustomer]);
  const appliedQuote = React.useRef<string | null>(null);
  useEffect(() => {
    if (!quote || appliedQuote.current === quote.id) return;
    appliedQuote.current = quote.id;
    setValue('customerId', quote.businessPartnerId);
    if (quote.placeOfSupply) {
      setValue('placeOfSupply', supplyState(quote.placeOfSupply), { shouldDirty: true });
    }
    setValue('currency', quote.currency || quote.gstBreakup?.currency || quote.businessPartner?.currency || 'INR');
    setValue('billingAddress', quote.billingAddress ?? quote.businessPartner?.address ?? undefined);
    setValue('shippingAddress', quote.shippingAddress ?? quote.businessPartner?.shippingAddress ?? undefined);
    setValue('referenceNo', quote.referenceNo || '');
    setValue('orderNumber', quote.referenceNo || '');
    setValue('subject', quote.subject || '');
    setValue('salesperson', quote.salesperson || '');
    setValue('invoiceCategoryId', quote.invoiceCategoryId || undefined);
    if (quote.gstBreakup?.paymentTerms) setValue('paymentTerms', quote.gstBreakup.paymentTerms);
    setValue('notes', quote.notes || '');
    setValue('termsConditions', quote.termsConditions || '');
    setValue('adjustment', Number(quote.adjustment ?? 0));
    setValue('items', (quote.items || []).map((item: any) => {
      const qty = Number(item.qty);
      const rate = Number(item.rate);
      const taxAmount = Number(item.taxAmount);
      const taxable = Number(item.total) - taxAmount;
      // Older quotes stored the discounted total but did not store the discount itself.
      const previousDiscount = Math.max(0, Number((qty * rate - taxable).toFixed(2)));
      const discount = Number(item.discount ?? (previousDiscount > 0.01 ? previousDiscount : 0));
      const taxPercent = Number(item.taxPercent ?? 0);
      const taxPreference = item.taxPreference ?? (taxAmount > 0 ? 'TAXABLE'
        : taxable * taxPercent / 100 >= 0.01 ? 'EXEMPT' : undefined);
      const taxExempt = ['EXEMPT', 'NIL_RATED', 'ZERO_RATED', 'NOT_APPLICABLE', 'NON_GST'].includes(taxPreference);
      return {
        productId: item.productId ?? '',
        name: item.product?.name || item.description || '',
        description: item.description || '',
        qty,
        rate,
        taxPercent: taxExempt ? 0 : taxPercent,
        taxPreference,
        discount,
        discountType: item.discountType === '%' ? '%' : 'amount',
        unit: item.unit || item.product?.unit || 'Pcs',
      };
    }));
  }, [quote, setValue]);

  const defaultTemplate = availableTemplates.find((t: any) => t.isDefault) ?? availableTemplates[0];
  const [requestedTemplate, setSelectedTemplateId] = useDraftValue<string>(draftData?.templateId ?? '', id);
  const selectedTemplateId = requestedTemplate && (!availableTemplates.length || availableTemplates.some((t: any) => t.id === requestedTemplate))
    ? requestedTemplate : defaultTemplate?.id ?? '';
  const [rounding, setRounding] = useDraftValue(
    {
      auto: draftData
        ? (draftData.autoRoundOff ?? draftData.gstBreakup?.autoRoundOff ?? false)
        : (quote?.autoRoundOff ?? !quotationId),
      manual: Number(draftData?.roundOff ?? draftData?.gstBreakup?.roundOff ?? 0),
    },
    id ?? quotationId,
  );
  const autoRoundOff = rounding.auto;
  const manualRoundOff = autoRoundOff ? 0 : rounding.manual;

  const isLoading =
    meLoading ||
    custLoading ||
    prodLoading ||
    (!isEditMode && docType !== 'INVOICE' && nextNoLoading) ||
    (isEditMode && draftLoading) ||
    (Boolean(quotationId) && quoteQuery.isPending);

  const numPadding = docType === 'INVOICE' ? nextNoData?.padding ?? 1 : 5;
  const numSuffix = docType === 'INVOICE' && docClassification === 'OFFICIAL' ? nextNoData?.resolvedSuffix ?? '' : '';
  const seriesType = docType === 'INVOICE' && !isEditMode &&
    (previewType === 'TAX_INVOICE' || previewType === 'RETAIL_INVOICE') ? previewType : undefined;
  const editorType = unlocked && numberTab === 'Internal'
    ? (departmentChoice ? (`INTERNAL:${departmentChoice}` as const) : undefined)
    : seriesType;
  const settingsDialog = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (isSettingsOpen) settingsDialog.current?.showModal();
  }, [isSettingsOpen]);

  const openNumberSettings = () => {
    setNumberTab(internalId ? 'Internal' : 'Official');
    setDepartmentChoice(internalId || '');
    setIsSettingsOpen(true);
  };

  useEffect(() => {
    if (isEditMode || (docType === 'INVOICE' && manualInvoice)) return;
    if (docType === 'INVOICE' || nextNoData?.nextNumber) {
      setValue('invoiceNo', nextNoData?.nextNumber ?? '');
    }
  }, [nextNoData, setValue, isEditMode, docType, manualInvoice]);

  // Pre-populate if editing an existing draft
  useEffect(() => {
    if (isEditMode && draftData) {
      if (draftData.businessPartnerId) setValue('customerId', draftData.businessPartnerId);
      const resolvedSalesAccountId =
        draftData.salesAccountId ||
        draftData.salesAccount?.id ||
        draftData.revenueAccountId ||
        draftData.items?.[0]?.salesAccountId ||
        draftData.items?.[0]?.product?.salesAccountId ||
        draftData.invoiceCategory?.salesAccountId ||
        '';
      if (resolvedSalesAccountId) setValue('salesAccountId', resolvedSalesAccountId);
      if (draftData.invoiceType) {
        setValue(
          'invoiceType',
          draftData.invoiceType === 'BILL_OF_SUPPLY'
            ? 'NO_TAX'
            : draftData.invoiceType === 'RETAIL_INVOICE'
              ? 'B2C'
              : 'B2B'
        );
      }
      if (draftData.invoiceNo) setValue('invoiceNo', draftData.invoiceNo);
      if (draftData.orderNo) setValue('invoiceNo', draftData.orderNo);
      if (draftData.placeOfSupply) setValue('placeOfSupply', draftData.placeOfSupply);
      if (draftData.date) setValue('date', new Date(draftData.date).toISOString().split('T')[0]);
      if (draftData.dueDate) setValue('dueDate', new Date(draftData.dueDate).toISOString().split('T')[0]);
      setValue('billingAddress', draftData.billingAddress ?? undefined);
      setValue('shippingAddress', draftData.shippingAddress ?? undefined);
      if (draftData.currency || draftData.gstBreakup?.currency) {
        setValue('currency', draftData.currency || draftData.gstBreakup.currency);
      }

      const extraMeta =
        typeof draftData.gstBreakup === 'string'
          ? (() => {
            try {
              return JSON.parse(draftData.gstBreakup);
            } catch {
              return {};
            }
          })()
          : draftData.gstBreakup || {};
      setValue('salesperson', extraMeta.salesperson ?? draftData.salesperson ?? '');
      setValue('orderNumber', extraMeta.referenceNo ?? draftData.orderNumber ?? '');
      setValue('adjustment', Number(extraMeta.adjustment ?? draftData.adjustment ?? 0));
      setValue('tdsTcsType', extraMeta.tdsTcsType ?? 'NONE');
      setValue('tdsTcsAmount', Number(extraMeta.tdsTcsAmount ?? 0));
      setValue('notes', extraMeta.notes || draftData.notes || 'Thanks for your business.');
      setValue(
        'termsConditions',
        extraMeta.termsConditions || draftData.termsConditions || ''
      );
      if (draftData.paymentTerms || extraMeta.paymentTerms) {
        setValue('paymentTerms', draftData.paymentTerms || extraMeta.paymentTerms);
      }

      if (Array.isArray(draftData.items) && draftData.items.length > 0) {
        setValue(
          'items',
          draftData.items.map((it: any) => ({
            productId: it.productId || '',
            name: it.product?.name || it.description || '',
            description: it.description || '',
            qty: Number(it.qty ?? 1),
            rate: Number(it.rate || 0),
            taxPercent: Number(it.taxPercent ?? 18),
            discount: Number(draftData.gstBreakup?.lineDetails?.[it.id]?.discount ?? 0),
            discountType: draftData.gstBreakup?.lineDetails?.[it.id]?.discountType,
            taxPreference: draftData.gstBreakup?.lineDetails?.[it.id]?.taxPreference,
            unit: draftData.gstBreakup?.lineDetails?.[it.id]?.unit || it.product?.unit || 'Pcs',
          }))
        );
      }
    }
  }, [isEditMode, draftData, setValue]);

  // If converting from a Sales Order to Invoice
  const { data: salesOrderData } = useQuery<any>({
    queryKey: ['sales-order-convert', salesOrderId],
    queryFn: async () => {
      if (!salesOrderId) return null;
      const res = await apiClient.get<any>(`/sales-orders/${salesOrderId}`);
      return res?.data?.data || res?.data || res;
    },
    enabled: !!salesOrderId && !isEditMode,
    staleTime: 0,
  });

  useEffect(() => {
    if (!isEditMode && salesOrderData) {
      if (salesOrderData.businessPartnerId) {
        setValue('customerId', salesOrderData.businessPartnerId, { shouldDirty: true, shouldValidate: true });
      }
      if (salesOrderData.orderNo) {
        setValue('orderNumber', salesOrderData.orderNo, { shouldDirty: true, shouldValidate: true });
        setValue('referenceNo', salesOrderData.orderNo, { shouldDirty: true, shouldValidate: true });
      }
      if (salesOrderData.placeOfSupply) {
        setValue('placeOfSupply', salesOrderData.placeOfSupply, { shouldDirty: true });
      }
      if (Array.isArray(salesOrderData.items) && salesOrderData.items.length > 0) {
        setValue(
          'items',
          salesOrderData.items.map((it: any) => ({
            productId: it.productId || '',
            name: it.product?.name || it.description || '',
            description: it.description || it.product?.name || '',
            qty: Number(it.qty ?? 1),
            rate: Number(it.rate || 0),
            taxPercent: Number(it.taxPercent ?? 18),
            discount: 0,
            unit: it.product?.unit || 'Pcs',
          })),
          { shouldDirty: true, shouldValidate: true }
        );
      }
    }
  }, [salesOrderData, isEditMode, setValue]);

  // Restore only once, before auto-saving further edits.
  const [savedFormState, setSavedFormState] = useState<any>(() => {
    if (!isEditMode && !duplicateId && !salesOrderId && !quotationId) {
      try {
        const raw = sessionStorage.getItem(FORM_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (!unlocked && (parsed?.internalDepartmentId || /^INT-/i.test(parsed?.invoiceNo || ''))) return null;
          if (
            parsed &&
            (parsed.customerId || (parsed.items && parsed.items.length > 0 && parsed.items[0]?.productId))
          ) {
            return parsed;
          }
        }
      } catch {
        // ignore JSON parse error
      }
    }
    return null;
  });

  const handleRestoreSavedForm = () => {
    if (!savedFormState) return;
    if (savedFormState.customerId) setValue('customerId', savedFormState.customerId);
    if (docType === 'INVOICE' && ['B2B', 'B2C'].includes(savedFormState.invoiceType)) {
      setSeriesChoice({ customerId: savedFormState.customerId, type: savedFormState.invoiceType });
      setValue('invoiceType', savedFormState.invoiceType);
      setManualInvoice(Boolean(savedFormState.manualInvoice));
      setValue('internalDepartmentId', savedFormState.internalDepartmentId);
    }
    if (savedFormState.invoiceNo && (docType !== 'INVOICE' || savedFormState.manualInvoice)) {
      setValue('invoiceNo', savedFormState.invoiceNo);
    }
    if (savedFormState.notes) setValue('notes', savedFormState.notes);
    if (savedFormState.termsConditions) setValue('termsConditions', savedFormState.termsConditions);
    if (savedFormState.date) setValue('date', savedFormState.date);
    if (savedFormState.dueDate) setValue('dueDate', savedFormState.dueDate);
    if (savedFormState.items && Array.isArray(savedFormState.items)) {
      setValue('items', savedFormState.items);
    }
    notification.success('Unsaved form entries restored successfully');
    setSavedFormState(null);
  };

  const handleDiscardSavedForm = () => {
    sessionStorage.removeItem(FORM_STORAGE_KEY);
    setSavedFormState(null);
    notification.info('Unsaved draft discarded');
  };

  // Never persist internal details in browser storage.
  useEffect(() => {
    if (unlocked || watchedValues.internalDepartmentId || /^INT-/i.test(watchedValues.invoiceNo || '')) return;
    if (!isEditMode && !duplicateId && !salesOrderId && !quotationId) {
      const hasData =
        watchedValues.customerId ||
        (watchedValues.items && watchedValues.items.some((it: any) => it.productId || it.rate > 0));
      if (hasData) {
        sessionStorage.setItem(FORM_STORAGE_KEY, JSON.stringify({ ...watchedValues, manualInvoice }));
      }
    }
  }, [watchedValues, manualInvoice, isEditMode, duplicateId, salesOrderId, quotationId, FORM_STORAGE_KEY, unlocked]);

  const customerId = watchedValues.customerId;
  const selectedPlaceOfSupply = watchedValues.placeOfSupply;
  const selectedCurrencyCode = watchedValues.currency;
  const invoiceType = watchedValues.invoiceType;
  const watchedRows = useWatch({ control, name: 'items' });
  const items = React.useMemo(() => watchedRows ?? [], [watchedRows]);
  const adjustmentValue = watchedValues.adjustment || 0;
  const tdsTcsType = watchedValues.tdsTcsType || 'NONE';
  const tdsTcsAmount = watchedValues.tdsTcsAmount || 0;

  const currencySymbol =
    CURRENCIES.find((c) => c.code === selectedCurrencyCode)?.symbol || '₹';

  useEffect(() => {
    if (isEditMode || docType !== 'INVOICE' || invoiceType === 'NO_TAX') return;
    if (seriesChoice && seriesChoice.customerId === customerId) return;
    const customer = customers.find(c => c.id === customerId);
    if (!customer) return;
    const business = customer.customerType === 'B2B' || customer.customerType === 'BUSINESS'
      || customer.gstin || customer.gstNumber;
    const type = ['B2C', 'INDIVIDUAL'].includes(customer.customerType) || !business ? 'B2C' : 'B2B';
    if (invoiceType !== type) setValue('invoiceType', type);
  }, [customerId, customers, docType, invoiceType, isEditMode, seriesChoice, setValue]);

  const tenantState = supplyState(companyProfile?.state);
  useEffect(() => {
    if (isEditMode || quote?.placeOfSupply || salesOrderData?.placeOfSupply || form.getFieldState('placeOfSupply').isDirty) return;
    const customer = customers.find(c => c.id === customerId);
    setValue('placeOfSupply', supplyState(customer?.placeOfSupply, customer?.state, tenantState));
  }, [customerId, customers, tenantState, isEditMode, quote?.placeOfSupply, salesOrderData?.placeOfSupply, form, setValue]);

  const selectedCustomer = useMemo(() => {
    return customers.find((c: any) => c.id === customerId);
  }, [customerId, customers]);

  // Payment terms & due date calculation
  const termOptions = usePaymentTerms(watchedValues.paymentTerms);
  const handlePaymentTermsChange = (term: string) => {
    setValue('paymentTerms', term);
    const currentDate = getValues('date') ? new Date(getValues('date')) : new Date();
    if (isNaN(currentDate.getTime())) return;
    const option = termOptions.find((o) => o.name === term);
    const daysToAdd = option ? option.days : 0;
    currentDate.setDate(currentDate.getDate() + daysToAdd);
    setValue('dueDate', currentDate.toISOString().split('T')[0]);
  };

  // Calculations
  const totals = useMemo(() => {
    let rawSubTotal = 0;
    let totalDiscountAmount = 0;
    let totalTaxAmount = 0;
    let totalCgstAmount = 0;
    let totalSgstAmount = 0;
    let totalIgstAmount = 0;
    let totalQty = 0;

    const companyState = tenantState.toLowerCase();
    const supplyState = selectedPlaceOfSupply?.trim().toLowerCase() || companyState;
    const isInterState = supplyState && companyState && supplyState !== companyState;

    (items || []).forEach((item: any) => {
      if (!item) return;
      const qty = Number(item.qty) || 0;
      const rate = Number(item.rate) || 0;
      const discount = Number(item.discount) || 0;
      const taxRate = Number(item.taxPercent) || 0;

      const lineTotal = Number((rate * qty).toFixed(2));
      const lineDiscount = item.discountType === 'amount' ? discount : Number((lineTotal * discount / 100).toFixed(2));
      const taxableValue = Math.max(0, Number((lineTotal - lineDiscount).toFixed(2)));

      const isNonGst =
        docType === 'BILL_OF_SUPPLY' ||
        docType === 'EXEMPT_SUPPLY' ||
        docType === 'NIL_RATED_INVOICE' ||
        docType === 'EXPORT_INVOICE' ||
        invoiceType === 'NO_TAX';

      let lineTax = 0;
      if (!isNonGst) {
        lineTax = (taxableValue * taxRate) / 100;
      }

      rawSubTotal += lineTotal;
      totalDiscountAmount += lineTotal - taxableValue;
      const taxPart = Number((lineTax / (isInterState || docType === 'SALES_ORDER' ? 1 : 2)).toFixed(2));
      totalTaxAmount += isInterState || docType === 'SALES_ORDER' ? taxPart : taxPart * 2;
      totalQty += qty;

      if (!isNonGst) {
        if (isInterState) {
          totalIgstAmount += taxPart;
        } else {
          totalCgstAmount += docType === 'SALES_ORDER' ? taxPart / 2 : taxPart;
          totalSgstAmount = totalCgstAmount;
        }
      }
    });

    const finalSubTotal = Number((rawSubTotal - totalDiscountAmount).toFixed(2));
    totalTaxAmount = Number(totalTaxAmount.toFixed(2));
    let exactGrandTotal = finalSubTotal + totalTaxAmount + Number(adjustmentValue || 0);

    if (tdsTcsType === 'TDS') {
      exactGrandTotal -= Number(tdsTcsAmount || 0);
    } else if (tdsTcsType === 'TCS') {
      exactGrandTotal += Number(tdsTcsAmount || 0);
    }

    const exact = computeRoundOff(Math.max(0, exactGrandTotal), false).finalTotal;
    const { finalTotal: roundedGrandTotal } = computeRoundOff(Math.max(0, exact + manualRoundOff), autoRoundOff);
    const roundOff = Number((roundedGrandTotal - exact).toFixed(2));

    return {
      rawSubTotal,
      totalDiscountAmount,
      subTotal: finalSubTotal,
      taxTotal: totalTaxAmount,
      cgstTotal: totalCgstAmount,
      sgstTotal: totalSgstAmount,
      igstTotal: totalIgstAmount,
      roundOff,
      grandTotal: roundedGrandTotal,
      isInterState,
      totalQty,
    };
  }, [
    items,
    invoiceType,
    selectedPlaceOfSupply,
    tenantState,
    docType,
    adjustmentValue,
    autoRoundOff,
    manualRoundOff,
    tdsTcsType,
    tdsTcsAmount,
  ]);

  // Synchronize items with ZohoItemTable
  const zohoItems: ZohoItemRow[] = useMemo(() => {
    return (items || []).map((it: any, idx: number) => {
      const prod = products.find((p: any) => p.id === it.productId);
      const qty = Number(it.qty) || 1;
      const rate = Number(it.rate) || 0;
      const discount = Number(it.discount) || 0;
      const base = qty * rate;
      const discountVal = it.discountType === 'amount' ? discount : base * discount / 100;
      return {
        id: String(idx),
        productId: it.productId,
        name: it.name !== undefined ? it.name : (prod?.name || it.description || ''),
        description: it.description || '',
        quantity: qty,
        rate,
        discount,
        discountType: it.discountType ?? '%',
        taxRate: Number(it.taxPercent) || 0,
        amount: Math.max(0, base - discountVal),
      };
    });
  }, [items, products]);

  const handleZohoItemsChange = (newRows: ZohoItemRow[]) => {
    const mapped = newRows.map((row) => {
      const previous = items[Number(row.id)];
      const sameProduct = previous?.productId === (row.productId || '');
      const discount = Math.max(0, Number(row.discount) || 0);
      return {
        productId: row.productId || '',
        name: row.name ?? '',
        description: row.description || '',
        qty: Number(row.quantity) || 1,
        rate: Number(row.rate) || 0,
        taxPercent: Number(row.taxRate ?? 18),
        discount: row.discountType === 'amount' ? discount : Math.min(100, discount),
        discountType: row.discountType,
        taxPreference: sameProduct ? previous?.taxPreference : undefined,
        unit: (sameProduct ? previous?.unit : undefined) || 'Pcs',
      };
    });
    setValue('items', mapped, { shouldValidate: true, shouldDirty: true });
  };

  const handleAddItem = () => {
    append({
      productId: '',
      name: '',
      description: '',
      qty: 1,
      rate: 0,
      taxPercent: 18,
      discount: 0,
      unit: 'Pcs',
    });
  };

  const handleBulkAddConfirm = () => {
    if (selectedBulkIds.length === 0) {
      setBulkModalOpen(false);
      return;
    }
    const currentLines = form.getValues('items') || [];
    const isFirstEmpty =
      currentLines.length === 1 && !currentLines[0].productId && !currentLines[0].description;

    const newLines = selectedBulkIds.map((prodId) => {
      const prod = products.find((p: any) => p.id === prodId);
      return {
        productId: prod?.id || '',
        name: prod?.name || '',
        description: prod?.name ? `${prod.name}${prod.description ? ' - ' + prod.description : ''}` : '',
        qty: 1,
        rate: Number(prod?.sellingPrice || prod?.price || 0),
        taxPercent: Number(prod?.taxRate || prod?.gstRate || 18),
        discount: 0,
        unit: prod?.unit?.shortName || prod?.unit || 'Pcs',
      };
    });

    if (isFirstEmpty) {
      setValue('items', newLines, { shouldValidate: true, shouldDirty: true });
    } else {
      setValue('items', [...currentLines, ...newLines], { shouldValidate: true, shouldDirty: true });
    }

    setSelectedBulkIds([]);
    setBulkModalOpen(false);
  };

  // Attachment handling
  const handleFileUpload = (files: FileList | null) => {
    if (!files) return;
    const newFiles: AttachmentFile[] = Array.from(files).map((f) => ({
      name: f.name,
      size: f.size,
      type: f.type,
    }));
    setAttachedFiles((prev) => [...prev, ...newFiles].slice(0, 10));
    notification.success(`${newFiles.length} file(s) attached`);
  };

  const handleFileRemove = (index: number) => {
    setAttachedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // Form Submission
  const handleFormSubmit = async (data: InvoiceFormValues, allowNegativeStock = false, requestedStatus = submitStatus) => {
    setIsSubmitting(true);
    try {
      const isInvoiceDoc =
        docType !== 'QUOTATION' &&
        docType !== 'SALES_ORDER' &&
        docType !== 'CREDIT_NOTE' &&
        docType !== 'DELIVERY_CHALLAN';

      if (isInvoiceDoc && (!data.salesAccountId || !data.salesAccountId.trim())) {
        form.setError('salesAccountId', {
          type: 'manual',
          message: 'Revenue Account is required. Please choose an account from the dropdown.',
        });
        notification.error('Please choose a Revenue Account from the dropdown');
        setIsSubmitting(false);
        const element = document.querySelector('select[name="salesAccountId"]') as HTMLElement;
        if (element) {
          element.focus();
          element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        return;
      }
      // Stock availability validation for stock-tracked products
      if (!allowNegativeStock && requestedStatus !== 'DRAFT' && docType !== 'QUOTATION' && docType !== 'CREDIT_NOTE') {
        const aggregatedQty = new Map<string, number>();
        for (const item of data.items) {
          if (item.productId) {
            aggregatedQty.set(
              item.productId,
              (aggregatedQty.get(item.productId) || 0) + Number(item.qty || 0)
            );
          }
        }

        const shortages: { name: string; available: number; requested: number; shortage: number }[] = [];
        for (const [prodId, reqQty] of aggregatedQty.entries()) {
          const product = products.find((p) => p.id === prodId);
          if (
            product &&
            product.isTrackStock !== false &&
            !product.isService &&
            product.isInventoryItem !== false
          ) {
            const availableStock = product.stocks
              ? product.stocks.reduce(
                (acc: number, s: any) => acc + Number(s.availableQuantity ?? s.quantity ?? 0),
                0
              )
              : 0;

            if (reqQty > availableStock) {
              shortages.push({
                name: product.name,
                available: availableStock,
                requested: reqQty,
                shortage: reqQty - availableStock,
              });
            }
          }
        }

        if (shortages.length > 0) {
          setInsufficientStockModal({
            items: shortages,
            formData: data,
          });
          setIsSubmitting(false);
          return;
        }
      }

      const backendType = invoiceDocumentType(data.invoiceType);
      // A preview is not a reservation. Allocate automatically inside the create transaction.
      const explicitNumber = docType === 'INVOICE' && !isEditMode && !manualInvoice
        ? undefined : data.invoiceNo?.trim() || undefined;

      const payload = {
        customerId: data.customerId,
        businessPartnerId: data.customerId,
        templateId: selectedTemplateId || undefined,
        ...((docType === 'INVOICE' || docType === 'QUOTATION') && {
          currency: data.currency,
          billingAddress: data.billingAddress,
          shippingAddress: data.shippingAddress,
        }),
        ...(quotationId && { sourceDocumentType: 'QUOTATION', sourceDocumentId: quotationId }),
        invoiceNo: explicitNumber,
        documentNo: explicitNumber,
        date: data.date && !isNaN(new Date(data.date).getTime())
          ? new Date(data.date).toISOString()
          : new Date().toISOString(),
        dueDate: data.dueDate && !isNaN(new Date(data.dueDate).getTime())
          ? new Date(data.dueDate).toISOString()
          : undefined,
        invoiceType: backendType,
        salesAccountId: data.salesAccountId || undefined,
        placeOfSupply: data.placeOfSupply,
        status: requestedStatus,
        invoiceCategoryId: data.invoiceCategoryId,
        taxTreatmentId: data.taxTreatmentId,
        numberingSeriesId: data.numberingSeriesId,
        internalDepartmentId: unlocked && newInvoice && !manualInvoice ? data.internalDepartmentId || undefined : undefined,
        taxExemptionReason: data.taxExemptionReason,
        orderNumber: data.orderNumber || data.referenceNo,
        referenceNo: data.referenceNo || data.orderNumber,
        subject: data.subject,
        salesperson: data.salesperson,
        paymentTerms: data.paymentTerms || undefined,
        expectedShipmentDate: data.expectedShipmentDate && data.expectedShipmentDate.trim() !== ''
          ? new Date(data.expectedShipmentDate).toISOString()
          : undefined,
        deliveryMethod: data.deliveryMethod || undefined,
        adjustment: data.adjustment,
        autoRoundOff,
        ...((docType === 'INVOICE' && manualRoundOff) ? { roundOff: manualRoundOff } : {}),
        tdsTcsType: data.tdsTcsType,
        tdsTcsAmount: data.tdsTcsAmount,
        items: data.items.map((item) => {
          const discount = Number(item.discount) || 0;
          const rate = Number(item.rate);
          const qty = Number(item.qty);
          const lineDiscount = item.discountType === 'amount' ? discount : rate * qty * discount / 100;
          const supportsDiscount = docType === 'INVOICE' || docType === 'QUOTATION';
          return {
            productId: item.productId || undefined,
            description: item.description || item.name || '',
            qty,
            rate: supportsDiscount ? rate : Math.max(0, rate - lineDiscount / qty),
            ...(supportsDiscount && {
              discount,
              discountType: item.discountType === 'amount' && docType === 'QUOTATION' ? 'fixed' : item.discountType,
              unit: item.unit,
            }),
            ...(docType === 'INVOICE' && { taxPreference: item.taxPreference }),
            taxPercent:
              data.invoiceType === 'NO_TAX' ||
                docType === 'BILL_OF_SUPPLY' ||
                docType === 'EXEMPT_SUPPLY' ||
                docType === 'NIL_RATED_INVOICE' ||
                docType === 'EXPORT_INVOICE'
                ? 0
                : Number(item.taxPercent),
          };
        }),
        notes: data.notes,
        termsConditions: data.termsConditions,
      };

      let endpoint = '/sales/invoices';
      if (docType === 'QUOTATION') endpoint = '/sales/quotations';
      if (docType === 'SALES_ORDER') endpoint = '/sales-orders';

      const actualPayload: any = {
        ...payload,
        documentType: docType === 'INVOICE' ? backendType : docType,
      };
      if (allowNegativeStock) {
        actualPayload.allowNegativeStock = true;
      }
      if (docType === 'QUOTATION') actualPayload.quotationNo = data.invoiceNo?.trim() || undefined;
      if (docType === 'SALES_ORDER') actualPayload.orderNo = data.invoiceNo?.trim() || undefined;
      if (docType === 'CREDIT_NOTE') actualPayload.invoiceType = 'CREDIT_NOTE';
      if (docType === 'DELIVERY_CHALLAN') actualPayload.invoiceType = 'DELIVERY_CHALLAN';

      let resPayload: any;
      if (isEditMode) {
        let updateEndpoint = `/sales/invoices/${id}`;
        if (docType === 'SALES_ORDER') updateEndpoint = `/sales-orders/${id}`;
        const updatedDoc: any = await apiClient.put(updateEndpoint, actualPayload);
        resPayload = updatedDoc?.data?.data || updatedDoc?.data || updatedDoc;
        if (docType === 'SALES_ORDER') {
          await queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
          sessionStorage.removeItem(FORM_STORAGE_KEY);
          notification.success('Sales order updated successfully!');
          navigate('/sales-orders');
          return;
        }
        await erpInvalidate.invoice(queryClient, {
          customerId: data.customerId,
          invoiceId: id,
        });
        await queryClient.invalidateQueries({ queryKey: ['products'] });
        await queryClient.invalidateQueries({ queryKey: ['stocks'] });
        sessionStorage.removeItem(FORM_STORAGE_KEY);
        notification.success(
          requestedStatus === 'DRAFT'
            ? 'Draft updated successfully!'
            : 'Draft finalized and document issued successfully!'
        );
        navigate(`/invoices/${id}`);
        return;
      }

      const createdDoc: any = await apiClient.post(endpoint, actualPayload);
      resPayload = createdDoc?.data?.data || createdDoc?.data || createdDoc;
      if (quotationId) {
        await queryClient.invalidateQueries({ queryKey: ['quotation', quotationId] });
        await queryClient.invalidateQueries({ queryKey: ['quotations-list-pane'] });
        await queryClient.invalidateQueries({ queryKey: ['quotations'] });
        await queryClient.invalidateQueries({ queryKey: ['quotation-conversion'] });
      } else {
        sessionStorage.removeItem(FORM_STORAGE_KEY);
      }

      if (docType === 'QUOTATION') {
        await queryClient.invalidateQueries({ queryKey: ['quotations'] });
        notification.success(
          requestedStatus === 'DRAFT' ? 'Quote draft saved successfully!' : 'Quote created and issued!'
        );
        navigate(resPayload?.id ? `/quotations/${resPayload.id}` : '/quotations');
      } else if (docType === 'SALES_ORDER') {
        await queryClient.invalidateQueries({ queryKey: ['sales-orders'] });
        notification.success('Sales order created successfully!');
        navigate('/sales-orders');
      } else if (docType === 'CREDIT_NOTE') {
        await queryClient.invalidateQueries({ queryKey: ['credit-notes'] });
        notification.success('Credit note saved successfully!');
        navigate('/credit-notes');
      } else {
        await erpInvalidate.invoice(queryClient, { customerId: data.customerId });
        await queryClient.invalidateQueries({ queryKey: ['products'] });
        await queryClient.invalidateQueries({ queryKey: ['stocks'] });
        notification.success(
          requestedStatus === 'DRAFT'
            ? 'Invoice draft saved successfully!'
            : 'Invoice created and issued successfully!'
        );
        navigate(resPayload?.id ? `/invoices/${resPayload.id}` : '/invoices');
      }
    } catch (err: any) {
      console.error(err);
      let errorMsg = `Failed to ${isEditMode ? 'update' : 'create'} ${docType.toLowerCase()}`;
      if (err.response?.data?.message) {
        const m = err.response.data.message;
        errorMsg = Array.isArray(m) ? m.join(', ') : m;
      } else if (err.message) {
        errorMsg = err.message;
      }

      if (typeof errorMsg === 'string' && errorMsg.includes('Insufficient stock for product')) {
        const match = errorMsg.match(/Insufficient stock for product "([^"]+)". Available: ([0-9.-]+), Requested: ([0-9.-]+)/);
        if (match) {
          const [, name, availStr, reqStr] = match;
          const avail = Number(availStr);
          const req = Number(reqStr);
          setInsufficientStockModal({
            items: [{ name, available: avail, requested: req, shortage: req - avail }],
            formData: data,
          });
          return;
        }
      }

      notification.error(errorMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const onSubmit = (data: InvoiceFormValues) => {
    return handleFormSubmit(data, false);
  };

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center bg-white">
        <PageLoader
          title="Loading Document Form..."
          description="Fetching customer records, items, and sequence numbers..."
        />
      </div>
    );
  }

  if (quotationId && quoteQuery.isError) {
    return (
      <div className="p-6 space-y-3" role="alert">
        <p>{quoteQuery.error.message || 'Unable to load the source quotation.'}</p>
        <button type="button" className="text-blue-700" onClick={() => void quoteQuery.refetch()}>Retry</button>
        <button type="button" className="ml-4 text-blue-700" onClick={() => navigate(`/quotations/${quotationId}`)}>Back to quotation</button>
      </div>
    );
  }

  // Header Band
  const headerBand = (
    <div className="flex flex-col sm:flex-row sm:items-center gap-4">
      <label className="text-xs font-medium text-[#DC2626] w-36 shrink-0 flex items-center gap-0.5">
        Customer Name<span className="text-[#DC2626]">*</span>
      </label>
      <div className="flex-1 max-w-lg">
        <SearchableSelect
          value={watchedValues.customerId || ''}
          onChange={(val) => setValue('customerId', val, { shouldValidate: true })}
          options={customers}
          mapOption={(c) => ({
            label: `${c.name || 'Unnamed'}${c.companyName ? ` (${c.companyName})` : ''}`,
            value: c.id,
            description: c.phone || c.email || (c.city ? `${c.city}, ${c.state || ''}` : c.state) || undefined,
          })}
          disabled={Boolean(quotationId)}
          placeholder="Select or add a customer"
          searchPlaceholder="Search"
          error={errors.customerId?.message as string}
          required
          quickCreateEntity="customer"
        />
      </div>
      {selectedCustomer && (
        <div className="space-y-3 pt-2">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setCustomerDrawerOpen(true)}
              className="h-8 px-3 rounded-[6px] bg-[#21263C] hover:bg-[#2A3356] text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <span className="truncate max-w-[160px]">{selectedCustomer.name}&apos;s Details</span>
              <span>›</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[12px] text-[#222536]">
            {/* Billing Address & GST Details */}
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#64697D] mb-1">
                  Billing Address
                </div>
                <div className="text-[#21263C] leading-relaxed whitespace-pre-line">
                  {[
                    watchedValues.billingAddress || selectedCustomer.billingAddress || selectedCustomer.address,
                    [selectedCustomer.city, selectedCustomer.state, selectedCustomer.pinCode || selectedCustomer.pincode]
                      .filter(Boolean)
                      .join(', '),
                    selectedCustomer.country || 'India',
                  ]
                    .filter(Boolean)
                    .join('\n') || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#64697D] mb-0.5">
                  Billing Recipient GST Details
                </div>
                <div className="text-[#64697D]">
                  GST Treatment:{' '}
                  <span className="text-[#21263C]">
                    {selectedCustomer.gstTreatment ||
                      (selectedCustomer.gstNumber || selectedCustomer.gstin
                        ? 'Registered Business - Regular'
                        : 'Unregistered / Consumer')}
                  </span>
                </div>
                {(selectedCustomer.gstNumber || selectedCustomer.gstin) && (
                  <div className="text-[#64697D]">
                    GSTIN:{' '}
                    <span className="text-[#21263C] font-mono">
                      {selectedCustomer.gstNumber || selectedCustomer.gstin}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Shipping Address & GST Details */}
            <div className="space-y-3">
              <div>
                <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#64697D] mb-1">
                  Shipping Address
                </div>
                <div className="text-[#21263C] leading-relaxed whitespace-pre-line">
                  {watchedValues.shippingAddress || selectedCustomer.shippingAddress ||
                    [
                      watchedValues.billingAddress || selectedCustomer.billingAddress || selectedCustomer.address,
                      [selectedCustomer.city, selectedCustomer.state, selectedCustomer.pinCode || selectedCustomer.pincode]
                        .filter(Boolean)
                        .join(', '),
                      selectedCustomer.country || 'India',
                    ]
                      .filter(Boolean)
                      .join('\n') ||
                    'Same as billing address'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium uppercase tracking-[0.04em] text-[#64697D] mb-0.5">
                  Shipping Recipient GST Details
                </div>
                <div className="text-[#64697D]">
                  GSTIN:{' '}
                  <span className="text-[#21263C] font-mono">
                    {selectedCustomer.gstNumber || selectedCustomer.gstin || '—'}
                  </span>
                </div>
                <div className="text-[#64697D]">
                  Business Legal Name:{' '}
                  <span className="text-[#21263C]">
                    {selectedCustomer.legalName || selectedCustomer.companyName || selectedCustomer.name || '—'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedCustomer && customerDrawerOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/20"
          onClick={() => setCustomerDrawerOpen(false)}
        >
          <div
            className="w-full max-w-[380px] h-full bg-white border-l border-[#E9EAF5] shadow-2xl flex flex-col overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[#E9EAF5] flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-[8px] bg-[#F1F0F5] text-[#222536] flex items-center justify-center font-semibold text-[15px] shrink-0">
                  {(selectedCustomer.name || '?').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#64697D]">Customer</div>
                  <div className="text-[15px] font-medium text-[#222536] truncate">
                    {selectedCustomer.name}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCustomerDrawerOpen(false)}
                className="p-1.5 rounded-[5px] text-[#D1141C] hover:bg-[#FBE7E8] cursor-pointer"
                aria-label="Close customer details"
              >
                ✕
              </button>
            </div>

            <div className="p-4 space-y-4 text-[12px]">
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-[8px] border border-[#E9EAF5] bg-[#FDFDFD]">
                  <div className="text-[11px] text-[#64697D]">Outstanding Receivables</div>
                  <div className="text-[15px] font-semibold text-[#222536] tabular-nums mt-1">
                    ₹{Number(selectedCustomer.receivableBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
                <div className="p-3 rounded-[8px] border border-[#E9EAF5] bg-[#FDFDFD]">
                  <div className="text-[11px] text-[#64697D]">Unused Credits</div>
                  <div className="text-[15px] font-semibold text-[#222536] tabular-nums mt-1">
                    ₹{Number(selectedCustomer.unusedCredits || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </div>
                </div>
              </div>

              <div className="border border-[#E9EAF5] rounded-[8px] p-3.5 space-y-2">
                <div className="text-[13px] font-medium text-[#222536] mb-2">Contact Details</div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#64697D]">Customer Type</span>
                  <span className="text-[#21263C] font-medium">{selectedCustomer.customerType || 'Business'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#64697D]">Currency</span>
                  <span className="text-[#21263C] font-medium">{selectedCustomer.currency || 'INR'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#64697D]">GSTIN</span>
                  <span className="text-[#21263C] font-mono">{selectedCustomer.gstNumber || selectedCustomer.gstin || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#64697D]">PAN</span>
                  <span className="text-[#21263C] font-mono">{selectedCustomer.pan || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#64697D]">Place of Supply</span>
                  <span className="text-[#21263C]">{selectedCustomer.state || selectedPlaceOfSupply || '—'}</span>
                </div>
              </div>

              <div className="border border-[#E9EAF5] rounded-[8px] p-3.5 space-y-3">
                <div className="text-[13px] font-medium text-[#222536]">Address</div>
                <div>
                  <div className="text-[11px] text-[#64697D] mb-0.5">Billing Address</div>
                  <div className="text-[#21263C] whitespace-pre-line">
                    {watchedValues.billingAddress || selectedCustomer.billingAddress || selectedCustomer.address || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#64697D] mb-0.5">Shipping Address</div>
                  <div className="text-[#21263C] whitespace-pre-line">
                    {watchedValues.shippingAddress || selectedCustomer.shippingAddress || 'No Shipping Address'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // Form Fields Grid based on document type
  const supplyFields = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-700">
      <label>
        <span className="block font-medium mb-1">Currency</span>
        <select
          {...register('currency')}
          className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none"
        >
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </label>

      <label>
        <span className="block font-medium mb-1">Place of Supply</span>
        <select
          {...register('placeOfSupply')}
          className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none"
        >
          <option value="">Select State...</option>
          {INDIAN_STATES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  const renderFieldsGrid = () => {
    if (docType === 'QUOTATION') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5 flex items-center justify-between">
                <span>Quote# <span className="text-[#E54B4B]">*</span></span>
                {!isEditMode && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await refetchNextNo();
                      if (res.data?.nextNumber) setValue('invoiceNo', res.data.nextNumber);
                    }}
                    className="text-[11px] text-[#408DFB] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                  >
                    <RefreshCw className="w-3 h-3" /> Auto Number
                  </button>
                )}
              </label>
              <input
                type="text"
                {...register('invoiceNo')}
                placeholder="QT-00001"
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs font-mono text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
                Reference#
              </label>
              <input
                type="text"
                {...register('referenceNo')}
                placeholder="REF-1002"
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
                Template
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB] cursor-pointer"
              >
                {availableTemplates.map((t: any) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.isDefault ? '(Default)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
                Quote Date <span className="text-[#E54B4B]">*</span>
              </label>
              <input
                type="date"
                {...register('date')}
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
                Expiry Date
              </label>
              <input
                type="date"
                {...register('dueDate')}
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
              Salesperson
            </label>
            <div className="relative">
              <select
                {...register('salesperson')}
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              >
                <option value="">Select or type a salesperson</option>
                {employees.map((emp: any) => (
                  <option key={emp.id} value={emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`}>
                    {emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`}
                  </option>
                ))}
              </select>
              {watchedValues.salesperson && (
                <button
                  type="button"
                  onClick={() => setValue('salesperson', '')}
                  className="absolute right-2 top-2 text-[#9CA3AF] hover:text-[#4B5563]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5 flex items-center gap-1">
              <span>Subject</span>
              <span title="Let your customer know what this quote is for" className="cursor-help">
                <HelpCircle className="w-3.5 h-3.5 text-[#9CA3AF]" />
              </span>
            </label>
            <textarea
              rows={2}
              {...register('subject')}
              placeholder="Let your customer know what this quote is for"
              className="w-full p-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
            />
          </div>
        </div>
      );
    }

    if (docType === 'SALES_ORDER') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {/* Left Column: Sales Order Number, Sales Order Date, Payment Terms */}
            <div className="space-y-4">
              {!isEditMode && <InternalNumber value={watchedValues.invoiceNo} change={v => setValue('invoiceNo', v)} />}
              <div>
                <label className="block text-xs font-medium text-[#DC2626] mb-1.5 flex items-center justify-between">
                  <span>Sales Order# <span className="text-[#DC2626]">*</span></span>
                  {!isEditMode && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await refetchNextNo();
                        if (res.data?.nextNumber) setValue('invoiceNo', res.data.nextNumber);
                      }}
                      className="text-[11px] text-[#408DFB] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                    >
                      <RefreshCw className="w-3 h-3" /> Auto Number
                    </button>
                  )}
                </label>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    {...register('invoiceNo')}
                    placeholder="SO-00001"
                    className="w-full h-8 px-2.5 pr-8 bg-white border border-[#CBD5E1] rounded-[4px] text-xs font-mono text-[#2B2F36] outline-none focus:border-[#408DFB]"
                  />
                  <button
                    type="button"
                    onClick={openNumberSettings}
                    className="absolute right-2 text-[#6B7280] hover:text-[#408DFB] cursor-pointer"
                    title="Configure numbering" aria-label="Configure numbering"
                  >
                    <Settings className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#DC2626] mb-1.5">
                  Sales Order Date <span className="text-[#DC2626]">*</span>
                </label>
                <input
                  type="date"
                  {...register('date')}
                  className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2B2F36] mb-1.5">
                  Payment Terms
                </label>
                <select
                  value={watchedValues.paymentTerms}
                  onChange={(e) => handlePaymentTermsChange(e.target.value)}
                  className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB] cursor-pointer"
                >
                  {termOptions.map(({name: value}) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Right Column: Reference#, Expected Shipment Date, Delivery Method */}
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#2B2F36] mb-1.5 flex items-center gap-1">
                  <span>Reference#</span>
                  <span title="Reference number or customer purchase order ID" className="cursor-help">
                    <HelpCircle className="w-3.5 h-3.5 text-[#9CA3AF]" />
                  </span>
                </label>
                <input
                  type="text"
                  {...register('referenceNo')}
                  placeholder="PO-4421"
                  className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2B2F36] mb-1.5">
                  Expected Shipment Date
                </label>
                <input
                  type="date"
                  {...register('expectedShipmentDate')}
                  placeholder="dd/MM/yyyy"
                  className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2B2F36] mb-1.5">
                  Delivery Method
                </label>
                <input
                  type="text"
                  {...register('deliveryMethod')}
                  placeholder="Select a delivery method or type to add"
                  className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
                />
              </div>
            </div>
          </div>

          {/* Salesperson Row beneath columns */}
          <div className="max-w-md pt-1">
            <label className="block text-xs font-medium text-[#2B2F36] mb-1.5">
              Salesperson
            </label>
            <div className="relative">
              <select
                {...register('salesperson')}
                className="w-full h-8 px-2.5 pr-8 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB] appearance-none cursor-pointer"
              >
                <option value="">Select or type a salesperson</option>
                {employees.map((emp: any) => {
                  const empName = emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || emp.email;
                  return (
                    <option key={emp.id} value={empName}>
                      {empName}
                    </option>
                  );
                })}
              </select>
              {watchedValues.salesperson && (
                <button
                  type="button"
                  onClick={() => setValue('salesperson', '')}
                  className="absolute right-6 top-2 text-[#9CA3AF] hover:text-[#DC2626]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2 top-2.5 pointer-events-none" />
            </div>
          </div>
        </div>
      );
    }

    if (docType === 'CREDIT_NOTE') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5 flex items-center justify-between">
                <span>Credit Note# <span className="text-[#E54B4B]">*</span></span>
                {!isEditMode && (
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await refetchNextNo();
                      if (res.data?.nextNumber) setValue('invoiceNo', res.data.nextNumber);
                    }}
                    className="text-[11px] text-[#408DFB] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                  >
                    <RefreshCw className="w-3 h-3" /> Auto Number
                  </button>
                )}
              </label>
              <input
                type="text"
                {...register('invoiceNo')}
                placeholder="CN-00001"
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs font-mono text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
                Reference#
              </label>
              <input
                type="text"
                {...register('referenceNo')}
                placeholder="Invoice reference or return note"
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
                Credit Note Date <span className="text-[#E54B4B]">*</span>
              </label>
              <input
                type="date"
                {...register('date')}
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
                Salesperson
              </label>
              <div className="relative">
                <select
                  {...register('salesperson')}
                  className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
                >
                  <option value="">Select or type a salesperson</option>
                  {employees.map((emp: any) => (
                    <option key={emp.id} value={emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`}>
                      {emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`}
                    </option>
                  ))}
                </select>
                {watchedValues.salesperson && (
                  <button
                    type="button"
                    onClick={() => setValue('salesperson', '')}
                    className="absolute right-2 top-2 text-[#9CA3AF] hover:text-[#4B5563]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5">
              Subject
            </label>
            <textarea
              rows={2}
              {...register('subject')}
              placeholder="Reason for credit note..."
              className="w-full p-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
            />
          </div>
        </div>
      );
    }

    // Standard Invoice (INVOICE, BILL_OF_SUPPLY, PROFORMA)
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
          {/* Left Column: Invoice Number, Invoice Date, Salesperson */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#DC2626] mb-1.5 flex items-center justify-between">
                {docType === 'INVOICE' && !isEditMode && invoiceType !== 'NO_TAX' ? (
                  <span className="flex items-center gap-2 text-slate-800">
                    Invoice series
                    <select aria-label="Invoice series" value={internalId ? `INTERNAL:${internalId}` : invoiceType}
                      className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-blue-800"
                      onChange={e => {
                        const value = e.target.value;
                        const departmentId = unlocked && value.startsWith('INTERNAL:') ? value.slice(9) : '';
                        setValue('internalDepartmentId', departmentId, { shouldDirty: true });
                        if (value === 'B2B' || value === 'B2C') {
                          setSeriesChoice({ customerId, type: value });
                          setValue('invoiceType', value, { shouldDirty: true });
                        }
                        setManualInvoice(false);
                      }}>
                      <option value="B2B">B2B</option>
                      <option value="B2C">B2C</option>
                      {unlocked && Boolean(departments.data?.length) && (
                        <optgroup label="Internal">
                          {departments.data?.map(row => (
                            <option key={row.id} value={`INTERNAL:${row.id}`}>{row.name}</option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </span>
                ) : <span>Invoice# <span className="text-[#DC2626]">*</span></span>}
                {!isEditMode && (
                  <button
                    type="button"
                    onClick={async () => {
                      setManualInvoice(false);
                      const res = await refetchNextNo();
                      if (res.data?.nextNumber) setValue('invoiceNo', res.data.nextNumber);
                    }}
                    className="text-[11px] text-[#408DFB] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                  >
                    <RefreshCw className="w-3 h-3" /> Auto Number
                  </button>
                )}
              </label>
              <div className="relative flex items-center">
                <input
                  type="text"
                  aria-label="Invoice number"
                  readOnly={Boolean(internalId)}
                  {...register('invoiceNo', { onChange: () => setManualInvoice(true) })}
                  placeholder={docType === 'INVOICE' && !isEditMode ? 'Assigned on save' : 'INV-00001'}
                  className="w-full h-8 px-2.5 pr-8 bg-white border border-[#CBD5E1] rounded-[4px] text-xs font-mono text-[#2B2F36] outline-none focus:border-[#408DFB]"
                />
                <button
                  type="button"
                  onClick={openNumberSettings}
                  className="absolute right-2 text-[#6B7280] hover:text-[#408DFB] cursor-pointer"
                  title="Configure numbering" aria-label="Configure numbering"
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
              </div>
              {internalId && (
                <div className="flex items-center justify-between mt-1 text-xs text-blue-800">
                  <span>Internal · {departments.data?.find(row => row.id === internalId)?.name || 'Department series'}</span>
                  <button type="button" className="underline" onClick={() => {
                    setValue('internalDepartmentId', '');
                    setManualInvoice(false);
                  }}>Use official</button>
                </div>
              )}
              {newInvoice && !internalId && (
                <p className="mt-1 text-xs text-slate-600">
                  {manualInvoice ? 'Manual number. Select Auto Number to return to the series.' : 'Type here to enter a manual invoice number.'}
                </p>
              )}
              {errors.invoiceNo && <p className="text-[#DC2626] text-[11px] mt-1">{errors.invoiceNo.message}</p>}
            </div>

            {newInvoice && supplyFields}

            <div>
              <label className="block text-xs font-medium text-[#DC2626] mb-1.5">
                Invoice Date <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="date"
                {...register('date')}
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
              {errors.date && <p className="text-[#DC2626] text-[11px] mt-1">{errors.date.message}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2B2F36] mb-1.5">
                Salesperson
              </label>
              <div className="relative">
                <select
                  {...register('salesperson')}
                  className="w-full h-8 px-2.5 pr-8 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB] appearance-none cursor-pointer"
                >
                  <option value="">Select or type a salesperson</option>
                  {employees.map((emp: any) => {
                    const empName = emp.name || `${emp.firstName || ''} ${emp.lastName || ''}`.trim() || emp.email;
                    return (
                      <option key={emp.id} value={empName}>
                        {empName}
                      </option>
                    );
                  })}
                </select>
                {watchedValues.salesperson && (
                  <button
                    type="button"
                    onClick={() => setValue('salesperson', '')}
                    className="absolute right-6 top-2 text-[#9CA3AF] hover:text-[#DC2626]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2 top-2.5 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#2B2F36] mb-1.5 flex items-center gap-1">
                <span>Revenue Account</span>
                <span className="text-[#DC2626]">*</span>
              </label>
              <div className="relative">
                <select
                  {...register('salesAccountId')}
                  value={watchedValues.salesAccountId || ''}
                  onChange={(e) => {
                    const newAccId = e.target.value;
                    setValue('salesAccountId', newAccId, { shouldValidate: true, shouldDirty: true });
                    if (newAccId) {
                      form.clearErrors('salesAccountId');
                    }
                  }}
                  className={`w-full h-8 px-2.5 pr-8 bg-white border ${errors.salesAccountId ? 'border-[#DC2626] ring-1 ring-[#DC2626]' : 'border-[#CBD5E1]'
                    } rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB] appearance-none cursor-pointer`}
                >
                  <option value="">Select Revenue Account</option>
                  {revenueAccounts.map((acc: any) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] absolute right-2 top-2.5 pointer-events-none" />
              </div>
              {errors.salesAccountId && (
                <p className="text-[#DC2626] text-[11px] mt-1 font-medium">{errors.salesAccountId.message}</p>
              )}
            </div>
          </div>

          {/* Right Column: Order Number, Terms and Due Date */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#2B2F36] mb-1.5">
                Order Number
              </label>
              <input
                type="text"
                {...register('orderNumber')}
                placeholder="PO-2026-98"
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2B2F36] mb-1.5">
                Template
              </label>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className="w-full h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB] cursor-pointer"
              >
                {availableTemplates.map((t: any) => (
                  <option key={t.id} value={t.id}>
                    {t.name} {t.isDefault ? '(Default)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-[#2B2F36]">Terms & Due Date</label>
                <span className="text-[11px] text-[#6B7280]">Due on: {watchedValues.dueDate}</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={watchedValues.paymentTerms}
                  onChange={(e) => handlePaymentTermsChange(e.target.value)}
                  className="h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB] cursor-pointer"
                >
                  {termOptions.map(({name: value}) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  {...register('dueDate')}
                  className="h-8 px-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Row beneath: Subject */}
        <div className="pt-1">
          <label className="block text-xs font-medium text-[#2B2F36] mb-1.5 flex items-center gap-1">
            <span>Subject</span>
            <span title="Let your customer know what this Invoice is for" className="cursor-help">
              <HelpCircle className="w-3.5 h-3.5 text-[#9CA3AF]" />
            </span>
          </label>
          <textarea
            rows={2}
            {...register('subject')}
            placeholder="Let your customer know what this Invoice is for"
            className="w-full p-2.5 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
          />
        </div>
      </div>
    );
  };

  // Item Table
  const itemTable = (
    <ZohoItemTable
      items={zohoItems}
      onChange={handleZohoItemsChange}
      onAddItem={handleAddItem}
      onAddBulk={() => setBulkModalOpen(true)}
      products={products}
      currencySymbol={currencySymbol}
      taxOptions={[
        { label: 'Non-Taxable (0%)', rate: 0, id: 'tax-0' },
        { label: 'GST (5%)', rate: 5, id: 'tax-5' },
        { label: 'GST (12%)', rate: 12, id: 'tax-12' },
        { label: 'GST (18%)', rate: 18, id: 'tax-18' },
        { label: 'GST (28%)', rate: 28, id: 'tax-28' },
      ]}
    />
  );

  // Totals Box
  const taxLines: Array<{ label: string; amount: number }> = [];
  if (invoiceType !== 'NO_TAX') {
    if (totals.isInterState && totals.igstTotal > 0) {
      taxLines.push({ label: 'IGST', amount: totals.igstTotal });
    } else {
      if (totals.cgstTotal > 0) taxLines.push({ label: 'CGST', amount: totals.cgstTotal });
      if (totals.sgstTotal > 0) taxLines.push({ label: 'SGST', amount: totals.sgstTotal });
    }
  }

  const totalsBox = (
    <ZohoTotalsBox
      subtotal={totals.subTotal}
      taxLines={taxLines}
      tdsTcsType={tdsTcsType}
      tdsTcsAmount={tdsTcsAmount}
      onTdsTcsChange={(type, val) => {
        setValue('tdsTcsType', type);
        setValue('tdsTcsAmount', val);
      }}
      adjustment={adjustmentValue}
      onAdjustmentChange={(val) => setValue('adjustment', val)}
      roundOff={totals.roundOff}
      autoRoundOff={autoRoundOff}
      onAutoRoundOffChange={auto => setRounding({ auto, manual: 0 })}
      total={totals.grandTotal}
      currencySymbol={currencySymbol}
    />
  );

  // Customer Notes (Left column alongside Totals Box)
  const notesAndTerms = (
    <div>
      <label className="block text-xs font-semibold text-[#2B2F36] mb-1">
        Customer Notes
      </label>
      <textarea
        rows={3}
        {...register('notes')}
        placeholder="Enter any notes to be displayed in your transaction"
        className="w-full bg-white border border-[#CBD5E1] rounded-[4px] p-2.5 text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
      />
      <p className="text-[11px] text-[#6B7280] mt-1">Will be displayed on the {docType === 'SALES_ORDER' ? 'sales order' : 'invoice'}</p>
    </div>
  );

  // Lower Two-Column Section: Terms & Conditions + Attachments
  const bottomSection = (
    <div className="space-y-6 pt-2">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <div>
          <label className="block text-xs font-semibold text-[#2B2F36] mb-1">
            Terms & Conditions
          </label>
          <textarea
            rows={4}
            {...register('termsConditions')}
            placeholder="Enter the terms and conditions of your business to be displayed in your transaction"
            className="w-full bg-white border border-[#CBD5E1] rounded-[4px] p-2.5 text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-[#2B2F36] mb-1">
            Attach File(s) to {docType === 'INVOICE' ? 'Invoice' : docType.replace('_', ' ')}
          </label>
          <ZohoAttachmentUploader
            files={attachedFiles}
            onUpload={handleFileUpload}
            onRemove={handleFileRemove}
            maxFiles={10}
            maxSizeMB={docType === 'SALES_ORDER' ? 5 : 10}
          />
        </div>
      </div>

      {docType === 'INVOICE' && (
        <div className="text-xs text-[#6B7280]">
          <span>Additional Fields: Start adding custom fields for your invoices by going to </span>
          <span className="font-semibold text-[#4B5563]">Settings ➔ Sales ➔ Invoices</span>.
        </div>
      )}

      {docType === 'SALES_ORDER' && (
        <div className="text-xs text-[#6B7280]">
          <span>Additional Fields: Add custom fields to your sales orders by going to </span>
          <span className="font-semibold text-[#4B5563]">Settings ➔ Sales ➔ Sales Orders ➔ Field Customization</span>.
        </div>
      )}
    </div>
  );

  // Footer Actions
  const footer = (
    <ZohoFormFooter
      primaryActions={[
        {
          label: isEditMode
            ? 'Save and Issue'
            : docType === 'CREDIT_NOTE'
              ? 'Save as Open'
              : 'Save and Send ▾',
          onClick: () => {
            setSubmitStatus('SENT');
            handleSubmit(data => handleFormSubmit(data, false, 'SENT'))();
          },
          loading: isSubmitting && submitStatus === 'SENT',
          disabled: isSubmitting,
        },
      ]}
      secondaryActions={[
        {
          label: 'Save as Draft',
          onClick: () => {
            setSubmitStatus('DRAFT');
            handleSubmit(data => handleFormSubmit(data, false, 'DRAFT'))();
          },
          disabled: isSubmitting,
        },
        {
          label: 'Cancel',
          onClick: () => {
            if (docType === 'QUOTATION') navigate('/quotations');
            else if (docType === 'SALES_ORDER') navigate('/sales-orders');
            else if (docType === 'CREDIT_NOTE') navigate('/credit-notes');
            else navigate('/invoices');
          },
        },
      ]}
      makeRecurring={{
        label: 'Make Recurring',
        onClick: () => notification.info('Configure recurring invoice frequency in Settings'),
      }}
      totalSummary={{
        totalAmount: totals.grandTotal,
        totalQuantity: totals.totalQty,
        currencySymbol,
      }}
    />
  );

  const getFormTitle = () => {
    if (isEditMode) return `Edit ${docType.replace('_', ' ')}: ${draftData?.invoiceNo || 'Draft'}`;
    if (docType === 'QUOTATION') return 'New Quote';
    if (docType === 'SALES_ORDER') return 'New Sales Order';
    if (docType === 'CREDIT_NOTE') return 'New Credit Note';
    if (docType === 'DELIVERY_CHALLAN') return 'New Delivery Challan';
    if (docType === 'PROFORMA') return 'New Proforma Invoice';
    return 'New Invoice';
  };

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-white overflow-hidden relative">
      {/* Unsaved draft restoration prompt */}
      {savedFormState && (
        <div className="bg-[#EFF6FF] border-b border-[#BFDBFE] px-6 py-2 flex items-center justify-between text-xs text-[#1E3A8A] shrink-0">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-[#408DFB] shrink-0" />
            <span>You have unsaved line items or customer data from a previous session.</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreSavedForm}
              className="px-2.5 py-1 bg-[#408DFB] text-white rounded-[4px] text-xs font-medium cursor-pointer"
            >
              Restore Entries
            </button>
            <button
              type="button"
              onClick={handleDiscardSavedForm}
              className="px-2.5 py-1 bg-white border border-[#CBD5E1] text-[#2B2F36] rounded-[4px] text-xs font-medium cursor-pointer"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Main Zoho Transaction Form */}
      <ZohoTransactionForm
        title={getFormTitle()}
        icon={docType === 'SALES_ORDER' ? ShoppingCart : FileText}
        onClose={() => {
          if (docType === 'QUOTATION') navigate('/quotations');
          else if (docType === 'SALES_ORDER') navigate('/sales-orders');
          else if (docType === 'CREDIT_NOTE') navigate('/credit-notes');
          else navigate('/invoices');
        }}
        onSettings={openNumberSettings}
        headerBand={headerBand}
        fieldsGrid={renderFieldsGrid()}
        itemTable={itemTable}
        totalsBox={totalsBox}
        notesAndTerms={notesAndTerms}
        bottomContent={bottomSection}
        footer={footer}
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit(onSubmit)();
        }}
      />

      {/* Settings Modal (revealed via gear icon in title row) */}
      {isSettingsOpen && (
        <dialog
          ref={settingsDialog}
          aria-label="Numbering preferences"
          onCancel={() => setIsSettingsOpen(false)}
          className="m-auto w-[calc(100%-2rem)] max-w-xl max-h-[90dvh] overflow-y-auto rounded-xl bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/40"
        >
            <div className="px-5 py-3.5 border-b border-[#E9EAF5] bg-white flex items-center justify-between">
              <h3 className="text-[16px] font-medium text-[#222536]">Numbering preferences</h3>
              <button
                type="button"
                aria-label="Close numbering preferences"
                onClick={() => setIsSettingsOpen(false)}
                className="text-[#D1141C] hover:bg-[#FBE7E8] p-1 rounded-[4px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {unlocked && newInvoice && (
              <div className="flex gap-1 px-5 pt-3 border-b border-slate-200 text-sm font-medium">
                {(['Official', 'Internal'] as const).map(tab => (
                  <button
                    key={tab}
                    type="button"
                    aria-pressed={numberTab === tab}
                    className="px-3 py-2 border-b-2 border-transparent text-slate-600 aria-pressed:border-blue-600 aria-pressed:text-blue-700"
                    onClick={() => setNumberTab(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            )}
            {newInvoice ? (
              <>
                {unlocked && numberTab === 'Internal' && (
                  <div className="px-5 pt-4 space-y-2 text-sm">
                    <label htmlFor="invoice-department" className="font-semibold">Department</label>
                    <select id="invoice-department" className="w-full border rounded-md px-3 py-2"
                      value={departmentChoice} onChange={e => setDepartmentChoice(e.target.value)}>
                      <option value="">Select department</option>
                      {departments.data?.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
                    </select>
                    <p className="text-xs text-slate-600">Each department has its own counter across B2B and B2C. Only numbering changes. Tax and accounting still apply.</p>
                    {departments.isError && <button type="button" onClick={() => void departments.refetch()}>Unable to load departments. Retry</button>}
                    {departments.data?.length === 0 && <p>Create an active department in HR to start a series.</p>}
                  </div>
                )}
                {editorType ? (
                  <DocumentNumbering
                    key={editorType}
                    invoiceType={editorType}
                    onSaved={nextNumber => {
                      setValue('internalDepartmentId', numberTab === 'Internal' ? departmentChoice : '', { shouldDirty: true });
                      setManualInvoice(false);
                      setValue('invoiceNo', nextNumber);
                      setIsSettingsOpen(false);
                    }}
                  />
                ) : numberTab === 'Official' && (
                  <button type="button" className="m-5 text-blue-700" onClick={() => {
                    setValue('internalDepartmentId', '');
                    setManualInvoice(false);
                    setIsSettingsOpen(false);
                  }}>Use official numbering</button>
                )}
                <div className="h-4" />
              </>
            ) : (
              <div className="p-5 space-y-4 text-[13px] text-[#21263C]">
                <p className="text-xs text-slate-600">Changes here apply only to this document and do not update the series rules.</p>

                {unlocked && !newInvoice && <div>
                  <label className="block text-[12px] font-medium text-[#64697D] mb-1">Document Classification</label>
                  <div className="flex gap-2">
                    {(['OFFICIAL', 'INTERNAL'] as const).map((cls) => (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => {
                          setDocClassification(cls);
                          const isB2B = docType === 'INVOICE' ? invoiceType === 'B2B' : !!(selectedCustomer?.gstNumber || selectedCustomer?.gstin || selectedCustomer?.customerType === 'B2B');
                          setNumPrefix(cls === 'OFFICIAL' ? (nextNoData?.prefix ?? (isB2B ? 'B2BF/' : 'B2CF/')) : (isB2B ? 'INT-B2B/' : 'INT-B2C/'));
                        }}
                        className={`flex-1 h-8 rounded-[5px] text-[12px] font-medium border cursor-pointer ${docClassification === cls
                            ? 'bg-[#ECF5FE] border-[#408DFB] text-[#1567E8]'
                            : 'bg-white border-[#DDDDDD] text-[#64697D]'
                          }`}
                      >
                        {cls === 'OFFICIAL' ? 'Official (GST / Tax)' : 'Internal (Non-Statutory)'}
                      </button>
                    ))}
                  </div>
                </div>}

                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="numMode"
                    checked={numMode === 'AUTO'}
                    onChange={() => setNumMode('AUTO')}
                    className="mt-1 accent-[#408DFB]"
                  />
                  <div className="flex-1 space-y-3">
                    <span className="font-medium text-[#222536]">Continue auto-generating invoice numbers</span>
                    {numMode === 'AUTO' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[12px] text-[#64697D] mb-1">Prefix</label>
                          <input
                            type="text"
                            value={numPrefix}
                            onChange={(e) => setNumPrefix(e.target.value)}
                            className="w-full h-[34px] px-2.5 bg-white border border-[#DDDDDD] rounded-[6px] text-[13px] text-[#21263C] focus:border-[#408DFB]"
                          />
                        </div>
                        <div>
                          <label className="block text-[12px] text-[#64697D] mb-1">Next Number</label>
                          <input
                            type="number"
                            min={1}
                            value={numNext}
                            onChange={(e) => setNumNext(e.target.value)}
                            className="w-full h-[34px] px-2.5 bg-white border border-[#DDDDDD] rounded-[6px] text-[13px] text-[#21263C] focus:border-[#408DFB]"
                          />
                        </div>
                        <div className="col-span-2 text-[12px] text-[#64697D]">
                          Preview:{' '}
                          <span className="font-mono font-medium text-[#222536]">
                            {numPrefix}{String(Math.max(1, Number(numNext) || 1)).padStart(numPadding, '0')}{numSuffix}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="numMode"
                    checked={numMode === 'MANUAL'}
                    onChange={() => setNumMode('MANUAL')}
                    className="accent-[#408DFB]"
                  />
                  <span className="font-medium text-[#222536]">Enter invoice numbers manually</span>
                </label>

                {supplyFields}

                <div className="pt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (numMode === 'AUTO') {
                        const formatted = `${numPrefix}${String(Math.max(1, Number(numNext) || 1)).padStart(numPadding, '0')}${numSuffix}`;
                        setManualInvoice(formatted !== nextNoData?.nextNumber);
                        setValue('invoiceNo', formatted);
                      } else {
                        setManualInvoice(true);
                        if (!isEditMode && docType === 'INVOICE') setValue('invoiceNo', '');
                      }
                      setIsSettingsOpen(false);
                    }}
                    className="h-[33px] px-4 bg-[#408DFB] hover:bg-[#3078E0] text-white rounded-[5px] text-[13px] font-medium cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    className="h-[33px] px-4 bg-[#F5F5F5] hover:bg-[#EAEAEA] border border-[#DDDDDD] text-[#21263C] rounded-[5px] text-[13px] font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
        </dialog>
      )}

      {/* Bulk Add Items Modal */}
      {bulkModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-[6px] w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-100">
            {/* Header */}
            <div className="px-5 py-3 border-b border-[#E5E7EB] bg-[#F8F9FB] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-[#408DFB]" />
                <h3 className="text-sm font-semibold text-[#2B2F36]">Add Items in Bulk</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedBulkIds([]);
                  setBulkModalOpen(false);
                }}
                className="text-[#6B7280] hover:text-[#2B2F36] p-1 rounded-[4px] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search filter */}
            <div className="p-4 border-b border-[#E5E7EB] bg-white">
              <input
                type="text"
                value={bulkSearch}
                onChange={(e) => setBulkSearch(e.target.value)}
                placeholder="Search items by name, SKU, or description..."
                className="w-full h-8 px-3 bg-white border border-[#CBD5E1] rounded-[4px] text-xs text-[#2B2F36] outline-none focus:border-[#408DFB]"
              />
            </div>

            {/* Items list */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {products
                .filter((p: any) => {
                  if (!bulkSearch) return true;
                  const query = bulkSearch.toLowerCase();
                  return (
                    p.name?.toLowerCase().includes(query) ||
                    p.sku?.toLowerCase().includes(query) ||
                    p.description?.toLowerCase().includes(query)
                  );
                })
                .map((product: any) => {
                  const isChecked = selectedBulkIds.includes(product.id);
                  return (
                    <div
                      key={product.id}
                      onClick={() => {
                        if (isChecked) {
                          setSelectedBulkIds(selectedBulkIds.filter((x) => x !== product.id));
                        } else {
                          setSelectedBulkIds([...selectedBulkIds, product.id]);
                        }
                      }}
                      className={cn(
                        'flex items-center justify-between p-2.5 rounded-[4px] border cursor-pointer transition-colors',
                        isChecked
                          ? 'border-[#408DFB] bg-[#EFF6FF]'
                          : 'border-[#E5E7EB] hover:bg-[#F8F9FB]'
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => { }}
                          className="w-4 h-4 text-[#408DFB] rounded border-[#CBD5E1] cursor-pointer"
                        />
                        <div>
                          <div className="text-xs font-semibold text-[#2B2F36]">{product.name}</div>
                          {product.sku && (
                            <div className="text-[11px] text-[#6B7280]">SKU: {product.sku}</div>
                          )}
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-xs font-semibold text-[#2B2F36]">
                          {currencySymbol}
                          {Number(product.sellingPrice || product.price || 0).toLocaleString('en-IN', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </div>
                        <div className="text-[11px] text-[#6B7280]">
                          Tax: {product.taxRate || product.gstRate || 18}%
                        </div>
                      </div>
                    </div>
                  );
                })}
              {products.length === 0 && (
                <div className="text-center py-8 text-xs text-[#6B7280]">
                  No items found in your catalog.
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-[#E5E7EB] bg-[#F8F9FB] flex items-center justify-between">
              <span className="text-xs text-[#6B7280]">
                {selectedBulkIds.length} item{selectedBulkIds.length === 1 ? '' : 's'} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBulkIds([]);
                    setBulkModalOpen(false);
                  }}
                  className="px-3 py-1.5 bg-white border border-[#CBD5E1] text-[#2B2F36] rounded-[4px] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleBulkAddConfirm}
                  disabled={selectedBulkIds.length === 0}
                  className="px-4 py-1.5 bg-[#408DFB] hover:bg-[#3078E0] disabled:opacity-50 text-white rounded-[4px] text-xs font-medium cursor-pointer"
                >
                  Add Selected Items
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Insufficient Stock Confirmation Dialog */}
      {insufficientStockModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E7EB] rounded-lg w-full max-w-md shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-100">
            <div className="px-5 py-4 border-b border-[#E5E7EB] bg-[#FEF2F2] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-5 h-5 text-[#DC2626]" />
                <h3 className="text-sm font-bold text-[#991B1B]">Insufficient Stock</h3>
              </div>
              <button
                type="button"
                onClick={() => setInsufficientStockModal(null)}
                className="text-[#6B7280] hover:text-[#2B2F36] p-1 rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-[#4B5563]">
                The requested quantity exceeds available physical inventory for the following item(s):
              </p>

              <div className="bg-[#F8F9FA] rounded-md border border-[#E5E7EB] p-3 divide-y divide-[#E5E7EB] space-y-2.5">
                {insufficientStockModal.items.map((item, idx) => (
                  <div key={idx} className={idx > 0 ? 'pt-2.5 text-xs space-y-1' : 'text-xs space-y-1'}>
                    <div className="flex justify-between font-medium">
                      <span className="text-[#6B7280]">• Item:</span>
                      <span className="text-[#1F2937] font-semibold">{item.name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6B7280]">• Available stock:</span>
                      <span className="text-[#059669] font-medium">{item.available}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6B7280]">• Requested quantity:</span>
                      <span className="text-[#1F2937] font-medium">{item.requested}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#6B7280]">• Shortage:</span>
                      <span className="text-[#DC2626] font-bold">{item.shortage}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setInsufficientStockModal(null)}
                  className="px-3.5 py-1.5 text-xs font-medium text-[#374151] bg-white border border-[#CBD5E1] rounded hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const savedData = insufficientStockModal.formData;
                    setInsufficientStockModal(null);
                    handleFormSubmit(savedData, true);
                  }}
                  className="px-4 py-1.5 text-xs font-semibold text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded shadow-xs transition-colors cursor-pointer"
                >
                  Force Continue
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
export default SalesDocumentForm;

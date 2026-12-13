import React, { useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { IconReceipt as Receipt, IconCreditCard as CreditCard, IconHelpCircle as HelpCircle, IconLoader2 as Loader2, IconArrowLeft as ArrowLeft, IconInfoCircle as Info, IconBuildingBank as Landmark, IconWallet as Wallet, IconCircleCheck as CheckCircle, IconFileCheck as FileCheck, IconAlertCircle as AlertCircle, IconPrinter as Printer, IconEdit as Edit3 } from '@tabler/icons-react';
import { PageContainer, FinancialSummary, SummaryRow, PageLoader } from '@/shared/components/ui';
import { PageHeader } from '@/shared/components/ui/PageHeader';
import { Button } from '@/shared/components/ui/Button';
import apiClient from '@/core/api';
import notification from '@/core/services/NotificationService';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { erpInvalidate } from '@/core/query/erpConsistency';
import { useDynamicTitle } from '@/shared/hooks/useDynamicTitle';
import { PaymentReceivedForm } from './PaymentReceivedForm';
import { DocumentPreviewModal } from '@/shared/components/pdf/DocumentPreviewModal';

export function ReceiptForm() {
  const { id } = useParams();
  return id ? <ExistingReceipt key={id} id={id} /> : <PaymentReceivedForm />;
}

function ExistingReceipt({ id }: { id: string }) {
  const { pathname } = useLocation();
  const isEdit = pathname.endsWith('/edit');
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['receipt', id],
    queryFn: async () => {
      const result = await apiClient.get(`/receipts/${id}`);
      return result.data ?? result;
    },
  });
  useDynamicTitle(data?.receiptNo ? (isEdit ? `Edit ${data.receiptNo}` : data.receiptNo) : 'Receipt Details');
  if (isLoading) return <PageLoader title="Loading receipt" description="Fetching payment details" />;
  if (error || !data) return (
    <PageContainer maxWidth="7xl">
      <p>Unable to load this receipt.</p>
      <Button onClick={() => refetch()}>Retry</Button>
    </PageContainer>
  );
  return <ReceiptDetails key={pathname} receiptData={data} isEdit={isEdit} />;
}

function ReceiptDetails({ receiptData, isEdit }: { receiptData: any; isEdit: boolean }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isView = !isEdit;
  const { id, businessPartnerId, businessPartner: selectedCustomer, account: activeBank } = receiptData;
  const amount = Number(receiptData.amount);
  const bankCharges = Number(receiptData.bankCharges || 0);
  const paymentMethod = receiptData.paymentMethod || receiptData.payments?.[0]?.paymentMethod || 'CASH';
  const requiresBankAccount = paymentMethod === 'BANK_TRANSFER' || paymentMethod === 'CHEQUE';
  const formatCurrency = (val: number) => '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const [saving, setSaving] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [referenceNo, setReferenceNo] = useState(receiptData.referenceNo ?? '');
  const [chequeNo, setChequeNo] = useState(receiptData.chequeNo ?? '');
  const [transactionId, setTransactionId] = useState(receiptData.transactionId ?? '');
  const [clearanceDate, setClearanceDate] = useState(receiptData.clearanceDate?.slice(0, 10) ?? '');
  const [notes, setNotes] = useState(receiptData.notes ?? '');
  const [status, setStatus] = useState(receiptData.status);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await apiClient.put(`/receipts/${id}`, {
        ...(receiptData.payments?.length === 1 ? {
          referenceNo, chequeNo, transactionId, clearanceDate: clearanceDate || null,
        } : {}),
        notes, status,
      });
      await queryClient.invalidateQueries({ queryKey: ['receipt', id] });
      await erpInvalidate.salesReceipt(queryClient, {
        customerId: businessPartnerId,
        invoiceIds: receiptData.allocations?.map((a: { invoiceId: string }) => a.invoiceId) ?? [],
        accountId: receiptData.accountId,
      });
      notification.success('Receipt updated successfully');
      navigate('/receipts');
    } catch (err: any) {
      notification.error(err.response?.data?.message || 'Failed to save receipt');
    } finally {
      setSaving(false);
    }
  };

  if (isView && receiptData) {
    const r = receiptData;
    const allocated = r.allocations ? r.allocations.reduce((sum: number, alloc: any) => sum + Number(alloc.amount || 0), 0) : 0;
    const unallocated = Math.max(0, Number(r.amount) + Number(r.tdsAmount || 0) - allocated);

    return (
      <PageContainer maxWidth="7xl">
        {/* Compact Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-surface border border-border rounded-2xl p-4 sm:px-6 mb-6 shadow-sm gap-4">
          <div className="flex items-center gap-4">
            <div className="bg-accent/10 text-accent p-3 rounded-xl">
              <Receipt className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-bold text-foreground">{r.receiptNo || 'Receipt'}</h2>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${r.status === 'COMPLETED' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'}`}>
                  {r.status}
                </span>
              </div>
              <p className="text-sm text-muted-foreground mt-0.5">
                Received on {new Date(r.date).toLocaleDateString()} from <span className="font-semibold text-foreground">{r.businessPartner?.name}</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="gap-2 h-9" onClick={() => navigate('/receipts')}>
              <ArrowLeft className="w-4 h-4" /> Back
            </Button>
            <Button variant="outline" size="sm" className="gap-2 h-9" onClick={() => setIsPreviewOpen(true)}>
              <Printer className="w-4 h-4" /> Print
            </Button>
            {r.status === 'COMPLETED' && (
              <Button variant="primary" size="sm" className="gap-2 h-9" onClick={() => navigate(`/receipts/${r.id}/edit`)}>
                <Edit3 className="w-4 h-4" /> Edit
              </Button>
            )}
          </div>
        </div>

        {/* 70/30 Dashboard Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-left">

          {/* Left Column (70%) */}
          <div className="lg:col-span-8 space-y-6">

            {/* Receipt Information Card */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
              <h3 className="text-sm font-bold text-foreground border-b border-border pb-3 mb-4 flex items-center gap-2">
                <FileCheck className="w-4.5 h-4.5 text-accent" /> Receipt Information
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-6">
                <div>
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Receipt Date</p>
                  <p className="text-sm font-medium text-foreground">{new Date(r.date).toLocaleDateString()}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Customer</p>
                  <p className="text-sm font-medium text-foreground">{r.businessPartner?.name || 'N/A'}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Payment Method</p>
                  <p className="text-sm font-medium text-foreground">{r.paymentMethod}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Reference Number</p>
                  <p className="text-sm font-medium text-foreground">{r.referenceNo || '—'}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Clearance Date</p>
                  <p className="text-sm font-medium text-foreground">{r.clearanceDate ? new Date(r.clearanceDate).toLocaleDateString() : '—'}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-1">Account Ledger</p>
                  <p className="text-sm font-medium text-foreground">{r.account?.name || '—'}</p>
                </div>
              </div>
            </div>

            {/* Allocations Table */}
            <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
              <h3 className="text-sm font-bold text-foreground border-b border-border pb-3 mb-4 flex items-center gap-2">
                <CheckCircle className="w-4.5 h-4.5 text-accent" /> Invoice Allocations
              </h3>

              {(!r.allocations || r.allocations.length === 0) ? (
                <div className="text-center py-8">
                  <div className="w-12 h-12 bg-muted/50 rounded-full flex items-center justify-center mx-auto mb-3">
                    <HelpCircle className="w-6 h-6 text-muted-foreground" />
                  </div>
                  <p className="text-sm text-muted-foreground">No invoices were allocated to this receipt.</p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left border-collapse min-w-[600px]">
                    <thead>
                      <tr className="bg-muted/30 border-b border-border">
                        <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Invoice No</th>
                        <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</th>
                        <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Invoice Total</th>
                        <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Allocated</th>
                        <th className="py-3 px-4 text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {r.allocations.map((alloc: any) => {
                        const inv = alloc.invoice;
                        return (
                          <tr key={alloc.id} className="hover:bg-muted/10 transition-colors">
                            <td className="py-3 px-4 text-sm font-semibold text-foreground">{inv?.invoiceNo || 'Unknown'}</td>
                            <td className="py-3 px-4 text-sm text-muted-foreground">{inv ? new Date(inv.date).toLocaleDateString() : '—'}</td>
                            <td className="py-3 px-4 text-sm font-mono text-right text-muted-foreground">₹{inv?.grandTotal || '0.00'}</td>
                            <td className="py-3 px-4 text-sm font-mono font-bold text-right text-foreground">₹{alloc.amount}</td>
                            <td className="py-3 px-4 text-sm text-right">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${inv?.status === 'PAID' ? 'bg-green-500/10 text-green-500' : 'bg-amber-500/10 text-amber-500'}`}>
                                {inv?.status || 'UNKNOWN'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Notes Panel */}
            {r.notes && (
              <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
                <h3 className="text-sm font-bold text-foreground border-b border-border pb-3 mb-4 flex items-center gap-2">
                  <Info className="w-4.5 h-4.5 text-accent" /> Notes & Remarks
                </h3>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{r.notes}</p>
              </div>
            )}

          </div>

          {/* Right Column (30%) */}
          <div className="lg:col-span-4 space-y-6">
            <div className="sticky top-6 space-y-6">

              {/* Receipt Summary Panel */}
              <div className="bg-surface border border-border rounded-2xl shadow-sm overflow-hidden">
                <div className="bg-muted/20 p-6 border-b border-border text-center">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Receipt Amount</p>
                  <h2 className="text-3xl font-bold text-blue-600 font-mono tracking-tight flex items-center justify-center gap-1">
                    ₹{Number(r.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </h2>
                </div>
                <div className="p-6 space-y-4">
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground font-medium">Allocated Amount</span>
                    <span className="font-semibold font-mono text-foreground">₹{allocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-muted-foreground font-medium">Unallocated Amount</span>
                    <span className={`font-semibold font-mono ${unallocated > 0 ? 'text-amber-500' : 'text-green-500'}`}>
                      ₹{unallocated.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>

              {/* Journal Status Panel */}
              <div className="bg-surface border border-border rounded-2xl p-6 shadow-sm">
                <h3 className="text-sm font-bold text-foreground border-b border-border pb-3 mb-4 flex items-center gap-2">
                  <Landmark className="w-4.5 h-4.5 text-accent" /> Accounting Status
                </h3>

                {r.status === 'COMPLETED' ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-3 p-3 bg-green-50 border border-green-100 rounded-xl dark:bg-green-500/10 dark:border-green-500/20">
                      <CheckCircle className="w-5 h-5 text-green-600 dark:text-green-500" />
                      <div>
                        <p className="text-sm font-semibold text-green-800 dark:text-green-400">Journal Posted</p>
                        <p className="text-xs text-green-700/80 dark:text-green-500/80">Ledgers updated successfully</p>
                      </div>
                    </div>

                    <div className="space-y-2 pt-2">
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium flex items-center gap-1"><Wallet className="w-3.5 h-3.5" /> {r.account?.name || 'Cash/Bank'}</span>
                        <span className="font-mono text-foreground">Dr. ₹{Number(r.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      </div>
                      <div className="flex justify-between items-center text-xs">
                        <span className="text-muted-foreground font-medium flex items-center gap-1"><CreditCard className="w-3.5 h-3.5" /> Accounts Receivable</span>
                        <span className="font-mono text-foreground">Cr. ₹{Number(r.amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 p-3 bg-red-50 border border-red-100 rounded-xl dark:bg-red-500/10 dark:border-red-500/20">
                    <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-500" />
                    <div>
                      <p className="text-sm font-semibold text-red-800 dark:text-red-400">{r.status === 'DRAFT' ? 'Draft receipt' : 'Receipt voided'}</p>
                      <p className="text-xs text-red-700/80 dark:text-red-500/80">{r.status === 'DRAFT' ? 'No journal posted' : 'Check the ledger for reversal details'}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
        
        <DocumentPreviewModal 
          isOpen={isPreviewOpen}
          onClose={() => setIsPreviewOpen(false)}
          data={{ company: { name: "", address: "" }, customer: { name: r.businessPartner?.name || "", address: "" }, document: { title: "Receipt", documentNo: r.receiptNo, date: r.date }, items: [], totals: { subTotal: 0, taxTotal: 0, grandTotal: r.amount, currency: "INR" } }}
          title="Receipt Preview"
          filename={`Receipt_${r.receiptNo}.pdf`}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer maxWidth="7xl">
      <PageHeader
        title={isView ? 'Receipt Details' : isEdit ? 'Edit Receipt' : 'Record Receipt'}
        description={isView ? 'View accounting postings and details.' : 'Configure money collection.'}
        backTo={{ label: 'Receipts', path: '/receipts' }}
      />

      <form onSubmit={handleSubmit} className="w-full text-left">

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          {/* LEFT COLUMN (Primary Information) - 8/12 on desktop, 7/12 on laptop */}
          <div className="xl:col-span-8 lg:col-span-7 space-y-6">


              <section className="bg-surface border border-border rounded-2xl p-6 space-y-4">
                <h3 className="font-semibold">Payment details</h3>
                <p className="text-sm text-muted-foreground">To change the customer, amount, accounts or allocations, void this receipt and record a new one.</p>
                {receiptData?.payments?.length === 1 ? (
                  <>
                    <label className="block">Reference number
                      <input className="block w-full p-2 border rounded-lg bg-background" value={referenceNo} onChange={e => setReferenceNo(e.target.value)} />
                    </label>
                    <label className="block">Transaction ID
                      <input className="block w-full p-2 border rounded-lg bg-background" value={transactionId} onChange={e => setTransactionId(e.target.value)} />
                    </label>
                    {paymentMethod === 'CHEQUE' && <>
                      <label className="block">Cheque number
                        <input className="block w-full p-2 border rounded-lg bg-background" value={chequeNo} onChange={e => setChequeNo(e.target.value)} />
                      </label>
                      <label className="block">Clearance date
                        <input type="date" className="block w-full p-2 border rounded-lg bg-background" value={clearanceDate} onChange={e => setClearanceDate(e.target.value)} />
                      </label>
                    </>}
                  </>
                ) : <p>Split payments retain their individual references.</p>}
              </section>
          </div>

          {/* RIGHT COLUMN (Summary & Metadata) - 4/12 on desktop, 5/12 on laptop */}
          <div className="xl:col-span-4 lg:col-span-5 space-y-6 lg:sticky lg:top-6">

            {/* Card 1 - Receipt Summary */}
            <div className="bg-surface border border-border rounded-2xl shadow-sm overflow-hidden text-left">
              <div className="bg-muted/20 p-6 border-b border-border text-center">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Net Received</p>
                <h2 className="text-3xl font-bold text-accent font-mono tracking-tight flex items-center justify-center gap-1">
                  {formatCurrency(Math.max(0, amount - bankCharges))}
                </h2>
              </div>
              <div className="p-6 space-y-4">
                <h4 className="text-xs font-bold text-foreground uppercase tracking-wider border-b border-border/60 pb-2">Receipt Summary</h4>
                <div className="space-y-3.5 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">Customer</span>
                    <span className="font-semibold text-foreground truncate max-w-[150px]">{selectedCustomer?.name || '—'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">Receipt Amount</span>
                    <span className="font-semibold font-mono text-foreground">{formatCurrency(amount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">Payment Method</span>
                    <span className="font-semibold text-foreground">{paymentMethod.replace('_', ' ')}</span>
                  </div>
                  {requiresBankAccount && (
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground font-medium">Selected Bank</span>
                      <span className="font-semibold text-foreground truncate max-w-[150px]">{activeBank?.bankName || activeBank?.name || '—'}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">Reference Number</span>
                    <span className="font-semibold text-foreground">{referenceNo || chequeNo || transactionId || '—'}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">Bank Charges</span>
                    <span className="font-semibold font-mono text-red-500">-{formatCurrency(bankCharges)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Card 2 - Notes & Remarks */}
            <div className="bg-surface border border-border rounded-2xl p-6 space-y-4 shadow-sm text-left">
              <h3 className="text-sm font-bold text-foreground border-b border-border pb-3 flex items-center gap-2">
                <Info className="w-4.5 h-4.5 text-accent" /> Notes & Remarks
              </h3>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={isView}
                placeholder="Add special notes for receipt..."
                rows={4}
                className="w-full bg-background border border-border rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-accent resize-none disabled:opacity-60"
              />

              {isEdit && receiptData?.status === 'COMPLETED' && (
                <div>
                  <label className="block text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="w-full bg-background border border-border rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-accent"
                  >
                    <option value="COMPLETED">Completed</option>
                    <option value="VOID">Void</option>
                  </select>
                </div>
              )}

              {selectedCustomer && (
                <FinancialSummary title="Customer Account Summary" className="p-4 bg-muted/10">
                  <div className="flex justify-between items-center py-2 border-b border-border/20 last:border-b-0 text-xs">
                    <span className="font-semibold text-muted-foreground">Customer Name</span>
                    <span className="font-bold text-foreground truncate max-w-[150px]">{selectedCustomer.name}</span>
                  </div>
                  <SummaryRow label="Outstanding Balance" value={selectedCustomer.receivableBalance} isNegative />
                </FinancialSummary>
              )}

              {!isView && (
                <div className="pt-4 flex gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/receipts')}
                    className="flex-1 px-4 py-2.5 rounded-xl border border-border font-semibold text-sm text-foreground hover:bg-muted transition-all cursor-pointer text-center bg-transparent"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 bg-accent text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-lg shadow-accent/20 cursor-pointer hover:bg-accent/90 transition-all flex items-center justify-center gap-2 disabled:opacity-50 border-0 disabled:cursor-not-allowed"
                  >
                    {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                    Save Receipt
                  </button>
                </div>
              )}
            </div>

          </div>
        </div>
      </form>
    </PageContainer>
  );
};

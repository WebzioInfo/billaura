import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchInvoicePdfBlob } from '@/shared/utils/invoicePdf';

function InvoiceFrame({ pdf }: { pdf: Blob }) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(pdf);
    const frame = frameRef.current;
    if (frame) frame.src = url;
    return () => URL.revokeObjectURL(url);
  }, [pdf]);
  return <iframe ref={frameRef} width="100%" height="100%" className="border-none" title="Invoice PDF" />;
}
import { useParams, useNavigate } from 'react-router-dom';
import { IconArrowLeft as ArrowLeft } from '@tabler/icons-react';

export const InvoicePrintView = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data: pdf, isError, refetch } = useQuery({
    queryKey: ['invoice-print', id],
    queryFn: () => fetchInvoicePdfBlob(id!, true),
    enabled: Boolean(id),
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="flex h-16 items-center justify-between border-b border-border bg-card px-6 shadow-sm">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/invoices')}
            className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Invoices
          </button>
          <div className="h-4 w-px bg-border"></div>
          <h1 className="text-lg font-semibold text-foreground">
            Print Invoice
          </h1>
        </div>
      </header>

      <main className="flex-1 overflow-hidden p-0">
        {isError ? (
          <button type="button" onClick={() => void refetch()}>Unable to load invoice PDF. Retry</button>
        ) : pdf ? <InvoiceFrame pdf={pdf} /> : <p role="status">Loading invoice PDF…</p>}
      </main>
    </div>
  );
};

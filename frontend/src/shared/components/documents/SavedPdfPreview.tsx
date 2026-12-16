import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchInvoicePdfBlob } from '@/shared/utils/invoicePdf';
import { fetchQuotationPdfBlob } from '@/shared/utils/quotationPdf';

export function SavedPdfPreview({ id, version, quote = false }: { id: string; version?: string; quote?: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { data, isError, refetch } = useQuery({
    queryKey: ['saved-pdf', quote, id, version],
    queryFn: () => (quote ? fetchQuotationPdfBlob : fetchInvoicePdfBlob)(id, true),
    gcTime: 0,
    retry: false,
  });
  useEffect(() => {
    if (!data || !frame.current) return;
    const url = URL.createObjectURL(data);
    frame.current.src = url + '#toolbar=0&view=FitH';
    return () => URL.revokeObjectURL(url);
  }, [data]);
  if (isError) return <button onClick={() => void refetch()}>Unable to load PDF. Retry</button>;
  return data ? <iframe ref={frame} title="Document preview" className="w-full aspect-[210/297] border-0" /> :
    <p role="status">Loading PDF…</p>;
}

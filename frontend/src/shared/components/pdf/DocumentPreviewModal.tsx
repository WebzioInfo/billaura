import React, { useState, useEffect } from 'react';
import { IconX as X, IconDownload as Download, IconPrinter as Printer, IconLoader2 as Loader2 } from '@tabler/icons-react';
import { PdfDocumentProps } from './PdfDownloadButton';
import apiClient from '@/core/api';
import notification from '@/core/services/NotificationService';

interface DocumentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: PdfDocumentProps;
  title?: string;
  filename?: string;
}

export function DocumentPreviewModal(props: DocumentPreviewModalProps) {
  return props.isOpen ? <OpenPreview {...props} /> : null;
}

function OpenPreview({
  onClose, 
  data, 
  title = 'Document Preview', 
  filename = 'document.pdf' 
}: DocumentPreviewModalProps) {
  const payload = JSON.stringify(data);
  const [preview, setPreview] = useState<{ payload: string; url: string | null }>();
  const loading = preview?.payload !== payload;
  const pdfUrl = loading ? null : preview?.url;

  useEffect(() => {
    const controller = new AbortController();
    let url: string | undefined;
    apiClient.post<Blob>('/documents/standard/export', JSON.parse(payload), {
      responseType: 'blob', signal: controller.signal,
    }).then(blob => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setPreview({ payload, url });
    }).catch(error => {
      if (controller.signal.aborted) return;
      setPreview({ payload, url: null });
      notification.error(error?.response?.data?.message || 'Failed to generate document preview');
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [payload]);

  const handleDownload = async () => {
    if (!pdfUrl) return;
    try {
      const link = document.createElement('a');
      link.href = pdfUrl;
      link.download = filename || 'document.pdf';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      notification.success('PDF downloaded successfully');
    } catch {
      notification.error('Failed to download PDF');
    }
  };


  const handlePrint = () => {
    if (!pdfUrl) return;
    window.open(pdfUrl, '_blank');
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-900/60 backdrop-blur-md sm:p-4 md:p-6 lg:p-8 animate-in fade-in">
      <div className="flex flex-col h-full bg-surface rounded-2xl shadow-2xl overflow-hidden border border-border">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground">{title}</h2>
            <p className="text-xs text-muted-foreground">{filename}</p>
          </div>
          
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={loading || !pdfUrl}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-foreground bg-surface border border-border rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-muted-foreground" />
              <span className="hidden sm:inline">Print</span>
            </button>
            
            <button
              onClick={handleDownload}
              disabled={loading || !pdfUrl}
              className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
            
            <div className="w-px h-5 bg-border mx-1" />
            
            <button
              onClick={onClose}
              className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 bg-slate-100/50 dark:bg-slate-950/50 p-4 overflow-hidden relative">
          {loading ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center bg-surface">
              <Loader2 className="w-8 h-8 text-indigo-600 animate-spin mb-3" />
              <p className="text-xs font-semibold text-muted-foreground animate-pulse">Generating Document PDF...</p>
            </div>
          ) : pdfUrl ? (
            <iframe
              src={pdfUrl}
              className="w-full h-full rounded-xl shadow-xs border border-border bg-white"
              title={title}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-xs font-medium text-rose-500">
              Failed to load preview document
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

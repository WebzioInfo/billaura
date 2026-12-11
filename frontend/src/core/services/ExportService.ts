import { ExcelExportOptions } from '@/core/reporting/ReportEngine';
import { DocumentEngine } from '@/core/reporting/DocumentEngine';

export class ExportService {
  /**
   * Escapes and sanitizes a single CSV cell value, preventing formula injection
   * and preserving UTF-8 / multi-line / comma-containing values.
   */
  private static formatCsvCell(raw: unknown): string {
    if (raw === null || raw === undefined) return '';
    let cell =
      raw instanceof Date
        ? raw.toISOString()
        : typeof raw === 'object'
          ? JSON.stringify(raw)
          : String(raw);

    // Neutralize CSV formula injection (Excel/Sheets) while keeping negative numbers intact
    if (/^[=+\-@\t\r]/.test(cell) && !/^-\d+(\.\d+)?$/.test(cell)) {
      cell = `'${cell}`;
    }

    if (/[",\r\n]/.test(cell)) {
      cell = `"${cell.replace(/"/g, '""')}"`;
    }
    return cell;
  }

  /**
   * Generates and downloads a CSV file from an array of objects.
   */
  static exportCsv(filename: string, rows: any[], headers?: string[]) {
    if (!rows || !rows.length) return;

    const separator = ',';
    const keys = Object.keys(rows[0]);
    const columnHeaders = headers || keys;

    const csvContent =
      '\uFEFF' +
      columnHeaders.map((h) => this.formatCsvCell(h)).join(separator) +
      '\r\n' +
      rows
        .map((row) => keys.map((k) => this.formatCsvCell(row[k])).join(separator))
        .join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const safeFilename = filename.endsWith('.csv') ? filename : `${filename}.csv`;

    if ((navigator as any).msSaveBlob) {
      (navigator as any).msSaveBlob(blob, safeFilename);
    } else {
      const url = URL.createObjectURL(blob);
      link.setAttribute('href', url);
      link.setAttribute('download', safeFilename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  /**
   * Generates and downloads an Excel file.
   */
  static exportExcel(options: ExcelExportOptions) {
    DocumentEngine.generateExcel(options);
  }

  /**
   * Downloads a generated PDF document using automatic directory organization or browser fallback.
   */
  static async downloadPdfBlob(blob: Blob, filename: string, docType?: string, docTitle?: string) {
    const { DownloadDirectoryManager } = await import('@/shared/utils/downloadDirectoryManager');
    return DownloadDirectoryManager.saveDocument({
      blob,
      filename,
      docType,
      docTitle,
    });
  }


  /**
   * Opens a PDF blob in a new tab for preview or printing.
   */
  static openPdfBlob(blob: Blob) {
    const url = URL.createObjectURL(blob);
    const printWindow = window.open(url, '_blank');
    if (printWindow) {
      printWindow.onload = () => {
        // We do not call window.print() here. 
        // Modern browsers handle PDF blobs with a built-in PDF viewer 
        // that has its own print button.
      };
    }
  }
}

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Printer } from 'lucide-react';
import type { OsceCase, OsceSessionRecord } from '../types/osce';
import {
  buildPrintableReportHtml,
  buildShortCoachSummary,
} from '../utils/printableReport';

export interface PrintableReportButtonProps {
  record: OsceSessionRecord;
  osceCase: OsceCase;
  className?: string;
}

function buildSafeHtmlFilename(osceCase: OsceCase): string {
  const rawObj = osceCase as unknown as Record<string, unknown>;
  const rawLabel =
    (typeof rawObj.caseId === 'string' && rawObj.caseId) ||
    (typeof rawObj.id === 'string' && rawObj.id) ||
    (typeof rawObj.title === 'string' && rawObj.title) ||
    'phien-osce';

  const slug = rawLabel
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();

  return `phieu-osce-${slug || 'report'}.html`;
}

function downloadHtmlFallback(html: string, filename: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below when clipboard permission is denied
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function PrintableReportButton({
  record,
  osceCase,
  className = '',
}: PrintableReportButtonProps) {
  const [copied, setCopied] = useState(false);
  const [downloadedFallback, setDownloadedFallback] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
  const printTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
    };
  }, []);

  const handlePrintOrSavePdf = (): void => {
    const html = buildPrintableReportHtml(record, osceCase);
    const filename = buildSafeHtmlFilename(osceCase);

    let printWindow: Window | null = null;
    try {
      printWindow = window.open('', '_blank');
    } catch {
      printWindow = null;
    }

    if (!printWindow) {
      downloadHtmlFallback(html, filename);
      setDownloadedFallback(true);
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
      printTimerRef.current = window.setTimeout(() => {
        setDownloadedFallback(false);
      }, 3000);
      return;
    }

    try {
      printWindow.opener = null;
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();

      const invokePrint = (): void => {
        try {
          printWindow?.focus();
          printWindow?.print();
        } catch {
          // Ignore print dialog cancellation/errors
        }
      };

      if (printWindow.document.readyState === 'complete') {
        window.setTimeout(invokePrint, 150);
      } else {
        printWindow.addEventListener('load', invokePrint, { once: true });
      }
    } catch {
      try {
        printWindow.close();
      } catch {
        // Ignore close errors
      }
      downloadHtmlFallback(html, filename);
      setDownloadedFallback(true);
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
      }
      printTimerRef.current = window.setTimeout(() => {
        setDownloadedFallback(false);
      }, 3000);
    }
  };

  const handleCopySummary = async (): Promise<void> => {
    const summary = buildShortCoachSummary(record, osceCase);
    const ok = await copyTextToClipboard(summary);
    if (!ok) {
      return;
    }
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  return (
    <div className={`inline-flex flex-wrap items-center gap-2 ${className}`.trim()}>
      <button
        type="button"
        onClick={handlePrintOrSavePdf}
        title={
          downloadedFallback
            ? 'Trình duyệt chặn pop-up — đã tải file HTML để mở và in A4'
            : 'Mở phiếu tự chấm A4 để in hoặc lưu PDF'
        }
        aria-label="In hoặc lưu PDF phiếu tự chấm A4"
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#7DD1FF]/35 bg-[#7DD1FF]/10 px-3 py-1.5 text-xs font-medium text-[#7DD1FF] transition-colors hover:border-[#7DD1FF]/60 hover:bg-[#7DD1FF]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD1FF]/60 sm:text-sm"
      >
        {downloadedFallback ? (
          <>
            <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Đã tải .html</span>
          </>
        ) : (
          <>
            <Printer className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>In / Lưu PDF</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          void handleCopySummary();
        }}
        title="Copy bản tóm tắt gọn gửi giảng viên hoặc bạn cặp"
        aria-label="Copy bản tóm tắt gửi giảng viên"
        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD1FF]/60 sm:text-sm ${
          copied
            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
            : 'border-slate-700 bg-[#0f1623] text-slate-200 hover:border-slate-500 hover:bg-slate-800/80'
        }`}
      >
        {copied ? (
          <>
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Đã copy</span>
          </>
        ) : (
          <>
            <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Copy tóm tắt</span>
          </>
        )}
      </button>
    </div>
  );
}

export default PrintableReportButton;

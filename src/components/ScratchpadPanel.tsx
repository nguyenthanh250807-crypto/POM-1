import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ListChecks,
  NotebookPen,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  formatAutoScratchpadText,
  type AutoScratchpadGroup,
  type AutoScratchpadItem,
} from '../utils/patientIdentity';

export interface ScratchpadPanelProps {
  value: string;
  onChange: (next: string) => void;
  autoItems?: AutoScratchpadItem[];
  sessionLabel?: string;
  className?: string;
}

const GROUP_LABELS: Record<AutoScratchpadGroup, string> = {
  hanh_chinh: 'Hành chính',
  ly_do: 'Lý do vào viện',
  trieu_chung: 'Triệu chứng',
  tien_su: 'Tiền sử',
  khac: 'Thông tin khác',
};

const GROUP_ORDER: AutoScratchpadGroup[] = [
  'hanh_chinh',
  'ly_do',
  'trieu_chung',
  'tien_su',
  'khac',
];

export function ScratchpadPanel({
  value,
  onChange,
  autoItems = [],
  sessionLabel,
  className = '',
}: ScratchpadPanelProps) {
  const [copied, setCopied] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [autoOpen, setAutoOpen] = useState(true);
  const [appendedNotice, setAppendedNotice] = useState(false);

  const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;

  const groupedAuto = GROUP_ORDER.map((group) => ({
    group,
    label: GROUP_LABELS[group],
    items: autoItems.filter((item) => item.group === group),
  })).filter((g) => g.items.length > 0);

  const handleAppendAuto = () => {
    if (autoItems.length === 0) return;
    const block = formatAutoScratchpadText(autoItems);
    const next = value.trim() ? `${value.trim()}\n\n${block}` : block;
    onChange(next);
    setAppendedNotice(true);
    window.setTimeout(() => setAppendedNotice(false), 1600);
  };

  const handleCopy = async () => {
    if (!value.trim()) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    if (!value.trim()) return;
    const blob = new Blob([value], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ban-nhap-osce-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleClear = () => {
    if (!value.trim()) return;
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 3000);
      return;
    }
    onChange('');
    setConfirmClear(false);
  };

  return (
    <div className={`flex h-full min-h-0 flex-col bg-[#0b0f17] ${className}`}>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0f1623] px-3 py-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-200">
          <NotebookPen className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tờ nháp cá nhân</span>
          {sessionLabel ? (
            <span className="hidden rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-normal text-slate-400 sm:inline">
              {sessionLabel}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!value.trim()}
            title="Copy nội dung nháp"
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF] disabled:opacity-40"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                Đã copy
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            disabled={!value.trim()}
            title="Tải file .txt"
            className="inline-flex items-center rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF] disabled:opacity-40"
          >
            <Download className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={!value.trim()}
            title="Xóa tờ nháp"
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] transition disabled:opacity-40 ${
              confirmClear
                ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-rose-400/50 hover:text-rose-300'
            }`}
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            {confirmClear ? 'Xác nhận?' : 'Xóa'}
          </button>
        </div>
      </div>

      {autoItems.length > 0 ? (
        <div className="shrink-0 border-b border-slate-800/90 bg-[#0d1422]">
          <div className="flex items-center justify-between gap-2 px-3 py-1.5">
            <button
              type="button"
              onClick={() => setAutoOpen((v) => !v)}
              className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-[#7DD1FF] hover:text-sky-200"
            >
              {autoOpen ? (
                <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Đã khai thác ({autoItems.length})
              </span>
            </button>
            <button
              type="button"
              onClick={handleAppendAuto}
              title="Chép danh sách đã khai thác xuống ô nháp tự do"
              className="inline-flex shrink-0 items-center gap-1 rounded border border-[#7DD1FF]/35 bg-[#7DD1FF]/10 px-1.5 py-0.5 text-[10px] font-medium text-[#7DD1FF] hover:bg-[#7DD1FF]/20"
            >
              {appendedNotice ? (
                <>
                  <Check className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
                  Đã chép
                </>
              ) : (
                <>
                  <Plus className="h-2.5 w-2.5" aria-hidden="true" />
                  Chép xuống nháp
                </>
              )}
            </button>
          </div>
          {autoOpen ? (
            <div className="max-h-48 space-y-2 overflow-y-auto border-t border-slate-800/70 px-3 py-2 text-[11px] leading-relaxed">
              {groupedAuto.map((grp) => (
                <div key={grp.group}>
                  <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    {grp.label}
                  </div>
                  <ul className="space-y-0.5">
                    {grp.items.map((item) => (
                      <li key={item.factId} className="text-slate-200">
                        <span className="font-medium text-amber-200/95">
                          {item.label}:
                        </span>{' '}
                        <span>{item.value}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <textarea
        value={value}
        onChange={(e) => {
          setConfirmClear(false);
          onChange(e.target.value);
        }}
        placeholder="Ghi nhanh thông tin bệnh nhân vừa nghe được như trên tờ giấy nháp khi đi thi (tự động lưu kèm báo cáo sau phiên)..."
        aria-label="Bản nháp cá nhân trong khi chạy trạm"
        className="min-h-[180px] flex-1 resize-none border-0 bg-[#0d131f] p-3.5 text-[15px] leading-7 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-inset focus:ring-amber-300/40"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, transparent 0px, transparent 27px, rgba(148,163,184,0.08) 28px)',
        }}
      />

      <div className="flex shrink-0 items-center justify-between border-t border-slate-800/90 bg-[#0f1623] px-3 py-1.5 text-[10px] text-slate-400">
        <span>Không chấm điểm tờ nháp — chỉ dùng ghi chú tự do</span>
        <span className="font-mono tabular-nums text-slate-300">
          {wordCount} từ · {value.length} ký tự
        </span>
      </div>
    </div>
  );
}

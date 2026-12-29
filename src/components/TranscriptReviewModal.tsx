import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Info,
  MessageSquare,
  Stethoscope,
  User,
  X,
} from 'lucide-react';
import type { ItemOutcome, OsceCase } from '../types/osce';
import {
  computeChecklistFromRecord,
  exportSessionJson,
  exportTranscriptMarkdown,
  formatClockSec,
  type FinalizedSession,
} from '../utils/caseEngine';
import { buildReviewPrompt } from '../utils/casePromptBuilder';

export interface TranscriptReviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  finalized: FinalizedSession | null;
  osceCase: OsceCase;
  endedByTimeout?: boolean;
  onContinueFreeText?: () => void;
}

const OUTCOME_LABELS: Record<ItemOutcome, { label: string; badgeClass: string }> =
  {
    pending: {
      label: 'Chưa hỏi',
      badgeClass: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
    },
    on_time: {
      label: 'Đúng thứ tự',
      badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
    },
    skipped: {
      label: 'Bỏ sót',
      badgeClass: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
    },
    late_recovered: {
      label: 'Hỏi bù muộn',
      badgeClass: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
    },
    out_of_order: {
      label: 'Sai thứ tự',
      badgeClass: 'border-orange-400/40 bg-orange-500/15 text-orange-200',
    },
    duplicate: {
      label: 'Hỏi lặp',
      badgeClass: 'border-slate-500/50 bg-slate-700/40 text-slate-300',
    },
  };

function triggerTextDownload(
  filename: string,
  content: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function safeFileSlug(input: string): string {
  return input.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 64) || 'osce_session';
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Dự phòng bằng textarea ẩn khi clipboard API bị chặn.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function TranscriptReviewModal({
  isOpen,
  onClose,
  finalized,
  osceCase,
  endedByTimeout = false,
  onContinueFreeText,
}: TranscriptReviewModalProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>(
    'idle',
  );
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const checklist = useMemo(() => {
    if (!finalized) {
      return [];
    }
    return computeChecklistFromRecord(finalized.record, osceCase);
  }, [finalized, osceCase]);

  if (!isOpen || !finalized) {
    return null;
  }

  const { record } = finalized;
  const percentScore =
    record.maxScore > 0
      ? Math.round((record.totalScore / record.maxScore) * 100)
      : null;

  const baseSlug = safeFileSlug(`${record.caseId}_${record.sessionId}`);

  const handleDownloadMarkdown = () => {
    const markdown = exportTranscriptMarkdown(record, osceCase);
    triggerTextDownload(
      `${baseSlug}.md`,
      markdown,
      'text/markdown;charset=utf-8',
    );
  };

  const handleDownloadJson = () => {
    const json = exportSessionJson(record);
    triggerTextDownload(
      `${baseSlug}.json`,
      json,
      'application/json;charset=utf-8',
    );
  };

  const handleCopyReviewPrompt = async () => {
    const prompt = buildReviewPrompt(record, osceCase);
    const ok = await copyTextToClipboard(prompt);
    setCopyStatus(ok ? 'copied' : 'error');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
    }, 2200);
  };

  const statCards: ReadonlyArray<{
    label: string;
    value: number;
    tone: string;
  }> = [
    {
      label: 'Đúng thứ tự',
      value: finalized.onTimeIds.length,
      tone: 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200',
    },
    {
      label: 'Bỏ sót',
      value: finalized.skippedIds.length,
      tone: 'border-amber-400/35 bg-amber-500/10 text-amber-200',
    },
    {
      label: 'Hỏi bù muộn',
      value: finalized.lateRecoveredIds.length,
      tone: 'border-sky-400/35 bg-sky-500/10 text-sky-200',
    },
    {
      label: 'Sai thứ tự',
      value: finalized.outOfOrderIds.length,
      tone: 'border-orange-400/35 bg-orange-500/10 text-orange-200',
    },
    {
      label: 'Chưa hỏi',
      value: finalized.pendingIds.length,
      tone: 'border-slate-700 bg-[#0b0f17] text-slate-200',
    },
    {
      label: 'Hỏi lặp',
      value: finalized.duplicateCount,
      tone: 'border-slate-700 bg-[#0b0f17] text-slate-300',
    },
    {
      label: 'Ngoài kịch bản',
      value: finalized.outOfScriptQuestions.length,
      tone:
        finalized.outOfScriptQuestions.length > 0
          ? 'border-rose-400/35 bg-rose-500/10 text-rose-200'
          : 'border-slate-700 bg-[#0b0f17] text-slate-300',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transcript-review-title"
    >
      <div className="flex h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-[#0b0f17] text-slate-100 shadow-2xl sm:h-[90vh] sm:rounded-2xl">
        {/* Header */}
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-800 bg-[#0f1623] px-4 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md border border-[#7DD1FF]/35 bg-[#7DD1FF]/10 px-2 py-0.5 text-[11px] font-semibold text-[#7DD1FF]">
                Trạm {record.station}
              </span>
              {endedByTimeout ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-medium text-rose-200">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Hết giờ 00:00
                </span>
              ) : null}
            </div>
            <h2
              id="transcript-review-title"
              className="mt-1 truncate text-base font-semibold text-slate-100"
            >
              Báo cáo sau trạm — {record.caseTitle}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Mã ca: <code className="text-slate-300">{record.caseId}</code> ·
              Phiên: <code className="text-slate-300">{record.sessionId}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng báo cáo"
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {/* Điểm số & thời gian */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#7DD1FF]/35 bg-[#0f1623] p-3.5">
              <div className="text-xs text-slate-400">Tổng điểm bảng kiểm</div>
              <div className="mt-1 flex items-baseline gap-2 font-mono">
                <span className="text-2xl font-bold tabular-nums text-[#7DD1FF]">
                  {record.totalScore} / {record.maxScore}
                </span>
                <span className="text-xs text-slate-300 tabular-nums">
                  {percentScore !== null ? `(${percentScore}%)` : '(—)'}
                </span>
              </div>
              {finalized.summary.sequenceAccuracy !== null ? (
                <div className="mt-1 text-[11px] text-emerald-300">
                  Đúng thứ tự: <strong className="font-mono">{finalized.summary.sequenceAccuracy}%</strong>
                  {finalized.summary.patientQuestionIds.length > 0
                    ? ` · Trả lời BN hỏi lại: ${finalized.summary.patientAnsweredIds.length}/${finalized.summary.patientQuestionIds.length}`
                    : ''}
                </div>
              ) : null}
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5">
              <div className="text-xs text-slate-400">Thời gian còn lại</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-100">
                {formatClockSec(record.timeRemainingSec)}
                <span className="ml-1.5 text-xs font-normal text-slate-400">
                  / {formatClockSec(record.durationSec)}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5 text-xs text-slate-300">
              <div className="text-slate-400">Cấu hình đã áp dụng</div>
              <div className="mt-1.5 space-y-0.5 leading-snug">
                <div>
                  Chính sách muộn:{' '}
                  <code className="text-slate-100">
                    {record.rubricConfig.latePolicy}
                  </code>{' '}
                  ({Math.round(record.rubricConfig.defaultLatePenaltyRatio * 100)}%)
                </div>
                <div>
                  Đa ý:{' '}
                  <strong className="text-slate-100">
                    {record.rubricConfig.allowMultiIntentPerMessage ? 'BẬT' : 'TẮT'}
                  </strong>{' '}
                  · Ngưỡng:{' '}
                  <code className="text-slate-100">
                    {record.rubricConfig.matchThreshold.toFixed(2)}
                  </code>
                </div>
                <div>
                  Gợi ý trong trạm:{' '}
                  <strong className="text-slate-100">
                    {record.rubricConfig.hintsEnabled ? 'BẬT' : 'TẮT'}
                  </strong>
                </div>
              </div>
            </div>
          </section>

          {/* Thống kê trạng thái */}
          <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
            {statCards.map((card) => (
              <div
                key={card.label}
                className={`rounded-xl border px-2.5 py-2 text-center ${card.tone}`}
              >
                <div className="font-mono text-lg font-bold tabular-nums">
                  {card.value}
                </div>
                <div className="text-[11px] leading-tight opacity-90">
                  {card.label}
                </div>
              </div>
            ))}
          </section>

          {/* Bảng đối chiếu từng mục */}
          <section className="rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5 sm:p-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-[#7DD1FF]">
              <FileText className="h-4 w-4" aria-hidden="true" />
              Đối chiếu từng mục bảng kiểm
            </h3>

            {checklist.length === 0 ? (
              <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-xs text-slate-300">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD1FF]" aria-hidden="true" />
                <span>
                  [Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]
                  — Ca bệnh này chưa có dữ kiện bảng kiểm.
                </span>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                  <thead className="bg-[#0b0f17] text-[11px] uppercase tracking-wide text-slate-400">
                    <tr>
                      <th className="px-3 py-2 text-right">Bước</th>
                      <th className="px-3 py-2">Hướng</th>
                      <th className="px-3 py-2">Giai đoạn</th>
                      <th className="px-3 py-2">Mã ý</th>
                      <th className="px-3 py-2">Trạng thái</th>
                      <th className="px-3 py-2 text-right">Điểm</th>
                      <th className="px-3 py-2 text-right">Lặp</th>
                      <th className="px-3 py-2">Lý do / Nguồn</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {checklist.map((item) => {
                      const meta = OUTCOME_LABELS[item.outcome];
                      const noteParts: string[] = [];
                      if (item.reason) {
                        noteParts.push(item.reason);
                      }
                      if (item.sourceRef) {
                        noteParts.push(`Nguồn: ${item.sourceRef}`);
                      }
                      return (
                        <tr
                          key={item.factId}
                          className="bg-[#0f1623] hover:bg-slate-800/35"
                        >
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-300">
                            {item.order}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                item.direction === 'patient_asks'
                                  ? 'border-violet-400/40 bg-violet-500/15 text-violet-200'
                                  : 'border-slate-700 bg-slate-800/70 text-slate-300'
                              }`}
                            >
                              {item.direction === 'patient_asks' ? 'BN → BS' : 'BS → BN'}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-100">
                            {item.stage}
                          </td>
                          <td className="px-3 py-2">
                            <code className="rounded bg-black/30 px-1.5 py-0.5 text-[11px] text-slate-300">
                              {item.factId}
                            </code>
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-100">
                            {item.awardedPoints}/{item.maxPoints}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-300">
                            {item.duplicateCount}
                          </td>
                          <td className="px-3 py-2 text-slate-300">
                            {noteParts.length > 0 ? noteParts.join(' · ') : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Câu hỏi ngoài kịch bản */}
          {finalized.outOfScriptQuestions.length > 0 ? (
            <section className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs">
              <h3 className="mb-2 flex items-center gap-1.5 font-semibold text-amber-200">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                Câu hỏi ngoài kịch bản ({finalized.outOfScriptQuestions.length})
              </h3>
              <ul className="list-disc space-y-1 pl-5 text-amber-100">
                {finalized.outOfScriptQuestions.map((question, idx) => (
                  <li key={`${idx}-${question}`}>{question}</li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-amber-200/85">
                Đối chiếu lại tài liệu gốc cho các ý trên; hệ thống không tự suy
                diễn dữ kiện ngoài kịch bản.
              </p>
            </section>
          ) : null}

          {/* Diễn biến hội thoại đầy đủ */}
          <section className="rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5 sm:p-4">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-[#7DD1FF]">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
              Diễn biến hội thoại đầy đủ ({record.turns.length} lượt)
            </h3>

            {record.turns.length === 0 ? (
              <p className="text-xs text-slate-400">Chưa có lượt hội thoại nào.</p>
            ) : (
              <div className="space-y-2.5">
                {record.turns.map((turn) => {
                  const isDoctor = turn.role === 'doctor';
                  return (
                    <article
                      key={turn.id}
                      className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-xs"
                    >
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-100">
                          {isDoctor ? (
                            <Stethoscope
                              className="h-3.5 w-3.5 text-[#7DD1FF]"
                              aria-hidden="true"
                            />
                          ) : (
                            <User
                              className="h-3.5 w-3.5 text-emerald-300"
                              aria-hidden="true"
                            />
                          )}
                          {isDoctor
                            ? 'Bác sĩ'
                            : turn.role === 'patient'
                              ? osceCase.patientProfile.displayName
                              : 'Hệ thống'}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                          [{formatClockSec(turn.elapsedSec)}]
                        </span>
                        {isDoctor && turn.outOfScript ? (
                          <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                            Ngoài kịch bản
                          </span>
                        ) : null}
                      </div>

                      <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-200">
                        {turn.text}
                      </p>

                      {turn.outcomes && turn.outcomes.length > 0 ? (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {turn.outcomes.map((o, idx) => {
                            const meta = OUTCOME_LABELS[o.outcome];
                            return (
                              <span
                                key={`${o.factId}-${o.outcome}-${idx}`}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${meta.badgeClass}`}
                              >
                                <code>{o.factId}</code> · {meta.label} (
                                {o.awardedPoints}/{o.maxPoints})
                              </span>
                            );
                          })}
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Footer 3 nút xuất + Tiếp tục gõ tự do */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0f1623] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Tải Markdown
            </button>

            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
            >
              <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
              Tải JSON
            </button>

            <button
              type="button"
              onClick={() => {
                void handleCopyReviewPrompt();
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#7DD1FF]/45 bg-[#7DD1FF]/15 px-3 py-1.5 text-xs font-semibold text-[#7DD1FF] transition hover:bg-[#7DD1FF]/25"
            >
              {copyStatus === 'copied' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-300"
                    aria-hidden="true"
                  />
                  Đã copy prompt góp ý
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copyStatus === 'error'
                    ? 'Lỗi copy — thử lại'
                    : 'Copy Prompt góp ý'}
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            {onContinueFreeText ? (
              <button
                type="button"
                onClick={onContinueFreeText}
                className="min-h-[38px] rounded-xl border border-amber-400/45 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25"
              >
                Tiếp tục gõ tự do
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] rounded-xl bg-slate-800 px-4 py-1.5 text-xs font-semibold text-slate-100 hover:bg-slate-700"
            >
              Đóng
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

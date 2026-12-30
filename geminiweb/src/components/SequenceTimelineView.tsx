import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CornerDownRight,
  GitCompare,
  MessageCircleQuestion,
  MessageSquare,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import type { OsceCase, OsceSessionRecord } from '../types/osce';
import { formatClockSec } from '../utils/caseEngine';
import {
  analyzeCommunicationStyle,
  buildSequenceComparison,
  type ActualSequenceStep,
  type CommunicationStyleStats,
  type ExpectedSequenceItem,
  type SequenceComparisonResult,
  type TimelineOutcome,
} from '../utils/sessionAnalytics';

export interface SequenceTimelineViewProps {
  /** Truyền trực tiếp kết quả từ buildSequenceComparison(...) */
  comparison?: SequenceComparisonResult;
  /** Hoặc truyền record + osceCase để component tự tính toán */
  record?: OsceSessionRecord;
  osceCase?: OsceCase;
  /** Tùy chọn hiển thị thống kê phong cách đặt câu hỏi dựa trên từ khóa */
  communicationStyle?: CommunicationStyleStats;
  className?: string;
}

type TimelineFilterMode = 'all' | 'issues' | 'patient_asks';

interface OutcomeStyle {
  label: string;
  badgeClass: string;
  dotClass: string;
}

const DEFAULT_OUTCOME_STYLE: OutcomeStyle = {
  label: 'Chưa chạm',
  badgeClass: 'bg-slate-800/70 text-slate-400 border-slate-700',
  dotClass: 'bg-slate-500',
};

const OUTCOME_STYLES: Readonly<Record<string, OutcomeStyle>> = {
  on_time: {
    label: 'Đúng thứ tự',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    dotClass: 'bg-emerald-400',
  },
  skipped: {
    label: 'Bỏ sót',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    dotClass: 'bg-amber-400',
  },
  late_recovered: {
    label: 'Hỏi bù',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    dotClass: 'bg-sky-400',
  },
  out_of_order: {
    label: 'Sai thứ tự',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    dotClass: 'bg-orange-400',
  },
  duplicate: {
    label: 'Lặp lại',
    badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/35',
    dotClass: 'bg-slate-400',
  },
  pending: DEFAULT_OUTCOME_STYLE,
};

function getOutcomeStyle(outcome: TimelineOutcome): OutcomeStyle {
  return OUTCOME_STYLES[outcome] ?? DEFAULT_OUTCOME_STYLE;
}

function OutcomeBadge({ outcome }: { outcome: TimelineOutcome }) {
  const style = getOutcomeStyle(outcome);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${style.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
      {style.label}
    </span>
  );
}

function PatientDirectionBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 text-[11px] font-medium text-purple-300 whitespace-nowrap">
      <MessageCircleQuestion className="h-3 w-3" />
      BN → BS
    </span>
  );
}

function formatPoints(awarded: number, max: number): string {
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  return `${fmt(awarded)}/${fmt(max)}`;
}

function isExpectedIssue(item: ExpectedSequenceItem): boolean {
  return item.outcome !== 'on_time';
}

function isActualIssue(step: ActualSequenceStep): boolean {
  return step.isJump || step.outcome !== 'on_time';
}

export function SequenceTimelineView({
  comparison,
  record,
  osceCase,
  communicationStyle,
  className = '',
}: SequenceTimelineViewProps) {
  const [filterMode, setFilterMode] = useState<TimelineFilterMode>('all');
  const [activeFactId, setActiveFactId] = useState<string | null>(null);

  const resolvedComparison = useMemo<SequenceComparisonResult | null>(() => {
    if (comparison) return comparison;
    if (record && osceCase) return buildSequenceComparison(record, osceCase);
    return null;
  }, [comparison, record, osceCase]);

  const resolvedStyle = useMemo<CommunicationStyleStats | null>(() => {
    if (communicationStyle) return communicationStyle;
    if (record) return analyzeCommunicationStyle(record);
    return null;
  }, [communicationStyle, record]);

  if (!resolvedComparison) {
    return (
      <div
        className={`rounded-2xl border border-slate-800/80 bg-[#0f1623] p-5 text-sm text-slate-400 ${className}`}
      >
        Chưa có dữ liệu phiên để so sánh thứ tự bảng kiểm.
      </div>
    );
  }

  const { expected, actual, summary } = resolvedComparison;

  const filteredExpected = expected.filter((item) => {
    if (filterMode === 'issues') return isExpectedIssue(item);
    if (filterMode === 'patient_asks') return item.direction === 'patient_asks';
    return true;
  });

  const filteredActual = actual.filter((step) => {
    if (filterMode === 'issues') return isActualIssue(step);
    if (filterMode === 'patient_asks') return step.isPatientQuestion;
    return true;
  });

  const totalForBar = Math.max(summary.totalExpected, 1);
  const onTimePct = (summary.onTimeCount / totalForBar) * 100;
  const latePct = (summary.lateRecoveredCount / totalForBar) * 100;
  const outOfOrderPct = (summary.outOfOrderCount / totalForBar) * 100;
  const skippedPct = ((summary.skippedCount + summary.pendingCount) / totalForBar) * 100;

  return (
    <section
      className={`rounded-2xl border border-slate-800/90 bg-[#0b0f17] p-4 text-slate-100 sm:p-5 ${className}`}
      aria-label="So sánh thứ tự bảng kiểm"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <GitCompare className="h-4 w-4 text-[#7DD1FF]" />
            <h3 className="text-base font-semibold text-slate-100">
              Timeline so sánh thứ tự bảng kiểm
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Đối chiếu thứ tự chuẩn của bảng kiểm với trình tự thực tế bạn đã hỏi. Nhấn vào một mục
            để đối chiếu chéo giữa hai cột.
          </p>
        </div>

        {/* Filter pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'Tất cả' },
              { id: 'issues', label: `Lỗi / Nhảy (${summary.jumpCount})` },
              { id: 'patient_asks', label: `BN → BS (${summary.patientQuestionTotal})` },
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterMode(tab.id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                    : 'border-slate-800 bg-[#0f1623] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact summary strip + distribution bar */}
      <div className="mt-4 rounded-xl border border-slate-800/80 bg-[#0f1623] p-3.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-500/10 px-2 py-1 text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Đúng thứ tự: <strong>{summary.onTimeCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-500/10 px-2 py-1 text-amber-300">
            <SkipForward className="h-3.5 w-3.5" />
            Bỏ sót: <strong>{summary.skippedCount + summary.pendingCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-sky-500/10 px-2 py-1 text-sky-300">
            <RotateCcw className="h-3.5 w-3.5" />
            Hỏi bù: <strong>{summary.lateRecoveredCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-orange-500/10 px-2 py-1 text-orange-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Sai thứ tự: <strong>{summary.outOfOrderCount}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-500/10 px-2 py-1 text-slate-300">
            Lặp lại: <strong>{summary.duplicateCount}</strong>
          </span>
          {summary.patientQuestionTotal > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-purple-500/15 px-2 py-1 text-purple-300">
              <MessageCircleQuestion className="h-3.5 w-3.5" />
              BN → BS: <strong>{summary.patientQuestionTotal}</strong>
              {summary.patientQuestionMissed > 0 && (
                <span className="text-amber-300">(sót {summary.patientQuestionMissed})</span>
              )}
            </span>
          )}
        </div>

        {/* Stacked SVG progress bar */}
        <div className="mt-3">
          <svg
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            className="h-2 w-full overflow-hidden rounded-full bg-slate-800/90"
            role="img"
            aria-label="Phân bố kết quả bảng kiểm"
          >
            <rect x="0" y="0" width={onTimePct} height="4" className="fill-emerald-400" />
            <rect x={onTimePct} y="0" width={latePct} height="4" className="fill-sky-400" />
            <rect
              x={onTimePct + latePct}
              y="0"
              width={outOfOrderPct}
              height="4"
              className="fill-orange-400"
            />
            <rect
              x={onTimePct + latePct + outOfOrderPct}
              y="0"
              width={skippedPct}
              height="4"
              className="fill-amber-400/80"
            />
          </svg>
        </div>
      </div>

      {/* Two parallel columns on desktop, stacked cleanly on mobile */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Column 1: Expected order */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0f1623] p-3.5">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <h4 className="text-xs font-semibold tracking-wide text-[#7DD1FF] uppercase">
              Thứ tự chuẩn của bảng kiểm ({filteredExpected.length}/{expected.length})
            </h4>
            {summary.totalMaxPoints > 0 && (
              <span className="text-xs text-slate-400">
                Điểm:{' '}
                <strong className="text-slate-200">
                  {formatPoints(summary.totalAwardedPoints, summary.totalMaxPoints)}
                </strong>
              </span>
            )}
          </div>

          {filteredExpected.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Không có mục nào khớp bộ lọc hiện tại.
            </p>
          ) : (
            <ol className="relative space-y-2.5 border-l border-slate-800 pl-4">
              {filteredExpected.map((item) => {
                const isSelected = activeFactId === item.factId;
                const dotClass = getOutcomeStyle(item.outcome).dotClass;
                return (
                  <li key={item.factId} className="relative">
                    <span
                      className={`absolute -left-[21px] top-3 h-2.5 w-2.5 rounded-full ring-4 ring-[#0f1623] ${dotClass}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setActiveFactId((prev) => (prev === item.factId ? null : item.factId))
                      }
                      className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                        isSelected
                          ? 'border-[#7DD1FF]/70 bg-[#7DD1FF]/10'
                          : 'border-slate-800/90 bg-[#0b0f17]/75 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-slate-800 px-1.5 text-[11px] font-semibold text-slate-200">
                            #{item.order}
                          </span>
                          <span className="text-[11px] font-medium text-slate-400">
                            {item.stage}
                          </span>
                          {item.direction === 'patient_asks' && <PatientDirectionBadge />}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <OutcomeBadge outcome={item.outcome} />
                          {item.maxPoints > 0 && (
                            <span className="text-[11px] font-mono text-slate-400">
                              {formatPoints(item.awardedPoints, item.maxPoints)}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                        {item.label}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* Column 2: Actual chronological order */}
        <div className="rounded-xl border border-slate-800/80 bg-[#0f1623] p-3.5">
          <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5">
            <h4 className="text-xs font-semibold tracking-wide text-[#7DD1FF] uppercase">
              Thứ tự thực tế bạn đã hỏi ({filteredActual.length}/{actual.length})
            </h4>
            <span className="text-xs text-slate-400">
              Bước nhảy: <strong className="text-orange-300">{summary.jumpCount}</strong>
            </span>
          </div>

          {filteredActual.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              {actual.length === 0
                ? 'Chưa ghi nhận lượt khớp bảng kiểm nào trong phiên này.'
                : 'Không có bước thực tế nào khớp bộ lọc hiện tại.'}
            </p>
          ) : (
            <ol className="relative space-y-2.5 border-l border-slate-800 pl-4">
              {filteredActual.map((step, index) => {
                const isSelected = activeFactId === step.factId;
                const dotClass = step.isJump
                  ? 'bg-orange-400'
                  : getOutcomeStyle(step.outcome).dotClass;

                return (
                  <li key={`${step.turnId}-${step.factId}-${index}`} className="relative">
                    <span
                      className={`absolute -left-[21px] top-3 h-2.5 w-2.5 rounded-full ring-4 ring-[#0f1623] ${dotClass}`}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setActiveFactId((prev) => (prev === step.factId ? null : step.factId))
                      }
                      className={`w-full rounded-xl border p-2.5 text-left transition-colors ${
                        isSelected
                          ? 'border-[#7DD1FF]/70 bg-[#7DD1FF]/10'
                          : step.isJump
                            ? 'border-orange-500/35 bg-orange-500/[0.04] hover:border-orange-400/60'
                            : 'border-slate-800/90 bg-[#0b0f17]/75 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-800/90 px-1.5 py-0.5 font-mono text-[11px] text-[#7DD1FF]">
                            <Clock className="h-3 w-3" />
                            {formatClockSec(step.elapsedSec)}
                          </span>
                          <span className="inline-flex h-5 items-center rounded-md bg-slate-800 px-1.5 text-[11px] font-semibold text-slate-200">
                            Bước #{step.order}
                          </span>
                          {step.isPatientQuestion && <PatientDirectionBadge />}
                        </div>
                        <OutcomeBadge outcome={step.outcome} />
                      </div>

                      {step.isJump && (
                        <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[11px] font-medium text-orange-300">
                          <CornerDownRight className="h-3 w-3" />
                          {step.jumpFromOrder !== null ? (
                            <span className="inline-flex items-center gap-1">
                              Nhảy bước: #{step.jumpFromOrder}
                              <ArrowRight className="h-3 w-3" />#{step.order}
                            </span>
                          ) : (
                            <span>Bắt đầu nhảy thẳng tới #{step.order}</span>
                          )}
                        </div>
                      )}

                      <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                        <span className="text-slate-400">{step.stage}: </span>
                        {step.label}
                      </p>

                      {step.excerpt && (
                        <p className="mt-1 line-clamp-2 border-l-2 border-slate-700 pl-2 text-[11px] italic text-slate-400">
                          “{step.excerpt}”
                        </p>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>

      {/* Optional transparent keyword-based communication style block */}
      {resolvedStyle && resolvedStyle.totalDoctorTurns > 0 && (
        <div className="mt-4 rounded-xl border border-slate-800/80 bg-[#0f1623] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[#7DD1FF]" />
              <h4 className="text-xs font-semibold tracking-wide text-slate-200 uppercase">
                Thống kê câu hỏi BS (ước lượng từ khóa)
              </h4>
            </div>
            <span className="text-[11px] text-slate-400">
              Tổng lượt BS:{' '}
              <strong className="text-slate-200">{resolvedStyle.totalDoctorTurns}</strong>
              {' · '}
              TB: <strong className="text-slate-200">{resolvedStyle.avgWordCount}</strong> từ/lượt
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 p-2">
              <div className="text-sm font-semibold text-sky-300">
                {resolvedStyle.openQuestionCount}
              </div>
              <div className="text-[11px] text-slate-300">Câu hỏi mở</div>
            </div>
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 p-2">
              <div className="text-sm font-semibold text-amber-300">
                {resolvedStyle.closedQuestionCount}
              </div>
              <div className="text-[11px] text-slate-300">Câu hỏi đóng</div>
            </div>
            <div className="rounded-lg border border-slate-700/80 bg-slate-800/50 p-2">
              <div className="text-sm font-semibold text-slate-300">
                {resolvedStyle.statementOrOtherCount}
              </div>
              <div className="text-[11px] text-slate-400">Khác / Trần thuật</div>
            </div>
          </div>

          <p className="mt-2.5 text-[11px] italic text-slate-400">
            * {resolvedStyle.disclaimer}.
          </p>
        </div>
      )}
    </section>
  );
}

export default SequenceTimelineView;

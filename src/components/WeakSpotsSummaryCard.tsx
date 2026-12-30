import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Filter,
  MessageCircleQuestion,
  Play,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import type { OsceCase, OsceSessionRecord } from '../types/osce';
import {
  computeWeakSpots,
  type WeakSpotItem,
  type WeakSpotOutcome,
} from '../utils/sessionAnalytics';

export interface WeakSpotsSummaryCardProps {
  /** Danh sách weak spots đã tính sẵn */
  weakSpots?: readonly WeakSpotItem[];
  /** Hoặc truyền sessions + casesById để component tự tổng hợp */
  sessions?: readonly OsceSessionRecord[];
  casesById?: Readonly<Record<string, OsceCase>> | ReadonlyMap<string, OsceCase>;
  limit?: number;
  /** Callback khi người dùng bấm "Luyện lại ca này" */
  onSelectCase?: (caseId: string) => void;
  /** Nếu true, ẩn hoàn toàn card khi chưa có lịch sử phiên */
  hideWhenEmpty?: boolean;
  /** Mặc định thu gọn để tránh chiếm quá nhiều diện tích trang chủ */
  defaultExpanded?: boolean;
  /** Callback tùy chọn khi người dùng bấm xóa toàn bộ lịch sử thi */
  onClearHistory?: () => void;
  className?: string;
}

type WeakSpotFilter = 'all' | 'missed' | 'sequence' | 'patient_asks';

const DOMINANT_LABELS: Record<WeakSpotOutcome, { label: string; badgeClass: string }> = {
  skipped: {
    label: 'Hay bỏ sót',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
  pending: {
    label: 'Chưa hỏi tới',
    badgeClass: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  },
  out_of_order: {
    label: 'Hay sai thứ tự',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  },
  late_recovered: {
    label: 'Hay hỏi bù',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
  },
};

export function WeakSpotsSummaryCard({
  weakSpots,
  sessions,
  casesById,
  limit = 5,
  onSelectCase,
  hideWhenEmpty = false,
  defaultExpanded = false,
  onClearHistory,
  className = '',
}: WeakSpotsSummaryCardProps) {
  const [filter, setFilter] = useState<WeakSpotFilter>('all');
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  const hasSessions =
    (weakSpots !== undefined && weakSpots.length > 0) ||
    (sessions !== undefined && sessions.length > 0);

  const computedWeakSpots = useMemo<readonly WeakSpotItem[]>(() => {
    if (weakSpots) return weakSpots.slice(0, limit);
    if (sessions && casesById) {
      return computeWeakSpots(sessions, casesById, Math.max(limit * 3, 15));
    }
    return [];
  }, [weakSpots, sessions, casesById, limit]);

  const visibleItems = useMemo(() => {
    const filtered = computedWeakSpots.filter((item) => {
      if (filter === 'missed') {
        return item.breakdown.skipped + item.breakdown.pending > 0;
      }
      if (filter === 'sequence') {
        return item.breakdown.out_of_order + item.breakdown.late_recovered > 0;
      }
      if (filter === 'patient_asks') {
        return item.direction === 'patient_asks';
      }
      return true;
    });
    return filtered.slice(0, limit);
  }, [computedWeakSpots, filter, limit]);

  if (!hasSessions) {
    if (hideWhenEmpty) return null;
    return (
      <section
        className={`rounded-2xl border border-slate-800/80 bg-[#0f1623] p-4 text-slate-300 ${className}`}
        aria-label="Thống kê mục hay quên"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-slate-800/80 text-slate-400">
            <TrendingDown className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-200">
              Mục hay quên / sai thứ tự
            </h3>
            <p className="text-xs text-slate-400">
              Chưa có lịch sử phiên. Hoàn thành ít nhất 1 lượt luyện trạm để tổng hợp điểm yếu lặp
              lại.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (computedWeakSpots.length === 0) {
    return (
      <section
        className={`rounded-2xl border border-emerald-500/25 bg-[#0f1623] p-4 text-slate-200 ${className}`}
        aria-label="Thống kê mục hay quên"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Chưa phát hiện mục hay quên hoặc sai thứ tự
            </h3>
            <p className="text-xs text-slate-400">
              Tất cả các mục trong những phiên đã lưu đều đạt đúng thứ tự bảng kiểm.
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`rounded-2xl border border-slate-800/90 bg-[#0f1623] p-4 text-slate-100 ${className}`}
      aria-label="Top mục hay quên và sai thứ tự"
    >
      {/* Card Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          aria-expanded={expanded}
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#7DD1FF]/25 bg-[#7DD1FF]/10 text-[#7DD1FF]">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-100">
              <span>Top mục hay quên / sai thứ tự</span>
              <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                {computedWeakSpots.length} mục
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              {expanded
                ? 'Tổng hợp qua các phiên đã lưu, sắp xếp theo tần suất gặp lỗi giảm dần.'
                : 'Đã thu gọn cho đỡ dài — bấm "Xem chi tiết" để mở hoặc xem từng phiên trong Lịch sử bên dưới.'}
            </p>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Thu gọn
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Xem chi tiết
              </>
            )}
          </button>

          {onClearHistory ? (
            <button
              type="button"
              onClick={() => {
                if (!confirmClear) {
                  setConfirmClear(true);
                  window.setTimeout(() => setConfirmClear(false), 3500);
                  return;
                }
                setConfirmClear(false);
                onClearHistory();
              }}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                confirmClear
                  ? 'border-rose-400/70 bg-rose-500/20 text-rose-100'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-400 hover:border-rose-400/50 hover:text-rose-200'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {confirmClear ? 'Bấm lần nữa để xóa' : 'Xóa thống kê'}
            </button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <>
          {/* Compact Filter Bar */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <Filter className="mr-0.5 hidden h-3.5 w-3.5 text-slate-500 sm:block" />
            {(
              [
                { id: 'all', label: 'Tất cả' },
                { id: 'missed', label: 'Bỏ sót' },
                { id: 'sequence', label: 'Sai thứ tự / Bù' },
                { id: 'patient_asks', label: 'BN → BS' },
              ] as const
            ).map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                      : 'border-slate-800 bg-[#0b0f17] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Weak Spots List */}
          {visibleItems.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-800/80 bg-[#0b0f17] py-5 text-center text-xs text-slate-400">
              Không có mục lỗi nào thuộc nhóm bộ lọc này.
            </p>
          ) : (
            <ul className="mt-3.5 space-y-2.5">
              {visibleItems.map((item) => {
                const dominant = DOMINANT_LABELS[item.dominantOutcome];
                const ratePercent = Math.round(item.issueRate * 100);

                return (
                  <li
                    key={`${item.caseId}::${item.factId}`}
                    className="rounded-xl border border-slate-800/90 bg-[#0b0f17]/85 p-3 transition-colors hover:border-slate-700/90"
                  >
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex h-5 items-center rounded-md bg-slate-800 px-1.5 text-[11px] font-semibold text-slate-200">
                            #{item.order}
                          </span>
                          <span className="text-[11px] font-medium text-[#7DD1FF]">
                            {item.stage}
                          </span>
                          {item.direction === 'patient_asks' && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 text-[10px] font-medium text-purple-300">
                              <MessageCircleQuestion className="h-3 w-3" />
                              BN → BS
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${dominant.badgeClass}`}
                          >
                            {dominant.label}
                          </span>
                        </div>

                        <p className="mt-1.5 text-xs font-medium text-slate-100">{item.label}</p>

                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
                          <span className="truncate">
                            Ca: <strong className="font-medium text-slate-300">{item.caseTitle}</strong>
                            {item.station !== undefined ? ` (Trạm ${item.station})` : ''}
                          </span>
                          <span>•</span>
                          <span>
                            Lỗi{' '}
                            <strong className="text-amber-300">
                              {item.issueCount}/{item.appearances}
                            </strong>{' '}
                            phiên ({ratePercent}%)
                          </span>
                        </div>

                        {/* Mini breakdown tags */}
                        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                          {item.breakdown.skipped > 0 && (
                            <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-amber-300">
                              Bỏ sót: {item.breakdown.skipped}
                            </span>
                          )}
                          {item.breakdown.pending > 0 && (
                            <span className="rounded bg-slate-700/60 px-1.5 py-0.5 text-slate-300">
                              Chưa chạm: {item.breakdown.pending}
                            </span>
                          )}
                          {item.breakdown.out_of_order > 0 && (
                            <span className="rounded bg-orange-500/10 px-1.5 py-0.5 text-orange-300">
                              Sai thứ tự: {item.breakdown.out_of_order}
                            </span>
                          )}
                          {item.breakdown.late_recovered > 0 && (
                            <span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-sky-300">
                              Hỏi bù: {item.breakdown.late_recovered}
                            </span>
                          )}
                        </div>

                        {/* Error rate bar */}
                        <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-400"
                            style={{ width: `${Math.min(100, Math.max(4, ratePercent))}%` }}
                          />
                        </div>
                      </div>

                      {onSelectCase && (
                        <button
                          type="button"
                          onClick={() => onSelectCase(item.caseId)}
                          className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-lg border border-[#7DD1FF]/35 bg-[#7DD1FF]/10 px-3 py-1.5 text-xs font-medium text-[#7DD1FF] transition-colors hover:bg-[#7DD1FF]/20"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Luyện lại ca này
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : null}
    </section>
  );
}

export default WeakSpotsSummaryCard;

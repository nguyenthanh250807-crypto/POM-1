import { useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  Info,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  ItemOutcome,
  LateOrderPolicy,
  OsceCase,
  PatientFact,
  RubricConfig,
} from '../types/osce';
import { DEFAULT_MATCH_THRESHOLD } from '../utils/answerIdeaMatcher';
import { getRubricSummary, type RubricState } from '../utils/rubricScorer';

export interface StationChecklistPanelProps {
  osceCase: OsceCase;
  rubricState: RubricState;
  rubricConfig: RubricConfig;
  onRubricConfigChange: (nextConfig: RubricConfig) => void;
  className?: string;
}

const LATE_POLICY_OPTIONS: ReadonlyArray<{
  value: LateOrderPolicy;
  label: string;
  desc: string;
}> = [
  { value: 'deduct', label: 'Trừ điểm', desc: 'Mặc định' },
  { value: 'ignore', label: 'Bỏ qua', desc: '0 điểm' },
  { value: 'full', label: 'Đủ điểm', desc: 'Không trừ' },
];

const OUTCOME_DISPLAY: Record<
  ItemOutcome,
  { label: string; badgeClass: string }
> = {
  pending: {
    label: 'Chưa hỏi',
    badgeClass: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
  },
  on_time: {
    label: 'Đúng thứ tự',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  },
  skipped: {
    label: 'Bỏ sót / nhảy qua',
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

export function StationChecklistPanel({
  osceCase,
  rubricState,
  rubricConfig,
  onRubricConfigChange,
  className = '',
}: StationChecklistPanelProps) {
  const summary = useMemo(() => getRubricSummary(rubricState), [rubricState]);

  const factsById = useMemo(() => {
    const map = new Map<string, PatientFact>();
    for (const fact of osceCase.facts) {
      map.set(fact.id, fact);
    }
    return map;
  }, [osceCase.facts]);

  const totalItems = rubricState.orderedFactIds.length;
  const askedCount =
    summary.onTimeIds.length +
    summary.lateRecoveredIds.length +
    summary.outOfOrderIds.length;
  const progressPercent =
    totalItems > 0 ? Math.min(100, Math.round((askedCount / totalItems) * 100)) : 0;

  const updateConfig = (patch: Partial<RubricConfig>) => {
    onRubricConfigChange({
      ...rubricConfig,
      ...patch,
    });
  };

  return (
    <div
      className={`flex h-full min-h-0 flex-col overflow-y-auto bg-[#0f1623] text-slate-100 ${className}`}
    >
      {/* Tổng quan tiến độ (an toàn hiển thị cả khi Gợi ý TẮT) */}
      <div className="shrink-0 space-y-2.5 border-b border-slate-800/90 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-300">
            <SlidersHorizontal
              className="h-3.5 w-3.5 text-[#7DD1FF]"
              aria-hidden="true"
            />
            Bảng kiểm & Cấu hình chấm
          </div>
          <button
            type="button"
            onClick={() => updateConfig({ hintsEnabled: !rubricConfig.hintsEnabled })}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
              rubricConfig.hintsEnabled
                ? 'border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-500'
            }`}
            aria-pressed={rubricConfig.hintsEnabled}
          >
            {rubricConfig.hintsEnabled ? (
              <>
                <Eye className="h-3 w-3" aria-hidden="true" />
                Gợi ý: BẬT
              </>
            ) : (
              <>
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                Gợi ý: TẮT
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-2.5 py-2">
            <div className="text-[10px] text-slate-400">Tiến độ</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-100">
              {askedCount}/{totalItems}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-2.5 py-2">
            <div className="text-[10px] text-slate-400">Điểm</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#7DD1FF]">
              {summary.totalScore}/{summary.maxScore}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-2.5 py-2">
            <div className="text-[10px] text-slate-400">Đúng thứ tự</div>
            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-300">
              {summary.sequenceAccuracy !== null ? `${summary.sequenceAccuracy}%` : '—'}
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>Hoàn thành câu hỏi</span>
            <span className="font-mono tabular-nums">{progressPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-[#7DD1FF] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Khu vực cấu hình chấm */}
      <div className="shrink-0 space-y-3 border-b border-slate-800/90 p-3 text-xs">
        <div>
          <div className="mb-1.5 font-medium text-slate-200">
            Chính sách hỏi muộn (<code>latePolicy</code>)
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {LATE_POLICY_OPTIONS.map((option) => {
              const active = rubricConfig.latePolicy === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => updateConfig({ latePolicy: option.value })}
                  className={`rounded-lg border px-2 py-1.5 text-center transition ${
                    active
                      ? 'border-[#7DD1FF]/60 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                      : 'border-slate-800 bg-[#0b0f17] text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="font-semibold">{option.label}</div>
                  <div className="text-[10px] opacity-80">{option.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className={rubricConfig.latePolicy !== 'deduct' ? 'opacity-50' : ''}>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="late-penalty-ratio-slider"
              className="font-medium text-slate-200"
            >
              Tỉ lệ trừ mặc định khi hỏi muộn
            </label>
            <span className="font-mono text-[#7DD1FF] tabular-nums">
              {Math.round(rubricConfig.defaultLatePenaltyRatio * 100)}%
            </span>
          </div>
          <input
            id="late-penalty-ratio-slider"
            type="range"
            min={0}
            max={1}
            step={0.05}
            disabled={rubricConfig.latePolicy !== 'deduct'}
            value={rubricConfig.defaultLatePenaltyRatio}
            onChange={(event) =>
              updateConfig({
                defaultLatePenaltyRatio: Number(event.target.value),
              })
            }
            className="h-2 w-full cursor-pointer accent-[#7DD1FF] disabled:cursor-not-allowed"
          />
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0b0f17] px-2.5 py-2">
          <span className="font-medium text-slate-200">
            Cho phép nhiều ý / 1 tin nhắn
          </span>
          <input
            type="checkbox"
            checked={rubricConfig.allowMultiIntentPerMessage}
            onChange={(event) =>
              updateConfig({ allowMultiIntentPerMessage: event.target.checked })
            }
            className="h-4 w-4 accent-[#7DD1FF]"
          />
        </label>

        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <label
              htmlFor="match-threshold-slider"
              className="font-medium text-slate-200"
            >
              Ngưỡng khớp từ khóa (<code>matchThreshold</code>)
            </label>
            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[#7DD1FF] tabular-nums">
                {rubricConfig.matchThreshold.toFixed(2)}
              </span>
              {Math.abs(rubricConfig.matchThreshold - DEFAULT_MATCH_THRESHOLD) >
              0.001 ? (
                <button
                  type="button"
                  onClick={() =>
                    updateConfig({ matchThreshold: DEFAULT_MATCH_THRESHOLD })
                  }
                  title="Đặt lại mặc định 0.60"
                  className="rounded border border-slate-700 p-0.5 text-slate-400 hover:border-slate-500 hover:text-slate-200"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
          <input
            id="match-threshold-slider"
            type="range"
            min={0.3}
            max={0.95}
            step={0.05}
            value={rubricConfig.matchThreshold}
            onChange={(event) =>
              updateConfig({ matchThreshold: Number(event.target.value) })
            }
            className="h-2 w-full cursor-pointer accent-[#7DD1FF]"
          />
        </div>
      </div>

      {/* Khu vực bảng kiểm — KHÓA ẨN khi hintsEnabled === false */}
      <div className="min-h-0 flex-1 p-3">
        {!rubricConfig.hintsEnabled ? (
          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3.5 text-xs leading-relaxed text-slate-300">
            <div className="flex items-center gap-2 font-semibold text-slate-100">
              <EyeOff className="h-4 w-4 text-[#7DD1FF]" aria-hidden="true" />
              Đang ẩn chi tiết bảng kiểm
            </div>
            <p className="mt-1.5 text-slate-400">
              Khi công tắc gợi ý ở trạng thái <strong>TẮT</strong>, hệ thống không
              hiển thị trước <code>promptHint</code>, tên giai đoạn hay danh sách
              các bước chưa hỏi để mô phỏng đúng điều kiện phòng thi thật.
            </p>
            {summary.duplicateCount > 0 ? (
              <p className="mt-2 text-slate-300">
                Lượt hỏi lặp đã ghi nhận:{' '}
                <strong className="font-mono text-slate-100 tabular-nums">
                  {summary.duplicateCount}
                </strong>
              </p>
            ) : null}
          </div>
        ) : totalItems === 0 ? (
          <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-xs text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD1FF]" aria-hidden="true" />
            <span>
              [Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực] — Ca
              bệnh hiện chưa có mục bảng kiểm nào.
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span className="font-medium uppercase tracking-wide">
                Danh sách bước ({totalItems})
              </span>
              <span className="tabular-nums">
                Đúng hạn: {summary.onTimeIds.length} · Bỏ sót:{' '}
                {summary.skippedIds.length}
              </span>
            </div>

            {rubricState.orderedFactIds.map((factId) => {
              const item = rubricState.items[factId];
              if (!item) {
                return null;
              }
              const fact = factsById.get(factId);
              const statusMeta = OUTCOME_DISPLAY[item.outcome];

              return (
                <article
                  key={factId}
                  className="rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-slate-800 px-1 font-mono text-[10px] font-semibold text-slate-200 tabular-nums">
                        {item.order}
                      </span>
                      <span className="font-semibold text-slate-100">
                        {item.stage}
                      </span>
                      {item.direction === 'patient_asks' ? (
                        <span className="rounded border border-violet-400/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-medium text-violet-200">
                          BN hỏi lại
                        </span>
                      ) : null}
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                          item.required
                            ? 'border-[#7DD1FF]/35 bg-[#7DD1FF]/10 text-[#7DD1FF]'
                            : 'border-slate-700 bg-slate-800/70 text-slate-400'
                        }`}
                      >
                        {item.required ? 'Bắt buộc' : 'Tùy chọn'}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusMeta.badgeClass}`}
                    >
                      {item.outcome === 'on_time' ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : item.outcome === 'pending' ? (
                        <HelpCircle className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="h-3 w-3" aria-hidden="true" />
                      )}
                      {statusMeta.label}
                    </span>
                  </div>

                  {item.direction === 'patient_asks' && fact?.patientPrompt ? (
                    <p className="mt-1.5 rounded-lg border border-violet-400/30 bg-violet-500/10 px-2 py-1.5 text-[11px] leading-snug text-violet-100">
                      <span className="font-semibold text-violet-200">BN hỏi: </span>
                      {fact.patientPrompt}
                    </p>
                  ) : null}

                  {fact?.promptHint ? (
                    <p className="mt-1.5 rounded-lg border border-slate-800/90 bg-[#0f1623] px-2 py-1.5 text-[11px] leading-snug text-slate-200">
                      {fact.promptHint}
                    </p>
                  ) : null}

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400">
                    <span className="font-mono text-[10px] text-slate-500">
                      {item.factId}
                    </span>
                    <span className="font-mono tabular-nums text-slate-200">
                      {item.awardedPoints}/{item.maxPoints} điểm
                      {item.askCount > 1 ? ` · hỏi ${item.askCount} lần` : ''}
                    </span>
                  </div>

                  {fact?.dependsOn && fact.dependsOn.length > 0 ? (
                    <p className="mt-1 text-[10px] text-slate-400">
                      Tiên quyết:{' '}
                      <code className="text-slate-300">
                        {fact.dependsOn.join(', ')}
                      </code>
                    </p>
                  ) : null}

                  {item.reason ? (
                    <p className="mt-1 text-[11px] text-slate-300">
                      {item.reason}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

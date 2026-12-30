import { useMemo, useState } from 'react';
import { FlaskConical, Play, RotateCcw, X } from 'lucide-react';
import type { OsceCase, RubricConfig } from '../types/osce';
import { createInitialCaseState, processDoctorMessage } from '../utils/caseEngine';
import * as varA from '../experiments/variantA';
import * as varB from '../experiments/variantB';
import * as varC from '../experiments/variantC';

const DEMO_FALLBACK_CASE: OsceCase = {
  caseId: 'DEMO_SCHEMA_ONLY_LAB',
  station: 1,
  title: 'DEMO_SCHEMA_ONLY — Mẫu thử so sánh A/B/C/Prod',
  durationSec: 360,
  patientProfile: {
    displayName: 'DEMO_BN',
    openingLine: 'Xin chào bác sĩ.',
  },
  facts: [
    {
      id: 'f1',
      stage: 'Mục 1 · Chào hỏi & mã phiếu',
      order: 1,
      direction: 'doctor_asks',
      required: true,
      points: 2,
      latePenalty: 1,
      questionPatterns: ['chào hỏi xác nhận mã phiếu', 'xác nhận mã phiếu', 'mã phiếu'],
      patientReply: 'Mã phiếu của tôi là DEMO-01.',
    },
    {
      id: 'f2',
      stage: 'Mục 2 · Thời gian bắt đầu',
      order: 2,
      direction: 'doctor_asks',
      required: true,
      points: 2,
      latePenalty: 1,
      questionPatterns: ['thời gian bắt đầu', 'bắt đầu khi nào', 'bắt đầu lúc nào'],
      patientReply: 'Bắt đầu từ hôm qua.',
    },
    {
      id: 'p3',
      stage: 'Mục 3 · BN hỏi lại về quy trình',
      order: 3,
      direction: 'patient_asks',
      patientPrompt: 'Bác sĩ ơi, nộp phiếu lúc nào ạ?',
      triggerAfterFactIds: ['f1'],
      required: true,
      points: 2,
      latePenalty: 1,
      questionPatterns: ['nộp phiếu sau khi hết giờ', 'nộp sau khi xong'],
      patientReply: 'Vâng tôi rõ rồi.',
    },
    {
      id: 'f4',
      stage: 'Mục 4 · Mức độ ảnh hưởng',
      order: 4,
      direction: 'doctor_asks',
      required: true,
      points: 2,
      latePenalty: 1,
      dependsOn: ['f2'],
      questionPatterns: ['mức độ ảnh hưởng', 'ảnh hưởng nhiều không'],
      patientReply: 'Ảnh hưởng vừa phải.',
    },
  ],
};

interface CompareRow {
  label: string;
  matchedIds: string[];
  outOfScript: boolean;
  score: string;
  triggeredPq: string | null;
  detail: string;
}

export interface LabCompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCase: OsceCase | null;
  rubricConfig: RubricConfig;
}

export function LabCompareModal({
  isOpen,
  onClose,
  activeCase,
  rubricConfig,
}: LabCompareModalProps) {
  const targetCase = activeCase && activeCase.facts.length > 0 ? activeCase : DEMO_FALLBACK_CASE;
  const usingDemo = targetCase.caseId === DEMO_FALLBACK_CASE.caseId;

  const [query, setQuery] = useState('Cho hỏi mã phiếu và thời gian bắt đầu');
  const [runCount, setRunCount] = useState(1);

  const results = useMemo<CompareRow[]>(() => {
    void runCount;
    const msg = query.trim();
    if (!msg) return [];

    // Prod (Đợt 1+2)
    const prodState = createInitialCaseState(targetCase, rubricConfig);
    const prodRes = processDoctorMessage(prodState, msg, 15);
    const prodRow: CompareRow = {
      label: 'Prod (Đợt 1+2 · Khuyên dùng)',
      matchedIds: prodRes.matches.map((m) => m.factId),
      outOfScript: prodRes.outOfScript,
      score: `${prodRes.nextState.rubricState.totalScore}/${prodRes.nextState.rubricState.maxScore}`,
      triggeredPq: prodRes.patientQuestionTurn?.patientQuestionFactId ?? null,
      detail: prodRes.outcomes
        .map((o) => `${o.factId}:${o.outcome}(${o.awardedPoints}đ)`)
        .join(' · ') || 'Không khớp mục nào',
    };

    const runVar = (
      label: string,
      mod: { createVariantState: typeof varA.createVariantState; evaluateDoctorTurn: typeof varA.evaluateDoctorTurn },
    ): CompareRow => {
      const s = mod.createVariantState(targetCase, rubricConfig);
      const r = mod.evaluateDoctorTurn(s, msg);
      return {
        label,
        matchedIds: r.report.matched.map((m) => m.factId),
        outOfScript: r.report.outOfScript,
        score: `${r.report.totalScore}/${r.report.maxScore}`,
        triggeredPq: r.report.triggeredPatientQuestionId,
        detail:
          r.report.matched
            .map((m) => `${m.factId} (${m.confidence}, ${m.score.toFixed(2)}): ${m.explanation}`)
            .join(' | ') || 'Không khớp mục nào',
      };
    };

    return [
      prodRow,
      runVar('Bản A · Precision-First', varA),
      runVar('Bản B · Vietnamese Recall-First', varB),
      runVar('Bản C · Context-Aware', varC),
    ];
  }, [query, targetCase, rubricConfig, runCount]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="So sánh trực tiếp Prod vs A vs B vs C"
    >
      <div className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-[#0b0f17] text-slate-100 shadow-2xl sm:rounded-2xl">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-4 py-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-100">
              <FlaskConical className="h-4 w-4 text-[#7DD1FF]" />
              Thử nghiệm so sánh: Prod vs Bản A / B / C
            </h2>
            <p className="mt-0.5 truncate text-[11px] text-slate-400">
              Đang test trên: <strong className="text-slate-200">{targetCase.title}</strong>
              {usingDemo ? ' (chưa có ca thật nên dùng mẫu kỹ thuật DEMO_SCHEMA_ONLY)' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ so sánh"
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-300">
              Nhập 1 câu hỏi bất kỳ của Bác sĩ để so sánh 4 engine:
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') setRunCount((c) => c + 1);
                }}
                placeholder="VD: Cho hỏi mã phiếu và thời gian bắt đầu..."
                className="flex-1 rounded-xl border border-slate-700 bg-[#0f1623] px-3 py-2 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none sm:text-xs"
              />
              <button
                type="button"
                onClick={() => setRunCount((c) => c + 1)}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#7DD1FF] px-4 text-xs font-bold text-slate-950 hover:bg-sky-300"
              >
                <Play className="h-3.5 w-3.5" />
                Chạy so sánh
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {[
                'Chào hỏi xác nhận mã phiếu',
                'xac nhan ma phieu va bđ khi nao',
                'thoi gian bat dsu',
                'Mức độ ảnh hưởng',
                'Hôm nay trời có mưa không?',
              ].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => setQuery(sample)}
                  className="rounded-full border border-slate-700 bg-[#0f1623] px-2.5 py-0.5 text-slate-300 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
                >
                  {sample}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setQuery('')}
                className="inline-flex items-center gap-1 rounded-full border border-slate-800 px-2 py-0.5 text-slate-400 hover:text-slate-200"
              >
                <RotateCcw className="h-3 w-3" />
                Xóa
              </button>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {results.map((row, idx) => (
              <article
                key={row.label}
                className={`rounded-2xl border p-3.5 text-xs ${
                  idx === 0
                    ? 'border-[#7DD1FF]/50 bg-[#7DD1FF]/10'
                    : 'border-slate-800 bg-[#0f1623]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-slate-100">{row.label}</h3>
                  <span className="shrink-0 rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-[#7DD1FF]">
                    {row.score}đ
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {row.outOfScript ? (
                    <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                      Ngoài kịch bản
                    </span>
                  ) : (
                    row.matchedIds.map((id) => (
                      <span
                        key={id}
                        className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-200"
                      >
                        {id}
                      </span>
                    ))
                  )}
                  {row.triggeredPq ? (
                    <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                      Kích hoạt BN hỏi lại: {row.triggeredPq}
                    </span>
                  ) : null}
                </div>

                <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
                  {row.detail}
                </p>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

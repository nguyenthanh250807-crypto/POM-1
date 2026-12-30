import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type { OsceCase, OsceSessionRecord } from '../types/osce';
import { formatClockSec, type FinalizedSession } from '../utils/caseEngine';
import {
  learnPatternIntoCase,
  reassignOutOfScriptTurn,
} from '../utils/patternLearning';

export interface ManualReassignApplyResult {
  turnId: string;
  targetFactId: string;
  learnPattern: boolean;
  reassignedSession: FinalizedSession;
  updatedCase: OsceCase;
}

export interface ManualReassignPanelProps {
  record: OsceSessionRecord;
  osceCase: OsceCase;
  onApplyReassign: (result: ManualReassignApplyResult) => void;
  className?: string;
}

export function ManualReassignPanel({
  record,
  osceCase,
  onApplyReassign,
  className = '',
}: ManualReassignPanelProps) {
  const [selectedFactByTurn, setSelectedFactByTurn] = useState<
    Record<string, string>
  >({});
  const [learnPatternByTurn, setLearnPatternByTurn] = useState<
    Record<string, boolean>
  >({});
  const [feedbackMessage, setFeedbackMessage] = useState<string>('');

  const outOfScriptTurns = useMemo(
    () =>
      record.turns.filter(
        (turn) => turn.role === 'doctor' && turn.outOfScript === true,
      ),
    [record.turns],
  );

  const sortedFacts = useMemo(
    () =>
      [...osceCase.facts].sort((a, b) => {
        if (a.order !== b.order) {
          return a.order - b.order;
        }
        return a.id.localeCompare(b.id);
      }),
    [osceCase.facts],
  );

  useEffect(() => {
    setSelectedFactByTurn({});
    setLearnPatternByTurn({});
    setFeedbackMessage('');
  }, [record.sessionId, osceCase.caseId]);

  const handleSelectFact = (turnId: string, factId: string) => {
    setSelectedFactByTurn((prev) => ({ ...prev, [turnId]: factId }));
  };

  const handleToggleLearnPattern = (turnId: string, checked: boolean) => {
    setLearnPatternByTurn((prev) => ({ ...prev, [turnId]: checked }));
  };

  const handleApply = (turnId: string, turnText: string) => {
    const targetFactId = selectedFactByTurn[turnId];
    if (!targetFactId) {
      return;
    }

    const shouldLearn = learnPatternByTurn[turnId] ?? true;
    const updatedCase = shouldLearn
      ? learnPatternIntoCase(osceCase, targetFactId, turnText)
      : osceCase;

    const reassignedSession = reassignOutOfScriptTurn(
      record,
      updatedCase,
      turnId,
      targetFactId,
    );

    const targetFact = sortedFacts.find((fact) => fact.id === targetFactId);
    const label = targetFact
      ? `Bước ${targetFact.order} · ${targetFact.stage}`
      : targetFactId;

    setFeedbackMessage(
      shouldLearn
        ? `Đã gắn lại vào ${label}, cập nhật mẫu nhận diện và chấm lại điểm (${reassignedSession.record.totalScore}/${reassignedSession.record.maxScore}).`
        : `Đã gắn lại vào ${label} và chấm lại điểm (${reassignedSession.record.totalScore}/${reassignedSession.record.maxScore}).`,
    );

    onApplyReassign({
      turnId,
      targetFactId,
      learnPattern: shouldLearn,
      reassignedSession,
      updatedCase,
    });
  };

  return (
    <section
      className={`rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5 text-slate-100 sm:p-4 ${className}`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles
            className="h-4 w-4 shrink-0 text-[#7DD1FF]"
            aria-hidden="true"
          />
          <h3 className="text-sm font-semibold text-[#7DD1FF]">
            Gắn lại ý thủ công & tự học mẫu câu
          </h3>
        </div>
        <span className="rounded-full border border-slate-700 bg-[#0b0f17] px-2.5 py-0.5 font-mono text-[11px] text-slate-300 tabular-nums">
          {outOfScriptTurns.length} câu ngoài kịch bản
        </span>
      </div>

      {feedbackMessage ? (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{feedbackMessage}</span>
        </div>
      ) : null}

      {outOfScriptTurns.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-3 text-xs text-slate-300">
          <CheckCircle2
            className="h-4 w-4 shrink-0 text-emerald-300"
            aria-hidden="true"
          />
          <span>
            Không có câu hỏi ngoài kịch bản nào cần gắn lại trong phiên này.
          </span>
        </div>
      ) : sortedFacts.length === 0 ? (
        <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-3 text-xs text-slate-300">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD1FF]"
            aria-hidden="true"
          />
          <span>
            [Chưa có dữ kiện trong bảng kiểm ca bệnh] — Ca bệnh chưa có mục{' '}
            <code>facts</code> để gắn lại thủ công.
          </span>
        </div>
      ) : (
        <div className="space-y-3">
          {outOfScriptTurns.map((turn) => {
            const selectedFactId = selectedFactByTurn[turn.id] ?? '';
            const learnPattern = learnPatternByTurn[turn.id] ?? true;
            const selectId = `reassign-select-${turn.id}`;
            const checkboxId = `reassign-learn-${turn.id}`;

            return (
              <article
                key={turn.id}
                className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 font-medium text-amber-200">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Ngoài kịch bản
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    [{formatClockSec(turn.elapsedSec)}]
                  </span>
                </div>

                <p className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-slate-800/80 bg-[#0f1623] px-3 py-2 text-sm leading-relaxed text-slate-100">
                  {turn.text}
                </p>

                <div className="mt-3 flex flex-col gap-2.5 sm:flex-row sm:items-end">
                  <label htmlFor={selectId} className="min-w-0 flex-1 block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-300">
                      Chọn mục bảng kiểm tương ứng
                    </span>
                    <select
                      id={selectId}
                      value={selectedFactId}
                      onChange={(event) =>
                        handleSelectFact(turn.id, event.target.value)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-3 py-2 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none focus:ring-1 focus:ring-[#7DD1FF]/50"
                    >
                      <option value="">-- Chọn Bước · Giai đoạn · Mã ý --</option>
                      {sortedFacts.map((fact) => (
                        <option key={fact.id} value={fact.id}>
                          Bước {fact.order} · {fact.stage} · {fact.id}
                        </option>
                      ))}
                    </select>
                  </label>

                  <button
                    type="button"
                    disabled={selectedFactId.length === 0}
                    onClick={() => handleApply(turn.id, turn.text)}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#7DD1FF] px-3.5 py-2 text-xs font-semibold text-[#0b0f17] transition hover:bg-[#99dcff] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Áp dụng & chấm lại
                  </button>
                </div>

                <label
                  htmlFor={checkboxId}
                  className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-300"
                >
                  <input
                    id={checkboxId}
                    type="checkbox"
                    checked={learnPattern}
                    onChange={(event) =>
                      handleToggleLearnPattern(turn.id, event.target.checked)
                    }
                    className="h-4 w-4 shrink-0 accent-[#7DD1FF]"
                  />
                  <span>
                    Thêm câu này vào mẫu nhận diện (<code>questionPatterns</code>)
                    của ca bệnh
                  </span>
                </label>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

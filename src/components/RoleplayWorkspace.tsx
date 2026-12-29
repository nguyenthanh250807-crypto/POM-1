import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  FileText,
  Flag,
  Info,
  Pause,
  Play,
  RotateCcw,
  Send,
  Stethoscope,
  User,
} from 'lucide-react';
import type {
  ItemOutcome,
  OsceCase,
  PatientFact,
  RubricConfig,
  SessionTurn,
} from '../types/osce';
import {
  OUT_OF_SCRIPT_REPLY,
  finalizeSession,
  formatClockSec,
  processDoctorMessage,
  type CaseEngineState,
  type FinalizedSession,
} from '../utils/caseEngine';
import { buildRoleplayPrompt } from '../utils/casePromptBuilder';

export interface RoleplayWorkspaceProps {
  osceCase: OsceCase;
  rubricConfig: RubricConfig;
  engineState: CaseEngineState;
  onEngineStateChange: (nextState: CaseEngineState) => void;
  onSessionFinalized: (
    finalized: FinalizedSession,
    endedByTimeout: boolean,
  ) => void;
  onResetSession?: () => void;
  isFreeContinueMode?: boolean;
  onOpenReview?: () => void;
  className?: string;
}

const OUTCOME_BADGE_META: Record<
  ItemOutcome,
  { shortLabel: string; className: string }
> = {
  pending: {
    shortLabel: 'Chưa hỏi',
    className: 'border-slate-600/60 bg-slate-800/70 text-slate-300',
  },
  on_time: {
    shortLabel: 'Đúng thứ tự',
    className: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
  },
  skipped: {
    shortLabel: 'Bỏ qua bước',
    className: 'border-amber-400/40 bg-amber-500/15 text-amber-200',
  },
  late_recovered: {
    shortLabel: 'Hỏi bù muộn',
    className: 'border-sky-400/40 bg-sky-500/15 text-sky-200',
  },
  out_of_order: {
    shortLabel: 'Sai thứ tự',
    className: 'border-orange-400/40 bg-orange-500/15 text-orange-200',
  },
  duplicate: {
    shortLabel: 'Hỏi lặp',
    className: 'border-slate-500/50 bg-slate-700/40 text-slate-300',
  },
};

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
    // Dự phòng bằng textarea ẩn khi clipboard API bị chặn trên trình duyệt di động.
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

export function RoleplayWorkspace({
  osceCase,
  rubricConfig,
  engineState,
  onEngineStateChange,
  onSessionFinalized,
  onResetSession,
  isFreeContinueMode = false,
  onOpenReview,
  className = '',
}: RoleplayWorkspaceProps) {
  const safeDuration = Math.max(0, Math.floor(osceCase.durationSec));
  const [timeRemainingSec, setTimeRemainingSec] = useState<number>(safeDuration);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>(
    'idle',
  );

  const hasAutoFinalizedRef = useRef<boolean>(false);
  const hasStartedRef = useRef<boolean>(false);
  const manuallyPausedRef = useRef<boolean>(false);
  const prevSessionIdRef = useRef<string>(engineState.sessionId);
  const copyTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const latestStateRef = useRef<CaseEngineState>({
    ...engineState,
    rubricConfig,
  });
  latestStateRef.current = {
    ...engineState,
    rubricConfig,
  };

  const onSessionFinalizedRef = useRef(onSessionFinalized);
  onSessionFinalizedRef.current = onSessionFinalized;

  const factsById = useMemo(() => {
    const map = new Map<string, PatientFact>();
    for (const fact of osceCase.facts) {
      map.set(fact.id, fact);
    }
    return map;
  }, [osceCase.facts]);

  // Đặt lại đồng hồ khi phiên làm việc thay đổi (đổi ca hoặc bấm Đặt lại).
  useEffect(() => {
    if (prevSessionIdRef.current !== engineState.sessionId) {
      prevSessionIdRef.current = engineState.sessionId;
      setTimeRemainingSec(safeDuration);
      setIsRunning(false);
      setDraft('');
      hasAutoFinalizedRef.current = false;
      hasStartedRef.current = false;
      manuallyPausedRef.current = false;
    }
  }, [engineState.sessionId, safeDuration]);

  // Dọn timer copy prompt khi unmount.
  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Vòng lặp đếm ngược 1 giây.
  useEffect(() => {
    if (!isRunning) {
      return;
    }
    const intervalId = window.setInterval(() => {
      setTimeRemainingSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isRunning]);

  // Hết giờ 00:00 -> tự động finalizeSession và mở báo cáo đúng 1 lần.
  useEffect(() => {
    if (timeRemainingSec > 0 || safeDuration === 0) {
      return;
    }
    setIsRunning(false);
    if (!hasAutoFinalizedRef.current) {
      hasAutoFinalizedRef.current = true;
      const finalized = finalizeSession(latestStateRef.current, 0);
      onSessionFinalizedRef.current(finalized, true);
    }
  }, [timeRemainingSec, safeDuration]);

  // Tự cuộn tới tin nhắn mới nhất.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [engineState.turns.length]);

  const isExpired = timeRemainingSec === 0 && safeDuration > 0;
  const isDanger = timeRemainingSec <= 30;
  const isWarning = timeRemainingSec > 30 && timeRemainingSec <= 60;

  const timerToneClass = isDanger
    ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
    : isWarning
      ? 'border-amber-400/45 bg-amber-500/15 text-amber-200'
      : 'border-[#7DD1FF]/35 bg-[#7DD1FF]/10 text-[#7DD1FF]';

  const handleToggleTimer = () => {
    if (isExpired) {
      return;
    }
    if (isRunning) {
      manuallyPausedRef.current = true;
      setIsRunning(false);
    } else {
      hasStartedRef.current = true;
      manuallyPausedRef.current = false;
      setIsRunning(true);
    }
  };

  const handleReset = () => {
    setTimeRemainingSec(safeDuration);
    setIsRunning(false);
    setDraft('');
    hasAutoFinalizedRef.current = false;
    hasStartedRef.current = false;
    manuallyPausedRef.current = false;
    if (onResetSession) {
      onResetSession();
    }
  };

  const handleFinishEarly = () => {
    setIsRunning(false);
    hasAutoFinalizedRef.current = true;
    const finalized = finalizeSession(
      latestStateRef.current,
      timeRemainingSec,
    );
    onSessionFinalized(finalized, false);
  };

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      return;
    }
    const elapsedSec = Math.max(0, safeDuration - timeRemainingSec);
    const syncedState: CaseEngineState = {
      ...engineState,
      rubricConfig,
    };
    const result = processDoctorMessage(syncedState, trimmed, elapsedSec);
    onEngineStateChange(result.nextState);
    setDraft('');

    if (
      !isRunning &&
      !manuallyPausedRef.current &&
      !hasStartedRef.current &&
      timeRemainingSec > 0
    ) {
      hasStartedRef.current = true;
      setIsRunning(true);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      handleSend();
    }
  };

  const handleCopyRoleplayPrompt = async () => {
    const prompt = buildRoleplayPrompt(osceCase);
    const ok = await copyTextToClipboard(prompt);
    setCopyStatus(ok ? 'copied' : 'error');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopyStatus('idle');
    }, 2200);
  };

  const renderTurnBadges = (turn: SessionTurn) => {
    if (turn.role !== 'doctor') {
      return null;
    }
    if (turn.outOfScript) {
      return (
        <div className="mt-2 flex flex-wrap gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            Ngoài kịch bản
          </span>
        </div>
      );
    }

    const outcomes = turn.outcomes ?? [];
    if (outcomes.length === 0) {
      return null;
    }

    // Khi hintsEnabled === false: chỉ hiện badge trạng thái ngắn gọn,
    // TUYỆT ĐỐI không lộ factId, stage, promptHint hay reason chứa bước chưa hỏi.
    if (!rubricConfig.hintsEnabled) {
      const counts = new Map<ItemOutcome, number>();
      for (const item of outcomes) {
        counts.set(item.outcome, (counts.get(item.outcome) ?? 0) + 1);
      }
      return (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {Array.from(counts.entries()).map(([outcome, count]) => {
            const meta = OUTCOME_BADGE_META[outcome];
            return (
              <span
                key={outcome}
                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${meta.className}`}
              >
                {meta.shortLabel}
                {count > 1 ? ` ×${count}` : ''}
              </span>
            );
          })}
        </div>
      );
    }

    // Khi hintsEnabled === true: hiện đầy đủ chi tiết mã mục, giai đoạn, điểm và lý do.
    return (
      <div className="mt-2 flex flex-col gap-1.5">
        {outcomes.map((item, idx) => {
          const meta = OUTCOME_BADGE_META[item.outcome];
          const fact = factsById.get(item.factId);
          return (
            <div
              key={`${item.factId}-${item.outcome}-${idx}`}
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug ${meta.className}`}
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
                <span>{meta.shortLabel}</span>
                <code className="rounded bg-black/25 px-1 py-0.5 text-[10px]">
                  {item.factId}
                </code>
                {fact ? (
                  <span className="opacity-85">
                    #{fact.order} · {fact.stage}
                  </span>
                ) : null}
                <span className="ml-auto tabular-nums">
                  {item.awardedPoints}/{item.maxPoints}đ
                </span>
              </div>
              {item.reason ? (
                <p className="mt-0.5 opacity-90">{item.reason}</p>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <section
      className={`flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-800/90 bg-[#0b0f17] text-slate-100 ${className}`}
    >
      {/* Thanh tiêu đề & đồng hồ đếm ngược 06:00 */}
      <header className="shrink-0 border-b border-slate-800/90 bg-[#0f1623] px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex shrink-0 items-center rounded-md border border-[#7DD1FF]/35 bg-[#7DD1FF]/10 px-2 py-0.5 text-[11px] font-semibold tracking-wide text-[#7DD1FF]">
                Trạm {osceCase.station}
              </span>
              <h2 className="truncate text-sm font-semibold text-slate-100 sm:text-[15px]">
                {osceCase.title}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              Bệnh nhân:{' '}
              <span className="text-slate-200">
                {osceCase.patientProfile.displayName}
              </span>
            </p>
          </div>

          <div
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-base font-bold tabular-nums sm:text-lg ${timerToneClass} ${
              isDanger && isRunning ? 'animate-pulse' : ''
            }`}
            aria-live="polite"
            aria-label="Thời gian còn lại"
          >
            <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formatClockSec(timeRemainingSec)}</span>
          </div>
        </div>

        {/* Hàng nút điều khiển trạm */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleToggleTimer}
            disabled={isExpired}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#7DD1FF]/40 bg-[#7DD1FF]/15 px-2.5 py-1.5 text-xs font-medium text-[#7DD1FF] transition hover:bg-[#7DD1FF]/25 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isRunning ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Tạm dừng
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {hasStartedRef.current && !isExpired ? 'Tiếp tục' : 'Bắt đầu'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReset}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Đặt lại
          </button>

          <button
            type="button"
            onClick={handleFinishEarly}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            Kết thúc sớm
          </button>

          <button
            type="button"
            onClick={() => {
              void handleCopyRoleplayPrompt();
            }}
            className="ml-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            {copyStatus === 'copied' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                Đã copy prompt
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {copyStatus === 'error'
                  ? 'Lỗi copy — thử lại'
                  : 'Copy Prompt đóng vai'}
              </>
            )}
          </button>
        </div>

        {(isExpired || isFreeContinueMode) && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-100">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
              Đã hết giờ 00:00 — bạn vẫn có thể tiếp tục gõ tự do để luyện tập.
            </span>
            {onOpenReview ? (
              <button
                type="button"
                onClick={onOpenReview}
                className="inline-flex items-center gap-1 rounded-md border border-rose-300/40 bg-rose-500/20 px-2 py-0.5 text-[11px] font-medium text-rose-100 hover:bg-rose-500/30"
              >
                <FileText className="h-3 w-3" aria-hidden="true" />
                Mở lại báo cáo
              </button>
            ) : null}
          </div>
        )}

        {osceCase.facts.length === 0 ? (
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-slate-700/90 bg-[#0b0f17] px-2.5 py-2 text-xs text-slate-300">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7DD1FF]" aria-hidden="true" />
            <span>
              [Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực] — Ca
              bệnh này chưa có dữ kiện <code>facts</code>. Mọi câu hỏi sẽ trả về:{' '}
              <code className="text-amber-200">{OUT_OF_SCRIPT_REPLY}</code>
            </span>
          </div>
        ) : null}
      </header>

      {/* Vùng hội thoại gõ tự do */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 sm:px-4">
        {engineState.turns.length === 0 ? (
          <div className="flex h-full min-h-[140px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#0f1623]/60 px-4 py-6 text-center">
            <Stethoscope className="h-6 w-6 text-[#7DD1FF]/80" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium text-slate-200">
              Bắt đầu hội thoại tự do
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-400">
              Gõ câu hỏi hoặc nội dung tư vấn của Bác sĩ ở khung bên dưới. Bệnh
              nhân chỉ trả lời nguyên văn dữ kiện có trong kịch bản ca bệnh.
            </p>
          </div>
        ) : (
          engineState.turns.map((turn) => {
            const isDoctor = turn.role === 'doctor';
            const isSystem = turn.role === 'system';

            if (isSystem) {
              return (
                <div
                  key={turn.id}
                  className="mx-auto max-w-[92%] rounded-lg border border-slate-800 bg-[#0f1623] px-3 py-1.5 text-center text-xs text-slate-300"
                >
                  <span className="mr-1.5 font-mono text-[10px] text-slate-500">
                    [{formatClockSec(turn.elapsedSec)}]
                  </span>
                  {turn.text}
                </div>
              );
            }

            return (
              <div
                key={turn.id}
                className={`flex ${isDoctor ? 'justify-end' : 'justify-start'}`}
              >
                <article
                  className={`max-w-[90%] rounded-2xl border px-3.5 py-2.5 sm:max-w-[80%] ${
                    isDoctor
                      ? 'rounded-br-sm border-[#7DD1FF]/35 bg-[#7DD1FF]/12 text-slate-100'
                      : turn.isPatientQuestion
                        ? 'rounded-bl-sm border-violet-400/50 bg-violet-500/15 text-violet-50'
                        : turn.outOfScript
                          ? 'rounded-bl-sm border-amber-400/35 bg-amber-500/10 text-amber-100'
                          : 'rounded-bl-sm border-slate-800 bg-[#0f1623] text-slate-100'
                  }`}
                >
                  <div className="mb-1 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    {isDoctor ? (
                      <Stethoscope
                        className="h-3.5 w-3.5 text-[#7DD1FF]"
                        aria-hidden="true"
                      />
                    ) : (
                      <User
                        className={`h-3.5 w-3.5 ${
                          turn.isPatientQuestion ? 'text-violet-300' : 'text-emerald-300'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span className={isDoctor ? 'text-[#7DD1FF]' : 'text-slate-200'}>
                      {isDoctor ? 'Bác sĩ' : osceCase.patientProfile.displayName}
                    </span>
                    {turn.isPatientQuestion ? (
                      <span className="rounded-full border border-violet-400/45 bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                        Bệnh nhân hỏi lại
                      </span>
                    ) : null}
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                      {formatClockSec(turn.elapsedSec)}
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                    {turn.text}
                  </p>

                  {renderTurnBadges(turn)}
                </article>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Thanh nhập tự do — luôn font-size 16px chống auto-zoom trên iOS */}
      <footer className="shrink-0 border-t border-slate-800/90 bg-[#0f1623] px-3 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-4">
        {engineState.activePatientQuestionId ? (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-violet-400/40 bg-violet-500/15 px-2.5 py-1.5 text-xs text-violet-100">
            <User className="h-3.5 w-3.5 shrink-0 text-violet-300" aria-hidden="true" />
            <span>
              <strong>Bệnh nhân vừa hỏi lại bạn</strong> — hãy gõ câu trả lời/giải thích cho bệnh nhân (nếu chuyển sang hỏi mục khác, câu hỏi của bệnh nhân sẽ bị tính là bỏ qua).
            </span>
          </div>
        ) : null}
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            rows={2}
            placeholder={
              engineState.activePatientQuestionId
                ? 'Gõ câu trả lời của Bác sĩ cho câu hỏi bệnh nhân vừa nêu… (Enter gửi)'
                : 'Nhập câu hỏi hoặc lời tư vấn của Bác sĩ… (Enter gửi, Shift+Enter xuống dòng)'
            }
            className="min-h-[48px] max-h-36 min-w-0 flex-1 resize-y rounded-xl border border-slate-700/90 bg-[#0b0f17] px-3 py-2.5 text-[16px] leading-snug text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none focus:ring-1 focus:ring-[#7DD1FF]/50"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={draft.trim().length === 0}
            aria-label="Gửi tin nhắn"
            className="inline-flex h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#7DD1FF] px-3.5 text-sm font-semibold text-[#0b0f17] transition hover:bg-[#99dcff] disabled:cursor-not-allowed disabled:opacity-40 sm:px-4"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Gửi</span>
          </button>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>
            Chế độ gõ tự do · Đa ý:{' '}
            <strong className="text-slate-200">
              {rubricConfig.allowMultiIntentPerMessage ? 'BẬT' : 'TẮT'}
            </strong>
          </span>
          <span>
            Gợi ý bảng kiểm:{' '}
            <strong
              className={
                rubricConfig.hintsEnabled ? 'text-[#7DD1FF]' : 'text-slate-300'
              }
            >
              {rubricConfig.hintsEnabled ? 'BẬT' : 'TẮT'}
            </strong>
          </span>
        </div>
      </footer>
    </section>
  );
}

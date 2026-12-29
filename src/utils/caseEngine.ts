import {
  DEFAULT_RUBRIC_CONFIG,
  type FactDirection,
  type ItemOutcome,
  type OsceCase,
  type OsceSessionRecord,
  type PatientFact,
  type RubricConfig,
  type SessionTurn,
} from '../types/osce';
import {
  matchMessageToFacts,
  type FactMatch,
} from './answerIdeaMatcher';
import {
  applyTurnMatches,
  createInitialRubricState,
  getFactMaxPoints,
  getRubricSummary,
  markSkippedFact,
  type RubricState,
  type RubricSummary,
  type RubricTurnOutcome,
} from './rubricScorer';

export { DEFAULT_RUBRIC_CONFIG };

export const OUT_OF_SCRIPT_REPLY =
  '[Chưa có thông tin trong tài liệu ca bệnh] — Bệnh nhân không có dữ kiện cho câu hỏi này trong kịch bản hiện tại.';

export const DEFAULT_PATIENT_MISS_REPLY =
  'Tôi vẫn chưa rõ ý bác sĩ lắm — câu trả lời chưa khớp ý nào trong bảng kiểm cho câu hỏi vừa rồi.';

export interface CaseEngineState {
  sessionId: string;
  osceCase: OsceCase;
  rubricConfig: RubricConfig;
  startedAt: string;
  turns: SessionTurn[];
  rubricState: RubricState;
  outOfScriptQuestions: string[];
  turnSeq: number;
  /** Các mã mục `patient_asks` đã được bệnh nhân kích hoạt hỏi */
  triggeredPatientQuestionIds: string[];
  /** Hàng đợi các câu hỏi lại của bệnh nhân chờ lần lượt xuất hiện */
  pendingPatientQuestionIds: string[];
  /** Mã câu bệnh nhân vừa hỏi lại và đang chờ bác sĩ trả lời */
  activePatientQuestionId: string | null;
}

export interface CreateCaseStateOptions {
  sessionId?: string;
  startedAt?: string;
  includeOpeningTurn?: boolean;
}

export interface ProcessTurnResult {
  nextState: CaseEngineState;
  doctorTurn: SessionTurn | null;
  patientTurn: SessionTurn | null;
  /** Turn riêng khi bệnh nhân chủ động đặt câu hỏi lại cho bác sĩ */
  patientQuestionTurn?: SessionTurn | null;
  matches: FactMatch[];
  outcomes: RubricTurnOutcome[];
  outOfScript: boolean;
  patientReply: string;
  activePatientQuestionId: string | null;
  answeredPatientQuestionId: string | null;
}

export interface FinalizedSession {
  record: OsceSessionRecord;
  onTimeIds: string[];
  skippedIds: string[];
  lateRecoveredIds: string[];
  outOfOrderIds: string[];
  pendingIds: string[];
  duplicateCount: number;
  outOfScriptQuestions: string[];
  summary: RubricSummary;
}

export interface ChecklistSnapshotItem {
  factId: string;
  order: number;
  stage: string;
  direction: FactDirection;
  required: boolean;
  outcome: ItemOutcome;
  awardedPoints: number;
  maxPoints: number;
  duplicateCount: number;
  reason?: string;
  sourceRef?: string;
}

const OUTCOME_LABELS: Record<ItemOutcome, string> = {
  pending: 'Chưa hỏi (pending)',
  on_time: 'Đúng thứ tự (on_time)',
  skipped: 'Bỏ sót / nhảy qua (skipped)',
  late_recovered: 'Hỏi bù muộn (late_recovered)',
  out_of_order: 'Sai thứ tự tiên quyết (out_of_order)',
  duplicate: 'Hỏi lặp (duplicate)',
};

export function formatClockSec(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function makeTurnId(sessionId: string, seq: number): string {
  return `${sessionId}_t${seq}`;
}

function getFactDirection(fact: PatientFact): FactDirection {
  return fact.direction ?? 'doctor_asks';
}

function isFactCompleted(rubricState: RubricState, factId: string): boolean {
  const item = rubricState.items[factId];
  if (!item) return false;
  return (
    item.outcome === 'on_time' ||
    item.outcome === 'late_recovered' ||
    item.outcome === 'out_of_order'
  );
}

/**
 * Kiểm tra các mục `direction === 'patient_asks'` đủ điều kiện để Bệnh nhân chủ động hỏi lại Bác sĩ.
 * Điều kiện kích hoạt (ưu tiên theo thứ tự):
 * 1. `triggerAfterFactIds` (tất cả mục liệt kê đã được BS hoàn thành)
 * 2. `triggerAtOrder` (BS đã đạt tới bước `highestOrderReached >= triggerAtOrder`)
 * 3. Mặc định: toàn bộ mục `doctor_asks` có `order < fact.order` đã được BS hoàn thành
 */
export function evaluatePatientTriggers(
  osceCase: OsceCase,
  rubricState: RubricState,
  alreadyTriggeredIds: ReadonlyArray<string>,
): string[] {
  const triggeredSet = new Set(alreadyTriggeredIds);
  const doctorFacts = osceCase.facts.filter(
    (f) => getFactDirection(f) === 'doctor_asks',
  );
  const patientAskFacts = osceCase.facts
    .filter((f) => getFactDirection(f) === 'patient_asks')
    .sort((a, b) => (a.order !== b.order ? a.order - b.order : a.id.localeCompare(b.id)));

  const newlyTriggered: string[] = [];

  for (const fact of patientAskFacts) {
    if (triggeredSet.has(fact.id)) continue;

    let shouldTrigger = false;
    if (fact.triggerAfterFactIds && fact.triggerAfterFactIds.length > 0) {
      shouldTrigger = fact.triggerAfterFactIds.every((depId) =>
        isFactCompleted(rubricState, depId),
      );
    } else if (typeof fact.triggerAtOrder === 'number' && Number.isFinite(fact.triggerAtOrder)) {
      if (fact.triggerAtOrder === 0) {
        shouldTrigger = true;
      } else {
        shouldTrigger = rubricState.highestOrderReached >= fact.triggerAtOrder;
      }
    } else {
      const priorDoctorFacts = doctorFacts.filter((df) => df.order < fact.order);
      if (priorDoctorFacts.length > 0) {
        shouldTrigger = priorDoctorFacts.every((df) =>
          isFactCompleted(rubricState, df.id),
        );
      } else if (rubricState.turnCount > 0) {
        shouldTrigger = true;
      }
    }

    if (shouldTrigger) {
      newlyTriggered.push(fact.id);
    }
  }

  return newlyTriggered;
}

export function createInitialCaseState(
  osceCase: OsceCase,
  rubricConfig: RubricConfig = DEFAULT_RUBRIC_CONFIG,
  options?: CreateCaseStateOptions,
): CaseEngineState {
  const startedAt = options?.startedAt ?? new Date().toISOString();
  const sessionId = options?.sessionId ?? `osce_${osceCase.caseId}_${Date.now()}`;
  const turns: SessionTurn[] = [];
  let turnSeq = 0;

  const includeOpeningTurn = options?.includeOpeningTurn ?? true;
  const openingLine = osceCase.patientProfile.openingLine.trim();
  if (includeOpeningTurn && openingLine.length > 0) {
    turnSeq += 1;
    turns.push({
      id: makeTurnId(sessionId, turnSeq),
      timestampIso: startedAt,
      elapsedSec: 0,
      role: 'patient',
      text: openingLine,
    });
  }

  const rubricState = createInitialRubricState(osceCase.facts);
  const immediateTriggers = evaluatePatientTriggers(osceCase, rubricState, []);
  let activePatientQuestionId: string | null = null;
  let pendingPatientQuestionIds: string[] = [];

  if (immediateTriggers.length > 0) {
    activePatientQuestionId = immediateTriggers[0];
    pendingPatientQuestionIds = immediateTriggers.slice(1);
    const firstQ = osceCase.facts.find((f) => f.id === activePatientQuestionId);
    if (firstQ) {
      const qText = (firstQ.patientPrompt ?? firstQ.patientReply).trim();
      if (qText) {
        turnSeq += 1;
        turns.push({
          id: makeTurnId(sessionId, turnSeq),
          timestampIso: startedAt,
          elapsedSec: 0,
          role: 'patient',
          text: qText,
          isPatientQuestion: true,
          patientQuestionFactId: firstQ.id,
        });
      }
    }
  }

  return {
    sessionId,
    osceCase,
    rubricConfig: { ...rubricConfig },
    startedAt,
    turns,
    rubricState,
    outOfScriptQuestions: [],
    turnSeq,
    triggeredPatientQuestionIds: immediateTriggers,
    pendingPatientQuestionIds,
    activePatientQuestionId,
  };
}

/**
 * Điều phối 1 lượt nhắn của Bác sĩ (hỗ trợ hai chiều BS -> BN và BN hỏi lại -> BS trả lời):
 * 1. Nếu đang có câu Bệnh nhân hỏi lại (`activePatientQuestionId`), ưu tiên chấm câu trả lời của BS
 *    theo bảng kiểm của mục đó. Nếu BS phớt lờ sang mục `doctor_asks` khác -> đánh dấu `skipped`.
 * 2. Khớp đa ý bằng `matchMessageToFacts` (sắp xếp theo đúng `order` bảng kiểm).
 * 3. Không khớp ý nào -> `outOfScript: true` và trả thông điệp trung lập bắt buộc (không bịa).
 * 4. Sau khi cập nhật bảng kiểm -> kiểm tra kích hoạt các mục `patient_asks` tiếp theo.
 */
export function processDoctorMessage(
  state: CaseEngineState,
  message: string,
  elapsedSec: number,
  timestampIso?: string,
): ProcessTurnResult {
  const trimmedMessage = message.trim();
  if (!trimmedMessage) {
    return {
      nextState: state,
      doctorTurn: null,
      patientTurn: null,
      patientQuestionTurn: null,
      matches: [],
      outcomes: [],
      outOfScript: false,
      patientReply: '',
      activePatientQuestionId: state.activePatientQuestionId,
      answeredPatientQuestionId: null,
    };
  }

  const nowIso = timestampIso ?? new Date().toISOString();
  const safeElapsed = Math.max(0, elapsedSec);

  const factsById = new Map(state.osceCase.facts.map((f) => [f.id, f]));
  const doctorFacts = state.osceCase.facts.filter(
    (f) => getFactDirection(f) === 'doctor_asks',
  );
  const skippedPatientFacts = state.osceCase.facts.filter((f) => {
    if (getFactDirection(f) !== 'patient_asks') return false;
    if (f.id === state.activePatientQuestionId) return false;
    return state.rubricState.items[f.id]?.outcome === 'skipped';
  });

  const activeQuestionFact = state.activePatientQuestionId
    ? factsById.get(state.activePatientQuestionId) ?? null
    : null;

  let nextRubricState = state.rubricState;
  const collectedOutcomes: RubricTurnOutcome[] = [];
  let matchedList: FactMatch[] = [];
  let answeredPatientQuestionId: string | null = null;
  let nextActiveQuestionId = state.activePatientQuestionId;
  let nextPendingQuestionIds = [...state.pendingPatientQuestionIds];
  let nextTriggeredIds = [...state.triggeredPatientQuestionIds];

  // Nhánh A: Đang có câu Bệnh nhân hỏi lại chờ Bác sĩ trả lời
  if (activeQuestionFact) {
    const answerMatches = matchMessageToFacts(trimmedMessage, [activeQuestionFact], {
      allowMultiIntentPerMessage: false,
      matchThreshold: state.rubricConfig.matchThreshold,
    });

    if (answerMatches.length > 0) {
      answeredPatientQuestionId = activeQuestionFact.id;
      matchedList.push(...answerMatches);
      nextActiveQuestionId = null;

      // Nếu bật đa ý, kiểm tra xem Bác sĩ có hỏi kèm luôn 1 mục `doctor_asks` khác không
      if (state.rubricConfig.allowMultiIntentPerMessage) {
        const extraMatches = matchMessageToFacts(
          trimmedMessage,
          [...doctorFacts, ...skippedPatientFacts],
          {
            allowMultiIntentPerMessage: true,
            matchThreshold: state.rubricConfig.matchThreshold,
          },
        );
        matchedList.push(...extraMatches);
      }
    } else {
      // BS không trả lời câu BN hỏi -> kiểm tra xem BS có chuyển sang hỏi mục khác không
      const otherMatches = matchMessageToFacts(
        trimmedMessage,
        [...doctorFacts, ...skippedPatientFacts],
        {
          allowMultiIntentPerMessage: state.rubricConfig.allowMultiIntentPerMessage,
          matchThreshold: state.rubricConfig.matchThreshold,
        },
      );

      if (otherMatches.length > 0) {
        const highestNewOrder = Math.max(...otherMatches.map((m) => m.order));
        const skippedRes = markSkippedFact(
          nextRubricState,
          activeQuestionFact.id,
          'Bỏ qua câu hỏi của bệnh nhân khi chuyển sang mục khác',
          highestNewOrder,
        );
        nextRubricState = skippedRes.nextState;
        if (skippedRes.outcome) {
          collectedOutcomes.push(skippedRes.outcome);
        }
        nextActiveQuestionId = null;
        matchedList = otherMatches;
      } else {
        // Câu trả lời của BS chưa trúng ý bảng kiểm của câu BN hỏi lại -> giữ câu hỏi mở để BS giải thích lại
        const missReply =
          activeQuestionFact.patientReplyOnMiss?.trim() || DEFAULT_PATIENT_MISS_REPLY;
        const doctorSeq = state.turnSeq + 1;
        const patientSeq = state.turnSeq + 2;

        const doctorTurn: SessionTurn = {
          id: makeTurnId(state.sessionId, doctorSeq),
          timestampIso: nowIso,
          elapsedSec: safeElapsed,
          role: 'doctor',
          text: trimmedMessage,
          matchedFactIds: [],
          outOfScript: true,
        };
        const patientTurn: SessionTurn = {
          id: makeTurnId(state.sessionId, patientSeq),
          timestampIso: nowIso,
          elapsedSec: safeElapsed,
          role: 'patient',
          text: missReply,
          matchedFactIds: [],
          outOfScript: true,
          patientQuestionFactId: activeQuestionFact.id,
        };

        return {
          nextState: {
            ...state,
            turns: [...state.turns, doctorTurn, patientTurn],
            outOfScriptQuestions: [...state.outOfScriptQuestions, trimmedMessage],
            turnSeq: patientSeq,
          },
          doctorTurn,
          patientTurn,
          patientQuestionTurn: null,
          matches: [],
          outcomes: [],
          outOfScript: true,
          patientReply: missReply,
          activePatientQuestionId: state.activePatientQuestionId,
          answeredPatientQuestionId: null,
        };
      }
    }
  } else {
    // Nhánh B: Không có câu BN đang chờ -> khớp các mục BS hỏi + các câu BN hỏi bị bỏ sót trước đó (để BS có thể trả lời bù)
    matchedList = matchMessageToFacts(
      trimmedMessage,
      [...doctorFacts, ...skippedPatientFacts],
      {
        allowMultiIntentPerMessage: state.rubricConfig.allowMultiIntentPerMessage,
        matchThreshold: state.rubricConfig.matchThreshold,
      },
    );
  }

  const doctorSeq = state.turnSeq + 1;
  const patientSeq = state.turnSeq + 2;

  if (matchedList.length === 0) {
    const doctorTurn: SessionTurn = {
      id: makeTurnId(state.sessionId, doctorSeq),
      timestampIso: nowIso,
      elapsedSec: safeElapsed,
      role: 'doctor',
      text: trimmedMessage,
      matchedFactIds: [],
      outOfScript: true,
    };
    const patientTurn: SessionTurn = {
      id: makeTurnId(state.sessionId, patientSeq),
      timestampIso: nowIso,
      elapsedSec: safeElapsed,
      role: 'patient',
      text: OUT_OF_SCRIPT_REPLY,
      matchedFactIds: [],
      outOfScript: true,
    };

    const nextState: CaseEngineState = {
      ...state,
      turns: [...state.turns, doctorTurn, patientTurn],
      outOfScriptQuestions: [...state.outOfScriptQuestions, trimmedMessage],
      turnSeq: patientSeq,
    };

    return {
      nextState,
      doctorTurn,
      patientTurn,
      patientQuestionTurn: null,
      matches: [],
      outcomes: [],
      outOfScript: true,
      patientReply: OUT_OF_SCRIPT_REPLY,
      activePatientQuestionId: nextActiveQuestionId,
      answeredPatientQuestionId: null,
    };
  }

  // Sắp xếp lại danh sách khớp theo order bảng kiểm (tránh trùng factId)
  const uniqueMatchesMap = new Map<string, FactMatch>();
  for (const m of matchedList) {
    if (!uniqueMatchesMap.has(m.factId)) {
      uniqueMatchesMap.set(m.factId, m);
    }
  }
  const orderedMatches = Array.from(uniqueMatchesMap.values()).sort((a, b) =>
    a.order !== b.order ? a.order - b.order : a.factId.localeCompare(b.factId),
  );

  const matchedFactIds = orderedMatches.map((m) => m.factId);
  const scoredRes = applyTurnMatches(
    nextRubricState,
    state.osceCase.facts,
    matchedFactIds,
    state.rubricConfig,
    safeElapsed,
  );
  nextRubricState = scoredRes.nextState;
  const allOutcomes = [...collectedOutcomes, ...scoredRes.outcomes];

  // Nếu BS vừa trả lời bù 1 câu BN bị `skipped` ở nhánh B, ghi nhận answeredPatientQuestionId
  if (!answeredPatientQuestionId) {
    const recoveredPatientQ = orderedMatches.find(
      (m) => getFactDirection(m.fact) === 'patient_asks',
    );
    if (recoveredPatientQ) {
      answeredPatientQuestionId = recoveredPatientQ.factId;
    }
  }

  const patientReply = orderedMatches.map((m) => m.fact.patientReply).join('\n');

  const doctorTurn: SessionTurn = {
    id: makeTurnId(state.sessionId, doctorSeq),
    timestampIso: nowIso,
    elapsedSec: safeElapsed,
    role: 'doctor',
    text: trimmedMessage,
    matchedFactIds,
    outOfScript: false,
    ...(answeredPatientQuestionId ? { answeredPatientQuestionId } : {}),
    outcomes: allOutcomes.map((o) => ({ ...o })),
  };
  const patientTurn: SessionTurn = {
    id: makeTurnId(state.sessionId, patientSeq),
    timestampIso: nowIso,
    elapsedSec: safeElapsed,
    role: 'patient',
    text: patientReply,
    matchedFactIds: [...matchedFactIds],
    outOfScript: false,
  };

  // Kiểm tra điều kiện kích hoạt Bệnh nhân chủ động hỏi lại sau khi cập nhật bảng kiểm
  const newlyTriggered = evaluatePatientTriggers(
    state.osceCase,
    nextRubricState,
    nextTriggeredIds,
  );
  if (newlyTriggered.length > 0) {
    nextTriggeredIds = [...nextTriggeredIds, ...newlyTriggered];
    nextPendingQuestionIds = [...nextPendingQuestionIds, ...newlyTriggered];
  }

  let nextTurnSeq = patientSeq;
  let patientQuestionTurn: SessionTurn | null = null;
  const nextTurns: SessionTurn[] = [...state.turns, doctorTurn, patientTurn];

  if (!nextActiveQuestionId && nextPendingQuestionIds.length > 0) {
    const nextQId = nextPendingQuestionIds[0];
    nextPendingQuestionIds = nextPendingQuestionIds.slice(1);
    const qFact = factsById.get(nextQId);
    if (qFact) {
      nextActiveQuestionId = qFact.id;
      const qText = (qFact.patientPrompt ?? qFact.patientReply).trim();
      if (qText) {
        nextTurnSeq += 1;
        patientQuestionTurn = {
          id: makeTurnId(state.sessionId, nextTurnSeq),
          timestampIso: nowIso,
          elapsedSec: safeElapsed,
          role: 'patient',
          text: qText,
          isPatientQuestion: true,
          patientQuestionFactId: qFact.id,
        };
        nextTurns.push(patientQuestionTurn);
      }
    }
  }

  const nextState: CaseEngineState = {
    ...state,
    turns: nextTurns,
    rubricState: nextRubricState,
    turnSeq: nextTurnSeq,
    triggeredPatientQuestionIds: nextTriggeredIds,
    pendingPatientQuestionIds: nextPendingQuestionIds,
    activePatientQuestionId: nextActiveQuestionId,
  };

  return {
    nextState,
    doctorTurn,
    patientTurn,
    patientQuestionTurn,
    matches: orderedMatches,
    outcomes: allOutcomes,
    outOfScript: false,
    patientReply,
    activePatientQuestionId: nextActiveQuestionId,
    answeredPatientQuestionId,
  };
}

export function finalizeSession(
  state: CaseEngineState,
  timeRemainingSec: number,
  endedAt?: string,
): FinalizedSession {
  const safeRemaining = Math.max(
    0,
    Math.min(state.osceCase.durationSec, Math.round(timeRemainingSec)),
  );
  const summary = getRubricSummary(state.rubricState);

  const record: OsceSessionRecord = {
    sessionId: state.sessionId,
    caseId: state.osceCase.caseId,
    station: state.osceCase.station,
    caseTitle: state.osceCase.title,
    startedAt: state.startedAt,
    endedAt: endedAt ?? new Date().toISOString(),
    durationSec: state.osceCase.durationSec,
    timeRemainingSec: safeRemaining,
    rubricConfig: { ...state.rubricConfig },
    totalScore: summary.totalScore,
    maxScore: summary.maxScore,
    turns: state.turns.map((turn) => ({
      ...turn,
      ...(turn.matchedFactIds
        ? { matchedFactIds: [...turn.matchedFactIds] }
        : {}),
      ...(turn.outcomes
        ? { outcomes: turn.outcomes.map((outcome) => ({ ...outcome })) }
        : {}),
    })),
  };

  return {
    record,
    onTimeIds: summary.onTimeIds,
    skippedIds: summary.skippedIds,
    lateRecoveredIds: summary.lateRecoveredIds,
    outOfOrderIds: summary.outOfOrderIds,
    pendingIds: summary.pendingIds,
    duplicateCount: summary.duplicateCount,
    outOfScriptQuestions: [...state.outOfScriptQuestions],
    summary,
  };
}

/**
 * Tái dựng trạng thái cuối cùng của từng mục bảng kiểm trực tiếp từ `OsceSessionRecord`
 * (phục vụ xuất Markdown và prompt nhận xét kể cả với bản ghi đã lưu `localStorage`).
 */
export function computeChecklistFromRecord(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): ChecklistSnapshotItem[] {
  const sortedFacts = [...osceCase.facts].sort((a, b) => {
    if (a.order !== b.order) {
      return a.order - b.order;
    }
    return a.id.localeCompare(b.id);
  });

  const snapshotMap = new Map<string, ChecklistSnapshotItem>();
  for (const fact of sortedFacts) {
    snapshotMap.set(fact.id, {
      factId: fact.id,
      order: fact.order,
      stage: fact.stage,
      direction: fact.direction ?? 'doctor_asks',
      required: fact.required,
      outcome: 'pending',
      awardedPoints: 0,
      maxPoints: getFactMaxPoints(fact),
      duplicateCount: 0,
      ...(fact.sourceRef ? { sourceRef: fact.sourceRef } : {}),
    });
  }

  for (const turn of record.turns) {
    if (!turn.outcomes) {
      continue;
    }
    for (const outcome of turn.outcomes) {
      const entry = snapshotMap.get(outcome.factId);
      if (!entry) {
        continue;
      }
      if (outcome.outcome === 'duplicate') {
        entry.duplicateCount += 1;
        continue;
      }
      entry.outcome = outcome.outcome;
      entry.awardedPoints = outcome.awardedPoints;
      entry.maxPoints = outcome.maxPoints;
      if (outcome.reason !== undefined) {
        entry.reason = outcome.reason;
      }
    }
  }

  return Array.from(snapshotMap.values());
}

export function extractOutOfScriptQuestions(record: OsceSessionRecord): string[] {
  return record.turns
    .filter((turn) => turn.role === 'doctor' && turn.outOfScript === true)
    .map((turn) => turn.text);
}

export function exportSessionJson(record: OsceSessionRecord): string {
  return JSON.stringify(record, null, 2);
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

export function exportTranscriptMarkdown(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): string {
  const checklist = computeChecklistFromRecord(record, osceCase);
  const outOfScriptQuestions = extractOutOfScriptQuestions(record);

  const onTimeIds = checklist
    .filter((item) => item.outcome === 'on_time')
    .map((item) => item.factId);
  const skippedIds = checklist
    .filter((item) => item.outcome === 'skipped')
    .map((item) => item.factId);
  const lateRecoveredIds = checklist
    .filter((item) => item.outcome === 'late_recovered')
    .map((item) => item.factId);
  const outOfOrderIds = checklist
    .filter((item) => item.outcome === 'out_of_order')
    .map((item) => item.factId);
  const pendingIds = checklist
    .filter((item) => item.outcome === 'pending')
    .map((item) => item.factId);
  const totalDuplicates = checklist.reduce(
    (sum, item) => sum + item.duplicateCount,
    0,
  );

  const lines: string[] = [
    `# Transcript OSCE — ${record.caseTitle}`,
    '',
    `- **Mã ca bệnh:** \`${record.caseId}\` | **Trạm:** ${record.station}`,
    `- **Phiên:** \`${record.sessionId}\``,
    `- **Thời lượng:** ${formatClockSec(record.durationSec)} | **Còn lại:** ${formatClockSec(record.timeRemainingSec)}`,
    `- **Điểm số:** ${record.totalScore} / ${record.maxScore}`,
    `- **Cấu hình chấm:** \`latePolicy=${record.rubricConfig.latePolicy}\`, \`defaultLatePenaltyRatio=${record.rubricConfig.defaultLatePenaltyRatio}\`, \`allowMultiIntentPerMessage=${record.rubricConfig.allowMultiIntentPerMessage}\`, \`matchThreshold=${record.rubricConfig.matchThreshold}\`, \`hintsEnabled=${record.rubricConfig.hintsEnabled}\``,
    '',
    '## 1. Diễn biến hội thoại',
    '',
  ];

  if (record.turns.length === 0) {
    lines.push('_Chưa có lượt hội thoại nào._');
  } else {
    for (const turn of record.turns) {
      const roleLabel =
        turn.role === 'doctor'
          ? 'Bác sĩ'
          : turn.role === 'patient'
            ? `Bệnh nhân (${osceCase.patientProfile.displayName})`
            : 'Hệ thống';
      const outOfScriptTag =
        turn.role === 'doctor' && turn.outOfScript ? ' `[Ngoài kịch bản]`' : '';
      const patientQuestionTag = turn.isPatientQuestion ? ' `[Bệnh nhân hỏi lại]`' : '';
      lines.push(
        `### [${formatClockSec(turn.elapsedSec)}] ${roleLabel}${outOfScriptTag}${patientQuestionTag}`,
      );
      lines.push(turn.text);

      if (turn.outcomes && turn.outcomes.length > 0) {
        lines.push('');
        for (const outcome of turn.outcomes) {
          const reasonText = outcome.reason ? ` — ${outcome.reason}` : '';
          lines.push(
            `- \`${outcome.factId}\`: **${outcome.outcome}** (${outcome.awardedPoints}/${outcome.maxPoints})${reasonText}`,
          );
        }
      }
      lines.push('');
    }
  }

  lines.push('## 2. Kết quả bảng kiểm', '');
  if (checklist.length === 0) {
    lines.push('_Ca bệnh chưa có dữ kiện bảng kiểm._');
  } else {
    lines.push('| Bước | Hướng | Giai đoạn | Mã ý | Trạng thái | Điểm | Lặp | Ghi chú / Nguồn |');
    lines.push('| ---: | --- | --- | --- | --- | ---: | ---: | --- |');
    for (const item of checklist) {
      const dirLabel = item.direction === 'patient_asks' ? 'BN → BS' : 'BS → BN';
      const noteParts: string[] = [];
      if (item.reason) {
        noteParts.push(item.reason);
      }
      if (item.sourceRef) {
        noteParts.push(`Nguồn: ${item.sourceRef}`);
      }
      const noteText =
        noteParts.length > 0 ? escapeMarkdownCell(noteParts.join(' | ')) : '—';
      lines.push(
        `| ${item.order} | ${dirLabel} | ${escapeMarkdownCell(item.stage)} | \`${item.factId}\` | ${OUTCOME_LABELS[item.outcome]} | ${item.awardedPoints}/${item.maxPoints} | ${item.duplicateCount} | ${noteText} |`,
      );
    }
  }

  lines.push('', '## 3. Thống kê nhanh', '');
  lines.push(`- **Đúng thứ tự (\`on_time\`):** ${onTimeIds.length > 0 ? onTimeIds.join(', ') : 'Không có'}`);
  lines.push(`- **Bỏ sót / nhảy qua (\`skipped\`):** ${skippedIds.length > 0 ? skippedIds.join(', ') : 'Không có'}`);
  lines.push(`- **Hỏi bù muộn (\`late_recovered\`):** ${lateRecoveredIds.length > 0 ? lateRecoveredIds.join(', ') : 'Không có'}`);
  lines.push(`- **Sai thứ tự tiên quyết (\`out_of_order\`):** ${outOfOrderIds.length > 0 ? outOfOrderIds.join(', ') : 'Không có'}`);
  lines.push(`- **Chưa hỏi tới (\`pending\`):** ${pendingIds.length > 0 ? pendingIds.join(', ') : 'Không có'}`);
  lines.push(`- **Số lượt hỏi lặp (\`duplicate\`):** ${totalDuplicates}`);
  lines.push(
    `- **Câu hỏi ngoài kịch bản (${outOfScriptQuestions.length}):** ${
      outOfScriptQuestions.length > 0
        ? outOfScriptQuestions.map((q) => `"${q.replace(/\r?\n/g, ' ')}"`).join('; ')
        : 'Không có'
    }`,
  );

  return lines.join('\n');
}

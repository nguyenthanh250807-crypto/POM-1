import type {
  ItemOutcome,
  OsceCase,
  OsceSessionRecord,
  RubricConfig,
  SessionTurn,
} from '../types/osce';
import {
  DEFAULT_MATCH_THRESHOLD,
  matchMessageToFacts,
  type FactMatch,
} from './answerIdeaMatcher';
import {
  applyTurnMatches,
  createInitialRubricState,
  getFactMaxPoints,
  getRubricSummary,
  type RubricState,
  type RubricSummary,
  type RubricTurnOutcome,
} from './rubricScorer';

export const OUT_OF_SCRIPT_REPLY =
  '[Chưa có thông tin trong tài liệu ca bệnh] — Bệnh nhân không có dữ kiện cho câu hỏi này trong kịch bản hiện tại.';

export const DEFAULT_RUBRIC_CONFIG: RubricConfig = {
  latePolicy: 'deduct',
  defaultLatePenaltyRatio: 0.5,
  allowMultiIntentPerMessage: true,
  matchThreshold: DEFAULT_MATCH_THRESHOLD,
  hintsEnabled: false,
};

export interface CaseEngineState {
  sessionId: string;
  osceCase: OsceCase;
  rubricConfig: RubricConfig;
  startedAt: string;
  turns: SessionTurn[];
  rubricState: RubricState;
  outOfScriptQuestions: string[];
  turnSeq: number;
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
  matches: FactMatch[];
  outcomes: RubricTurnOutcome[];
  outOfScript: boolean;
  patientReply: string;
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

  return {
    sessionId,
    osceCase,
    rubricConfig: { ...rubricConfig },
    startedAt,
    turns,
    rubricState: createInitialRubricState(osceCase.facts),
    outOfScriptQuestions: [],
    turnSeq,
  };
}

/**
 * Điều phối 1 lượt nhắn của Bác sĩ:
 * 1. Khớp đa ý bằng `matchMessageToFacts` (sắp xếp theo đúng `order` bảng kiểm)
 * 2. Không khớp ý nào -> `outOfScript: true` và trả thông điệp trung lập bắt buộc
 * 3. Có khớp ý -> chấm bảng kiểm qua `rubricScorer` và ghép nối `patientReply` nguyên văn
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
      matches: [],
      outcomes: [],
      outOfScript: false,
      patientReply: '',
    };
  }

  const nowIso = timestampIso ?? new Date().toISOString();
  const safeElapsed = Math.max(0, elapsedSec);

  const matches = matchMessageToFacts(trimmedMessage, state.osceCase.facts, {
    allowMultiIntentPerMessage: state.rubricConfig.allowMultiIntentPerMessage,
    matchThreshold: state.rubricConfig.matchThreshold,
  });

  const doctorSeq = state.turnSeq + 1;
  const patientSeq = state.turnSeq + 2;

  if (matches.length === 0) {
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
      matches: [],
      outcomes: [],
      outOfScript: true,
      patientReply: OUT_OF_SCRIPT_REPLY,
    };
  }

  const matchedFactIds = matches.map((m) => m.factId);
  const { nextState: nextRubricState, outcomes } = applyTurnMatches(
    state.rubricState,
    state.osceCase.facts,
    matchedFactIds,
    state.rubricConfig,
    safeElapsed,
  );

  // Ghép nối nguyên văn `patientReply` theo đúng `order` bảng kiểm.
  const patientReply = matches.map((m) => m.fact.patientReply).join('\n');

  const doctorTurn: SessionTurn = {
    id: makeTurnId(state.sessionId, doctorSeq),
    timestampIso: nowIso,
    elapsedSec: safeElapsed,
    role: 'doctor',
    text: trimmedMessage,
    matchedFactIds,
    outOfScript: false,
    outcomes: outcomes.map((o) => ({ ...o })),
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

  const nextState: CaseEngineState = {
    ...state,
    turns: [...state.turns, doctorTurn, patientTurn],
    rubricState: nextRubricState,
    turnSeq: patientSeq,
  };

  return {
    nextState,
    doctorTurn,
    patientTurn,
    matches,
    outcomes,
    outOfScript: false,
    patientReply,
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
      lines.push(
        `### [${formatClockSec(turn.elapsedSec)}] ${roleLabel}${outOfScriptTag}`,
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
    lines.push('| Bước | Giai đoạn | Mã ý | Trạng thái | Điểm | Lặp | Ghi chú / Nguồn |');
    lines.push('| ---: | --- | --- | --- | ---: | ---: | --- |');
    for (const item of checklist) {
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
        `| ${item.order} | ${escapeMarkdownCell(item.stage)} | \`${item.factId}\` | ${OUTCOME_LABELS[item.outcome]} | ${item.awardedPoints}/${item.maxPoints} | ${item.duplicateCount} | ${noteText} |`,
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

import viSynonymsData from '../data/synonyms.vi.json';
import type {
  OsceCase,
  OsceSessionRecord,
  PatientFact,
  SessionTurn,
} from '../types/osce';
import {
  createInitialCaseState,
  finalizeSession,
  type CaseEngineState,
  type FinalizedSession,
} from './caseEngine';
import { normalizeAnswer } from './matching';
import { applyPenaltyEvents, applyTurnMatches, createInitialRubricState } from './rubricScorer';

export interface SynonymGroup {
  id: string;
  label?: string;
  phrases: string[];
}

export type SynonymGroupInput = SynonymGroup | readonly string[];

export interface RecurringOutOfScriptItem {
  normalizedText: string;
  sampleText: string;
  variants: string[];
  count: number;
  sessionIds: string[];
  caseIds: string[];
}

export const DEFAULT_VI_SYNONYM_GROUPS: readonly SynonymGroup[] =
  viSynonymsData.groups;

function sortFactIdsByOrder(
  factIds: readonly string[],
  factsById: ReadonlyMap<string, PatientFact>,
): string[] {
  const unique = Array.from(new Set(factIds));
  return unique.sort((a, b) => {
    const orderA = factsById.get(a)?.order ?? Number.MAX_SAFE_INTEGER;
    const orderB = factsById.get(b)?.order ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) {
      return orderA - orderB;
    }
    return a.localeCompare(b);
  });
}

function cloneTurn(turn: SessionTurn): SessionTurn {
  return {
    ...turn,
    ...(turn.matchedFactIds
      ? { matchedFactIds: [...turn.matchedFactIds] }
      : {}),
    ...(turn.outcomes
      ? { outcomes: turn.outcomes.map((outcome) => ({ ...outcome })) }
      : {}),
    ...(turn.penalties
      ? { penalties: turn.penalties.map((p) => ({ ...p })) }
      : {}),
  };
}

function extractTurnFactIds(
  turn: SessionTurn,
  factsById: ReadonlyMap<string, PatientFact>,
): string[] {
  if (turn.outOfScript === true) {
    return [];
  }
  if (turn.matchedFactIds && turn.matchedFactIds.length > 0) {
    return sortFactIdsByOrder(turn.matchedFactIds, factsById);
  }
  if (turn.outcomes && turn.outcomes.length > 0) {
    const fromOutcomes = turn.outcomes
      .filter((o) => o.outcome !== 'skipped')
      .map((o) => o.factId);
    if (fromOutcomes.length > 0) {
      return sortFactIdsByOrder(fromOutcomes, factsById);
    }
  }
  return [];
}

/**
 * Gắn lại thủ công 1 lượt câu hỏi của Bác sĩ từng bị xếp `outOfScript` vào `targetFactId`,
 * sau đó replay & chấm lại toàn bộ phiên theo đúng thứ tự gốc (pure/immutable)
 * và trả về `FinalizedSession` mới.
 */
export function reassignOutOfScriptTurn(
  record: OsceSessionRecord,
  osceCase: OsceCase,
  turnId: string,
  targetFactId: string,
): FinalizedSession {
  const factsById = new Map<string, PatientFact>(
    osceCase.facts.map((fact) => [fact.id, fact]),
  );
  const targetFact = factsById.get(targetFactId);
  const targetTurnIndex = record.turns.findIndex(
    (turn) => turn.id === turnId && turn.role === 'doctor',
  );
  const canReassign = targetTurnIndex !== -1 && targetFact !== undefined;

  const baseEngineState = createInitialCaseState(osceCase, record.rubricConfig, {
    sessionId: record.sessionId,
    startedAt: record.startedAt,
    includeOpeningTurn: false,
  });

  let rubricState = createInitialRubricState(osceCase.facts);
  const rebuiltTurns: SessionTurn[] = [];
  const outOfScriptQuestions: string[] = [];

  for (let i = 0; i < record.turns.length; i++) {
    const turn = record.turns[i];
    if (!turn) {
      continue;
    }

    if (turn.role === 'doctor') {
      if (turn.penalties && turn.penalties.length > 0) {
        rubricState = applyPenaltyEvents(rubricState, turn.penalties);
      }
      if (canReassign && i === targetTurnIndex && targetFact) {
        const mergedIds = sortFactIdsByOrder(
          [...(turn.matchedFactIds ?? []), targetFact.id],
          factsById,
        );
        const { nextState, outcomes } = applyTurnMatches(
          rubricState,
          osceCase.facts,
          mergedIds,
          record.rubricConfig,
          turn.elapsedSec,
        );
        rubricState = nextState;

        rebuiltTurns.push({
          ...cloneTurn(turn),
          matchedFactIds: mergedIds,
          outOfScript: false,
          outcomes: outcomes.map((outcome) => ({ ...outcome })),
          ...(targetFact.direction === 'patient_asks'
            ? { answeredPatientQuestionId: targetFact.id }
            : {}),
        });
        continue;
      }

      const replayFactIds = extractTurnFactIds(turn, factsById);
      if (replayFactIds.length === 0) {
        if (turn.outOfScript === true) {
          outOfScriptQuestions.push(turn.text);
        }
        rebuiltTurns.push(cloneTurn(turn));
        continue;
      }

      const { nextState, outcomes } = applyTurnMatches(
        rubricState,
        osceCase.facts,
        replayFactIds,
        record.rubricConfig,
        turn.elapsedSec,
      );
      rubricState = nextState;

      rebuiltTurns.push({
        ...cloneTurn(turn),
        matchedFactIds: replayFactIds,
        outOfScript: false,
        outcomes: outcomes.map((outcome) => ({ ...outcome })),
      });
      continue;
    }

    // Nếu ngay sau lượt Bác sĩ vừa gắn lại là câu đáp ngoài kịch bản đi kèm của Bệnh nhân,
    // cập nhật lại lời đáp nguyên văn theo `targetFact` và bỏ cờ `outOfScript`.
    if (
      canReassign &&
      targetFact &&
      turn.role === 'patient' &&
      i === targetTurnIndex + 1 &&
      turn.outOfScript === true
    ) {
      const replyText =
        targetFact.patientReply.trim().length > 0
          ? targetFact.patientReply
          : turn.text;
      rebuiltTurns.push({
        ...cloneTurn(turn),
        text: replyText,
        matchedFactIds: [targetFact.id],
        outOfScript: false,
      });
      continue;
    }

    rebuiltTurns.push(cloneTurn(turn));
  }

  const nextEngineState: CaseEngineState = {
    ...baseEngineState,
    turns: rebuiltTurns,
    rubricState,
    outOfScriptQuestions,
    turnSeq: rebuiltTurns.length,
  };

  return finalizeSession(
    nextEngineState,
    record.timeRemainingSec,
    record.endedAt,
  );
}

/**
 * Thêm câu/cụm mới vào `questionPatterns` của 1 mục trong `osceCase` (immutable),
 * tự chuẩn hóa bằng `normalizeAnswer` để tránh lưu trùng lặp.
 */
export function learnPatternIntoCase(
  osceCase: OsceCase,
  factId: string,
  newPhrase: string,
): OsceCase {
  const trimmed = newPhrase.trim();
  const normalizedNew = normalizeAnswer(trimmed);
  if (!trimmed || !normalizedNew) {
    return osceCase;
  }

  const factIndex = osceCase.facts.findIndex((fact) => fact.id === factId);
  if (factIndex === -1) {
    return osceCase;
  }

  const targetFact = osceCase.facts[factIndex];
  if (!targetFact) {
    return osceCase;
  }

  const alreadyExists = targetFact.questionPatterns.some(
    (pattern) => normalizeAnswer(pattern) === normalizedNew,
  );
  if (alreadyExists) {
    return osceCase;
  }

  const nextFacts = osceCase.facts.map((fact, index) =>
    index === factIndex
      ? {
          ...fact,
          questionPatterns: [...fact.questionPatterns, trimmed],
        }
      : fact,
  );

  return {
    ...osceCase,
    facts: nextFacts,
  };
}

interface OutOfScriptBucket {
  normalizedText: string;
  count: number;
  variantCounts: Map<string, number>;
  variants: string[];
  sessionIds: Set<string>;
  caseIds: Set<string>;
}

/**
 * Gom các câu hỏi `outOfScript` của Bác sĩ qua nhiều phiên `OsceSessionRecord[]`,
 * đếm tần suất (không phân biệt dấu / hoa-thường / dấu câu) và sắp xếp giảm dần.
 */
export function collectRecurringOutOfScript(
  sessions: readonly OsceSessionRecord[],
): RecurringOutOfScriptItem[] {
  const buckets = new Map<string, OutOfScriptBucket>();

  for (const session of sessions) {
    for (const turn of session.turns) {
      if (turn.role !== 'doctor' || turn.outOfScript !== true) {
        continue;
      }
      const trimmed = turn.text.trim();
      const normalized = normalizeAnswer(trimmed);
      if (!trimmed || !normalized) {
        continue;
      }

      let bucket = buckets.get(normalized);
      if (!bucket) {
        bucket = {
          normalizedText: normalized,
          count: 0,
          variantCounts: new Map<string, number>(),
          variants: [],
          sessionIds: new Set<string>(),
          caseIds: new Set<string>(),
        };
        buckets.set(normalized, bucket);
      }

      bucket.count += 1;
      bucket.sessionIds.add(session.sessionId);
      bucket.caseIds.add(session.caseId);

      const prevVariantCount = bucket.variantCounts.get(trimmed) ?? 0;
      if (prevVariantCount === 0) {
        bucket.variants.push(trimmed);
      }
      bucket.variantCounts.set(trimmed, prevVariantCount + 1);
    }
  }

  const items: RecurringOutOfScriptItem[] = [];
  for (const bucket of buckets.values()) {
    let sampleText = bucket.variants[0] ?? bucket.normalizedText;
    let bestCount = -1;
    for (const variant of bucket.variants) {
      const c = bucket.variantCounts.get(variant) ?? 0;
      if (c > bestCount) {
        bestCount = c;
        sampleText = variant;
      }
    }

    items.push({
      normalizedText: bucket.normalizedText,
      sampleText,
      variants: [...bucket.variants],
      count: bucket.count,
      sessionIds: Array.from(bucket.sessionIds),
      caseIds: Array.from(bucket.caseIds),
    });
  }

  items.sort((a, b) => {
    if (b.count !== a.count) {
      return b.count - a.count;
    }
    return a.normalizedText.localeCompare(b.normalizedText);
  });

  return items;
}

function getGroupPhrases(group: SynonymGroupInput): readonly string[] {
  if ('phrases' in group) {
    return group.phrases;
  }
  return group;
}

function replaceWholePhraseNormalized(
  normalizedText: string,
  targetNorm: string,
  replacementNorm: string,
): string {
  const padded = ` ${normalizedText} `;
  const needle = ` ${targetNorm} `;
  if (!padded.includes(needle)) {
    return normalizedText;
  }
  return padded
    .split(needle)
    .join(` ${replacementNorm} `)
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Mở rộng danh sách mẫu câu bằng từ điển đồng nghĩa giao tiếp tiếng Việt
 * (`src/data/synonyms.vi.json` theo mặc định), tự loại trùng theo `normalizeAnswer`.
 */
export function expandPatternsWithSynonyms(
  patterns: readonly string[],
  synonymGroups: ReadonlyArray<SynonymGroupInput> = DEFAULT_VI_SYNONYM_GROUPS,
): string[] {
  const result: string[] = [];
  const seenNormalized = new Set<string>();

  const addCandidate = (candidate: string): void => {
    const trimmed = candidate.trim();
    const norm = normalizeAnswer(trimmed);
    if (!trimmed || !norm || seenNormalized.has(norm)) {
      return;
    }
    seenNormalized.add(norm);
    result.push(trimmed);
  };

  // Giữ toàn bộ mẫu gốc trước theo đúng thứ tự.
  const baseNormalizedList: string[] = [];
  for (const pattern of patterns) {
    const trimmed = pattern.trim();
    const norm = normalizeAnswer(trimmed);
    if (!trimmed || !norm) {
      continue;
    }
    if (!seenNormalized.has(norm)) {
      seenNormalized.add(norm);
      result.push(trimmed);
      baseNormalizedList.push(norm);
    }
  }

  if (baseNormalizedList.length === 0 || synonymGroups.length === 0) {
    return result;
  }

  // Chuẩn bị sẵn cặp (raw, normalized) cho từng nhóm đồng nghĩa.
  const normalizedGroups = synonymGroups
    .map((group) => {
      const entries: Array<{ raw: string; norm: string }> = [];
      const seenInGroup = new Set<string>();
      for (const phrase of getGroupPhrases(group)) {
        const trimmed = phrase.trim();
        const norm = normalizeAnswer(trimmed);
        if (!trimmed || !norm || seenInGroup.has(norm)) {
          continue;
        }
        seenInGroup.add(norm);
        entries.push({ raw: trimmed, norm });
      }
      return entries;
    })
    .filter((entries) => entries.length > 1);

  for (const baseNorm of baseNormalizedList) {
    for (const entries of normalizedGroups) {
      for (const entry of entries) {
        if (baseNorm === entry.norm) {
          for (const sibling of entries) {
            if (sibling.norm !== entry.norm) {
              addCandidate(sibling.raw);
            }
          }
          break;
        }

        if (` ${baseNorm} `.includes(` ${entry.norm} `)) {
          for (const sibling of entries) {
            if (sibling.norm === entry.norm) {
              continue;
            }
            const expanded = replaceWholePhraseNormalized(
              baseNorm,
              entry.norm,
              sibling.norm,
            );
            addCandidate(expanded);
          }
          break;
        }
      }
    }
  }

  return result;
}

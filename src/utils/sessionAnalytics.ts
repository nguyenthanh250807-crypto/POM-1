import type {
  FactDirection,
  ItemOutcome,
  OsceCase,
  OsceSessionRecord,
  SessionTurn,
} from '../types/osce';
import { computeChecklistFromRecord } from './caseEngine';
import { normalizeAnswer } from './matching';

export const COMMUNICATION_STYLE_DISCLAIMER =
  'Chỉ ước lượng bằng từ khóa, không thay thế nhận xét giảng viên';

export type TimelineOutcome = ItemOutcome | 'pending';
export type WeakSpotOutcome = 'skipped' | 'late_recovered' | 'out_of_order' | 'pending';

export interface ExpectedSequenceItem {
  factId: string;
  order: number;
  stage: string;
  label: string;
  direction: FactDirection;
  outcome: TimelineOutcome;
  awardedPoints: number;
  maxPoints: number;
}

export interface ActualSequenceStep {
  turnId: string;
  elapsedSec: number;
  factId: string;
  order: number;
  stage: string;
  label: string;
  direction: FactDirection;
  outcome: TimelineOutcome;
  isJump: boolean;
  jumpFromOrder: number | null;
  isPatientQuestion: boolean;
  excerpt?: string;
}

export interface SequenceComparisonSummary {
  totalExpected: number;
  onTimeCount: number;
  skippedCount: number;
  lateRecoveredCount: number;
  outOfOrderCount: number;
  duplicateCount: number;
  pendingCount: number;
  jumpCount: number;
  patientQuestionTotal: number;
  patientQuestionMissed: number;
  totalAwardedPoints: number;
  totalMaxPoints: number;
}

export interface SequenceComparisonResult {
  expected: ExpectedSequenceItem[];
  actual: ActualSequenceStep[];
  summary: SequenceComparisonSummary;
}

export interface WeakSpotBreakdown {
  skipped: number;
  late_recovered: number;
  out_of_order: number;
  pending: number;
}

export interface WeakSpotItem {
  caseId: string;
  caseTitle: string;
  station?: number;
  factId: string;
  order: number;
  stage: string;
  label: string;
  direction: FactDirection;
  appearances: number;
  issueCount: number;
  issueRate: number;
  breakdown: WeakSpotBreakdown;
  dominantOutcome: WeakSpotOutcome;
}

export interface CommunicationStyleStats {
  totalDoctorTurns: number;
  avgWordCount: number;
  avgCharCount: number;
  openQuestionCount: number;
  closedQuestionCount: number;
  statementOrOtherCount: number;
  openQuestionRatio: number;
  closedQuestionRatio: number;
  matchedOpenKeywords: string[];
  matchedClosedKeywords: string[];
  disclaimer: string;
}

type UnknownRecord = Record<string, unknown>;

const VALID_OUTCOMES: ReadonlySet<string> = new Set([
  'pending',
  'on_time',
  'skipped',
  'late_recovered',
  'out_of_order',
  'duplicate',
]);

const WEAK_SPOT_OUTCOMES: ReadonlySet<string> = new Set<WeakSpotOutcome>([
  'skipped',
  'late_recovered',
  'out_of_order',
  'pending',
]);

const OUTCOME_SEVERITY_ORDER: readonly WeakSpotOutcome[] = [
  'skipped',
  'pending',
  'out_of_order',
  'late_recovered',
];

/**
 * Rule-based Vietnamese keyword lists (normalized without diacritics).
 * Strictly heuristic — no clinical inference.
 */
const REASSURANCE_EXCLUSIONS: readonly string[] = [
  'khong sao dau',
  'khong sao a',
  'khong sao',
  'khong co gi dau',
  'khong co gi',
  'khong van de gi',
];

const OPEN_QUESTION_PHRASES: readonly string[] = [
  'nhu the nao',
  'the nao',
  'ra sao',
  'tai sao',
  'vi sao',
  'ke ve',
  'ke ro',
  'ke lai',
  'mo ta',
  'chia se',
  'cam thay sao',
  'cam thay the nao',
  'dieu gi',
  'viec gi',
  'trieu chung gi',
  'dau o dau',
  'o dau',
  'tu bao gio',
  'khi nao',
  'luc nao',
  'bao lau',
  'muc do nao',
  'lo lang gi',
  'thac mac gi',
  'muon hoi gi',
];

const OPEN_QUESTION_TOKENS: readonly string[] = ['gi', 'nao', 'sao'];

const CLOSED_QUESTION_PHRASES: readonly string[] = [
  'phai khong',
  'dung khong',
  'co khong',
  'co phai',
  'co hay khong',
  'hay khong',
  'duoc khong',
  'co bi',
  'da tung',
  'tung bi',
  'co dau',
  'co sot',
  'co uong',
  'co dung',
];

const CLOSED_ENDING_TOKENS: readonly string[] = ['khong', 'chua'];
const POLITE_TRAILING_PARTICLES: ReadonlySet<string> = new Set([
  'a',
  'nhi',
  'nhe',
  'ha',
  'vay',
  'bac',
  'anh',
  'chi',
  'co',
  'chu',
  'ong',
  'ba',
  'em',
]);

function asRecord(value: unknown): UnknownRecord {
  return typeof value === 'object' && value !== null ? (value as UnknownRecord) : {};
}

function readString(obj: UnknownRecord, keys: readonly string[], fallback = ''): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return fallback;
}

function readNumber(obj: UnknownRecord, keys: readonly string[], fallback = 0): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return fallback;
}

function readOptionalNumber(obj: UnknownRecord, keys: readonly string[]): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return undefined;
}

function readBoolean(obj: UnknownRecord, keys: readonly string[]): boolean | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'boolean') {
      return val;
    }
  }
  return undefined;
}

function normalizeDirection(raw: unknown): FactDirection {
  return raw === 'patient_asks' ? 'patient_asks' : 'doctor_asks';
}

function normalizeOutcome(raw: unknown, fallback: TimelineOutcome = 'pending'): TimelineOutcome {
  if (typeof raw === 'string' && VALID_OUTCOMES.has(raw)) {
    return raw as TimelineOutcome;
  }
  return fallback;
}

function isWeakSpotOutcome(outcome: TimelineOutcome): outcome is WeakSpotOutcome {
  return WEAK_SPOT_OUTCOMES.has(outcome);
}

interface CaseFactMeta {
  factId: string;
  order: number;
  stage: string;
  label: string;
  direction: FactDirection;
  maxPoints: number;
}

function buildCaseFactMetaMap(osceCase: OsceCase): Map<string, CaseFactMeta> {
  const map = new Map<string, CaseFactMeta>();
  const caseObj = asRecord(osceCase);
  const rawList =
    (Array.isArray(caseObj.facts) ? caseObj.facts : null) ??
    (Array.isArray(caseObj.items) ? caseObj.items : null) ??
    (Array.isArray(caseObj.checklist) ? caseObj.checklist : null) ??
    [];

  rawList.forEach((rawFact, idx) => {
    const fact = asRecord(rawFact);
    const factId = readString(fact, ['id', 'factId'], `fact_${idx + 1}`);
    const order = readNumber(fact, ['order', 'stepOrder', 'sequence'], idx + 1);
    const stage = readString(fact, ['stage', 'section', 'category'], 'Khác');
    const direction = normalizeDirection(fact.direction);
    const label = readString(
      fact,
      [
        'label',
        'title',
        'topic',
        'summary',
        'prompt',
        'patientQuestion',
        'patientPrompt',
        'description',
        'expectedInfo',
      ],
      `${stage} (#${order})`,
    );
    const maxPoints = readNumber(fact, ['maxPoints', 'points', 'weight', 'score'], 0);

    map.set(factId, {
      factId,
      order,
      stage,
      label,
      direction,
      maxPoints,
    });
  });

  return map;
}

function extractExpectedItems(
  record: OsceSessionRecord,
  osceCase: OsceCase,
  factMetaMap: Map<string, CaseFactMeta>,
): ExpectedSequenceItem[] {
  const snapshot = computeChecklistFromRecord(record, osceCase);
  const items: ExpectedSequenceItem[] = snapshot.map((rawItem, idx) => {
    const item = asRecord(rawItem);
    const nestedFact = asRecord(item.fact);
    const factId =
      readString(item, ['factId', 'id']) ||
      readString(nestedFact, ['id', 'factId'], `fact_${idx + 1}`);
    const meta = factMetaMap.get(factId);

    const order = readNumber(
      item,
      ['order', 'stepOrder'],
      meta?.order ?? readNumber(nestedFact, ['order'], idx + 1),
    );
    const stage = readString(
      item,
      ['stage', 'section'],
      meta?.stage ?? readString(nestedFact, ['stage'], 'Khác'),
    );
    const direction = normalizeDirection(
      item.direction ?? nestedFact.direction ?? meta?.direction,
    );
    const outcome = normalizeOutcome(item.outcome ?? item.status, 'pending');
    const awardedPoints = readNumber(
      item,
      ['awardedPoints', 'earnedPoints', 'pointsAwarded', 'score'],
      0,
    );
    const maxPoints = readNumber(
      item,
      ['maxPoints', 'points', 'weight'],
      meta?.maxPoints ?? readNumber(nestedFact, ['maxPoints', 'points'], 0),
    );
    const label = readString(
      item,
      ['label', 'title', 'topic', 'summary', 'prompt', 'patientQuestion', 'description'],
      meta?.label ?? `${stage} (#${order})`,
    );

    return {
      factId,
      order,
      stage,
      label,
      direction,
      outcome,
      awardedPoints,
      maxPoints,
    };
  });

  return items.sort((a, b) => a.order - b.order || a.factId.localeCompare(b.factId));
}

interface RawTouchedEvent {
  turnId: string;
  elapsedSec: number;
  factId: string;
  outcome?: TimelineOutcome;
  isPatientQuestion?: boolean;
  speaker: 'doctor' | 'patient' | 'system';
  excerpt?: string;
  sequenceIndex: number;
}

function getTurnSpeaker(turnObj: UnknownRecord): 'doctor' | 'patient' | 'system' {
  const raw = readString(turnObj, ['role', 'speaker', 'sender', 'actor']).toLowerCase();
  if (raw === 'doctor' || raw === 'bs' || raw === 'user' || raw === 'student') {
    return 'doctor';
  }
  if (raw === 'patient' || raw === 'bn' || raw === 'assistant') {
    return 'patient';
  }
  return 'system';
}

function getTurnText(turnObj: UnknownRecord): string {
  return readString(turnObj, ['text', 'content', 'message', 'utterance']);
}

function extractEventsFromTurn(turn: SessionTurn, turnIndex: number): RawTouchedEvent[] {
  const obj = asRecord(turn);
  const turnId = readString(obj, ['id', 'turnId'], `turn_${turnIndex + 1}`);
  const elapsedSec = readNumber(obj, ['elapsedSec', 'timestampSec', 'atSec', 'timeSec'], 0);
  const speaker = getTurnSpeaker(obj);
  const text = getTurnText(obj);
  const excerpt = text.length > 110 ? `${text.slice(0, 107).trimEnd()}...` : text || undefined;
  const turnIsPatientQuestion =
    readBoolean(obj, ['isPatientQuestion', 'isPatientPrompt']) ??
    readString(obj, ['kind', 'type']).toLowerCase() === 'patient_question';

  const events: RawTouchedEvent[] = [];
  const seenInTurn = new Set<string>();

  const pushEvent = (
    factId: string,
    outcome?: TimelineOutcome,
    isPatientQuestion?: boolean,
  ): void => {
    if (!factId) return;
    const dedupeKey = `${factId}::${outcome ?? ''}`;
    if (seenInTurn.has(dedupeKey)) return;
    seenInTurn.add(dedupeKey);
    events.push({
      turnId,
      elapsedSec,
      factId,
      outcome,
      isPatientQuestion: isPatientQuestion ?? (turnIsPatientQuestion || undefined),
      speaker,
      excerpt,
      sequenceIndex: events.length,
    });
  };

  // 1. Structured evaluation / match arrays on the turn
  const structuredArrayKeys = [
    'evaluations',
    'itemEvaluations',
    'rubricEvents',
    'rubricResults',
    'matches',
    'matchedFacts',
    'matchedItems',
    'scoredItems',
    'outcomes',
  ] as const;

  for (const key of structuredArrayKeys) {
    const rawList = obj[key];
    if (!Array.isArray(rawList)) continue;
    for (const entry of rawList) {
      if (typeof entry === 'string') {
        pushEvent(entry);
      } else if (typeof entry === 'object' && entry !== null) {
        const entryObj = asRecord(entry);
        const factId = readString(entryObj, ['factId', 'id', 'itemId']);
        const rawOutcome = entryObj.outcome ?? entryObj.status;
        const outcome =
          typeof rawOutcome === 'string' && VALID_OUTCOMES.has(rawOutcome)
            ? (rawOutcome as TimelineOutcome)
            : undefined;
        const entryIsPatientQ = readBoolean(entryObj, ['isPatientQuestion']);
        pushEvent(factId, outcome, entryIsPatientQ);
      }
    }
  }

  // 2. Outcome map on the turn (e.g. outcomesByFactId: Record<string, ItemOutcome>)
  const outcomesMap = asRecord(obj.outcomesByFactId ?? obj.itemOutcomes);
  for (const [factId, rawOutcome] of Object.entries(outcomesMap)) {
    if (typeof rawOutcome === 'string' && VALID_OUTCOMES.has(rawOutcome)) {
      pushEvent(factId, rawOutcome as TimelineOutcome);
    }
  }

  // 3. Array of fact IDs on the turn
  const idArrayKeys = ['matchedFactIds', 'factIds', 'triggeredFactIds'] as const;
  const rawFallbackOutcome = obj.outcome ?? obj.itemOutcome;
  const fallbackTurnOutcome =
    typeof rawFallbackOutcome === 'string' && VALID_OUTCOMES.has(rawFallbackOutcome)
      ? (rawFallbackOutcome as TimelineOutcome)
      : undefined;

  for (const key of idArrayKeys) {
    const rawIds = obj[key];
    if (!Array.isArray(rawIds)) continue;
    const isTriggerKey = key === 'triggeredFactIds';
    for (const id of rawIds) {
      if (typeof id === 'string') {
        pushEvent(id, isTriggerKey ? undefined : fallbackTurnOutcome, isTriggerKey || undefined);
      }
    }
  }

  // 4. Single fact ID fields on the turn
  const singleFactId = readString(obj, ['matchedFactId', 'factId']);
  if (singleFactId) {
    pushEvent(singleFactId, fallbackTurnOutcome);
  }

  const triggeredFactId = readString(obj, [
    'triggeredFactId',
    'patientQuestionFactId',
    'patientFactId',
    'questionFactId',
  ]);
  if (triggeredFactId) {
    pushEvent(triggeredFactId, fallbackTurnOutcome, true);
  }

  return events;
}

function extractTopLevelEvents(record: OsceSessionRecord): RawTouchedEvent[] {
  const recordObj = asRecord(record);
  const rawList =
    (Array.isArray(recordObj.rubricEvents) ? recordObj.rubricEvents : null) ??
    (Array.isArray(recordObj.events) ? recordObj.events : null) ??
    (Array.isArray(recordObj.evaluations) ? recordObj.evaluations : null) ??
    (Array.isArray(recordObj.itemEvents) ? recordObj.itemEvents : null) ??
    [];

  const events: RawTouchedEvent[] = [];
  rawList.forEach((entry, idx) => {
    const entryObj = asRecord(entry);
    const factId = readString(entryObj, ['factId', 'id', 'itemId']);
    if (!factId) return;
    const turnId = readString(entryObj, ['turnId', 'id'], `event_${idx + 1}`);
    const elapsedSec = readNumber(entryObj, ['elapsedSec', 'timestampSec', 'atSec'], 0);
    const rawOutcome = entryObj.outcome ?? entryObj.status;
    const outcome =
      typeof rawOutcome === 'string' && VALID_OUTCOMES.has(rawOutcome)
        ? (rawOutcome as TimelineOutcome)
        : undefined;
    const isPatientQuestion = readBoolean(entryObj, ['isPatientQuestion']);
    events.push({
      turnId,
      elapsedSec,
      factId,
      outcome,
      isPatientQuestion,
      speaker: getTurnSpeaker(entryObj),
      sequenceIndex: idx,
    });
  });

  return events;
}

/**
 * So sánh thứ tự chuẩn trong bảng kiểm (`expected`) với trình tự thực tế người học chạm tới (`actual`).
 */
export function buildSequenceComparison(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): SequenceComparisonResult {
  const factMetaMap = buildCaseFactMetaMap(osceCase);
  const expected = extractExpectedItems(record, osceCase, factMetaMap);
  const expectedById = new Map<string, ExpectedSequenceItem>();
  for (const item of expected) {
    expectedById.set(item.factId, item);
  }

  // Build ordered unique sequence of expected order numbers for accurate jump detection
  const expectedOrders = Array.from(new Set(expected.map((item) => item.order))).sort(
    (a, b) => a - b,
  );
  const orderToIndex = new Map<number, number>();
  expectedOrders.forEach((ord, idx) => {
    orderToIndex.set(ord, idx);
  });

  const recordObj = asRecord(record);
  const turns: SessionTurn[] = Array.isArray(recordObj.turns)
    ? (recordObj.turns as SessionTurn[])
    : [];

  let rawEvents: RawTouchedEvent[] = [];
  turns.forEach((turn, idx) => {
    const turnEvents = extractEventsFromTurn(turn, idx);
    rawEvents.push(...turnEvents);
  });

  if (rawEvents.length === 0) {
    rawEvents = extractTopLevelEvents(record);
  }

  // Avoid emitting a bare patient-trigger turn if a subsequent doctor turn actually evaluated the same factId
  const doctorEvaluatedFactIds = new Set<string>(
    rawEvents
      .filter((ev) => ev.speaker === 'doctor' || ev.outcome !== undefined)
      .map((ev) => ev.factId),
  );

  const filteredEvents = rawEvents.filter((ev) => {
    if (
      ev.speaker === 'patient' &&
      ev.outcome === undefined &&
      doctorEvaluatedFactIds.has(ev.factId)
    ) {
      return false;
    }
    return expectedById.has(ev.factId) || factMetaMap.has(ev.factId);
  });

  // Track previously encountered factIds to identify duplicates if turn didn't carry explicit outcome
  const seenFactIds = new Set<string>();
  let lastOrder: number | null = null;
  let lastOrderIdx: number | null = null;

  const actual: ActualSequenceStep[] = filteredEvents.map((ev) => {
    const exp = expectedById.get(ev.factId);
    const meta = factMetaMap.get(ev.factId);
    const order = exp?.order ?? meta?.order ?? 0;
    const stage = exp?.stage ?? meta?.stage ?? 'Khác';
    const label = exp?.label ?? meta?.label ?? `${stage} (#${order})`;
    const direction: FactDirection = exp?.direction ?? meta?.direction ?? 'doctor_asks';

    let outcome: TimelineOutcome;
    if (ev.outcome) {
      outcome = ev.outcome;
    } else if (seenFactIds.has(ev.factId)) {
      outcome = 'duplicate';
    } else {
      outcome = exp?.outcome ?? 'on_time';
    }
    seenFactIds.add(ev.factId);

    const isPatientQuestion = Boolean(ev.isPatientQuestion || direction === 'patient_asks');

    const currOrderIdx = orderToIndex.get(order) ?? null;
    let isJump = false;
    let jumpFromOrder: number | null = null;

    if (outcome !== 'duplicate') {
      if (lastOrder === null) {
        if (currOrderIdx !== null && currOrderIdx > 0) {
          isJump = true;
          jumpFromOrder = null;
        }
      } else if (order !== lastOrder) {
        if (currOrderIdx !== null && lastOrderIdx !== null) {
          if (currOrderIdx !== lastOrderIdx + 1) {
            isJump = true;
            jumpFromOrder = lastOrder;
          }
        } else if (order !== lastOrder + 1) {
          isJump = true;
          jumpFromOrder = lastOrder;
        }
      }

      lastOrder = order;
      lastOrderIdx = currOrderIdx;
    }

    return {
      turnId: ev.turnId,
      elapsedSec: ev.elapsedSec,
      factId: ev.factId,
      order,
      stage,
      label,
      direction,
      outcome,
      isJump,
      jumpFromOrder,
      isPatientQuestion,
      excerpt: ev.excerpt,
    };
  });

  const summary: SequenceComparisonSummary = {
    totalExpected: expected.length,
    onTimeCount: expected.filter((i) => i.outcome === 'on_time').length,
    skippedCount: expected.filter((i) => i.outcome === 'skipped').length,
    lateRecoveredCount: expected.filter((i) => i.outcome === 'late_recovered').length,
    outOfOrderCount: expected.filter((i) => i.outcome === 'out_of_order').length,
    duplicateCount: actual.filter((s) => s.outcome === 'duplicate').length,
    pendingCount: expected.filter((i) => i.outcome === 'pending').length,
    jumpCount: actual.filter((s) => s.isJump).length,
    patientQuestionTotal: expected.filter((i) => i.direction === 'patient_asks').length,
    patientQuestionMissed: expected.filter(
      (i) =>
        i.direction === 'patient_asks' && (i.outcome === 'skipped' || i.outcome === 'pending'),
    ).length,
    totalAwardedPoints: expected.reduce((acc, i) => acc + i.awardedPoints, 0),
    totalMaxPoints: expected.reduce((acc, i) => acc + i.maxPoints, 0),
  };

  return {
    expected,
    actual,
    summary,
  };
}

function resolveCaseById(
  casesById: Readonly<Record<string, OsceCase>> | ReadonlyMap<string, OsceCase>,
  caseId: string,
): OsceCase | undefined {
  if (casesById instanceof Map) {
    return casesById.get(caseId);
  }
  return (casesById as Readonly<Record<string, OsceCase>>)[caseId];
}

/**
 * Tổng hợp các mục bị `skipped`, `late_recovered`, `out_of_order`, hoặc `pending`
 * lặp lại nhiều nhất qua nhiều phiên `OsceSessionRecord[]`.
 */
export function computeWeakSpots(
  sessions: readonly OsceSessionRecord[],
  casesById: Readonly<Record<string, OsceCase>> | ReadonlyMap<string, OsceCase>,
  limit = 5,
): WeakSpotItem[] {
  if (!Array.isArray(sessions) || sessions.length === 0 || limit <= 0) {
    return [];
  }

  interface Accumulator {
    caseId: string;
    caseTitle: string;
    station?: number;
    factId: string;
    order: number;
    stage: string;
    label: string;
    direction: FactDirection;
    appearances: number;
    issueCount: number;
    breakdown: WeakSpotBreakdown;
  }

  const aggMap = new Map<string, Accumulator>();
  const factMetaCache = new Map<string, Map<string, CaseFactMeta>>();

  for (const session of sessions) {
    const sessionObj = asRecord(session);
    const caseId = readString(sessionObj, ['caseId']);
    if (!caseId) continue;

    const osceCase = resolveCaseById(casesById, caseId);
    if (!osceCase) continue;

    let factMetaMap = factMetaCache.get(caseId);
    if (!factMetaMap) {
      factMetaMap = buildCaseFactMetaMap(osceCase);
      factMetaCache.set(caseId, factMetaMap);
    }

    const caseObj = asRecord(osceCase);
    const caseTitle = readString(caseObj, ['title', 'name'], caseId);
    const station = readOptionalNumber(caseObj, ['station', 'stationNumber', 'stationId']);

    const expectedItems = extractExpectedItems(session, osceCase, factMetaMap);

    for (const item of expectedItems) {
      const key = `${caseId}::${item.factId}`;
      let acc = aggMap.get(key);
      if (!acc) {
        acc = {
          caseId,
          caseTitle,
          station,
          factId: item.factId,
          order: item.order,
          stage: item.stage,
          label: item.label,
          direction: item.direction,
          appearances: 0,
          issueCount: 0,
          breakdown: {
            skipped: 0,
            late_recovered: 0,
            out_of_order: 0,
            pending: 0,
          },
        };
        aggMap.set(key, acc);
      }

      acc.appearances += 1;
      if (isWeakSpotOutcome(item.outcome)) {
        acc.issueCount += 1;
        acc.breakdown[item.outcome] += 1;
      }
    }
  }

  const results: WeakSpotItem[] = [];

  for (const acc of aggMap.values()) {
    if (acc.issueCount === 0) continue;

    let dominantOutcome: WeakSpotOutcome = 'skipped';
    let maxCount = -1;
    for (const candidate of OUTCOME_SEVERITY_ORDER) {
      const count = acc.breakdown[candidate];
      if (count > maxCount) {
        maxCount = count;
        dominantOutcome = candidate;
      }
    }

    results.push({
      caseId: acc.caseId,
      caseTitle: acc.caseTitle,
      station: acc.station,
      factId: acc.factId,
      order: acc.order,
      stage: acc.stage,
      label: acc.label,
      direction: acc.direction,
      appearances: acc.appearances,
      issueCount: acc.issueCount,
      issueRate: acc.appearances > 0 ? acc.issueCount / acc.appearances : 0,
      breakdown: acc.breakdown,
      dominantOutcome,
    });
  }

  results.sort((a, b) => {
    if (b.issueCount !== a.issueCount) return b.issueCount - a.issueCount;
    if (b.issueRate !== a.issueRate) return b.issueRate - a.issueRate;
    const missedDiff =
      b.breakdown.skipped + b.breakdown.pending - (a.breakdown.skipped + a.breakdown.pending);
    if (missedDiff !== 0) return missedDiff;
    if (a.order !== b.order) return a.order - b.order;
    return `${a.caseId}::${a.factId}`.localeCompare(`${b.caseId}::${b.factId}`);
  });

  return results.slice(0, Math.floor(limit));
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(normalizedText: string, phrase: string): boolean {
  const regex = new RegExp(`(?:^|\\s)${escapeRegExp(phrase)}(?:\\s|$)`);
  return regex.test(normalizedText);
}

function stripReassuranceExclusions(normalizedText: string): string {
  let cleaned = normalizedText;
  for (const phrase of REASSURANCE_EXCLUSIONS) {
    const regex = new RegExp(`(?:^|\\s)${escapeRegExp(phrase)}(?=\\s|$)`, 'g');
    cleaned = cleaned.replace(regex, ' ');
  }
  return cleaned.replace(/\s+/g, ' ').trim();
}

function matchesClosedEnding(normalizedText: string): string | null {
  const tokens = normalizedText.split(' ').filter(Boolean);
  if (tokens.length === 0) return null;

  // Strip up to 2 trailing polite particles (e.g. "khong a", "chua bac")
  let endIdx = tokens.length - 1;
  let stripped = 0;
  while (endIdx > 0 && stripped < 2 && POLITE_TRAILING_PARTICLES.has(tokens[endIdx])) {
    endIdx -= 1;
    stripped += 1;
  }

  const finalToken = tokens[endIdx];
  for (const closedEnd of CLOSED_ENDING_TOKENS) {
    if (finalToken === closedEnd) {
      return closedEnd;
    }
  }
  return null;
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Thống kê phong cách đặt câu hỏi của BS dựa strictly trên rule từ khóa tiếng Việt minh bạch.
 */
export function analyzeCommunicationStyle(record: OsceSessionRecord): CommunicationStyleStats {
  const recordObj = asRecord(record);
  const turns: SessionTurn[] = Array.isArray(recordObj.turns)
    ? (recordObj.turns as SessionTurn[])
    : [];

  let totalDoctorTurns = 0;
  let totalWords = 0;
  let totalChars = 0;
  let openQuestionCount = 0;
  let closedQuestionCount = 0;
  let statementOrOtherCount = 0;

  const matchedOpenSet = new Set<string>();
  const matchedClosedSet = new Set<string>();

  for (const turn of turns) {
    const turnObj = asRecord(turn);
    if (getTurnSpeaker(turnObj) !== 'doctor') continue;

    const rawText = getTurnText(turnObj);
    if (!rawText) continue;

    totalDoctorTurns += 1;
    totalChars += rawText.length;
    const words = rawText.split(/\s+/).filter(Boolean);
    totalWords += words.length;

    const normalizedRaw = normalizeAnswer(rawText)
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const cleaned = stripReassuranceExclusions(normalizedRaw);

    let matchedOpen: string | null = null;
    for (const phrase of OPEN_QUESTION_PHRASES) {
      if (containsWholePhrase(cleaned, phrase)) {
        matchedOpen = phrase;
        break;
      }
    }
    if (!matchedOpen) {
      for (const token of OPEN_QUESTION_TOKENS) {
        if (containsWholePhrase(cleaned, token)) {
          matchedOpen = token;
          break;
        }
      }
    }

    if (matchedOpen) {
      openQuestionCount += 1;
      matchedOpenSet.add(matchedOpen);
      continue;
    }

    let matchedClosed: string | null = null;
    for (const phrase of CLOSED_QUESTION_PHRASES) {
      if (containsWholePhrase(cleaned, phrase)) {
        matchedClosed = phrase;
        break;
      }
    }
    if (!matchedClosed) {
      matchedClosed = matchesClosedEnding(cleaned);
    }

    if (matchedClosed) {
      closedQuestionCount += 1;
      matchedClosedSet.add(matchedClosed);
    } else {
      statementOrOtherCount += 1;
    }
  }

  const totalQuestions = openQuestionCount + closedQuestionCount;

  return {
    totalDoctorTurns,
    avgWordCount: totalDoctorTurns > 0 ? roundOneDecimal(totalWords / totalDoctorTurns) : 0,
    avgCharCount: totalDoctorTurns > 0 ? roundOneDecimal(totalChars / totalDoctorTurns) : 0,
    openQuestionCount,
    closedQuestionCount,
    statementOrOtherCount,
    openQuestionRatio: totalQuestions > 0 ? openQuestionCount / totalQuestions : 0,
    closedQuestionRatio: totalQuestions > 0 ? closedQuestionCount / totalQuestions : 0,
    matchedOpenKeywords: Array.from(matchedOpenSet),
    matchedClosedKeywords: Array.from(matchedClosedSet),
    disclaimer: COMMUNICATION_STYLE_DISCLAIMER,
  };
}

import type { ItemOutcome, OsceCase, RubricConfig } from '../../types/osce';
import { normalizeAnswer } from '../../utils/matching';

export interface VariantMatch {
  factId: string;
  order: number;
  score: number; // 0..1
  confidence: 'high' | 'medium' | 'low';
  explanation: string;
  matchedClause: string;
}

export interface VariantTurnReport {
  doctorMessage: string;
  matched: VariantMatch[];
  outOfScript: boolean;
  ambiguousFactIds?: string[];
  patientReply: string;
  triggeredPatientQuestionId: string | null;
  answeredPatientQuestionId: string | null;
  outcomes: Array<{
    factId: string;
    outcome: ItemOutcome;
    awardedPoints: number;
    maxPoints: number;
    reason: string;
  }>;
  totalScore: number;
  maxScore: number;
  sequenceAccuracy: number | null;
}

export interface VariantState {
  osceCase: OsceCase;
  rubricConfig: RubricConfig;
  activePatientQuestionId: string | null;
  triggeredPatientQuestionIds: string[];
  highestOrderReached: number;
  itemOutcomes: Record<
    string,
    {
      outcome: ItemOutcome;
      awardedPoints: number;
      maxPoints: number;
      askCount: number;
      skippedAfterOrder?: number;
    }
  >;
  turnCount: number;
}

export const VARIANT_NAME = 'C_Context_Aware_Dialogue';

// ---------------------------------------------------------------------------
// Internal normalized types (zero `any`, strict-mode safe against OsceCase)
// ---------------------------------------------------------------------------

type FactDirection = 'doctor_asks' | 'patient_asks';
type LatePolicyMode = 'deduct' | 'ignore' | 'full';

interface NormalizedFact {
  id: string;
  order: number;
  direction: FactDirection;
  label: string;
  maxPoints: number;
  acceptedPhrases: string[];
  requiredIdeaGroups: string[][];
  forbiddenPhrases: string[];
  patientReply: string;
  patientQuestion: string;
  patientFollowUpReply: string;
  triggerAfterFactIds: string[];
  triggerAtOrder: number | null;
}

interface NormalizedCase {
  facts: NormalizedFact[];
  outOfScriptReply: string;
}

interface NormalizedRubric {
  latePolicy: LatePolicyMode;
  lateCreditRatio: number;
  outOfOrderCreditRatio: number;
  matchThreshold: number;
}

interface ClauseCandidate {
  fact: NormalizedFact;
  clause: string;
  clauseIndex: number;
  rawScore: number;
  adjustedScore: number;
  contextDelta: number;
  contextNote: string;
  matchedPattern: string;
  isActivePatientTarget: boolean;
  isDuplicate: boolean;
}

// ---------------------------------------------------------------------------
// Constants & Vietnamese linguistic utilities
// ---------------------------------------------------------------------------

const DEFAULT_MATCH_THRESHOLD = 0.58;
const DEFAULT_LATE_CREDIT_RATIO = 0.5;
const DEFAULT_OUT_OF_ORDER_CREDIT_RATIO = 1.0;

// Controlled context signals (Variant C core design)
const ACTIVE_PATIENT_BOOST = 0.06;
const MIN_RAW_EVIDENCE_ACTIVE_PATIENT = 0.54;
const NEXT_EXPECTED_ORDER_BOOST = 0.07; // strictly <= 0.08
const MIN_RAW_EVIDENCE_NEXT_ORDER = 0.51;
const DUPLICATE_SOFT_PENALTY = 0.1;
const AMBIGUITY_SCORE_GAP = 0.05;
const AMBIGUITY_MIN_SCORE = 0.56;

const DEFAULT_OUT_OF_SCRIPT_REPLY =
  'Xin lỗi bác sĩ, tôi chưa rõ ý bác sĩ lắm, bác sĩ hỏi lại cụ thể hơn giúp tôi ạ.';

const DEFAULT_PATIENT_ACK_REPLY =
  'Vâng, cảm ơn bác sĩ đã giải thích rõ cho tôi ạ.';

const VIETNAMESE_FILLER_TOKENS = new Set<string>([
  'a',
  'ạ',
  'nhe',
  'nhé',
  'nha',
  'oi',
  'ơi',
  'vang',
  'vâng',
  'da',
  'dạ',
  'bac',
  'bác',
  'co',
  'cô',
  'chu',
  'chú',
  'anh',
  'chi',
  'chị',
  'ong',
  'ông',
  'ba',
  'bà',
  'toi',
  'tôi',
  'minh',
  'mình',
  'em',
  'si',
  'sĩ',
  'cho',
  'hoi',
  'hỏi',
  'them',
  'thêm',
  'giup',
  'giúp',
  'voi',
  'với',
  'la',
  'là',
  'thi',
  'thì',
  'ma',
  'mà',
  'va',
  'và',
  'cua',
  'của',
  'nay',
  'này',
  'do',
  'đó',
  'kia',
  'the',
  'thế',
  'nao',
  'nào',
  'duoc',
  'được',
  'khong',
  'không',
]);

const VIETNAMESE_NEGATION_TOKENS = new Set<string>([
  'khong',
  'chua',
  'chang',
  'dung',
  'tranh',
  'khoi',
  'cam',
]);

// Preserve diacritic distinction so "đúng" (affirmative) and "đừng" (negation) never collide
const DIACRITIC_NEGATION_WORDS = new Set<string>([
  'không',
  'chưa',
  'chẳng',
  'đừng',
  'tránh',
  'khỏi',
  'cấm',
  'ko',
  'k',
]);

const DIACRITIC_AFFIRMATION_WORDS = new Set<string>([
  'đúng',
  'được',
  'có',
  'vâng',
  'dạ',
  'phải',
  'rồi',
  'cần',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function readNumber(record: Record<string, unknown>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const val = record[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function readStringArray(record: Record<string, unknown>, keys: readonly string[]): string[] {
  const collected: string[] = [];
  for (const key of keys) {
    const val = record[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      collected.push(val.trim());
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim().length > 0) {
          collected.push(item.trim());
        }
      }
    }
  }
  return collected;
}

function stripDiacriticsLower(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalNormalize(text: string): string {
  const primary = normalizeAnswer(text);
  return stripDiacriticsLower(primary);
}

function tokenizeKeepDiacritics(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 0);
}

function tokenizeCanonical(text: string): string[] {
  const norm = canonicalNormalize(text);
  return norm.length > 0 ? norm.split(' ') : [];
}

function expandParentheticalAndSlashVariants(rawPhrase: string): string[] {
  const trimmed = rawPhrase.trim();
  if (!trimmed) return [];

  let expansions: string[] = [trimmed];
  const parenRegex = /\(([^()]+)\)/;

  let guard = 0;
  while (guard < 6) {
    guard += 1;
    let changed = false;
    const next: string[] = [];
    for (const current of expansions) {
      const match = parenRegex.exec(current);
      if (!match) {
        next.push(current);
        continue;
      }
      changed = true;
      const before = current.slice(0, match.index);
      const after = current.slice(match.index + match[0].length);
      const innerOptions = match[1]
        .split(/[\/|;,]/)
        .map((part) => part.trim())
        .filter((part) => part.length > 0);

      const omitted = `${before} ${after}`.replace(/\s+/g, ' ').trim();
      if (omitted) next.push(omitted);

      for (const opt of innerOptions) {
        const included = `${before} ${opt} ${after}`.replace(/\s+/g, ' ').trim();
        if (included) next.push(included);
      }
    }
    expansions = next;
    if (!changed) break;
  }

  const results: string[] = [];
  const seen = new Set<string>();
  for (const exp of expansions) {
    const parts = exp
      .split(/\s*\|\s*|\s+\/\s+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    for (const part of parts) {
      const key = canonicalNormalize(part);
      if (key && !seen.has(key)) {
        seen.add(key);
        results.push(part);
      }
    }
  }
  return results;
}

function extractRequiredIdeaGroups(record: Record<string, unknown>): string[][] {
  const groups: string[][] = [];
  const groupKeys = [
    'requiredIdeas',
    'requiredGroups',
    'allOf',
    'mustInclude',
    'ideaGroups',
    'requiredKeywords',
  ] as const;

  for (const key of groupKeys) {
    const raw = record[key];
    if (!Array.isArray(raw)) continue;

    for (const entry of raw) {
      if (typeof entry === 'string' && entry.trim().length > 0) {
        const expanded = expandParentheticalAndSlashVariants(entry);
        if (expanded.length > 0) groups.push(expanded);
      } else if (Array.isArray(entry)) {
        const expandedList: string[] = [];
        for (const item of entry) {
          if (typeof item === 'string' && item.trim().length > 0) {
            expandedList.push(...expandParentheticalAndSlashVariants(item));
          }
        }
        if (expandedList.length > 0) groups.push(expandedList);
      } else if (isRecord(entry)) {
        const isOptional = entry['required'] === false || entry['optional'] === true;
        if (isOptional) continue;
        const phrases = readStringArray(entry, [
          'phrases',
          'acceptedPhrases',
          'keywords',
          'variants',
          'synonyms',
          'patterns',
          'anyOf',
          'text',
          'label',
        ]);
        const expandedList: string[] = [];
        for (const p of phrases) {
          expandedList.push(...expandParentheticalAndSlashVariants(p));
        }
        if (expandedList.length > 0) groups.push(expandedList);
      }
    }
  }
  return groups;
}

function extractCaseModel(osceCase: OsceCase): NormalizedCase {
  const rawCase = osceCase as unknown as Record<string, unknown>;
  const rawListCandidate =
    rawCase['facts'] ??
    rawCase['items'] ??
    rawCase['checklist'] ??
    rawCase['steps'] ??
    rawCase['checklistItems'];

  const rawFacts = Array.isArray(rawListCandidate) ? rawListCandidate : [];
  const facts: NormalizedFact[] = [];

  for (let idx = 0; idx < rawFacts.length; idx += 1) {
    const entry = rawFacts[idx];
    if (!isRecord(entry)) continue;

    const id = readString(entry, ['id', 'factId', 'key']) || `fact_${idx + 1}`;
    const order = readNumber(entry, ['order', 'stepOrder', 'sequence', 'index']) ?? idx + 1;
    const rawDirection = readString(entry, ['direction', 'speakerDirection', 'turnDirection']);
    const direction: FactDirection =
      rawDirection === 'patient_asks' ? 'patient_asks' : 'doctor_asks';

    const label =
      readString(entry, ['label', 'labelVi', 'title', 'name', 'description', 'prompt']) ||
      `Mục #${order}`;

    const maxPoints =
      readNumber(entry, ['maxPoints', 'points', 'score', 'weight']) ?? 1;

    const rawPhrases = readStringArray(entry, [
      'acceptedPhrases',
      'acceptedAnswers',
      'acceptedDoctorPhrases',
      'expectedDoctorAnswers',
      'doctorQuestionPatterns',
      'doctorAnswerPatterns',
      'patterns',
      'matchPhrases',
      'keywords',
      'synonyms',
      'examples',
      'anyOf',
      'shortReplyPatterns',
      'doctorPrompts',
    ]);

    const acceptedPhrases: string[] = [];
    const seenPhraseKeys = new Set<string>();
    for (const rawPhrase of rawPhrases) {
      for (const variant of expandParentheticalAndSlashVariants(rawPhrase)) {
        const key = canonicalNormalize(variant);
        if (key && !seenPhraseKeys.has(key)) {
          seenPhraseKeys.add(key);
          acceptedPhrases.push(variant);
        }
      }
    }

    const requiredIdeaGroups = extractRequiredIdeaGroups(entry);
    const forbiddenPhrases = readStringArray(entry, [
      'forbiddenPhrases',
      'excludePhrases',
      'negativeKeywords',
      'antiPatterns',
      'wrongAnswers',
    ]);

    const patientReply = readString(entry, [
      'patientReply',
      'patientResponse',
      'reply',
      'response',
      'patientAnswer',
      'answer',
      'scriptReply',
      'patientSays',
    ]);

    const patientQuestion = readString(entry, [
      'patientQuestion',
      'patientPrompt',
      'patientUtterance',
      'question',
      'triggerMessage',
      'patientSays',
      'prompt',
    ]);

    const patientFollowUpReply =
      readString(entry, [
        'patientFollowUpReply',
        'patientAckReply',
        'afterAnswerReply',
        'ackReply',
        'patientReply',
        'patientResponse',
        'reply',
      ]) || DEFAULT_PATIENT_ACK_REPLY;

    let triggerAfterFactIds = readStringArray(entry, ['triggerAfterFactIds', 'afterFactIds']);
    let triggerAtOrder = readNumber(entry, ['triggerAtOrder', 'atOrder']);

    const nestedTrigger = entry['trigger'];
    if (isRecord(nestedTrigger)) {
      if (triggerAfterFactIds.length === 0) {
        triggerAfterFactIds = readStringArray(nestedTrigger, [
          'triggerAfterFactIds',
          'afterFactIds',
        ]);
      }
      if (triggerAtOrder === null) {
        triggerAtOrder = readNumber(nestedTrigger, ['triggerAtOrder', 'atOrder']);
      }
    }

    facts.push({
      id,
      order,
      direction,
      label,
      maxPoints: maxPoints >= 0 ? maxPoints : 0,
      acceptedPhrases,
      requiredIdeaGroups,
      forbiddenPhrases,
      patientReply,
      patientQuestion: patientQuestion || patientReply || label,
      patientFollowUpReply,
      triggerAfterFactIds,
      triggerAtOrder,
    });
  }

  facts.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  let outOfScriptReply = readString(rawCase, [
    'outOfScriptReply',
    'fallbackReply',
    'defaultPatientReply',
    'offScriptReply',
  ]);
  if (!outOfScriptReply && isRecord(rawCase['patient'])) {
    outOfScriptReply = readString(rawCase['patient'], [
      'outOfScriptReply',
      'fallbackReply',
      'defaultReply',
    ]);
  }

  return {
    facts,
    outOfScriptReply: outOfScriptReply || DEFAULT_OUT_OF_SCRIPT_REPLY,
  };
}

function extractRubricConfig(rubricConfig: RubricConfig): NormalizedRubric {
  const raw = rubricConfig as unknown as Record<string, unknown>;
  const rawLatePolicy = readString(raw, ['latePolicy', 'lateRecoveryPolicy']);
  const latePolicy: LatePolicyMode =
    rawLatePolicy === 'ignore' || rawLatePolicy === 'full' || rawLatePolicy === 'deduct'
      ? rawLatePolicy
      : 'deduct';

  let lateCreditRatio = DEFAULT_LATE_CREDIT_RATIO;
  const creditVal = readNumber(raw, [
    'lateCreditRatio',
    'lateMultiplier',
    'lateRecoveredMultiplier',
    'lateRecoveredRatio',
  ]);
  const penaltyVal = readNumber(raw, [
    'lateDeductionRatio',
    'latePenaltyRatio',
    'deductionRatio',
    'latePenalty',
  ]);
  if (creditVal !== null && creditVal >= 0 && creditVal <= 1) {
    lateCreditRatio = creditVal;
  } else if (penaltyVal !== null && penaltyVal >= 0 && penaltyVal <= 1) {
    lateCreditRatio = 1 - penaltyVal;
  }

  let outOfOrderCreditRatio = DEFAULT_OUT_OF_ORDER_CREDIT_RATIO;
  const oooCredit = readNumber(raw, ['outOfOrderCreditRatio', 'outOfOrderMultiplier']);
  const oooPenalty = readNumber(raw, ['outOfOrderPenaltyRatio', 'outOfOrderDeductionRatio']);
  if (oooCredit !== null && oooCredit >= 0 && oooCredit <= 1) {
    outOfOrderCreditRatio = oooCredit;
  } else if (oooPenalty !== null && oooPenalty >= 0 && oooPenalty <= 1) {
    outOfOrderCreditRatio = 1 - oooPenalty;
  }

  const thresholdVal = readNumber(raw, ['matchThreshold', 'minMatchScore', 'similarityThreshold']);
  const matchThreshold =
    thresholdVal !== null && thresholdVal > 0 && thresholdVal <= 1
      ? thresholdVal
      : DEFAULT_MATCH_THRESHOLD;

  return {
    latePolicy,
    lateCreditRatio,
    outOfOrderCreditRatio,
    matchThreshold,
  };
}

// ---------------------------------------------------------------------------
// Clause segmentation & Vietnamese similarity scoring
// ---------------------------------------------------------------------------

function splitIntoClauses(message: string): string[] {
  const cleaned = message.trim();
  if (!cleaned) return [];

  const primarySegments = cleaned
    .split(/[.?!;\n]+/)
    .map((seg) => seg.trim())
    .filter((seg) => seg.length > 0);

  const clauses: string[] = [];
  const connectorRegex =
    /\s*,\s*|\s+(?:ngoài ra|tiện thể|bên cạnh đó|còn nữa|cho hỏi thêm|thêm nữa)\s+/i;

  for (const seg of primarySegments) {
    const subParts = seg
      .split(connectorRegex)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    if (subParts.length <= 1) {
      clauses.push(seg);
      continue;
    }

    let buffer = '';
    for (const part of subParts) {
      const tokenCount = tokenizeCanonical(part).length;
      if (buffer.length > 0 && tokenCount <= 1 && !hasPolaritySignal(part)) {
        buffer = `${buffer}, ${part}`;
      } else {
        if (buffer.length > 0) clauses.push(buffer);
        buffer = part;
      }
    }
    if (buffer.length > 0) clauses.push(buffer);
  }

  return clauses.length > 0 ? clauses : [cleaned];
}

function hasNegation(text: string): boolean {
  const diacriticTokens = tokenizeKeepDiacritics(text);
  const canonicalTokens = tokenizeCanonical(text);

  for (let i = 0; i < diacriticTokens.length; i += 1) {
    const rawTok = diacriticTokens[i];
    const normTok = canonicalTokens[i] ?? '';

    const isTrailingQuestionParticle =
      (normTok === 'khong' || normTok === 'chua') &&
      (i === diacriticTokens.length - 1 ||
        (i === diacriticTokens.length - 2 &&
          (canonicalTokens[i + 1] === 'a' ||
            canonicalTokens[i + 1] === 'bac' ||
            canonicalTokens[i + 1] === 'nhi' ||
            canonicalTokens[i + 1] === 'nhe')));

    if (isTrailingQuestionParticle) {
      continue;
    }

    if (DIACRITIC_NEGATION_WORDS.has(rawTok)) {
      return true;
    }

    if (normTok === 'dung') {
      if (rawTok === 'đừng') return true;
      continue;
    }

    if (VIETNAMESE_NEGATION_TOKENS.has(normTok)) {
      return true;
    }
  }
  return false;
}

function hasPolaritySignal(text: string): boolean {
  if (hasNegation(text)) return true;
  const tokens = tokenizeKeepDiacritics(text);
  return tokens.some((tok) => DIACRITIC_AFFIRMATION_WORDS.has(tok));
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev: number[] = new Array<number>(b.length + 1);
  const curr: number[] = new Array<number>(b.length + 1);

  for (let j = 0; j <= b.length; j += 1) {
    prev[j] = j;
  }

  for (let i = 1; i <= a.length; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j += 1) {
      prev[j] = curr[j];
    }
  }
  return prev[b.length];
}

function charBigramDice(a: string, b: string): number {
  const s1 = a.replace(/\s+/g, '');
  const s2 = b.replace(/\s+/g, '');
  if (s1.length < 2 || s2.length < 2) {
    return s1 === s2 && s1.length > 0 ? 1 : 0;
  }
  const counts = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i += 1) {
    const bg = s1.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i += 1) {
    const bg = s2.slice(i, i + 2);
    const available = counts.get(bg) ?? 0;
    if (available > 0) {
      intersection += 1;
      counts.set(bg, available - 1);
    }
  }
  return (2 * intersection) / (s1.length - 1 + (s2.length - 1));
}

function containsWholePhrase(haystackNorm: string, needleNorm: string): boolean {
  if (!haystackNorm || !needleNorm) return false;
  return ` ${haystackNorm} `.includes(` ${needleNorm} `);
}

function filterContentTokens(tokens: string[]): string[] {
  const filtered = tokens.filter((t) => !VIETNAMESE_FILLER_TOKENS.has(t));
  return filtered.length > 0 ? filtered : tokens;
}

function arePatternsLexicallyDisjoint(patternA: string, patternB: string): boolean {
  const normA = canonicalNormalize(patternA);
  const normB = canonicalNormalize(patternB);
  if (!normA || !normB) return false;
  if (normA === normB) return false;
  if (containsWholePhrase(normA, normB) || containsWholePhrase(normB, normA)) {
    return false;
  }

  const tokensA = filterContentTokens(normA.split(' '));
  const tokensB = filterContentTokens(normB.split(' '));
  const setA = new Set(tokensA);
  let shared = 0;
  for (const t of tokensB) {
    if (setA.has(t)) shared += 1;
  }
  const minSize = Math.min(tokensA.length, tokensB.length);
  return minSize > 0 ? shared / minSize < 0.5 : true;
}

function scoreSinglePhrase(clause: string, pattern: string): number {
  const normClause = canonicalNormalize(clause);
  const normPattern = canonicalNormalize(pattern);
  if (!normClause || !normPattern) return 0;

  const clauseNeg = hasNegation(clause);
  const patternNeg = hasNegation(pattern);
  const polarityMismatch = clauseNeg !== patternNeg;

  // 1. Exact normalized match
  if (normClause === normPattern) {
    if (polarityMismatch) return 0.25;
    return 1.0;
  }

  // 2. Whole-word substring containment
  if (containsWholePhrase(normClause, normPattern)) {
    if (polarityMismatch) return 0.28;
    const patternLen = normPattern.split(' ').length;
    const clauseLen = normClause.split(' ').length;
    const coverageRatio = Math.min(1, patternLen / Math.max(1, clauseLen));
    const base = patternLen === 1 && clauseLen > 4 ? 0.72 : 0.9;
    return clamp01(base + coverageRatio * 0.08);
  }

  // 3. Reverse containment (compact clause is a core subset of a verbose pattern)
  const clauseAllTokens = normClause.split(' ');
  const patternAllTokens = normPattern.split(' ');
  if (
    clauseAllTokens.length >= 2 &&
    containsWholePhrase(normPattern, normClause) &&
    clauseAllTokens.length / patternAllTokens.length >= 0.6
  ) {
    if (polarityMismatch) return 0.28;
    return clamp01(0.76 + (clauseAllTokens.length / patternAllTokens.length) * 0.14);
  }

  // 4. Content-token recall + fuzzy typo tolerance + bigram similarity
  const clauseContent = filterContentTokens(clauseAllTokens);
  const patternContent = filterContentTokens(patternAllTokens);
  if (patternContent.length === 0 || clauseContent.length === 0) return 0;

  let matchedWeight = 0;
  let lastMatchedIdx = -1;
  let orderedHits = 0;

  for (const pTok of patternContent) {
    let bestTokScore = 0;
    let bestIdx = -1;

    for (let i = 0; i < clauseContent.length; i += 1) {
      const cTok = clauseContent[i];
      if (cTok === pTok) {
        bestTokScore = 1.0;
        bestIdx = i;
        break;
      }
      if (pTok.length >= 4 && cTok.length >= 4) {
        const dist = levenshteinDistance(pTok, cTok);
        const maxLen = Math.max(pTok.length, cTok.length);
        if (dist <= 1 && maxLen >= 4) {
          const fuzzyScore = 0.85;
          if (fuzzyScore > bestTokScore) {
            bestTokScore = fuzzyScore;
            bestIdx = i;
          }
        } else if (dist === 2 && maxLen >= 7) {
          const fuzzyScore = 0.72;
          if (fuzzyScore > bestTokScore) {
            bestTokScore = fuzzyScore;
            bestIdx = i;
          }
        }
      }
    }

    matchedWeight += bestTokScore;
    if (bestIdx > lastMatchedIdx && bestTokScore >= 0.7) {
      orderedHits += 1;
      lastMatchedIdx = bestIdx;
    }
  }

  const patternRecall = matchedWeight / patternContent.length;
  const orderCoherence =
    patternContent.length > 1 ? orderedHits / patternContent.length : patternRecall;
  const dice = charBigramDice(clauseContent.join(' '), patternContent.join(' '));

  let score = patternRecall * 0.72 + orderCoherence * 0.14 + dice * 0.14;

  // Guard: single-token pattern must not pass on weak character overlap alone
  if (patternContent.length === 1 && matchedWeight < 0.8) {
    score = Math.min(score, 0.42);
  }

  if (polarityMismatch) {
    score *= 0.35;
  }

  return clamp01(score);
}

function scoreAndExpression(clause: string, phrase: string): number {
  if (!phrase.includes('+') && !phrase.includes('&')) {
    return scoreSinglePhrase(clause, phrase);
  }
  const requiredParts = phrase
    .split(/[+&]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (requiredParts.length <= 1) {
    return scoreSinglePhrase(clause, phrase);
  }

  const partScores = requiredParts.map((part) => scoreSinglePhrase(clause, part));
  const minPart = Math.min(...partScores);
  const avgPart = partScores.reduce((acc, s) => acc + s, 0) / partScores.length;
  if (minPart < 0.55) {
    return clamp01(minPart * 0.75);
  }
  return clamp01(minPart * 0.45 + avgPart * 0.55);
}

function evaluateFactAgainstText(
  fact: NormalizedFact,
  text: string,
): { rawScore: number; matchedPattern: string } {
  const normText = canonicalNormalize(text);
  if (!normText) return { rawScore: 0, matchedPattern: '' };

  for (const forbidden of fact.forbiddenPhrases) {
    const normForbidden = canonicalNormalize(forbidden);
    if (normForbidden && containsWholePhrase(normText, normForbidden)) {
      return { rawScore: 0, matchedPattern: '' };
    }
  }

  let groupScore = 0;
  let groupDesc = '';
  if (fact.requiredIdeaGroups.length > 0) {
    const bestPerGroup: Array<{ score: number; phrase: string }> = [];
    for (const group of fact.requiredIdeaGroups) {
      let bestGScore = 0;
      let bestGPhrase = '';
      for (const variant of group) {
        const s = scoreAndExpression(text, variant);
        if (s > bestGScore) {
          bestGScore = s;
          bestGPhrase = variant;
        }
      }
      bestPerGroup.push({ score: bestGScore, phrase: bestGPhrase });
    }

    const minGroupScore = Math.min(...bestPerGroup.map((g) => g.score));
    const avgGroupScore =
      bestPerGroup.reduce((sum, g) => sum + g.score, 0) / bestPerGroup.length;

    if (minGroupScore < 0.55) {
      groupScore = clamp01(minGroupScore * 0.72);
    } else {
      groupScore = clamp01(minGroupScore * 0.4 + avgGroupScore * 0.6);
    }
    groupDesc = bestPerGroup.map((g) => g.phrase).filter(Boolean).join(' + ');
  }

  let bestPhraseScore = 0;
  let bestPhrase = '';
  for (const phrase of fact.acceptedPhrases) {
    const s = scoreAndExpression(text, phrase);
    if (s > bestPhraseScore) {
      bestPhraseScore = s;
      bestPhrase = phrase;
    }
  }

  if (fact.requiredIdeaGroups.length > 0) {
    if (groupScore >= 0.55) {
      if (bestPhraseScore > groupScore) {
        return { rawScore: bestPhraseScore, matchedPattern: bestPhrase };
      }
      return { rawScore: groupScore, matchedPattern: groupDesc };
    }
    if (bestPhraseScore >= 0.88) {
      return { rawScore: bestPhraseScore, matchedPattern: bestPhrase };
    }
    return { rawScore: Math.min(groupScore, 0.5), matchedPattern: groupDesc };
  }

  return { rawScore: bestPhraseScore, matchedPattern: bestPhrase };
}

// ---------------------------------------------------------------------------
// Context & Rubric Helpers
// ---------------------------------------------------------------------------

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return Number(value.toFixed(4));
}

function roundPoints(value: number): number {
  return Number(value.toFixed(2));
}

function toConfidence(score: number): 'high' | 'medium' | 'low' {
  if (score >= 0.8) return 'high';
  if (score >= 0.65) return 'medium';
  return 'low';
}

function isCompletedOutcome(outcome: ItemOutcome | undefined): boolean {
  return outcome === 'on_time' || outcome === 'out_of_order' || outcome === 'late_recovered';
}

function findNextExpectedDoctorOrder(
  facts: NormalizedFact[],
  state: VariantState,
): number | null {
  const doctorFacts = facts.filter((f) => f.direction === 'doctor_asks');
  const upcoming = doctorFacts.find(
    (f) =>
      f.order > state.highestOrderReached &&
      !isCompletedOutcome(state.itemOutcomes[f.id]?.outcome) &&
      state.itemOutcomes[f.id]?.outcome !== 'skipped',
  );
  if (upcoming) return upcoming.order;

  const remaining = doctorFacts.find(
    (f) => !isCompletedOutcome(state.itemOutcomes[f.id]?.outcome),
  );
  return remaining ? remaining.order : null;
}

function calculateLateRecoveryPoints(maxPoints: number, rubric: NormalizedRubric): number {
  if (rubric.latePolicy === 'full') return roundPoints(maxPoints);
  if (rubric.latePolicy === 'ignore') return 0;
  return roundPoints(maxPoints * rubric.lateCreditRatio);
}

function describeLatePolicyVi(
  fact: NormalizedFact,
  awarded: number,
  rubric: NormalizedRubric,
): string {
  const action = fact.direction === 'patient_asks' ? 'Trả lời bù câu hỏi BN' : 'Hỏi bù';
  if (rubric.latePolicy === 'full') {
    return `${action} mục #${fact.order} (${fact.label}) sau khi đã bỏ qua — chính sách 'full' cộng trọn ${awarded}/${fact.maxPoints} điểm.`;
  }
  if (rubric.latePolicy === 'ignore') {
    return `${action} mục #${fact.order} (${fact.label}) sau khi đã bỏ qua — chính sách 'ignore' không cộng điểm (${awarded}/${fact.maxPoints} điểm).`;
  }
  return `${action} mục #${fact.order} (${fact.label}) sau khi đã bỏ qua — chính sách trừ điểm 'deduct' cộng ${awarded}/${fact.maxPoints} điểm.`;
}

function computeTotalsAndSequenceAccuracy(
  facts: NormalizedFact[],
  itemOutcomes: VariantState['itemOutcomes'],
): { totalScore: number; maxScore: number; sequenceAccuracy: number | null } {
  const maxScore = roundPoints(facts.reduce((sum, f) => sum + f.maxPoints, 0));

  let totalScore = 0;
  let onTimeCount = 0;
  let evaluatedCount = 0;

  for (const fact of facts) {
    const entry = itemOutcomes[fact.id];
    if (!entry) continue;
    totalScore += entry.awardedPoints;

    if (entry.outcome === 'on_time') {
      onTimeCount += 1;
      evaluatedCount += 1;
    } else if (
      entry.outcome === 'out_of_order' ||
      entry.outcome === 'late_recovered' ||
      entry.outcome === 'skipped'
    ) {
      evaluatedCount += 1;
    }
  }

  const sequenceAccuracy =
    evaluatedCount > 0 ? Number((onTimeCount / evaluatedCount).toFixed(4)) : null;

  return {
    totalScore: roundPoints(totalScore),
    maxScore,
    sequenceAccuracy,
  };
}

function cloneItemOutcomes(
  source: VariantState['itemOutcomes'],
): VariantState['itemOutcomes'] {
  const copy: VariantState['itemOutcomes'] = {};
  for (const key of Object.keys(source)) {
    const item = source[key];
    copy[key] = { ...item };
  }
  return copy;
}

function evaluateReadyPatientTrigger(
  facts: NormalizedFact[],
  itemOutcomes: VariantState['itemOutcomes'],
  highestOrderReached: number,
  triggeredIds: readonly string[],
  activePatientQuestionId: string | null,
): NormalizedFact | null {
  if (activePatientQuestionId !== null) return null;

  const triggeredSet = new Set(triggeredIds);
  const candidates = facts.filter(
    (f) => f.direction === 'patient_asks' && !triggeredSet.has(f.id),
  );

  for (const fact of candidates) {
    const hasAfterIds = fact.triggerAfterFactIds.length > 0;
    const hasAtOrder = fact.triggerAtOrder !== null;

    let isReady = false;
    if (hasAfterIds && hasAtOrder) {
      const allAfterDone = fact.triggerAfterFactIds.every((reqId) =>
        isCompletedOutcome(itemOutcomes[reqId]?.outcome),
      );
      isReady = allAfterDone || highestOrderReached >= (fact.triggerAtOrder as number);
    } else if (hasAfterIds) {
      isReady = fact.triggerAfterFactIds.every((reqId) =>
        isCompletedOutcome(itemOutcomes[reqId]?.outcome),
      );
    } else if (hasAtOrder) {
      isReady = highestOrderReached >= (fact.triggerAtOrder as number);
    } else {
      isReady = highestOrderReached >= Math.max(1, fact.order - 1);
    }

    if (isReady) {
      return fact;
    }
  }

  return null;
}

function lowercaseFirstChar(text: string): string {
  if (!text) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function composePatientReply(params: {
  outOfScript: boolean;
  caseModel: NormalizedCase;
  answeredPatientFact: NormalizedFact | null;
  matchedDoctorFacts: Array<{ fact: NormalizedFact; isDuplicate: boolean }>;
  triggeredPatientFact: NormalizedFact | null;
  stillActivePatientFact: NormalizedFact | null;
}): string {
  const {
    outOfScript,
    caseModel,
    answeredPatientFact,
    matchedDoctorFacts,
    triggeredPatientFact,
    stillActivePatientFact,
  } = params;

  if (outOfScript) {
    if (stillActivePatientFact) {
      return `Xin lỗi bác sĩ, bác sĩ trả lời giúp tôi câu hỏi lúc nãy với ạ: "${stillActivePatientFact.patientQuestion}"`;
    }
    return caseModel.outOfScriptReply;
  }

  const segments: string[] = [];

  if (answeredPatientFact) {
    segments.push(answeredPatientFact.patientFollowUpReply);
  }

  const orderedDoctorMatches = [...matchedDoctorFacts].sort(
    (a, b) => a.fact.order - b.fact.order,
  );
  const seenReplies = new Set<string>(segments.map((s) => canonicalNormalize(s)));

  for (const item of orderedDoctorMatches) {
    const rawReply = item.fact.patientReply.trim();
    if (!rawReply) continue;
    const key = canonicalNormalize(rawReply);
    if (seenReplies.has(key)) continue;
    seenReplies.add(key);

    if (item.isDuplicate) {
      segments.push(`Như lúc nãy tôi có nói, ${lowercaseFirstChar(rawReply)}`);
    } else {
      segments.push(rawReply);
    }
  }

  let combined = segments.join(' ');
  if (triggeredPatientFact) {
    const q = triggeredPatientFact.patientQuestion.trim();
    if (combined.length === 0) {
      combined = q;
    } else {
      const startsNaturally = /^(à|bác sĩ|cho tôi hỏi|thưa bác sĩ|nhưng)/i.test(q);
      combined = startsNaturally
        ? `${combined}\n\n${q}`
        : `${combined}\n\nÀ bác sĩ ơi, cho tôi hỏi thêm: ${q}`;
    }
  }

  return combined || caseModel.outOfScriptReply;
}

// ---------------------------------------------------------------------------
// Public API (Strict Standard Interface)
// ---------------------------------------------------------------------------

export function createVariantState(
  osceCase: OsceCase,
  rubricConfig: RubricConfig,
): VariantState {
  return {
    osceCase,
    rubricConfig,
    activePatientQuestionId: null,
    triggeredPatientQuestionIds: [],
    highestOrderReached: 0,
    itemOutcomes: {},
    turnCount: 0,
  };
}

export function evaluateDoctorTurn(
  state: VariantState,
  message: string,
): { nextState: VariantState; report: VariantTurnReport } {
  const caseModel = extractCaseModel(state.osceCase);
  const rubric = extractRubricConfig(state.rubricConfig);
  const trimmedMessage = message.trim();

  const nextOutcomesMap = cloneItemOutcomes(state.itemOutcomes);
  const nextTriggeredIds = [...state.triggeredPatientQuestionIds];
  let nextActivePatientId = state.activePatientQuestionId;
  let nextHighestOrder = state.highestOrderReached;
  const nextTurnCount = state.turnCount + 1;

  const factById = new Map<string, NormalizedFact>();
  for (const fact of caseModel.facts) {
    factById.set(fact.id, fact);
  }

  const nextExpectedOrder = findNextExpectedDoctorOrder(caseModel.facts, state);
  const clauses = splitIntoClauses(trimmedMessage);

  // Eligible facts:
  // - All `doctor_asks` facts
  // - `patient_asks` facts ONLY if currently active OR previously triggered (recoverable)
  const triggeredSet = new Set(state.triggeredPatientQuestionIds);
  const eligibleFacts = caseModel.facts.filter((fact) => {
    if (fact.direction === 'doctor_asks') return true;
    return fact.id === state.activePatientQuestionId || triggeredSet.has(fact.id);
  });

  const textUnits: Array<{ text: string; clauseIndex: number }> = clauses.map((c, index) => ({
    text: c,
    clauseIndex: index,
  }));
  if (clauses.length > 1) {
    textUnits.push({ text: trimmedMessage, clauseIndex: -1 });
  }

  const perClauseCandidates = new Map<number, ClauseCandidate[]>();

  for (const unit of textUnits) {
    const unitCandidates: ClauseCandidate[] = [];

    for (const fact of eligibleFacts) {
      const { rawScore, matchedPattern } = evaluateFactAgainstText(fact, unit.text);
      if (rawScore <= 0) continue;

      const existing = state.itemOutcomes[fact.id];
      const isDuplicate = isCompletedOutcome(existing?.outcome);
      const isActivePatientTarget =
        fact.direction === 'patient_asks' && fact.id === state.activePatientQuestionId;

      let contextDelta = 0;
      let contextNote = 'không điều chỉnh ngữ cảnh';

      if (isActivePatientTarget) {
        if (rawScore >= MIN_RAW_EVIDENCE_ACTIVE_PATIENT) {
          contextDelta = ACTIVE_PATIENT_BOOST;
          contextNote = `ưu tiên câu hỏi BN đang chờ (+${ACTIVE_PATIENT_BOOST.toFixed(2)})`;
        } else {
          contextNote = 'chưa đủ bằng chứng khớp pattern cho câu hỏi BN đang chờ';
        }
      } else if (isDuplicate) {
        contextDelta = -DUPLICATE_SOFT_PENALTY;
        contextNote = `hạ ưu tiên mục đã hỏi (-${DUPLICATE_SOFT_PENALTY.toFixed(2)})`;
      } else if (
        fact.direction === 'doctor_asks' &&
        nextExpectedOrder !== null &&
        fact.order === nextExpectedOrder &&
        rawScore >= MIN_RAW_EVIDENCE_NEXT_ORDER
      ) {
        contextDelta = NEXT_EXPECTED_ORDER_BOOST;
        contextNote = `ưu tiên nhẹ bước kế tiếp đúng thứ tự #${fact.order} (+${NEXT_EXPECTED_ORDER_BOOST.toFixed(2)})`;
      }

      const adjustedScore = clamp01(rawScore + contextDelta);
      unitCandidates.push({
        fact,
        clause: unit.text,
        clauseIndex: unit.clauseIndex,
        rawScore: clamp01(rawScore),
        adjustedScore,
        contextDelta,
        contextNote,
        matchedPattern,
        isActivePatientTarget,
        isDuplicate,
      });
    }

    unitCandidates.sort((a, b) => {
      if (b.adjustedScore !== a.adjustedScore) return b.adjustedScore - a.adjustedScore;
      if (a.isActivePatientTarget !== b.isActivePatientTarget) {
        return a.isActivePatientTarget ? -1 : 1;
      }
      if (a.isDuplicate !== b.isDuplicate) return a.isDuplicate ? 1 : -1;
      return a.fact.order - b.fact.order;
    });

    perClauseCandidates.set(unit.clauseIndex, unitCandidates);
  }

  // Resolve winners per clause + detect genuine single-clause ambiguity
  const selectedByFactId = new Map<string, ClauseCandidate>();
  const ambiguousSet = new Set<string>();

  for (let idx = 0; idx < clauses.length; idx += 1) {
    const ranked = perClauseCandidates.get(idx) ?? [];
    if (ranked.length === 0) continue;

    const top = ranked[0];
    if (top.adjustedScore < rubric.matchThreshold) continue;

    // Flag single-clause ambiguity when two uncompleted facts tie closely either lexically or after adjustment
    const competingUncompleted = ranked.filter(
      (c) =>
        !c.isDuplicate &&
        c.rawScore >= AMBIGUITY_MIN_SCORE &&
        (Math.abs(top.rawScore - c.rawScore) <= AMBIGUITY_SCORE_GAP ||
          top.adjustedScore - c.adjustedScore <= AMBIGUITY_SCORE_GAP),
    );

    if (competingUncompleted.length >= 2) {
      for (const comp of competingUncompleted) {
        ambiguousSet.add(comp.fact.id);
      }
    }

    const prevSelected = selectedByFactId.get(top.fact.id);
    if (!prevSelected || top.adjustedScore > prevSelected.adjustedScore) {
      selectedByFactId.set(top.fact.id, top);
    }

    // Allow secondary distinct uncompleted fact in the same compound clause ONLY when lexically disjoint
    for (let j = 1; j < ranked.length; j += 1) {
      const other = ranked[j];
      if (other.fact.id === top.fact.id) continue;
      if (other.isDuplicate) continue;
      if (ambiguousSet.has(other.fact.id)) continue;
      if (
        other.rawScore >= 0.85 &&
        other.adjustedScore >= 0.8 &&
        arePatternsLexicallyDisjoint(top.matchedPattern, other.matchedPattern)
      ) {
        const existingOther = selectedByFactId.get(other.fact.id);
        if (!existingOther || other.adjustedScore > existingOther.adjustedScore) {
          selectedByFactId.set(other.fact.id, other);
        }
      }
    }
  }

  // Check full-message cross-clause matches (e.g., requiredIdeaGroups spread across multiple clauses)
  const fullRanked = perClauseCandidates.get(-1) ?? [];
  for (const cand of fullRanked) {
    if (cand.adjustedScore < rubric.matchThreshold) continue;
    if (selectedByFactId.has(cand.fact.id)) continue;
    if (cand.fact.requiredIdeaGroups.length > 0 && cand.rawScore >= rubric.matchThreshold) {
      selectedByFactId.set(cand.fact.id, cand);
    } else if (selectedByFactId.size === 0 && cand.adjustedScore >= rubric.matchThreshold) {
      selectedByFactId.set(cand.fact.id, cand);
      break;
    }
  }

  const selectedCandidates = Array.from(selectedByFactId.values()).sort((a, b) => {
    if (a.isActivePatientTarget !== b.isActivePatientTarget) {
      return a.isActivePatientTarget ? -1 : 1;
    }
    return a.fact.order - b.fact.order;
  });

  const matched: VariantMatch[] = selectedCandidates.map((cand) => {
    const patternPart = cand.matchedPattern
      ? `Khớp mẫu "${cand.matchedPattern}"`
      : `Khớp nội dung mục #${cand.fact.order}`;
    const explanation = `${patternPart} (điểm gốc ${cand.rawScore.toFixed(2)}, ${cand.contextNote} -> ${cand.adjustedScore.toFixed(2)}).`;
    return {
      factId: cand.fact.id,
      order: cand.fact.order,
      score: cand.adjustedScore,
      confidence: toConfidence(cand.adjustedScore),
      explanation,
      matchedClause: cand.clause,
    };
  });

  const outOfScript = matched.length === 0;
  const turnOutcomes: VariantTurnReport['outcomes'] = [];
  let answeredPatientQuestionId: string | null = null;
  let answeredPatientFact: NormalizedFact | null = null;
  const matchedDoctorFacts: Array<{ fact: NormalizedFact; isDuplicate: boolean }> = [];

  if (!outOfScript) {
    const matchedPatientCandidates = selectedCandidates.filter(
      (c) => c.fact.direction === 'patient_asks',
    );
    const matchedDoctorCandidates = selectedCandidates.filter(
      (c) => c.fact.direction === 'doctor_asks',
    );

    // Step 1: Resolve matched patient_asks items first (active or previously skipped)
    for (const cand of matchedPatientCandidates) {
      const fact = cand.fact;
      const existing = nextOutcomesMap[fact.id];

      if (fact.id === nextActivePatientId) {
        const awarded = roundPoints(fact.maxPoints);
        nextOutcomesMap[fact.id] = {
          outcome: 'on_time',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          askCount: (existing?.askCount ?? 0) + 1,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'on_time',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          reason: `Trả lời kịp thời câu hỏi của bệnh nhân (mục #${fact.order}: ${fact.label}) — cộng trọn ${awarded}/${fact.maxPoints} điểm.`,
        });
        answeredPatientQuestionId = fact.id;
        answeredPatientFact = fact;
        nextActivePatientId = null;
        if (fact.order > nextHighestOrder) {
          nextHighestOrder = fact.order;
        }
      } else if (existing?.outcome === 'skipped') {
        const awarded = calculateLateRecoveryPoints(fact.maxPoints, rubric);
        nextOutcomesMap[fact.id] = {
          outcome: 'late_recovered',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          askCount: existing.askCount + 1,
          skippedAfterOrder: existing.skippedAfterOrder,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'late_recovered',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          reason: describeLatePolicyVi(fact, awarded, rubric),
        });
        if (answeredPatientQuestionId === null) {
          answeredPatientQuestionId = fact.id;
          answeredPatientFact = fact;
        }
      } else if (isCompletedOutcome(existing?.outcome)) {
        const newAskCount = (existing?.askCount ?? 1) + 1;
        nextOutcomesMap[fact.id] = {
          ...existing,
          askCount: newAskCount,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'duplicate',
          awardedPoints: 0,
          maxPoints: fact.maxPoints,
          reason: `Câu hỏi BN mục #${fact.order} (${fact.label}) đã được trả lời trước đó (lần thứ ${newAskCount}) — giữ nguyên điểm cũ, không cộng thêm (0/${fact.maxPoints} điểm lượt này).`,
        });
      }
    }

    // Step 2: If an active patient question was ignored and doctor moved on to doctor_asks -> mark skipped
    if (nextActivePatientId !== null && matchedDoctorCandidates.length > 0) {
      const skippedPatientFact = factById.get(nextActivePatientId);
      if (skippedPatientFact) {
        const firstDocOrder = matchedDoctorCandidates[0].fact.order;
        const skippedAfter = Math.max(nextHighestOrder, firstDocOrder);
        const existing = nextOutcomesMap[skippedPatientFact.id];
        if (!isCompletedOutcome(existing?.outcome)) {
          nextOutcomesMap[skippedPatientFact.id] = {
            outcome: 'skipped',
            awardedPoints: 0,
            maxPoints: skippedPatientFact.maxPoints,
            askCount: existing?.askCount ?? 0,
            skippedAfterOrder: skippedAfter,
          };
          turnOutcomes.push({
            factId: skippedPatientFact.id,
            outcome: 'skipped',
            awardedPoints: 0,
            maxPoints: skippedPatientFact.maxPoints,
            reason: `Bỏ qua câu hỏi đang chờ của bệnh nhân (mục #${skippedPatientFact.order}: ${skippedPatientFact.label}) để chuyển sang mục #${firstDocOrder} — tạm tính 0/${skippedPatientFact.maxPoints} điểm (có thể trả lời bù ở lượt sau).`,
          });
        }
      }
      nextActivePatientId = null;
    }

    // Step 3: Process matched doctor_asks items in ascending order
    const sortedDoctorCandidates = [...matchedDoctorCandidates].sort(
      (a, b) => a.fact.order - b.fact.order,
    );

    for (const cand of sortedDoctorCandidates) {
      const fact = cand.fact;
      const existing = nextOutcomesMap[fact.id];

      if (isCompletedOutcome(existing?.outcome)) {
        const newAskCount = (existing?.askCount ?? 1) + 1;
        nextOutcomesMap[fact.id] = {
          ...existing,
          askCount: newAskCount,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'duplicate',
          awardedPoints: 0,
          maxPoints: fact.maxPoints,
          reason: `Mục #${fact.order} (${fact.label}) đã được hỏi ở lượt trước (lần thứ ${newAskCount}) — giữ nguyên điểm cũ, không cộng thêm (0/${fact.maxPoints} điểm lượt này).`,
        });
        matchedDoctorFacts.push({ fact, isDuplicate: true });
        continue;
      }

      if (existing?.outcome === 'skipped') {
        const awarded = calculateLateRecoveryPoints(fact.maxPoints, rubric);
        nextOutcomesMap[fact.id] = {
          outcome: 'late_recovered',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          askCount: existing.askCount + 1,
          skippedAfterOrder: existing.skippedAfterOrder,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'late_recovered',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          reason: describeLatePolicyVi(fact, awarded, rubric),
        });
        matchedDoctorFacts.push({ fact, isDuplicate: false });
        continue;
      }

      const newlySkippedFacts = caseModel.facts.filter(
        (other) =>
          other.direction === 'doctor_asks' &&
          other.order < fact.order &&
          !nextOutcomesMap[other.id],
      );

      for (const skippedFact of newlySkippedFacts) {
        nextOutcomesMap[skippedFact.id] = {
          outcome: 'skipped',
          awardedPoints: 0,
          maxPoints: skippedFact.maxPoints,
          askCount: 0,
          skippedAfterOrder: fact.order,
        };
        turnOutcomes.push({
          factId: skippedFact.id,
          outcome: 'skipped',
          awardedPoints: 0,
          maxPoints: skippedFact.maxPoints,
          reason: `Bỏ qua mục #${skippedFact.order} (${skippedFact.label}) khi hỏi vượt lên mục #${fact.order} — tạm tính 0/${skippedFact.maxPoints} điểm (có thể hỏi bù ở lượt sau).`,
        });
      }

      const isOutOfOrder = newlySkippedFacts.length > 0 || fact.order < nextHighestOrder;

      if (isOutOfOrder) {
        const awarded = roundPoints(fact.maxPoints * rubric.outOfOrderCreditRatio);
        nextOutcomesMap[fact.id] = {
          outcome: 'out_of_order',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          askCount: 1,
        };
        const skippedOrdersText =
          newlySkippedFacts.length > 0
            ? ` (bỏ qua mục ${newlySkippedFacts.map((s) => `#${s.order}`).join(', ')})`
            : '';
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'out_of_order',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          reason: `Hỏi mục #${fact.order} (${fact.label}) sai thứ tự bảng kiểm${skippedOrdersText} — cộng ${awarded}/${fact.maxPoints} điểm nội dung, giảm độ chính xác thứ tự.`,
        });
      } else {
        const awarded = roundPoints(fact.maxPoints);
        nextOutcomesMap[fact.id] = {
          outcome: 'on_time',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          askCount: 1,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'on_time',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          reason: `Hỏi đúng thứ tự bảng kiểm (mục #${fact.order}: ${fact.label}) — cộng trọn ${awarded}/${fact.maxPoints} điểm.`,
        });
      }

      if (fact.order > nextHighestOrder) {
        nextHighestOrder = fact.order;
      }
      matchedDoctorFacts.push({ fact, isDuplicate: false });
    }
  }

  // Step 4: Check if a new `patient_asks` item should trigger after this turn
  let triggeredPatientFact: NormalizedFact | null = null;
  if (!outOfScript) {
    triggeredPatientFact = evaluateReadyPatientTrigger(
      caseModel.facts,
      nextOutcomesMap,
      nextHighestOrder,
      nextTriggeredIds,
      nextActivePatientId,
    );
    if (triggeredPatientFact) {
      nextActivePatientId = triggeredPatientFact.id;
      nextTriggeredIds.push(triggeredPatientFact.id);
    }
  }

  const stillActivePatientFact =
    nextActivePatientId !== null ? (factById.get(nextActivePatientId) ?? null) : null;

  const patientReply = composePatientReply({
    outOfScript,
    caseModel,
    answeredPatientFact,
    matchedDoctorFacts,
    triggeredPatientFact,
    stillActivePatientFact,
  });

  const { totalScore, maxScore, sequenceAccuracy } = computeTotalsAndSequenceAccuracy(
    caseModel.facts,
    nextOutcomesMap,
  );

  const nextState: VariantState = {
    osceCase: state.osceCase,
    rubricConfig: state.rubricConfig,
    activePatientQuestionId: nextActivePatientId,
    triggeredPatientQuestionIds: nextTriggeredIds,
    highestOrderReached: nextHighestOrder,
    itemOutcomes: nextOutcomesMap,
    turnCount: nextTurnCount,
  };

  const report: VariantTurnReport = {
    doctorMessage: message,
    matched,
    outOfScript,
    ...(ambiguousSet.size > 0 ? { ambiguousFactIds: Array.from(ambiguousSet) } : {}),
    patientReply,
    triggeredPatientQuestionId: triggeredPatientFact ? triggeredPatientFact.id : null,
    answeredPatientQuestionId,
    outcomes: turnOutcomes,
    totalScore,
    maxScore,
    sequenceAccuracy,
  };

  return { nextState, report };
}

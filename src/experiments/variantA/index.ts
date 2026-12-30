import type { ItemOutcome, OsceCase, RubricConfig } from '../../types/osce';
import { normalizeAnswer } from '../../utils/matching';

export interface VariantMatch {
  factId: string;
  order: number;
  score: number; // 0..1
  confidence: 'high' | 'medium' | 'low';
  explanation: string; // Giải thích ngắn lý do khớp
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

export const VARIANT_NAME = 'A_Precision_First';

export const OUT_OF_SCRIPT_REPLY =
  'Xin lỗi bác sĩ, tôi không có thông tin về vấn đề này trong kịch bản ca bệnh.';

type FactDirection = 'doctor_asks' | 'patient_asks';
type LatePolicy = 'deduct' | 'ignore' | 'full';
type MatchTier = 1 | 2 | 3;

interface NormalizedFact {
  id: string;
  order: number;
  label: string;
  direction: FactDirection;
  questionPatterns: string[];
  intentGroups: string[][];
  keywords: string[];
  patientReply: string;
  patientQuestion: string;
  points: number;
  triggerAfterFactIds: string[];
  triggerAtOrder: number | null;
  required: boolean;
}

interface ClauseSegment {
  raw: string;
  normalized: string;
  tokens: string[];
}

interface CandidateMatch {
  fact: NormalizedFact;
  tier: MatchTier;
  score: number;
  confidence: 'high' | 'medium' | 'low';
  explanation: string;
  matchedClause: string;
  matchedTokenIndices: number[];
}

interface ResolvedRubricPolicy {
  latePolicy: LatePolicy;
  lateCreditMultiplier: number;
}

const MIN_FUZZY_TOKEN_LENGTH = 5; // Không fuzzy với từ ngắn <= 4 ký tự
const TIER3_MIN_PATTERN_COVERAGE = 0.7;
const TIER3_MIN_COMBINED_SCORE = 0.72;
const AMBIGUITY_SCORE_MARGIN = 0.08;
const DISJOINT_MULTI_MATCH_MIN_SCORE = 0.84;
const DEFAULT_DEDUCT_MULTIPLIER = 0.5;
const STOPWORD_WEIGHT = 0.15;

// Chỉ giữ từ đệm giao tiếp ít đồng âm sau khi bỏ dấu tiếng Việt
// (tránh đưa các âm tiết dễ trùng danh từ chuyên môn như da, co, di, do, ma, the, bi)
const VIETNAMESE_STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'anh',
  'bac',
  'chi',
  'cho',
  'chu',
  'cua',
  'duoc',
  'em',
  'gi',
  'giup',
  'hay',
  'hoac',
  'hoi',
  'khong',
  'la',
  'long',
  'minh',
  'muon',
  'nao',
  'nay',
  'nha',
  'nhe',
  'nhu',
  'nhung',
  'ong',
  'qua',
  'rat',
  'roi',
  'sao',
  'se',
  'si',
  'thi',
  'toi',
  'va',
  'vang',
  'vay',
  've',
  'voi',
  'vui',
  'xin',
]);

const COMMA_CLAUSE_STARTERS: readonly string[] = [
  'va ',
  'con ',
  'ngoai ra ',
  'them nua ',
  'dong thoi ',
  'nhung ',
  'nhung ma ',
  'hay la ',
  'voi lai ',
  'cho toi hoi ',
  'cho hoi ',
  'bac co ',
  'bac cho ',
  'anh co ',
  'chi co ',
  'co co ',
  'chu co ',
  'ong co ',
  'ba co ',
  'em co ',
  'vay ',
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readString(obj: Record<string, unknown>, keys: readonly string[]): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

function readNumber(obj: Record<string, unknown>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function readStringArray(obj: Record<string, unknown>, keys: readonly string[]): string[] {
  const merged: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim().length > 0) {
          merged.push(item.trim());
        }
      }
    }
  }
  return merged;
}

function readIntentGroups(obj: Record<string, unknown>, keys: readonly string[]): string[][] {
  for (const key of keys) {
    const val = obj[key];
    if (Array.isArray(val)) {
      const groups: string[][] = [];
      for (const group of val) {
        if (Array.isArray(group)) {
          const cleaned = group
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim());
          if (cleaned.length > 0) {
            groups.push(cleaned);
          }
        }
      }
      if (groups.length > 0) {
        return groups;
      }
    }
  }
  return [];
}

function roundScore(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundRatio(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function clamp01(value: number): number {
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function tokenizeNormalized(normalized: string): string[] {
  if (!normalized) return [];
  return normalized.split(/\s+/).filter((token) => token.length > 0);
}

function extractOutOfScriptReply(osceCase: OsceCase): string {
  const raw = osceCase as unknown;
  if (isRecord(raw)) {
    const configured = readString(raw, [
      'outOfScriptReply',
      'fallbackReply',
      'defaultOutOfScriptReply',
    ]);
    if (configured) {
      return configured;
    }
  }
  return OUT_OF_SCRIPT_REPLY;
}

function extractCaseFacts(osceCase: OsceCase): NormalizedFact[] {
  const raw = osceCase as unknown;
  if (!isRecord(raw)) {
    return [];
  }

  const rawList =
    (Array.isArray(raw.facts) && raw.facts) ||
    (Array.isArray(raw.checklist) && raw.checklist) ||
    (Array.isArray(raw.items) && raw.items) ||
    [];

  const facts: NormalizedFact[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const entry = rawList[i];
    if (!isRecord(entry)) continue;

    const id = readString(entry, ['id', 'factId']) ?? `fact_${i + 1}`;
    const order = readNumber(entry, ['order', 'stepOrder', 'sequence']) ?? i + 1;
    const label = readString(entry, ['label', 'title', 'topic', 'summary']) ?? id;
    const rawDirection = readString(entry, ['direction']);
    const direction: FactDirection =
      rawDirection === 'patient_asks' ? 'patient_asks' : 'doctor_asks';

    const patternKeys =
      direction === 'patient_asks'
        ? [
            'questionPatterns',
            'expectedAnswerPatterns',
            'answerPatterns',
            'acceptedAnswers',
            'doctorAnswerPatterns',
          ]
        : ['questionPatterns', 'patterns', 'acceptedQuestions'];
    const questionPatterns = Array.from(new Set(readStringArray(entry, patternKeys)));

    const groupKeys =
      direction === 'patient_asks'
        ? ['intentGroups', 'expectedIntentGroups', 'answerIntentGroups']
        : ['intentGroups'];
    const intentGroups = readIntentGroups(entry, groupKeys);

    const keywords = Array.from(new Set(readStringArray(entry, ['keywords', 'requiredKeywords'])));

    const patientReply =
      readString(entry, [
        'patientReply',
        'patientResponse',
        'reply',
        'response',
        'answer',
        'ackReply',
        'acknowledgement',
      ]) ?? (direction === 'patient_asks' ? 'Dạ, tôi đã rõ thông tin bác sĩ giải thích.' : '');

    const patientQuestion =
      readString(entry, [
        'patientQuestion',
        'patientPrompt',
        'questionPrompt',
        'triggerQuestion',
        'prompt',
      ]) ?? (direction === 'patient_asks' ? patientReply : '');

    const points = Math.max(0, readNumber(entry, ['points', 'maxPoints', 'weight', 'score']) ?? 1);
    const triggerAfterFactIds = readStringArray(entry, ['triggerAfterFactIds', 'requiredFactIds']);
    const triggerAtOrder = readNumber(entry, ['triggerAtOrder']);
    const required = entry.required !== false;

    facts.push({
      id,
      order,
      label,
      direction,
      questionPatterns,
      intentGroups,
      keywords,
      patientReply,
      patientQuestion,
      points,
      triggerAfterFactIds,
      triggerAtOrder,
      required,
    });
  }

  return facts.sort((a, b) => a.order - b.order);
}

function resolveRubricPolicy(rubricConfig: RubricConfig): ResolvedRubricPolicy {
  const raw = rubricConfig as unknown;
  let latePolicy: LatePolicy = 'deduct';
  let lateCreditMultiplier = DEFAULT_DEDUCT_MULTIPLIER;

  if (isRecord(raw)) {
    const policy = raw.latePolicy;
    if (policy === 'deduct' || policy === 'ignore' || policy === 'full') {
      latePolicy = policy;
    }

    const creditRatio = readNumber(raw, [
      'lateCreditRatio',
      'lateCreditMultiplier',
      'lateMultiplier',
      'lateRecoveryMultiplier',
      'lateRecoveredRatio',
      'lateScoreMultiplier',
    ]);
    if (creditRatio !== null) {
      lateCreditMultiplier = clamp01(creditRatio);
    } else {
      const penaltyRatio = readNumber(raw, [
        'latePenaltyRatio',
        'latePenalty',
        'deductRatio',
        'lateDeductionRatio',
      ]);
      if (penaltyRatio !== null) {
        lateCreditMultiplier = clamp01(1 - clamp01(penaltyRatio));
      }
    }
  }

  return { latePolicy, lateCreditMultiplier };
}

function computeLatePoints(maxPoints: number, policy: ResolvedRubricPolicy): number {
  if (policy.latePolicy === 'full') {
    return roundScore(maxPoints);
  }
  if (policy.latePolicy === 'ignore') {
    return 0;
  }
  return roundScore(maxPoints * policy.lateCreditMultiplier);
}

function isCompletedOutcome(outcome: ItemOutcome): boolean {
  return (
    outcome === 'on_time' ||
    outcome === 'late_recovered' ||
    outcome === 'out_of_order' ||
    outcome === 'duplicate'
  );
}

function countContentTokens(normalized: string): number {
  return tokenizeNormalized(normalized).filter((tok) => !VIETNAMESE_STOPWORDS.has(tok)).length;
}

/**
 * Tách mệnh đề bảo thủ:
 * - Tách theo dấu câu ngắt câu rõ ràng (?, !, ;, xuống dòng, dấu chấm không nằm trong số thập phân).
 * - Chỉ tách thêm ở dấu phẩy hoặc liên từ mạnh khi cả 2 vế đều đủ độc lập, tránh xé lẻ cụm từ cố định.
 */
function splitClausesConservatively(message: string): ClauseSegment[] {
  const trimmed = message.trim();
  if (!trimmed) return [];

  const primaryParts = trimmed
    .replace(/(?<!\d)\.(?!\d)/g, '\n')
    .split(/[?!;\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const rawClauses: string[] = [];

  for (const sentence of primaryParts) {
    const explicitConnectorParts = sentence
      .split(/\s+(?=(?:ngoài ra|thêm nữa|đồng thời)\b)/iu)
      .map((part) => part.trim())
      .filter((part) => part.length > 0);

    for (const part of explicitConnectorParts) {
      const commaPieces = part
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      if (commaPieces.length <= 1) {
        rawClauses.push(part);
        continue;
      }

      let buffer = commaPieces[0] ?? '';
      for (let i = 1; i < commaPieces.length; i += 1) {
        const nextPiece = commaPieces[i] ?? '';
        const leftNorm = normalizeAnswer(buffer);
        const rightNorm = normalizeAnswer(nextPiece);
        const leftTokens = tokenizeNormalized(leftNorm);
        const rightTokens = tokenizeNormalized(rightNorm);

        const startsWithClauseStarter = COMMA_CLAUSE_STARTERS.some((starter) =>
          rightNorm.startsWith(starter)
        );
        const bothLongEnough = leftTokens.length >= 3 && rightTokens.length >= 3;
        const starterSplitValid =
          startsWithClauseStarter &&
          countContentTokens(leftNorm) >= 1 &&
          countContentTokens(rightNorm) >= 1 &&
          leftTokens.length >= 2 &&
          rightTokens.length >= 2;

        if (starterSplitValid || bothLongEnough) {
          rawClauses.push(buffer.trim());
          buffer = nextPiece;
        } else {
          buffer = `${buffer}, ${nextPiece}`;
        }
      }
      if (buffer.trim().length > 0) {
        rawClauses.push(buffer.trim());
      }
    }
  }

  const segments: ClauseSegment[] = [];
  for (const raw of rawClauses) {
    const normalized = normalizeAnswer(raw);
    const tokens = tokenizeNormalized(normalized);
    if (normalized.length > 0 && tokens.length > 0) {
      segments.push({ raw, normalized, tokens });
    }
  }
  return segments;
}

/**
 * Tìm vị trí chuỗi con theo đúng ranh giới từ (ngăn false positive kiểu "ho" khớp trong "khong"/"hoi").
 */
function findWholePhraseTokenIndices(
  haystackTokens: string[],
  needleTokens: string[]
): number[] | null {
  if (needleTokens.length === 0 || needleTokens.length > haystackTokens.length) {
    return null;
  }

  for (let start = 0; start <= haystackTokens.length - needleTokens.length; start += 1) {
    let allEqual = true;
    for (let offset = 0; offset < needleTokens.length; offset += 1) {
      if (haystackTokens[start + offset] !== needleTokens[offset]) {
        allEqual = false;
        break;
      }
    }
    if (allEqual) {
      const indices: number[] = [];
      for (let offset = 0; offset < needleTokens.length; offset += 1) {
        indices.push(start + offset);
      }
      return indices;
    }
  }

  return null;
}

function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) {
    return maxDist + 1;
  }

  let prev: number[] = Array.from({ length: lenB + 1 }, (_, j) => j);
  let curr: number[] = new Array<number>(lenB + 1).fill(0);

  for (let i = 1; i <= lenA; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const deletion = (prev[j] ?? maxDist + 1) + 1;
      const insertion = (curr[j - 1] ?? maxDist + 1) + 1;
      const substitution = (prev[j - 1] ?? maxDist + 1) + cost;
      const best = Math.min(deletion, insertion, substitution);
      curr[j] = best;
      if (best < rowMin) {
        rowMin = best;
      }
    }
    if (rowMin > maxDist) {
      return maxDist + 1;
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[lenB] ?? maxDist + 1;
}

/**
 * So khớp từ đơn bảo thủ:
 * - BẮT BUỘC khớp tuyệt đối với từ ngắn (<= 4 ký tự).
 * - Chỉ cho phép fuzzy rất hẹp (khoảng cách Levenshtein <= 1, hoặc <= 2 với từ >= 8 ký tự, trùng ký tự đầu) cho từ dài >= 5 ký tự.
 */
function matchSingleTokenPrecision(
  clauseToken: string,
  targetToken: string
): { matched: boolean; exact: boolean } {
  if (clauseToken === targetToken) {
    return { matched: true, exact: true };
  }

  if (
    clauseToken.length < MIN_FUZZY_TOKEN_LENGTH ||
    targetToken.length < MIN_FUZZY_TOKEN_LENGTH
  ) {
    return { matched: false, exact: false };
  }

  if (clauseToken[0] !== targetToken[0]) {
    return { matched: false, exact: false };
  }

  const minLen = Math.min(clauseToken.length, targetToken.length);
  const maxDist = minLen >= 8 ? 2 : 1;
  const dist = boundedLevenshtein(clauseToken, targetToken, maxDist);
  return { matched: dist <= maxDist, exact: false };
}

/**
 * Tìm chuỗi từ liên tiếp cho phép fuzzy có kiểm soát CHỈ với từ dài >= 5 ký tự (từ <= 4 ký tự bắt buộc chính xác).
 */
function findAlignedFuzzyPhraseIndices(
  haystackTokens: string[],
  needleTokens: string[]
): { indices: number[]; usedFuzzy: boolean } | null {
  if (needleTokens.length === 0 || needleTokens.length > haystackTokens.length) {
    return null;
  }

  for (let start = 0; start <= haystackTokens.length - needleTokens.length; start += 1) {
    let allMatched = true;
    let fuzzyCount = 0;

    for (let offset = 0; offset < needleTokens.length; offset += 1) {
      const hTok = haystackTokens[start + offset] ?? '';
      const nTok = needleTokens[offset] ?? '';
      const res = matchSingleTokenPrecision(hTok, nTok);
      if (!res.matched) {
        allMatched = false;
        break;
      }
      if (!res.exact) {
        fuzzyCount += 1;
      }
    }

    if (allMatched) {
      const indices: number[] = [];
      for (let offset = 0; offset < needleTokens.length; offset += 1) {
        indices.push(start + offset);
      }
      return { indices, usedFuzzy: fuzzyCount > 0 };
    }
  }

  return null;
}

function buildTokenIdfMap(facts: readonly NormalizedFact[]): Map<string, number> {
  const docFreq = new Map<string, number>();
  const totalDocs = Math.max(1, facts.length);

  for (const fact of facts) {
    const uniqueTokens = new Set<string>();
    const sources: string[] = [
      ...fact.questionPatterns,
      ...fact.keywords,
      ...fact.intentGroups.flat(),
    ];
    for (const src of sources) {
      const norm = normalizeAnswer(src);
      for (const token of tokenizeNormalized(norm)) {
        uniqueTokens.add(token);
      }
    }
    for (const token of uniqueTokens) {
      docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
    }
  }

  const idfMap = new Map<string, number>();
  for (const [token, df] of docFreq.entries()) {
    idfMap.set(token, Math.log((totalDocs + 1) / (df + 0.5)) + 1);
  }
  return idfMap;
}

function getTokenWeight(token: string, idfMap: ReadonlyMap<string, number>): number {
  if (VIETNAMESE_STOPWORDS.has(token)) {
    return STOPWORD_WEIGHT;
  }
  return idfMap.get(token) ?? 1.5;
}

/**
 * Tầng 1: Khớp cụm từ chính xác từ `questionPatterns` (đã qua `normalizeAnswer`).
 */
function evaluateTier1ExactPatterns(
  clause: ClauseSegment,
  fact: NormalizedFact
): CandidateMatch | null {
  let best: CandidateMatch | null = null;

  for (const rawPattern of fact.questionPatterns) {
    const patternNorm = normalizeAnswer(rawPattern);
    const patternTokens = tokenizeNormalized(patternNorm);
    if (patternTokens.length === 0) continue;

    if (clause.normalized === patternNorm) {
      return {
        fact,
        tier: 1,
        score: 1,
        confidence: 'high',
        explanation: `Khớp chính xác toàn mệnh đề với mẫu "${rawPattern}"`,
        matchedClause: clause.raw,
        matchedTokenIndices: clause.tokens.map((_, idx) => idx),
      };
    }

    if (patternTokens.length === 1 && (patternTokens[0]?.length ?? 0) <= 2) {
      continue;
    }

    const indices = findWholePhraseTokenIndices(clause.tokens, patternTokens);
    if (!indices) continue;

    const lengthRatio = patternTokens.length / Math.max(clause.tokens.length, patternTokens.length);
    const specificityBonus = Math.min(0.04, (patternTokens.length - 1) * 0.01);
    const score = roundRatio(Math.min(0.98, 0.9 + lengthRatio * 0.06 + specificityBonus));

    if (!best || score > best.score) {
      best = {
        fact,
        tier: 1,
        score,
        confidence: 'high',
        explanation: `Khớp cụm từ chính xác "${rawPattern}"`,
        matchedClause: clause.raw,
        matchedTokenIndices: indices,
      };
    }
  }

  return best;
}

/**
 * Tầng 2: Khớp `intentGroups` theo logic chặt (AND giữa mọi nhóm, OR trong từng nhóm).
 */
function evaluateTier2IntentGroups(
  clause: ClauseSegment,
  fact: NormalizedFact
): CandidateMatch | null {
  if (fact.intentGroups.length === 0) {
    return null;
  }

  const matchedLabels: string[] = [];
  const matchedIndicesSet = new Set<number>();
  let fuzzyUsedCount = 0;

  for (const group of fact.intentGroups) {
    let groupMatched = false;
    let bestVariantLabel = '';
    let bestVariantIndices: number[] = [];
    let usedFuzzy = false;

    for (const rawVariant of group) {
      const variantNorm = normalizeAnswer(rawVariant);
      const variantTokens = tokenizeNormalized(variantNorm);
      if (variantTokens.length === 0) continue;

      const indices = findWholePhraseTokenIndices(clause.tokens, variantTokens);
      if (indices) {
        groupMatched = true;
        bestVariantLabel = rawVariant;
        bestVariantIndices = indices;
        usedFuzzy = false;
        break;
      }
    }

    if (!groupMatched) {
      for (const rawVariant of group) {
        const variantNorm = normalizeAnswer(rawVariant);
        const variantTokens = tokenizeNormalized(variantNorm);
        if (variantTokens.length === 0) continue;

        const aligned = findAlignedFuzzyPhraseIndices(clause.tokens, variantTokens);
        if (aligned) {
          groupMatched = true;
          bestVariantLabel = rawVariant;
          bestVariantIndices = aligned.indices;
          usedFuzzy = aligned.usedFuzzy;
          break;
        }
      }
    }

    if (!groupMatched) {
      return null;
    }

    matchedLabels.push(bestVariantLabel);
    for (const idx of bestVariantIndices) {
      matchedIndicesSet.add(idx);
    }
    if (usedFuzzy) {
      fuzzyUsedCount += 1;
    }
  }

  const matchedIndices = Array.from(matchedIndicesSet).sort((a, b) => a - b);
  const clauseCoverage = matchedIndices.length / Math.max(1, clause.tokens.length);
  const groupBonus = Math.min(0.04, fact.intentGroups.length * 0.015);
  const baseScore = fuzzyUsedCount === 0 ? 0.86 : 0.8;
  const score = roundRatio(Math.min(0.92, baseScore + groupBonus + clauseCoverage * 0.04));

  const fuzzyNote = fuzzyUsedCount > 0 ? ' (có khớp gần đúng từ dài)' : '';
  const confidence: 'high' | 'medium' = fuzzyUsedCount === 0 && score >= 0.85 ? 'high' : 'medium';

  return {
    fact,
    tier: 2,
    score,
    confidence,
    explanation: `Khớp đủ ${fact.intentGroups.length}/${fact.intentGroups.length} nhóm ý định: [${matchedLabels.join(' + ')}]${fuzzyNote}`,
    matchedClause: clause.raw,
    matchedTokenIndices: matchedIndices,
  };
}

/**
 * Tầng 3: Token overlap có trọng số (IDF + giảm trọng số từ hư), ngưỡng cao, KHÔNG fuzzy từ ngắn <= 4 ký tự.
 */
function evaluateTier3WeightedOverlap(
  clause: ClauseSegment,
  fact: NormalizedFact,
  idfMap: ReadonlyMap<string, number>
): CandidateMatch | null {
  const referencePhrases: string[] = [...fact.questionPatterns];
  if (fact.keywords.length > 0) {
    referencePhrases.push(fact.keywords.join(' '));
  }
  if (referencePhrases.length === 0) {
    return null;
  }

  let totalClauseContentWeight = 0;
  for (const tok of clause.tokens) {
    if (!VIETNAMESE_STOPWORDS.has(tok)) {
      totalClauseContentWeight += getTokenWeight(tok, idfMap);
    }
  }
  if (totalClauseContentWeight <= 0) {
    return null;
  }

  let best: CandidateMatch | null = null;

  for (const rawRef of referencePhrases) {
    const refNorm = normalizeAnswer(rawRef);
    const refTokens = Array.from(new Set(tokenizeNormalized(refNorm)));
    const refContentTokens = refTokens.filter((tok) => !VIETNAMESE_STOPWORDS.has(tok));
    if (refContentTokens.length === 0) continue;

    let totalRefWeight = 0;
    let matchedRefWeight = 0;
    let matchedClauseWeight = 0;
    let matchedContentCount = 0;
    let fuzzyCount = 0;
    const matchedWords: string[] = [];
    const matchedIndicesSet = new Set<number>();

    for (const refTok of refContentTokens) {
      const weight = getTokenWeight(refTok, idfMap);
      totalRefWeight += weight;

      let bestIdx = -1;
      let isExact = false;

      for (let i = 0; i < clause.tokens.length; i += 1) {
        const clauseTok = clause.tokens[i] ?? '';
        const res = matchSingleTokenPrecision(clauseTok, refTok);
        if (res.matched) {
          bestIdx = i;
          isExact = res.exact;
          if (isExact) break;
        }
      }

      if (bestIdx !== -1) {
        const matchFactor = isExact ? 1 : 0.85;
        matchedRefWeight += weight * matchFactor;
        if (!matchedIndicesSet.has(bestIdx)) {
          matchedClauseWeight += weight * matchFactor;
          matchedIndicesSet.add(bestIdx);
        }
        matchedContentCount += 1;
        matchedWords.push(refTok);
        if (!isExact) {
          fuzzyCount += 1;
        }
      }
    }

    if (totalRefWeight <= 0) continue;

    const minRequiredContentTokens =
      refContentTokens.length === 1 &&
      (refContentTokens[0]?.length ?? 0) >= MIN_FUZZY_TOKEN_LENGTH &&
      fuzzyCount === 0
        ? 1
        : 2;

    if (matchedContentCount < minRequiredContentTokens) {
      continue;
    }

    const patternCoverage = matchedRefWeight / totalRefWeight;
    const clausePrecision = Math.min(1, matchedClauseWeight / totalClauseContentWeight);
    const combined = 0.75 * patternCoverage + 0.25 * clausePrecision;

    if (patternCoverage < TIER3_MIN_PATTERN_COVERAGE || combined < TIER3_MIN_COMBINED_SCORE) {
      continue;
    }

    const mappedScore = roundRatio(
      Math.min(0.82, 0.65 + (combined - TIER3_MIN_COMBINED_SCORE) * 0.6)
    );
    const confidence: 'medium' | 'low' = mappedScore >= 0.75 && fuzzyCount === 0 ? 'medium' : 'low';
    const fuzzyTag = fuzzyCount > 0 ? ', có từ dài gần đúng' : '';

    if (!best || mappedScore > best.score) {
      best = {
        fact,
        tier: 3,
        score: mappedScore,
        confidence,
        explanation: `Khớp từ khóa có trọng số (${Math.round(patternCoverage * 100)}% mẫu${fuzzyTag}): [${matchedWords.join(', ')}]`,
        matchedClause: clause.raw,
        matchedTokenIndices: Array.from(matchedIndicesSet).sort((a, b) => a - b),
      };
    }
  }

  return best;
}

function evaluateClauseAgainstFact(
  clause: ClauseSegment,
  fact: NormalizedFact,
  idfMap: ReadonlyMap<string, number>
): CandidateMatch | null {
  const tier1 = evaluateTier1ExactPatterns(clause, fact);
  if (tier1) return tier1;

  const tier2 = evaluateTier2IntentGroups(clause, fact);
  if (tier2) return tier2;

  return evaluateTier3WeightedOverlap(clause, fact, idfMap);
}

function hasTokenIndexOverlap(a: readonly number[], b: readonly number[]): boolean {
  if (a.length === 0 || b.length === 0) return true;
  const setA = new Set(a);
  for (const idx of b) {
    if (setA.has(idx)) {
      return true;
    }
  }
  return false;
}

/**
 * Xử lý cạnh tranh giữa nhiều mục khớp trên cùng một mệnh đề:
 * - Nếu 2 mục điểm xấp xỉ nhau (< AMBIGUITY_SCORE_MARGIN) và cùng tranh chấp một vùng từ -> từ chối đoán bừa (đánh dấu ambiguous).
 * - Nếu 2 mục mạnh (Tầng 1/2, >= 0.84) khớp ở các vùng từ hoàn toàn tách biệt -> giữ cả hai (đa ý trong 1 câu).
 * - Nếu có 1 mục vượt trội rõ rệt -> chỉ giữ mục vượt trội.
 */
function resolveClauseCandidates(
  candidates: CandidateMatch[],
  completedFactIds: ReadonlySet<string>
): { accepted: CandidateMatch[]; ambiguousIds: string[] } {
  if (candidates.length === 0) {
    return { accepted: [], ambiguousIds: [] };
  }

  const sorted = [...candidates].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.tier !== b.tier) return a.tier - b.tier;
    const aDone = completedFactIds.has(a.fact.id) ? 1 : 0;
    const bDone = completedFactIds.has(b.fact.id) ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    return a.fact.order - b.fact.order;
  });

  if (sorted.length === 1) {
    return { accepted: sorted, ambiguousIds: [] };
  }

  const accepted: CandidateMatch[] = [];
  const ambiguousSet = new Set<string>();
  const consumed = new Set<string>();

  for (let i = 0; i < sorted.length; i += 1) {
    const primary = sorted[i];
    if (!primary || consumed.has(primary.fact.id)) continue;

    const overlappingCloseRivals: CandidateMatch[] = [];
    for (let j = i + 1; j < sorted.length; j += 1) {
      const other = sorted[j];
      if (!other || consumed.has(other.fact.id)) continue;

      const overlaps = hasTokenIndexOverlap(primary.matchedTokenIndices, other.matchedTokenIndices);
      const scoreDiff = primary.score - other.score;

      if (overlaps && scoreDiff < AMBIGUITY_SCORE_MARGIN) {
        overlappingCloseRivals.push(other);
      } else if (!overlaps) {
        if (
          scoreDiff < AMBIGUITY_SCORE_MARGIN &&
          (primary.score < DISJOINT_MULTI_MATCH_MIN_SCORE ||
            other.score < DISJOINT_MULTI_MATCH_MIN_SCORE ||
            primary.tier === 3 ||
            other.tier === 3)
        ) {
          overlappingCloseRivals.push(other);
        }
      }
    }

    if (overlappingCloseRivals.length > 0) {
      ambiguousSet.add(primary.fact.id);
      consumed.add(primary.fact.id);
      for (const rival of overlappingCloseRivals) {
        ambiguousSet.add(rival.fact.id);
        consumed.add(rival.fact.id);
      }
      continue;
    }

    accepted.push(primary);
    consumed.add(primary.fact.id);

    for (let j = i + 1; j < sorted.length; j += 1) {
      const other = sorted[j];
      if (!other || consumed.has(other.fact.id)) continue;
      if (hasTokenIndexOverlap(primary.matchedTokenIndices, other.matchedTokenIndices)) {
        consumed.add(other.fact.id);
      } else if (
        primary.tier === 3 ||
        other.tier === 3 ||
        other.score < DISJOINT_MULTI_MATCH_MIN_SCORE
      ) {
        consumed.add(other.fact.id);
      }
    }
  }

  return {
    accepted,
    ambiguousIds: Array.from(ambiguousSet),
  };
}

function getEligibleFacts(
  allFacts: readonly NormalizedFact[],
  state: VariantState
): NormalizedFact[] {
  const triggeredSet = new Set(state.triggeredPatientQuestionIds);

  return allFacts.filter((fact) => {
    if (fact.direction === 'doctor_asks') {
      return true;
    }
    if (state.activePatientQuestionId === fact.id) {
      return true;
    }
    if (triggeredSet.has(fact.id)) {
      return true;
    }
    return false;
  });
}

function findNextTriggeredPatientQuestion(
  allFacts: readonly NormalizedFact[],
  nextState: VariantState
): NormalizedFact | null {
  if (nextState.activePatientQuestionId !== null) {
    return null;
  }

  const triggeredSet = new Set(nextState.triggeredPatientQuestionIds);
  const completedIds = new Set<string>();
  for (const [factId, entry] of Object.entries(nextState.itemOutcomes)) {
    if (isCompletedOutcome(entry.outcome)) {
      completedIds.add(factId);
    }
  }

  for (const fact of allFacts) {
    if (fact.direction !== 'patient_asks') continue;
    if (triggeredSet.has(fact.id)) continue;
    if (completedIds.has(fact.id)) continue;

    if (fact.triggerAfterFactIds.length > 0) {
      const allDepsDone = fact.triggerAfterFactIds.every((depId) => completedIds.has(depId));
      if (allDepsDone) {
        return fact;
      }
      continue;
    }

    if (fact.triggerAtOrder !== null) {
      if (nextState.highestOrderReached >= fact.triggerAtOrder) {
        return fact;
      }
      continue;
    }

    const priorSteps = allFacts.filter(
      (other) => other.order < fact.order && other.id !== fact.id && other.required
    );
    if (priorSteps.length > 0 && priorSteps.every((step) => completedIds.has(step.id))) {
      return fact;
    }
  }

  return null;
}

function computeTotalsAndAccuracy(
  allFacts: readonly NormalizedFact[],
  itemOutcomes: VariantState['itemOutcomes']
): { totalScore: number; maxScore: number; sequenceAccuracy: number | null } {
  const maxScore = roundScore(allFacts.reduce((sum, fact) => sum + fact.points, 0));

  let totalScore = 0;
  let evaluatedCount = 0;
  let onTimeCount = 0;

  for (const entry of Object.values(itemOutcomes)) {
    totalScore += entry.awardedPoints;
    evaluatedCount += 1;
    if (entry.outcome === 'on_time') {
      onTimeCount += 1;
    }
  }

  return {
    totalScore: roundScore(totalScore),
    maxScore,
    sequenceAccuracy: evaluatedCount === 0 ? null : roundRatio(onTimeCount / evaluatedCount),
  };
}

export function createVariantState(
  osceCase: OsceCase,
  rubricConfig: RubricConfig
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
  message: string
): { nextState: VariantState; report: VariantTurnReport } {
  const allFacts = extractCaseFacts(state.osceCase);
  const factById = new Map<string, NormalizedFact>(allFacts.map((fact) => [fact.id, fact]));
  const outOfScriptReply = extractOutOfScriptReply(state.osceCase);
  const rubricPolicy = resolveRubricPolicy(state.rubricConfig);

  const clonedOutcomes: VariantState['itemOutcomes'] = {};
  for (const [factId, entry] of Object.entries(state.itemOutcomes)) {
    clonedOutcomes[factId] = { ...entry };
  }

  const nextState: VariantState = {
    osceCase: state.osceCase,
    rubricConfig: state.rubricConfig,
    activePatientQuestionId: state.activePatientQuestionId,
    triggeredPatientQuestionIds: [...state.triggeredPatientQuestionIds],
    highestOrderReached: state.highestOrderReached,
    itemOutcomes: clonedOutcomes,
    turnCount: state.turnCount + 1,
  };

  const clauses = splitClausesConservatively(message);
  if (clauses.length === 0) {
    const totals = computeTotalsAndAccuracy(allFacts, nextState.itemOutcomes);
    return {
      nextState,
      report: {
        doctorMessage: message,
        matched: [],
        outOfScript: true,
        patientReply: outOfScriptReply,
        triggeredPatientQuestionId: null,
        answeredPatientQuestionId: null,
        outcomes: [],
        ...totals,
      },
    };
  }

  const eligibleFacts = getEligibleFacts(allFacts, state);
  const idfMap = buildTokenIdfMap(allFacts);

  const completedFactIds = new Set<string>();
  for (const [factId, entry] of Object.entries(state.itemOutcomes)) {
    if (isCompletedOutcome(entry.outcome)) {
      completedFactIds.add(factId);
    }
  }

  const bestMatchByFactId = new Map<string, CandidateMatch>();
  const ambiguousIdsSet = new Set<string>();

  for (const clause of clauses) {
    const clauseCandidates: CandidateMatch[] = [];
    for (const fact of eligibleFacts) {
      const candidate = evaluateClauseAgainstFact(clause, fact, idfMap);
      if (candidate) {
        clauseCandidates.push(candidate);
      }
    }

    const { accepted, ambiguousIds } = resolveClauseCandidates(clauseCandidates, completedFactIds);

    for (const id of ambiguousIds) {
      ambiguousIdsSet.add(id);
    }

    for (const match of accepted) {
      const existing = bestMatchByFactId.get(match.fact.id);
      if (!existing || match.score > existing.score) {
        bestMatchByFactId.set(match.fact.id, match);
      }
    }
  }

  for (const matchedId of bestMatchByFactId.keys()) {
    ambiguousIdsSet.delete(matchedId);
  }

  const matchedCandidates = Array.from(bestMatchByFactId.values()).sort(
    (a, b) => a.fact.order - b.fact.order
  );
  const ambiguousFactIds = Array.from(ambiguousIdsSet);

  if (matchedCandidates.length === 0) {
    const totals = computeTotalsAndAccuracy(allFacts, nextState.itemOutcomes);
    return {
      nextState,
      report: {
        doctorMessage: message,
        matched: [],
        outOfScript: true,
        ...(ambiguousFactIds.length > 0 ? { ambiguousFactIds } : {}),
        patientReply: outOfScriptReply,
        triggeredPatientQuestionId: null,
        answeredPatientQuestionId: null,
        outcomes: [],
        ...totals,
      },
    };
  }

  const turnOutcomes: VariantTurnReport['outcomes'] = [];
  const replyParts: string[] = [];
  let answeredPatientQuestionId: string | null = null;

  const matchedPatientFacts = matchedCandidates.filter((m) => m.fact.direction === 'patient_asks');
  const matchedDoctorFacts = matchedCandidates.filter((m) => m.fact.direction === 'doctor_asks');

  // 1. Xử lý câu trả lời của BS dành cho câu hỏi BN đang chờ hoặc đã bỏ qua trước đó
  for (const match of matchedPatientFacts) {
    const fact = match.fact;
    const prev = nextState.itemOutcomes[fact.id];
    const isActive = nextState.activePatientQuestionId === fact.id;

    if (prev && isCompletedOutcome(prev.outcome)) {
      nextState.itemOutcomes[fact.id] = {
        ...prev,
        askCount: prev.askCount + 1,
      };
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'duplicate',
        awardedPoints: 0,
        maxPoints: fact.points,
        reason: 'Bác sĩ lặp lại câu trả lời cho câu hỏi bệnh nhân đã xử lý trước đó.',
      });
    } else if (prev && prev.outcome === 'skipped') {
      const awarded = computeLatePoints(fact.points, rubricPolicy);
      nextState.itemOutcomes[fact.id] = {
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.points,
        askCount: prev.askCount + 1,
        ...(prev.skippedAfterOrder !== undefined
          ? { skippedAfterOrder: prev.skippedAfterOrder }
          : {}),
      };
      answeredPatientQuestionId = fact.id;
      if (isActive) {
        nextState.activePatientQuestionId = null;
      }
      nextState.highestOrderReached = Math.max(nextState.highestOrderReached, fact.order);
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.points,
        reason: `Trả lời bù câu hỏi bệnh nhân sau khi bỏ qua (chính sách: ${rubricPolicy.latePolicy}).`,
      });
    } else {
      const outcome: ItemOutcome =
        isActive || fact.order >= nextState.highestOrderReached ? 'on_time' : 'out_of_order';
      const awarded =
        outcome === 'on_time' ? roundScore(fact.points) : computeLatePoints(fact.points, rubricPolicy);
      nextState.itemOutcomes[fact.id] = {
        outcome,
        awardedPoints: awarded,
        maxPoints: fact.points,
        askCount: 1,
      };
      answeredPatientQuestionId = fact.id;
      if (isActive) {
        nextState.activePatientQuestionId = null;
      }
      nextState.highestOrderReached = Math.max(nextState.highestOrderReached, fact.order);
      turnOutcomes.push({
        factId: fact.id,
        outcome,
        awardedPoints: awarded,
        maxPoints: fact.points,
        reason:
          outcome === 'on_time'
            ? 'Trả lời câu hỏi bệnh nhân đúng thời điểm.'
            : `Trả lời câu hỏi bệnh nhân sai thứ tự (chính sách: ${rubricPolicy.latePolicy}).`,
      });
    }

    if (fact.patientReply) {
      replyParts.push(fact.patientReply);
    }
  }

  // 2. Nếu BN đang có câu hỏi chờ nhưng BS bỏ qua để hỏi mục khác -> đánh dấu `skipped`
  if (
    nextState.activePatientQuestionId !== null &&
    matchedDoctorFacts.length > 0 &&
    !matchedPatientFacts.some((m) => m.fact.id === nextState.activePatientQuestionId)
  ) {
    const ignoredId = nextState.activePatientQuestionId;
    const ignoredFact = factById.get(ignoredId);
    if (ignoredFact && !nextState.itemOutcomes[ignoredId]) {
      const skippedAfterOrder = Math.max(
        nextState.highestOrderReached,
        matchedDoctorFacts[0]?.fact.order ?? nextState.highestOrderReached
      );
      nextState.itemOutcomes[ignoredId] = {
        outcome: 'skipped',
        awardedPoints: 0,
        maxPoints: ignoredFact.points,
        askCount: 0,
        skippedAfterOrder,
      };
      turnOutcomes.push({
        factId: ignoredId,
        outcome: 'skipped',
        awardedPoints: 0,
        maxPoints: ignoredFact.points,
        reason: 'Bác sĩ bỏ qua câu hỏi đang chờ của bệnh nhân để chuyển sang nội dung khác.',
      });
    }
    nextState.activePatientQuestionId = null;
  }

  // 3. Chấm các mục BS -> BN (`doctor_asks`) theo thứ tự tăng dần của `order` trong lượt hiện tại
  const matchedDoctorIdsInTurn = new Set(matchedDoctorFacts.map((m) => m.fact.id));

  for (const match of matchedDoctorFacts) {
    const fact = match.fact;
    const prev = nextState.itemOutcomes[fact.id];

    if (prev && isCompletedOutcome(prev.outcome)) {
      nextState.itemOutcomes[fact.id] = {
        ...prev,
        askCount: prev.askCount + 1,
      };
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'duplicate',
        awardedPoints: 0,
        maxPoints: fact.points,
        reason: 'Mục bảng kiểm này đã được hỏi trước đó (trùng lặp).',
      });
    } else if (prev && prev.outcome === 'skipped') {
      const awarded = computeLatePoints(fact.points, rubricPolicy);
      nextState.itemOutcomes[fact.id] = {
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.points,
        askCount: prev.askCount + 1,
        ...(prev.skippedAfterOrder !== undefined
          ? { skippedAfterOrder: prev.skippedAfterOrder }
          : {}),
      };
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.points,
        reason: `Hỏi bù mục đã bỏ qua trước đó (chính sách: ${rubricPolicy.latePolicy}).`,
      });
    } else if (fact.order < nextState.highestOrderReached) {
      const awarded = computeLatePoints(fact.points, rubricPolicy);
      nextState.itemOutcomes[fact.id] = {
        outcome: 'out_of_order',
        awardedPoints: awarded,
        maxPoints: fact.points,
        askCount: 1,
      };
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'out_of_order',
        awardedPoints: awarded,
        maxPoints: fact.points,
        reason: `Hỏi sau khi đã vượt qua thứ tự ${nextState.highestOrderReached} (chính sách: ${rubricPolicy.latePolicy}).`,
      });
    } else {
      for (const prior of allFacts) {
        if (
          prior.direction === 'doctor_asks' &&
          prior.required &&
          prior.order < fact.order &&
          !nextState.itemOutcomes[prior.id] &&
          !matchedDoctorIdsInTurn.has(prior.id)
        ) {
          nextState.itemOutcomes[prior.id] = {
            outcome: 'skipped',
            awardedPoints: 0,
            maxPoints: prior.points,
            askCount: 0,
            skippedAfterOrder: fact.order,
          };
          turnOutcomes.push({
            factId: prior.id,
            outcome: 'skipped',
            awardedPoints: 0,
            maxPoints: prior.points,
            reason: `Bị bỏ qua do bác sĩ chuyển sang bước thứ tự ${fact.order} trước.`,
          });
        }
      }

      const awarded = roundScore(fact.points);
      nextState.itemOutcomes[fact.id] = {
        outcome: 'on_time',
        awardedPoints: awarded,
        maxPoints: fact.points,
        askCount: 1,
      };
      nextState.highestOrderReached = Math.max(nextState.highestOrderReached, fact.order);
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'on_time',
        awardedPoints: awarded,
        maxPoints: fact.points,
        reason: 'Hỏi đúng trình tự bảng kiểm.',
      });
    }

    if (fact.patientReply) {
      replyParts.push(fact.patientReply);
    }
  }

  // 4. Kiểm tra kích hoạt câu hỏi mới từ phía bệnh nhân (`patient_asks`)
  let triggeredPatientQuestionId: string | null = null;
  const triggeredFact = findNextTriggeredPatientQuestion(allFacts, nextState);
  if (triggeredFact) {
    nextState.activePatientQuestionId = triggeredFact.id;
    nextState.triggeredPatientQuestionIds.push(triggeredFact.id);
    triggeredPatientQuestionId = triggeredFact.id;
    if (triggeredFact.patientQuestion) {
      replyParts.push(triggeredFact.patientQuestion);
    }
  }

  const matchedReport: VariantMatch[] = matchedCandidates.map((m) => ({
    factId: m.fact.id,
    order: m.fact.order,
    score: m.score,
    confidence: m.confidence,
    explanation: m.explanation,
    matchedClause: m.matchedClause,
  }));

  const patientReply = replyParts.length > 0 ? replyParts.join('\n') : outOfScriptReply;
  const totals = computeTotalsAndAccuracy(allFacts, nextState.itemOutcomes);

  return {
    nextState,
    report: {
      doctorMessage: message,
      matched: matchedReport,
      outOfScript: false,
      ...(ambiguousFactIds.length > 0 ? { ambiguousFactIds } : {}),
      patientReply,
      triggeredPatientQuestionId,
      answeredPatientQuestionId,
      outcomes: turnOutcomes,
      ...totals,
    },
  };
}

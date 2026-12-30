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

export const VARIANT_NAME = 'B_Vietnamese_Recall_First';

const OUT_OF_SCRIPT_PREFIX = '[Chưa có thông tin trong tài liệu ca bệnh] —';
const DEFAULT_OUT_OF_SCRIPT_REPLY =
  `${OUT_OF_SCRIPT_PREFIX} Tôi chưa có thông tin về nội dung bác sĩ vừa hỏi trong tài liệu ca bệnh hiện tại.`;
const DEFAULT_PATIENT_ACK = 'Cảm ơn bác sĩ đã giải thích.';

const MIN_MATCH_SCORE = 0.44;
const HIGH_CONFIDENCE_THRESHOLD = 0.78;
const MEDIUM_CONFIDENCE_THRESHOLD = 0.56;
const DISJOINT_MULTI_MATCH_THRESHOLD = 0.70;
const AMBIGUITY_MARGIN = 0.08;

type FactDirection = 'doctor_asks' | 'patient_asks';
type LatePolicy = 'deduct' | 'ignore' | 'full';

interface NormalizedFact {
  id: string;
  order: number;
  direction: FactDirection;
  maxPoints: number;
  label: string;
  candidatePhrases: string[];
  ideaGroups: string[][];
  patientReply: string;
  patientQuestion: string;
  patientAcknowledgement: string;
  triggerAfterFactIds: string[];
  triggerAtOrder: number | null;
}

interface NormalizedRubric {
  latePolicy: LatePolicy;
  lateRecoveryMultiplier: number;
  latePenaltyPoints: number | null;
  outOfOrderMultiplier: number;
}

interface ClauseUnit {
  raw: string;
  normalized: string;
  expanded: string;
  tokens: string[];
  contentTokens: string[];
}

interface PhraseEval {
  score: number;
  coverage: number;
  unigramDice: number;
  unigramJaccard: number;
  bigramScore: number;
  charBigramScore: number;
  matchedClauseTokenIndices: Set<number>;
  matchedPhraseText: string;
  methodTag: string;
}

interface ClauseCandidate {
  fact: NormalizedFact;
  clause: ClauseUnit;
  evalResult: PhraseEval;
}

// ============================================================================
// 1. Vietnamese Normalization, Abbreviations, Synonyms & Stopwords
// ============================================================================

const DIRECT_ABBREVIATIONS: Readonly<Record<string, string>> = {
  bn: 'benh nhan',
  bs: 'bac si',
  sdt: 'so dien thoai',
  ts: 'tien su',
  tsgd: 'tien su gia dinh',
  gd: 'gia dinh',
  bd: 'bat dau',
  ko: 'khong',
  k: 'khong',
  khg: 'khong',
  kg: 'khong',
  dc: 'duoc',
  dk: 'duoc',
  ntn: 'nhu the nao',
  nn: 'nghe nghiep',
  dchi: 'dia chi',
  dcnha: 'dia chi',
  sn: 'nam sinh',
  ns: 'nam sinh',
  ldvv: 'ly do vao vien',
  tc: 'trieu chung',
  kq: 'ket qua',
  xn: 'xet nghiem',
  trc: 'truoc',
  cx: 'cung',
  vs: 'voi',
  ng: 'nguoi',
  mn: 'moi nguoi',
  tv: 'tu van',
  hd: 'huong dan',
  bhyt: 'bao hiem y te',
};

// Abbreviations with multiple natural Vietnamese meanings (evaluated as variants during scoring)
const AMBIGUOUS_ABBREVIATION_ALIASES: Readonly<Record<string, readonly string[]>> = {
  bh: ['bao gio', 'bay gio', 'bao hiem'],
  dt: ['dien thoai', 'dieu tri'],
  ts: ['tien su', 'tai sao'],
  ct: ['chi tiet', 'cong tac'],
  tt: ['thong tin', 'tinh trang', 'thu tuc'],
};

// Conversational Vietnamese equivalence groups (strictly linguistic/non-clinical)
const CONVERSATIONAL_SYNONYM_GROUPS: ReadonlyArray<readonly string[]> = [
  ['ho ten', 'ten', 'goi la', 'danh tinh'],
  ['tuoi', 'nam sinh', 'sinh nam', 'bao nhieu tuoi'],
  ['dia chi', 'cho o', 'noi o', 'cu tru', 'o dau', 'song o'],
  ['nghe nghiep', 'cong viec', 'lam nghe', 'lam gi'],
  ['so dien thoai', 'dien thoai', 'so may', 'lien he', 'lien lac'],
  ['bat dau', 'khoi phat', 'khi nao', 'bao gio', 'luc nao', 'thoi diem', 'tu bao gio'],
  ['gia dinh', 'nguoi nha', 'nguoi than'],
  ['tien su', 'truoc day', 'tung co', 'da tung'],
  ['ly do', 'nguyen nhan', 'vi sao', 'tai sao'],
  ['xac nhan', 'dong y', 'chap thuan', 'xac thuc'],
  ['huong dan', 'giai thich', 'tu van', 'chi dan'],
  ['quy trinh', 'thu tuc', 'cac buoc'],
  ['tom tat', 'tong ket', 'ban tom tat', 'phieu tom tat'],
  ['bao hiem', 'the bao hiem', 'bao hiem y te'],
];

const VIETNAMESE_STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'ah',
  'nha',
  'nhe',
  'nhen',
  'vang',
  'da',
  'thua',
  'xin',
  'chao',
  'em',
  'anh',
  'chi',
  'bac',
  'chu',
  'co',
  'ong',
  'ba',
  'ban',
  'toi',
  'minh',
  'cho',
  'hoi',
  'xem',
  'la',
  'thi',
  'ma',
  'o',
  'tai',
  'cua',
  'nay',
  'kia',
  'do',
  'day',
  'ay',
  'gi',
  'nao',
  'sao',
  'the',
  'vay',
  'nhi',
  'nhu',
  'chua',
  'roi',
  'nua',
  'them',
  'mot',
  'chut',
  'ti',
  've',
  'va',
  'voi',
  'con',
  'cung',
  'hay',
  'hoac',
  'de',
  'tu',
  'den',
  'trong',
  'ngoai',
  'ra',
  'di',
  'lai',
  'len',
  'xuong',
  'duoc',
  'khong',
  'bi',
  'se',
  'dang',
  'rat',
  'qua',
  'lam',
  'vui',
  'long',
  'phep',
]);

const SINGLE_TOKEN_SYNONYM_MAP: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  for (const group of CONVERSATIONAL_SYNONYM_GROUPS) {
    const singleWords = group.filter((item) => !item.includes(' '));
    for (const w of singleWords) {
      let bucket = map.get(w);
      if (!bucket) {
        bucket = new Set<string>();
        map.set(w, bucket);
      }
      for (const peer of singleWords) {
        if (peer !== w) {
          bucket.add(peer);
        }
      }
    }
  }
  return map;
})();

function stripDiacriticsFallback(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeVietnameseText(raw: string): string {
  if (!raw) return '';
  const preCleaned = raw
    .replace(/đ\/c/gi, ' dia chi ')
    .replace(/d\/c/gi, ' dia chi ')
    .replace(/sđt/gi, ' sdt ')
    .replace(/tsgđ/gi, ' tsgd ')
    .replace(/gđ/gi, ' gd ')
    .replace(/bđ/gi, ' bd ')
    .replace(/đc/gi, ' dc ');
  const viaShared = normalizeAnswer(preCleaned);
  return stripDiacriticsFallback(viaShared);
}

function expandAbbreviations(normalizedText: string): string {
  if (!normalizedText) return '';
  const tokens = normalizedText.split(' ').filter(Boolean);
  const expanded: string[] = [];
  for (const tok of tokens) {
    const mapped = DIRECT_ABBREVIATIONS[tok];
    expanded.push(mapped ?? tok);
  }
  return expanded.join(' ').replace(/\s+/g, ' ').trim();
}

function getContentTokens(tokens: string[]): string[] {
  const filtered = tokens.filter((t) => !VIETNAMESE_STOPWORDS.has(t));
  return filtered.length > 0 ? filtered : tokens;
}

function expandParentheticalVariants(phrase: string): string[] {
  const trimmed = phrase.trim();
  if (!trimmed) return [];
  if (!trimmed.includes('(') || !trimmed.includes(')')) {
    return [trimmed];
  }
  const withoutParensContent = trimmed.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const withParensContent = trimmed.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  const results = new Set<string>();
  if (withParensContent) results.add(withParensContent);
  if (withoutParensContent) results.add(withoutParensContent);
  return Array.from(results);
}

// ============================================================================
// 2. Conversational Multi-Clause Vietnamese Splitter (Comma-less Resilient)
// ============================================================================

const PROTECTED_COMPOUNDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bho\s+va\s+ten\b/g, 'ho__va__ten'],
  [/\bngay\s+va\s+gio\b/g, 'ngay__va__gio'],
  [/\bco\s+hay\s+khong\b/g, 'co__hay__khong'],
  [/\bten\s+va\s+ho\b/g, 'ten__va__ho'],
];

function protectCompounds(text: string): string {
  let out = text;
  for (const [pattern, token] of PROTECTED_COMPOUNDS) {
    out = out.replace(pattern, token);
  }
  return out;
}

function unprotectCompounds(text: string): string {
  return text.replace(/__/g, ' ');
}

const CONJUNCTION_SPLIT_REGEX = new RegExp(
  [
    '\\bcho\\s+(?:em\\s+|toi\\s+|minh\\s+)?hoi\\s+them(?:\\s+ve|\\s+la)?\\b',
    '\\bhoi\\s+them(?:\\s+ve|\\s+la)?\\b',
    '\\bngoai\\s+ra(?:\\s+thi|\\s+con)?\\b',
    '\\bben\\s+canh\\s+do\\b',
    '\\btiep\\s+theo(?:\\s+la|\\s+thi)?\\b',
    '\\bsau\\s+do(?:\\s+thi)?\\b',
    '\\bdong\\s+thoi\\b',
    '\\bthe\\s+con\\b',
    '\\bvay\\s+con\\b',
    '\\bchu\\s+con\\b',
    '\\bcon\\s+ve\\b',
    '\\bhay\\s+la\\b',
    '\\bhoac\\s+la\\b',
    '\\bcung\\s+nhu\\b',
    '\\bvoi\\s+lai\\b',
    '\\broi\\s+thi\\b',
    '\\bcon\\b',
    '\\bva\\b',
    '\\bvoi\\b',
    '\\broi\\b',
  ].join('|'),
  'g'
);

const QUESTION_BOUNDARY_REGEX =
  /\b(gi|dau|nao|nhieu|chua|khong|sao|a|nhe|nha)\s+(?=(?:nam\s+nay|bao\s+nhieu|o\s+dau|lam\s+nghe|lam\s+gi|so\s+dien\s+thoai|sdt|dia\s+chi|nghe\s+nghiep|tien\s+su|tsgd|ts|gia\s+dinh|gd|tuoi|ten|ho\s+ten|bat\s+dau|bd|bao\s+gio|bh|khi\s+nao|bao\s+hiem|ly\s+do|quy\s+trinh|phieu\s+tom\s+tat))/g;

function buildClauseUnit(rawSegment: string): ClauseUnit | null {
  const cleanRaw = rawSegment.trim();
  if (!cleanRaw) return null;
  const normalized = normalizeVietnameseText(cleanRaw);
  if (!normalized) return null;
  const expanded = expandAbbreviations(normalized);
  const tokens = expanded.split(' ').filter(Boolean);
  if (tokens.length === 0) return null;
  const contentTokens = getContentTokens(tokens);
  return {
    raw: cleanRaw,
    normalized,
    expanded,
    tokens,
    contentTokens,
  };
}

function splitIntoVietnameseClauses(message: string): {
  clauses: ClauseUnit[];
  fullUnit: ClauseUnit | null;
} {
  const fullUnit = buildClauseUnit(message);
  if (!fullUnit) {
    return { clauses: [], fullUnit: null };
  }

  const roughSegments = message
    .split(/[.?!;:\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const clauses: ClauseUnit[] = [];
  const seenExpanded = new Set<string>();

  for (const segment of roughSegments) {
    const normSeg = normalizeVietnameseText(segment);
    if (!normSeg) continue;
    const protectedSeg = protectCompounds(normSeg);

    const conjParts = protectedSeg
      .split(CONJUNCTION_SPLIT_REGEX)
      .map((p) => unprotectCompounds(p).trim())
      .filter(Boolean);

    const refinedParts: string[] = [];
    for (const part of conjParts) {
      const marked = part.replace(QUESTION_BOUNDARY_REGEX, '$1 ||| ');
      const subParts = marked
        .split('|||')
        .map((p) => p.trim())
        .filter(Boolean);
      refinedParts.push(...subParts);
    }

    const mergedParts: string[] = [];
    for (const part of refinedParts) {
      const expandedPart = expandAbbreviations(part);
      const partTokens = expandedPart.split(' ').filter(Boolean);
      const hasContent = partTokens.some((t) => !VIETNAMESE_STOPWORDS.has(t));
      if (!hasContent && mergedParts.length > 0) {
        mergedParts[mergedParts.length - 1] = `${mergedParts[mergedParts.length - 1]!} ${part}`.trim();
      } else {
        mergedParts.push(part);
      }
    }

    if (mergedParts.length === 1) {
      const unit = buildClauseUnit(segment);
      if (unit && !seenExpanded.has(unit.expanded)) {
        seenExpanded.add(unit.expanded);
        clauses.push(unit);
      }
    } else {
      for (const part of mergedParts) {
        const unit = buildClauseUnit(part);
        if (unit && !seenExpanded.has(unit.expanded)) {
          seenExpanded.add(unit.expanded);
          clauses.push(unit);
        }
      }
    }
  }

  if (clauses.length === 0) {
    clauses.push(fullUnit);
  }

  return { clauses, fullUnit };
}

// ============================================================================
// 3. Adaptive Damerau-Levenshtein + N-gram (Unigram & Bigram) Dice/Jaccard
// ============================================================================

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  if (a === b) return 0;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i]![0] = i;
  for (let j = 0; j <= n; j += 1) dp[0]![j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2]![j - 2]! + cost);
      }
      dp[i]![j] = val;
    }
  }

  return dp[m]![n]!;
}

function isSingleAdjacentTransposition(a: string, b: string): boolean {
  if (a.length !== b.length || a.length < 3) return false;
  const diffs: number[] = [];
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) diffs.push(i);
    if (diffs.length > 2) return false;
  }
  if (diffs.length !== 2) return false;
  const first = diffs[0]!;
  const second = diffs[1]!;
  return second === first + 1 && a[first] === b[second] && a[second] === b[first];
}

function allowedEditDistance(lenA: number, lenB: number): number {
  const minLen = Math.min(lenA, lenB);
  if (minLen <= 3) return 0;
  if (minLen <= 6) return 1;
  if (minLen <= 10) return 2;
  return 3;
}

function tokenSimilarity(phraseToken: string, clauseToken: string): number {
  if (phraseToken === clauseToken) return 1.0;

  const syns = SINGLE_TOKEN_SYNONYM_MAP.get(phraseToken);
  if (syns && syns.has(clauseToken)) {
    return 0.84;
  }

  if (isSingleAdjacentTransposition(phraseToken, clauseToken)) {
    return 0.86;
  }

  const maxLen = Math.max(phraseToken.length, clauseToken.length);
  const maxDist = allowedEditDistance(phraseToken.length, clauseToken.length);
  if (maxDist === 0) return 0;
  if (Math.abs(phraseToken.length - clauseToken.length) > maxDist) return 0;

  const dist = damerauLevenshtein(phraseToken, clauseToken);
  if (dist <= maxDist) {
    return Math.max(0.72, 1 - dist / (maxLen + 0.5));
  }

  return 0;
}

function toTokenBigrams(tokens: string[], unordered: boolean): string[] {
  if (tokens.length < 2) return [];
  const out: string[] = [];
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const a = tokens[i]!;
    const b = tokens[i + 1]!;
    out.push(unordered && a > b ? `${b} ${a}` : `${a} ${b}`);
  }
  return out;
}

function toCharBigrams(text: string): string[] {
  const compact = text.replace(/\s+/g, '');
  if (compact.length < 2) return compact ? [compact] : [];
  const out: string[] = [];
  for (let i = 0; i < compact.length - 1; i += 1) {
    out.push(compact.slice(i, i + 2));
  }
  return out;
}

function multisetDiceAndContainment(
  phraseGrams: string[],
  clauseGrams: string[]
): { dice: number; jaccard: number; containment: number } {
  if (phraseGrams.length === 0 || clauseGrams.length === 0) {
    return { dice: 0, jaccard: 0, containment: 0 };
  }
  const counts = new Map<string, number>();
  for (const g of clauseGrams) {
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  let overlap = 0;
  for (const g of phraseGrams) {
    const remaining = counts.get(g) ?? 0;
    if (remaining > 0) {
      overlap += 1;
      counts.set(g, remaining - 1);
    }
  }
  const dice = (2 * overlap) / (phraseGrams.length + clauseGrams.length);
  const denomJaccard = phraseGrams.length + clauseGrams.length - overlap;
  const jaccard = denomJaccard > 0 ? overlap / denomJaccard : 0;
  const containment = overlap / phraseGrams.length;
  return { dice, jaccard, containment };
}

function getAlternativeClauseVariants(clause: ClauseUnit): ClauseUnit[] {
  const variants: ClauseUnit[] = [clause];
  const rawTokens = clause.normalized.split(' ').filter(Boolean);
  for (const [abbr, expansions] of Object.entries(AMBIGUOUS_ABBREVIATION_ALIASES)) {
    if (!rawTokens.includes(abbr)) continue;
    for (const exp of expansions) {
      const replaced = rawTokens
        .map((t) => (t === abbr ? exp : DIRECT_ABBREVIATIONS[t] ?? t))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (replaced && replaced !== clause.expanded) {
        const tokens = replaced.split(' ').filter(Boolean);
        variants.push({
          raw: clause.raw,
          normalized: clause.normalized,
          expanded: replaced,
          tokens,
          contentTokens: getContentTokens(tokens),
        });
      }
    }
  }
  return variants;
}

function findSubsequenceTokenIndices(haystack: string[], needle: string[]): number[] | null {
  if (needle.length === 0 || needle.length > haystack.length) return null;
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let ok = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const indices: number[] = [];
      for (let j = 0; j < needle.length; j += 1) {
        indices.push(i + j);
      }
      return indices;
    }
  }
  return null;
}

function collectMultiWordSynonymCredits(
  clauseTokens: string[],
  phraseTokens: string[],
  phraseContent: string[]
): { creditedPhraseContentIndices: Set<number>; matchedClauseIndices: Set<number> } {
  const creditedPhraseContentIndices = new Set<number>();
  const matchedClauseIndices = new Set<number>();

  for (const group of CONVERSATIONAL_SYNONYM_GROUPS) {
    const matchedPhrasePeers: string[] = [];
    const matchedClausePeers: Array<{ peer: string; indices: number[] }> = [];

    for (const peer of group) {
      const peerTokens = peer.split(' ').filter(Boolean);
      if (findSubsequenceTokenIndices(phraseTokens, peerTokens)) {
        matchedPhrasePeers.push(peer);
      }
      const cIdx = findSubsequenceTokenIndices(clauseTokens, peerTokens);
      if (cIdx) {
        matchedClausePeers.push({ peer, indices: cIdx });
      }
    }

    if (matchedPhrasePeers.length === 0 || matchedClausePeers.length === 0) continue;

    const crossHit = matchedClausePeers.find((c) => !matchedPhrasePeers.includes(c.peer));
    if (!crossHit) continue;

    const peerContentTokens = new Set<string>(
      matchedPhrasePeers.flatMap((p) => getContentTokens(p.split(' ').filter(Boolean)))
    );

    for (let idx = 0; idx < phraseContent.length; idx += 1) {
      if (peerContentTokens.has(phraseContent[idx]!)) {
        creditedPhraseContentIndices.add(idx);
      }
    }
    for (const cIdx of crossHit.indices) {
      matchedClauseIndices.add(cIdx);
    }
  }

  return { creditedPhraseContentIndices, matchedClauseIndices };
}

function evaluatePhraseAgainstClauseVariant(
  clause: ClauseUnit,
  rawPhrase: string
): PhraseEval {
  const normPhrase = normalizeVietnameseText(rawPhrase);
  const expandedPhrase = expandAbbreviations(normPhrase);
  const phraseTokens = expandedPhrase.split(' ').filter(Boolean);
  if (phraseTokens.length === 0) {
    return {
      score: 0,
      coverage: 0,
      unigramDice: 0,
      unigramJaccard: 0,
      bigramScore: 0,
      charBigramScore: 0,
      matchedClauseTokenIndices: new Set<number>(),
      matchedPhraseText: rawPhrase,
      methodTag: 'empty',
    };
  }

  const phraseContent = getContentTokens(phraseTokens);
  const matchedClauseIndices = new Set<number>();

  const exactIndices = findSubsequenceTokenIndices(clause.tokens, phraseTokens);
  if (exactIndices) {
    for (const idx of exactIndices) {
      matchedClauseIndices.add(idx);
    }
    const lenRatio = Math.min(1, phraseTokens.length / Math.max(1, clause.tokens.length));
    const exactScore = Math.min(1, 0.92 + 0.08 * lenRatio);
    return {
      score: roundScore(exactScore),
      coverage: 1,
      unigramDice: roundScore((2 * phraseTokens.length) / (phraseTokens.length + clause.tokens.length)),
      unigramJaccard: roundScore(phraseTokens.length / Math.max(phraseTokens.length, clause.tokens.length)),
      bigramScore: 1,
      charBigramScore: 1,
      matchedClauseTokenIndices: matchedClauseIndices,
      matchedPhraseText: rawPhrase,
      methodTag: 'exact_phrase',
    };
  }

  const synCredits = collectMultiWordSynonymCredits(clause.tokens, phraseTokens, phraseContent);
  for (const cIdx of synCredits.matchedClauseIndices) {
    matchedClauseIndices.add(cIdx);
  }

  let totalSim = 0;
  let strongTokenMatches = 0;
  let usedFuzzy = false;
  let usedSynonym = synCredits.creditedPhraseContentIndices.size > 0;

  for (let pIdx = 0; pIdx < phraseContent.length; pIdx += 1) {
    const pTok = phraseContent[pIdx]!;
    let bestSim = synCredits.creditedPhraseContentIndices.has(pIdx) ? 0.86 : 0;
    let bestIdx = -1;

    for (let idx = 0; idx < clause.tokens.length; idx += 1) {
      const cTok = clause.tokens[idx]!;
      const sim = tokenSimilarity(pTok, cTok);
      if (sim > bestSim) {
        bestSim = sim;
        bestIdx = idx;
      }
    }

    if (bestSim > 0) {
      totalSim += bestSim;
      if (bestIdx >= 0) {
        matchedClauseIndices.add(bestIdx);
      }
      if (bestSim >= 0.72) {
        strongTokenMatches += 1;
      }
      if (bestIdx >= 0 && bestSim < 1 && bestSim !== 0.84) {
        usedFuzzy = true;
      } else if (bestSim === 0.84) {
        usedSynonym = true;
      }
    }
  }

  const coverage = totalSim / phraseContent.length;

  if (strongTokenMatches === 0) {
    const compactClause = clause.expanded.replace(/\s+/g, '');
    const compactPhrase = expandedPhrase.replace(/\s+/g, '');
    if (compactPhrase.length >= 5 && compactClause.includes(compactPhrase)) {
      return {
        score: 0.88,
        coverage: 1,
        unigramDice: 0.85,
        unigramJaccard: 0.8,
        bigramScore: 0.85,
        charBigramScore: 1,
        matchedClauseTokenIndices: new Set<number>([0]),
        matchedPhraseText: rawPhrase,
        methodTag: 'compact_compound',
      };
    }
    return {
      score: 0,
      coverage: 0,
      unigramDice: 0,
      unigramJaccard: 0,
      bigramScore: 0,
      charBigramScore: 0,
      matchedClauseTokenIndices: new Set<number>(),
      matchedPhraseText: rawPhrase,
      methodTag: 'none',
    };
  }

  const matchedRatio = strongTokenMatches / phraseContent.length;
  if (phraseContent.length >= 3 && strongTokenMatches === 1 && coverage < 0.45) {
    return {
      score: roundScore(coverage * 0.75),
      coverage: roundScore(coverage),
      unigramDice: 0,
      unigramJaccard: 0,
      bigramScore: 0,
      charBigramScore: 0,
      matchedClauseTokenIndices: matchedClauseIndices,
      matchedPhraseText: rawPhrase,
      methodTag: 'weak_partial',
    };
  }

  const denomDice = phraseContent.length + clause.contentTokens.length;
  const unigramDice = denomDice > 0 ? Math.min(1, (2 * totalSim) / denomDice) : 0;
  const denomJaccard = phraseContent.length + clause.contentTokens.length - totalSim;
  const unigramJaccard = denomJaccard > 0 ? Math.min(1, totalSim / denomJaccard) : 0;

  const phraseOrderedBi = toTokenBigrams(phraseContent, false);
  const clauseOrderedBi = toTokenBigrams(clause.contentTokens, false);
  const phraseUnorderedBi = toTokenBigrams(phraseContent, true);
  const clauseUnorderedBi = toTokenBigrams(clause.contentTokens, true);

  let bigramScore = coverage;
  if (phraseOrderedBi.length > 0 && clauseOrderedBi.length > 0) {
    const orderedStats = multisetDiceAndContainment(phraseOrderedBi, clauseOrderedBi);
    const unorderedStats = multisetDiceAndContainment(phraseUnorderedBi, clauseUnorderedBi);
    const lexicalBigram = Math.max(
      orderedStats.containment * 0.65 + orderedStats.dice * 0.35,
      (unorderedStats.containment * 0.65 + unorderedStats.dice * 0.35) * 0.92
    );
    bigramScore = usedSynonym ? Math.max(lexicalBigram, coverage * 0.85) : lexicalBigram;
  }

  const charStats = multisetDiceAndContainment(
    toCharBigrams(phraseContent.join(' ')),
    toCharBigrams(clause.contentTokens.join(' '))
  );
  const charBigramScore = charStats.containment * 0.7 + charStats.dice * 0.3;

  let composite =
    0.50 * coverage +
    0.16 * unigramDice +
    0.10 * unigramJaccard +
    0.14 * bigramScore +
    0.10 * charBigramScore;

  if (matchedRatio >= 1 && coverage >= 0.84) {
    composite = Math.max(composite, 0.84 + 0.12 * unigramDice);
  } else if (matchedRatio >= 0.75 && coverage >= 0.72) {
    composite = Math.max(composite, 0.70 + 0.12 * unigramDice);
  }

  if (phraseContent.length >= 2 && matchedRatio < 0.5) {
    composite *= 0.82;
  }

  const methodTag = usedFuzzy
    ? 'fuzzy_ngram'
    : usedSynonym
      ? 'synonym_ngram'
      : 'ngram_coverage';

  return {
    score: roundScore(Math.min(1, Math.max(0, composite))),
    coverage: roundScore(coverage),
    unigramDice: roundScore(unigramDice),
    unigramJaccard: roundScore(unigramJaccard),
    bigramScore: roundScore(bigramScore),
    charBigramScore: roundScore(charBigramScore),
    matchedClauseTokenIndices: matchedClauseIndices,
    matchedPhraseText: rawPhrase,
    methodTag,
  };
}

function evaluateFactOnClause(clause: ClauseUnit, fact: NormalizedFact): PhraseEval {
  const clauseVariants = getAlternativeClauseVariants(clause);
  let bestEval: PhraseEval = {
    score: 0,
    coverage: 0,
    unigramDice: 0,
    unigramJaccard: 0,
    bigramScore: 0,
    charBigramScore: 0,
    matchedClauseTokenIndices: new Set<number>(),
    matchedPhraseText: fact.label,
    methodTag: 'none',
  };

  for (const variant of clauseVariants) {
    for (const phrase of fact.candidatePhrases) {
      const res = evaluatePhraseAgainstClauseVariant(variant, phrase);
      if (res.score > bestEval.score) {
        bestEval = res;
      }
    }
  }

  if (fact.ideaGroups.length > 0) {
    for (const variant of clauseVariants) {
      let groupSum = 0;
      let minGroupScore = 1;
      const combinedIndices = new Set<number>();
      const matchedLabels: string[] = [];

      for (const group of fact.ideaGroups) {
        let bestInGroup: PhraseEval | null = null;
        for (const option of group) {
          const res = evaluatePhraseAgainstClauseVariant(variant, option);
          if (!bestInGroup || res.score > bestInGroup.score) {
            bestInGroup = res;
          }
        }
        const gScore = bestInGroup ? bestInGroup.score : 0;
        groupSum += gScore;
        if (gScore < minGroupScore) minGroupScore = gScore;
        if (bestInGroup && gScore >= 0.45) {
          for (const idx of bestInGroup.matchedClauseTokenIndices) {
            combinedIndices.add(idx);
          }
          matchedLabels.push(bestInGroup.matchedPhraseText);
        }
      }

      const avgGroupScore = groupSum / fact.ideaGroups.length;
      const andScore =
        minGroupScore >= 0.45
          ? roundScore(0.7 * avgGroupScore + 0.3 * minGroupScore)
          : roundScore(avgGroupScore * 0.65);

      if (andScore > bestEval.score) {
        bestEval = {
          score: andScore,
          coverage: roundScore(avgGroupScore),
          unigramDice: roundScore(avgGroupScore),
          unigramJaccard: roundScore(minGroupScore),
          bigramScore: roundScore(avgGroupScore),
          charBigramScore: roundScore(avgGroupScore),
          matchedClauseTokenIndices: combinedIndices,
          matchedPhraseText: matchedLabels.join(' + ') || fact.label,
          methodTag: 'idea_groups_and_or',
        };
      }
    }
  }

  return bestEval;
}

// ============================================================================
// 4. Safe Schema Adapter (Strict TypeScript Compatible with OsceCase / RubricConfig)
// ============================================================================

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function pickString(obj: Record<string, unknown>, keys: readonly string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

function pickNumber(obj: Record<string, unknown>, keys: readonly string[]): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function pickStringArray(obj: Record<string, unknown>, keys: readonly string[]): string[] {
  const results: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim().length > 0) {
          results.push(item.trim());
        }
      }
    }
  }
  return results;
}

function extractIdeaGroups(obj: Record<string, unknown>): string[][] {
  const keys = ['ideaGroups', 'requiredGroups', 'matchGroups', 'requiredIdeas', 'acceptedIdeas'];
  const groups: string[][] = [];

  for (const key of keys) {
    const raw = obj[key];
    if (!Array.isArray(raw)) continue;

    for (const entry of raw) {
      if (Array.isArray(entry)) {
        const opts = entry
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .flatMap((x) => expandParentheticalVariants(x));
        if (opts.length > 0) groups.push(opts);
      } else {
        const rec = asRecord(entry);
        if (rec) {
          const opts = pickStringArray(rec, ['phrases', 'keywords', 'aliases', 'variants', 'options', 'synonyms'])
            .flatMap((x) => expandParentheticalVariants(x));
          const single = pickString(rec, ['phrase', 'text', 'label', 'keyword']);
          if (single) opts.push(...expandParentheticalVariants(single));
          if (opts.length > 0) groups.push(Array.from(new Set(opts)));
        }
      }
    }
  }

  return groups;
}

function extractFacts(osceCase: OsceCase): NormalizedFact[] {
  const caseRec = asRecord(osceCase);
  if (!caseRec) return [];

  const rawList = Array.isArray(caseRec['facts'])
    ? caseRec['facts']
    : Array.isArray(caseRec['items'])
      ? caseRec['items']
      : [];

  const facts: NormalizedFact[] = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const rec = asRecord(rawList[i]);
    if (!rec) continue;

    const id = pickString(rec, ['id', 'factId']) || `fact_${i + 1}`;
    const order = pickNumber(rec, ['order', 'step', 'index']) ?? i + 1;
    const rawDir = pickString(rec, ['direction']);
    const direction: FactDirection = rawDir === 'patient_asks' ? 'patient_asks' : 'doctor_asks';
    const maxPoints = pickNumber(rec, ['points', 'maxPoints', 'weight', 'score']) ?? 1;
    const label = pickString(rec, ['label', 'title', 'topic', 'category', 'checklistLabel']) || id;

    const phraseSet = new Set<string>();
    const addPhrases = (list: string[]): void => {
      for (const raw of list) {
        for (const variant of expandParentheticalVariants(raw)) {
          if (variant.trim().length > 0) {
            phraseSet.add(variant.trim());
          }
        }
      }
    };

    if (direction === 'patient_asks') {
      addPhrases(
        pickStringArray(rec, [
          'acceptedAnswers',
          'expectedAnswers',
          'doctorAnswers',
          'acceptedPhrases',
          'answerKeywords',
          'keywords',
          'matchPhrases',
          'phrases',
          'aliases',
          'synonyms',
          'triggers',
        ])
      );
      const singleAnswer = pickString(rec, [
        'expectedAnswer',
        'sampleAnswer',
        'doctorAnswer',
        'modelAnswer',
      ]);
      if (singleAnswer) addPhrases([singleAnswer]);
    } else {
      addPhrases(
        pickStringArray(rec, [
          'acceptedPhrases',
          'acceptedQueries',
          'doctorQueries',
          'matchPhrases',
          'keywords',
          'triggers',
          'aliases',
          'synonyms',
          'sampleQuestions',
          'expectedQuestions',
          'phrases',
        ])
      );
      const singleQuery = pickString(rec, ['doctorPrompt', 'expectedQuery', 'questionPrompt']);
      if (singleQuery) addPhrases([singleQuery]);
    }

    if (label && label !== id) {
      addPhrases([label]);
    }

    const ideaGroups = extractIdeaGroups(rec);

    const patientReply = pickString(rec, [
      'patientReply',
      'patientAnswer',
      'patientResponse',
      'answer',
      'response',
      'reply',
      'content',
      'script',
      'text',
    ]);

    const patientQuestion = pickString(rec, [
      'patientQuestion',
      'patientPrompt',
      'question',
      'prompt',
      'patientText',
      'content',
      'text',
      'label',
    ]);

    const patientAcknowledgement =
      pickString(rec, [
        'patientAcknowledgement',
        'acknowledgement',
        'afterAnswerReply',
        'followUpReply',
        'patientReply',
        'response',
      ]) || DEFAULT_PATIENT_ACK;

    const triggerAfterFactIds = pickStringArray(rec, [
      'triggerAfterFactIds',
      'triggerFactIds',
      'afterFactIds',
    ]);
    const triggerAtOrder = pickNumber(rec, ['triggerAtOrder', 'triggerOrder', 'afterOrder']);

    facts.push({
      id,
      order,
      direction,
      maxPoints,
      label,
      candidatePhrases: Array.from(phraseSet),
      ideaGroups,
      patientReply,
      patientQuestion,
      patientAcknowledgement,
      triggerAfterFactIds,
      triggerAtOrder,
    });
  }

  return facts.sort((a, b) => a.order - b.order);
}

function extractRubric(rubricConfig: RubricConfig): NormalizedRubric {
  const rec = asRecord(rubricConfig) ?? {};
  const rawPolicy = pickString(rec, ['latePolicy', 'lateRecoveryPolicy']);
  const latePolicy: LatePolicy =
    rawPolicy === 'ignore' || rawPolicy === 'full' || rawPolicy === 'deduct'
      ? rawPolicy
      : 'deduct';

  let lateRecoveryMultiplier = 0.5;
  const directMultiplier = pickNumber(rec, [
    'lateRecoveryMultiplier',
    'lateCreditRatio',
    'lateScoreFactor',
    'lateMultiplier',
  ]);
  const penaltyRatio = pickNumber(rec, [
    'latePenaltyRatio',
    'lateDeductRatio',
    'lateDeductionRatio',
    'deductRatio',
    'penaltyRatio',
  ]);
  const penaltyPercent = pickNumber(rec, ['latePenaltyPercent', 'deductPercent']);
  const latePenaltyPoints = pickNumber(rec, ['latePenaltyPoints', 'deductPoints']);

  if (directMultiplier !== null && directMultiplier >= 0 && directMultiplier <= 1) {
    lateRecoveryMultiplier = directMultiplier;
  } else if (penaltyRatio !== null && penaltyRatio >= 0 && penaltyRatio <= 1) {
    lateRecoveryMultiplier = 1 - penaltyRatio;
  } else if (penaltyPercent !== null && penaltyPercent > 1 && penaltyPercent <= 100) {
    lateRecoveryMultiplier = 1 - penaltyPercent / 100;
  }

  let outOfOrderMultiplier = 1;
  const oooMult = pickNumber(rec, ['outOfOrderMultiplier', 'outOfOrderCreditRatio']);
  const oooPenalty = pickNumber(rec, ['outOfOrderPenaltyRatio']);
  if (oooMult !== null && oooMult >= 0 && oooMult <= 1) {
    outOfOrderMultiplier = oooMult;
  } else if (oooPenalty !== null && oooPenalty >= 0 && oooPenalty <= 1) {
    outOfOrderMultiplier = 1 - oooPenalty;
  }

  return {
    latePolicy,
    lateRecoveryMultiplier,
    latePenaltyPoints,
    outOfOrderMultiplier,
  };
}

// ============================================================================
// 5. Conflict Resolution, Scoring & 2-Way Orchestration
// ============================================================================

function roundScore(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function roundPoints(n: number): number {
  return Math.round(n * 100) / 100;
}

function toConfidence(score: number): 'high' | 'medium' | 'low' {
  if (score >= HIGH_CONFIDENCE_THRESHOLD) return 'high';
  if (score >= MEDIUM_CONFIDENCE_THRESHOLD) return 'medium';
  return 'low';
}

function setsOverlap(a: Set<number>, b: Set<number>): boolean {
  for (const item of a) {
    if (b.has(item)) return true;
  }
  return false;
}

function computeLatePoints(maxPoints: number, rubric: NormalizedRubric): number {
  if (rubric.latePolicy === 'full') return roundPoints(maxPoints);
  if (rubric.latePolicy === 'ignore') return 0;
  if (rubric.latePenaltyPoints !== null) {
    return roundPoints(Math.max(0, maxPoints - rubric.latePenaltyPoints));
  }
  return roundPoints(maxPoints * rubric.lateRecoveryMultiplier);
}

function computeOutOfOrderPoints(maxPoints: number, rubric: NormalizedRubric): number {
  return roundPoints(maxPoints * rubric.outOfOrderMultiplier);
}

function resolveClauseMatches(
  clauses: ClauseUnit[],
  fullUnit: ClauseUnit | null,
  eligibleFacts: NormalizedFact[],
  state: VariantState
): { matches: VariantMatch[]; ambiguousFactIds: string[] } {
  const bestByFactId = new Map<string, VariantMatch>();
  const ambiguousSet = new Set<string>();

  const scoreAndResolveClause = (clause: ClauseUnit): void => {
    const candidates: ClauseCandidate[] = [];
    for (const fact of eligibleFacts) {
      const evalResult = evaluateFactOnClause(clause, fact);
      if (evalResult.score >= MIN_MATCH_SCORE) {
        candidates.push({ fact, clause, evalResult });
      }
    }

    if (candidates.length === 0) return;

    candidates.sort((a, b) => {
      const scoreDiff = b.evalResult.score - a.evalResult.score;
      if (Math.abs(scoreDiff) > 0.025) return scoreDiff;

      const aActive = a.fact.id === state.activePatientQuestionId ? 1 : 0;
      const bActive = b.fact.id === state.activePatientQuestionId ? 1 : 0;
      if (aActive !== bActive && Math.abs(scoreDiff) <= 0.06) {
        return bActive - aActive;
      }

      const covDiff = b.evalResult.coverage - a.evalResult.coverage;
      if (Math.abs(covDiff) > 0.02) return covDiff;

      const aAsked = (state.itemOutcomes[a.fact.id]?.askCount ?? 0) > 0 ? 1 : 0;
      const bAsked = (state.itemOutcomes[b.fact.id]?.askCount ?? 0) > 0 ? 1 : 0;
      if (aAsked !== bAsked) return aAsked - bAsked;

      return a.fact.order - b.fact.order;
    });

    const winners: ClauseCandidate[] = [];
    const top = candidates[0]!;
    winners.push(top);

    for (let i = 1; i < candidates.length; i += 1) {
      const challenger = candidates[i]!;
      const overlapsWithWinner = winners.some((w) =>
        setsOverlap(w.evalResult.matchedClauseTokenIndices, challenger.evalResult.matchedClauseTokenIndices)
      );

      if (!overlapsWithWinner && challenger.evalResult.score >= DISJOINT_MULTI_MATCH_THRESHOLD) {
        winners.push(challenger);
      } else if (
        overlapsWithWinner &&
        top.evalResult.score < HIGH_CONFIDENCE_THRESHOLD &&
        top.evalResult.score - challenger.evalResult.score <= AMBIGUITY_MARGIN
      ) {
        ambiguousSet.add(top.fact.id);
        ambiguousSet.add(challenger.fact.id);
      }
    }

    for (const win of winners) {
      const candidateMatch: VariantMatch = {
        factId: win.fact.id,
        order: win.fact.order,
        score: win.evalResult.score,
        confidence: toConfidence(win.evalResult.score),
        explanation:
          `Khớp "${win.evalResult.matchedPhraseText}" (${win.evalResult.methodTag}, ` +
          `phủ ý ${(win.evalResult.coverage * 100).toFixed(0)}%, ` +
          `Dice ${(win.evalResult.unigramDice * 100).toFixed(0)}%, ` +
          `Bigram ${(win.evalResult.bigramScore * 100).toFixed(0)}%)`,
        matchedClause: win.clause.raw,
      };

      const existing = bestByFactId.get(win.fact.id);
      if (!existing || candidateMatch.score > existing.score) {
        bestByFactId.set(win.fact.id, candidateMatch);
      }
    }
  };

  for (const clause of clauses) {
    scoreAndResolveClause(clause);
  }

  if (bestByFactId.size === 0 && fullUnit && clauses.length > 1) {
    scoreAndResolveClause(fullUnit);
  }

  const matches = Array.from(bestByFactId.values()).sort((a, b) => a.order - b.order);
  return {
    matches,
    ambiguousFactIds: Array.from(ambiguousSet),
  };
}

function isPatientQuestionTriggered(
  pq: NormalizedFact,
  nextOutcomes: VariantState['itemOutcomes'],
  highestOrderReached: number,
  allDoctorFacts: NormalizedFact[]
): boolean {
  if (pq.triggerAfterFactIds.length > 0) {
    return pq.triggerAfterFactIds.every((reqId) => (nextOutcomes[reqId]?.askCount ?? 0) > 0);
  }
  if (pq.triggerAtOrder !== null) {
    return highestOrderReached >= pq.triggerAtOrder;
  }
  const earlierDoctorFacts = allDoctorFacts.filter((f) => f.order < pq.order);
  if (earlierDoctorFacts.length === 0) {
    return highestOrderReached >= 1;
  }
  return earlierDoctorFacts.every((f) => (nextOutcomes[f.id]?.askCount ?? 0) > 0);
}

export function createVariantState(osceCase: OsceCase, rubricConfig: RubricConfig): VariantState {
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
  const facts = extractFacts(state.osceCase);
  const rubric = extractRubric(state.rubricConfig);
  const factById = new Map<string, NormalizedFact>(facts.map((f) => [f.id, f]));
  const doctorFacts = facts.filter((f) => f.direction === 'doctor_asks');
  const patientFacts = facts.filter((f) => f.direction === 'patient_asks');

  const maxScore = roundPoints(facts.reduce((sum, f) => sum + f.maxPoints, 0));

  const nextOutcomes: VariantState['itemOutcomes'] = {};
  for (const [id, rec] of Object.entries(state.itemOutcomes)) {
    nextOutcomes[id] = { ...rec };
  }
  const nextTriggeredIds = [...state.triggeredPatientQuestionIds];
  let nextActivePatientQuestionId = state.activePatientQuestionId;
  let nextHighestOrder = state.highestOrderReached;
  const nextTurnCount = state.turnCount + 1;

  const triggeredSet = new Set<string>(nextTriggeredIds);
  if (nextActivePatientQuestionId) triggeredSet.add(nextActivePatientQuestionId);
  const eligibleFacts = facts.filter(
    (f) => f.direction === 'doctor_asks' || triggeredSet.has(f.id)
  );

  const { clauses, fullUnit } = splitIntoVietnameseClauses(message);
  const { matches, ambiguousFactIds } = resolveClauseMatches(clauses, fullUnit, eligibleFacts, state);

  const turnOutcomes: VariantTurnReport['outcomes'] = [];
  const replySegments: string[] = [];
  let answeredPatientQuestionId: string | null = null;

  const matchedIds = new Set<string>(matches.map((m) => m.factId));

  // 1. Resolve currently active patient_asks question
  if (state.activePatientQuestionId) {
    const activePq = factById.get(state.activePatientQuestionId);
    if (activePq) {
      if (matchedIds.has(activePq.id)) {
        answeredPatientQuestionId = activePq.id;
        nextOutcomes[activePq.id] = {
          outcome: 'on_time',
          awardedPoints: roundPoints(activePq.maxPoints),
          maxPoints: activePq.maxPoints,
          askCount: 1,
        };
        turnOutcomes.push({
          factId: activePq.id,
          outcome: 'on_time',
          awardedPoints: roundPoints(activePq.maxPoints),
          maxPoints: activePq.maxPoints,
          reason: 'Bác sĩ trả lời câu hỏi của bệnh nhân đúng lúc.',
        });
        replySegments.push(activePq.patientAcknowledgement);
        nextActivePatientQuestionId = null;
      } else {
        const skipAnchor = nextHighestOrder > 0 ? nextHighestOrder : activePq.order;
        nextOutcomes[activePq.id] = {
          outcome: 'skipped',
          awardedPoints: 0,
          maxPoints: activePq.maxPoints,
          askCount: 0,
          skippedAfterOrder: skipAnchor,
        };
        turnOutcomes.push({
          factId: activePq.id,
          outcome: 'skipped',
          awardedPoints: 0,
          maxPoints: activePq.maxPoints,
          reason: 'Bác sĩ chưa trả lời câu hỏi đang chờ của bệnh nhân.',
        });
        nextActivePatientQuestionId = null;
      }
    } else {
      nextActivePatientQuestionId = null;
    }
  }

  // 2. Process previously skipped or duplicate patient_asks matches
  for (const match of matches) {
    const fact = factById.get(match.factId);
    if (!fact || fact.direction !== 'patient_asks') continue;
    if (fact.id === state.activePatientQuestionId) continue;

    const prev = nextOutcomes[fact.id];
    if (prev && prev.outcome === 'skipped') {
      const awarded = computeLatePoints(fact.maxPoints, rubric);
      answeredPatientQuestionId = answeredPatientQuestionId ?? fact.id;
      nextOutcomes[fact.id] = {
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.maxPoints,
        askCount: 1,
        ...(prev.skippedAfterOrder !== undefined
          ? { skippedAfterOrder: prev.skippedAfterOrder }
          : {}),
      };
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.maxPoints,
        reason: `Bác sĩ trả lời bù câu hỏi của bệnh nhân (chính sách: ${rubric.latePolicy}).`,
      });
      replySegments.push(fact.patientAcknowledgement);
    } else if (prev && prev.askCount > 0) {
      prev.askCount += 1;
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'duplicate',
        awardedPoints: 0,
        maxPoints: fact.maxPoints,
        reason: 'Nội dung câu hỏi của bệnh nhân đã được trả lời trước đó.',
      });
      replySegments.push(fact.patientAcknowledgement);
    }
  }

  // 3. Process doctor_asks matches in ascending checklist order
  const matchedDoctorItems = matches
    .filter((m) => factById.get(m.factId)?.direction === 'doctor_asks')
    .sort((a, b) => a.order - b.order);

  for (const match of matchedDoctorItems) {
    const fact = factById.get(match.factId)!;
    const prev = nextOutcomes[fact.id];

    if (prev && prev.askCount > 0) {
      prev.askCount += 1;
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'duplicate',
        awardedPoints: 0,
        maxPoints: fact.maxPoints,
        reason: 'Mục này đã được bác sĩ hỏi trước đó (không cộng thêm điểm).',
      });
    } else if (prev && prev.outcome === 'skipped') {
      const awarded = computeLatePoints(fact.maxPoints, rubric);
      nextOutcomes[fact.id] = {
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.maxPoints,
        askCount: 1,
        ...(prev.skippedAfterOrder !== undefined
          ? { skippedAfterOrder: prev.skippedAfterOrder }
          : {}),
      };
      turnOutcomes.push({
        factId: fact.id,
        outcome: 'late_recovered',
        awardedPoints: awarded,
        maxPoints: fact.maxPoints,
        reason: `Hỏi bù mục đã bỏ qua trước đó (chính sách: ${rubric.latePolicy}).`,
      });
    } else {
      const bypassed = doctorFacts.filter(
        (df) => df.order < fact.order && !nextOutcomes[df.id]
      );

      for (const skippedFact of bypassed) {
        nextOutcomes[skippedFact.id] = {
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
          reason: `Bị bỏ qua khi bác sĩ chuyển sang mục thứ tự ${fact.order}.`,
        });
      }

      if (bypassed.length > 0 || fact.order < nextHighestOrder) {
        const awarded = computeOutOfOrderPoints(fact.maxPoints, rubric);
        nextOutcomes[fact.id] = {
          outcome: 'out_of_order',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          askCount: 1,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'out_of_order',
          awardedPoints: awarded,
          maxPoints: fact.maxPoints,
          reason: 'Bác sĩ hỏi nhảy cóc hoặc sai thứ tự so với bảng kiểm.',
        });
      } else {
        nextOutcomes[fact.id] = {
          outcome: 'on_time',
          awardedPoints: roundPoints(fact.maxPoints),
          maxPoints: fact.maxPoints,
          askCount: 1,
        };
        turnOutcomes.push({
          factId: fact.id,
          outcome: 'on_time',
          awardedPoints: roundPoints(fact.maxPoints),
          maxPoints: fact.maxPoints,
          reason: 'Hỏi đúng thứ tự bảng kiểm.',
        });
      }

      if (fact.order > nextHighestOrder) {
        nextHighestOrder = fact.order;
      }
    }

    if (fact.patientReply) {
      replySegments.push(fact.patientReply);
    } else {
      replySegments.push(
        `${OUT_OF_SCRIPT_PREFIX} Tài liệu ca bệnh chưa có lời thoại chi tiết cho mục "${fact.label}".`
      );
    }
  }

  // 4. Evaluate newly triggered patient_asks questions
  let triggeredPatientQuestionId: string | null = null;
  if (!nextActivePatientQuestionId) {
    for (const pq of patientFacts) {
      if (nextTriggeredIds.includes(pq.id)) continue;
      if ((nextOutcomes[pq.id]?.askCount ?? 0) > 0) continue;

      if (isPatientQuestionTriggered(pq, nextOutcomes, nextHighestOrder, doctorFacts)) {
        triggeredPatientQuestionId = pq.id;
        nextActivePatientQuestionId = pq.id;
        nextTriggeredIds.push(pq.id);
        if (pq.patientQuestion) {
          replySegments.push(pq.patientQuestion);
        }
        break;
      }
    }
  }

  // 5. Strict anti-hallucination patient reply
  const outOfScript = matches.length === 0;
  let patientReply: string;
  if (outOfScript) {
    patientReply =
      replySegments.length > 0
        ? `${DEFAULT_OUT_OF_SCRIPT_REPLY}\n${replySegments.join(' ')}`
        : DEFAULT_OUT_OF_SCRIPT_REPLY;
  } else {
    patientReply = replySegments.join('\n');
  }

  // 6. Compute aggregate rubric metrics
  const outcomeValues = Object.values(nextOutcomes);
  const totalScore = roundPoints(
    outcomeValues.reduce((sum, item) => sum + item.awardedPoints, 0)
  );
  const totalEvaluated = outcomeValues.length;
  const onTimeCount = outcomeValues.filter((item) => item.outcome === 'on_time').length;
  const sequenceAccuracy =
    totalEvaluated > 0 ? roundScore(onTimeCount / totalEvaluated) : null;

  const nextState: VariantState = {
    osceCase: state.osceCase,
    rubricConfig: state.rubricConfig,
    activePatientQuestionId: nextActivePatientQuestionId,
    triggeredPatientQuestionIds: nextTriggeredIds,
    highestOrderReached: nextHighestOrder,
    itemOutcomes: nextOutcomes,
    turnCount: nextTurnCount,
  };

  const report: VariantTurnReport = {
    doctorMessage: message,
    matched: matches,
    outOfScript,
    ...(ambiguousFactIds.length > 0 ? { ambiguousFactIds } : {}),
    patientReply,
    triggeredPatientQuestionId,
    answeredPatientQuestionId,
    outcomes: turnOutcomes,
    totalScore,
    maxScore,
    sequenceAccuracy,
  };

  return { nextState, report };
}

import type { IntentGroup, PatientFact } from '../types/osce';
import { getAcceptedNormalizedPhrases, normalizeAnswer } from './matching';

export const DEFAULT_MATCH_THRESHOLD = 0.6;
export const DEFAULT_MERGE_JACCARD_THRESHOLD = 0.6;

const MIN_FUZZY_TOKEN_LENGTH = 4;
const INTENT_GROUP_FALLBACK_RECALL = 0.75;

/**
 * Danh sách stopword tiếng Việt bảo thủ (chỉ gồm hư từ / đại từ xưng hô / từ đệm
 * ít xung đột nghĩa khi bỏ dấu) để tránh loại nhầm morpheme chuyên môn như
 * "da", "di", "vi", "co", "dau", "ten", "tu", "khi", "khong", "chua".
 */
const VIETNAMESE_STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'ah',
  'oh',
  'uh',
  'oi',
  'nhe',
  'nha',
  'nhi',
  'hen',
  'ha',
  'vay',
  'nhen',
  'vang',
  'xin',
  'anh',
  'chi',
  'em',
  'toi',
  'minh',
  'chau',
  'ong',
  'cua',
  'la',
  'thi',
  'ma',
  'va',
  'hoac',
  'hay',
  'cac',
  'nhung',
  'mot',
  'nay',
  'kia',
  'day',
  'dang',
  'se',
  'roi',
  'duoc',
  'bi',
  'cho',
  'voi',
  'cung',
  'rat',
  'qua',
  'luon',
  'tai',
  'nhu',
  'thua',
  'gui',
]);

const LEADING_BULLET_REGEX = /^(?:[-*•+]|\d+[.)])\s+/;
const MAJOR_CLAUSE_SPLIT_REGEX = /[\n\r.!?;:]+/;
const SUB_CLAUSE_SPLIT_REGEX =
  /(?:,\s*|\s+(?:đồng\s+thời|dong\s+thoi|ngoài\s+ra|ngoai\s+ra|bên\s+cạnh\s+đó|ben\s+canh\s+do|tiếp\s+theo|tiep\s+theo|sau\s+đó|sau\s+do|thêm\s+vào\s+đó|them\s+vao\s+do|còn\s+nữa|con\s+nua|cho\s+(?:em|mình|tôi)\s+hỏi\s+thêm|cho\s+hoi\s+them|và\s+cho\s+(?:em|mình|tôi)\s+hỏi|va\s+cho\s+hoi|và\s+cũng|va\s+cung|và|va)\s+)/iu;

export type IdeaMatchMethod = 'exact_phrase' | 'intent_group' | 'token_overlap';

export interface FactMatch {
  factId: string;
  fact: PatientFact;
  order: number;
  stage: string;
  score: number;
  method: IdeaMatchMethod;
  matchedClause: string;
  matchedPattern?: string;
}

export interface MatchOptions {
  allowMultiIntentPerMessage?: boolean;
  matchThreshold?: number;
}

export interface FilteredIdeaCluster {
  canonical: string;
  normalizedCanonical: string;
  variants: string[];
  mergedCount: number;
  coreKeywords: string[];
  questionPatterns: string[];
  intentGroups: IntentGroup[];
}

interface ClauseCandidate {
  raw: string;
  normalized: string;
  tokens: string[];
  contentTokens: string[];
}

interface RawIdeaCluster {
  canonical: string;
  normalizedCanonical: string;
  variants: string[];
  variantNormalizedSet: Set<string>;
  variantTokenSets: Set<string>[];
  tokenDocCounts: Map<string, number>;
  tokenTotalCounts: Map<string, number>;
  unionTokens: Set<string>;
  mergedCount: number;
}

const METHOD_PRIORITY: Record<IdeaMatchMethod, number> = {
  exact_phrase: 3,
  intent_group: 2,
  token_overlap: 1,
};

function roundScore(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function clampThreshold(value: number | undefined, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return Math.max(0, Math.min(1, value));
}

function stripLeadingBullet(text: string): string {
  return text.trim().replace(LEADING_BULLET_REGEX, '').trim();
}

function tokenizeNormalized(normalized: string): string[] {
  if (!normalized) {
    return [];
  }
  return normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function getContentTokens(tokens: string[]): string[] {
  const filtered = tokens.filter((token) => !VIETNAMESE_STOPWORDS.has(token));
  return filtered.length > 0 ? filtered : tokens;
}

function getTokenWeight(token: string): number {
  if (token.length >= 4) {
    return 1.5;
  }
  if (token.length === 3) {
    return 1.1;
  }
  return 0.9;
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a.length === 0) {
    return b.length;
  }
  if (b.length === 0) {
    return a.length;
  }

  let prev: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  let curr: number[] = new Array<number>(b.length + 1).fill(0);

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const charA = a[i - 1];
    for (let j = 1; j <= b.length; j++) {
      const charB = b[j - 1];
      const cost = charA === charB ? 0 : 1;
      const deletion = (prev[j] ?? 0) + 1;
      const insertion = (curr[j - 1] ?? 0) + 1;
      const substitution = (prev[j - 1] ?? 0) + cost;
      curr[j] = Math.min(deletion, insertion, substitution);
    }
    const swap = prev;
    prev = curr;
    curr = swap;
  }

  return prev[b.length] ?? 0;
}

function matchTokens(
  tokenA: string,
  tokenB: string,
): { matched: boolean; fuzzy: boolean } {
  if (tokenA === tokenB) {
    return { matched: true, fuzzy: false };
  }
  if (
    tokenA.length >= MIN_FUZZY_TOKEN_LENGTH &&
    tokenB.length >= MIN_FUZZY_TOKEN_LENGTH &&
    Math.abs(tokenA.length - tokenB.length) <= 1 &&
    levenshteinDistance(tokenA, tokenB) <= 1
  ) {
    return { matched: true, fuzzy: true };
  }
  return { matched: false, fuzzy: false };
}

function containsNormalizedPhrase(
  haystackNorm: string,
  needleNorm: string,
): boolean {
  if (!haystackNorm || !needleNorm) {
    return false;
  }
  return ` ${haystackNorm} `.includes(` ${needleNorm} `);
}

function containsPhraseTokensFuzzy(
  haystackTokens: string[],
  needleTokens: string[],
): { matched: boolean; fuzzy: boolean } {
  if (needleTokens.length === 0 || haystackTokens.length < needleTokens.length) {
    return { matched: false, fuzzy: false };
  }

  let foundFuzzy = false;
  const maxStart = haystackTokens.length - needleTokens.length;

  for (let start = 0; start <= maxStart; start++) {
    let allMatched = true;
    let windowUsedFuzzy = false;

    for (let offset = 0; offset < needleTokens.length; offset++) {
      const hToken = haystackTokens[start + offset];
      const nToken = needleTokens[offset];
      if (hToken === undefined || nToken === undefined) {
        allMatched = false;
        break;
      }
      const res = matchTokens(hToken, nToken);
      if (!res.matched) {
        allMatched = false;
        break;
      }
      if (res.fuzzy) {
        windowUsedFuzzy = true;
      }
    }

    if (allMatched) {
      if (!windowUsedFuzzy) {
        return { matched: true, fuzzy: false };
      }
      foundFuzzy = true;
    }
  }

  return foundFuzzy
    ? { matched: true, fuzzy: true }
    : { matched: false, fuzzy: false };
}

function splitMajorClauses(message: string): string[] {
  const parts = message.split(MAJOR_CLAUSE_SPLIT_REGEX);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const part of parts) {
    const cleaned = stripLeadingBullet(part);
    if (!cleaned || /^\d+$/.test(cleaned)) {
      continue;
    }
    const norm = normalizeAnswer(cleaned);
    if (!norm || seen.has(norm)) {
      continue;
    }
    seen.add(norm);
    result.push(cleaned);
  }

  return result;
}

/**
 * Tách 1 tin nhắn dài của Bác sĩ thành các mệnh đề con để chấm khớp đa ý
 * mà không bị loãng điểm overlap bởi các ý khác trong cùng lượt nhắn.
 */
export function splitIntoClauses(message: string): string[] {
  const majorClauses = splitMajorClauses(message);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const major of majorClauses) {
    const subParts = major.split(SUB_CLAUSE_SPLIT_REGEX);
    for (const sub of subParts) {
      const cleaned = stripLeadingBullet(sub);
      if (!cleaned) {
        continue;
      }
      const norm = normalizeAnswer(cleaned);
      if (!norm || seen.has(norm)) {
        continue;
      }
      seen.add(norm);
      result.push(cleaned);
    }
  }

  return result;
}

function buildClauseCandidate(raw: string): ClauseCandidate | null {
  const normalized = normalizeAnswer(raw);
  if (!normalized) {
    return null;
  }
  const tokens = tokenizeNormalized(normalized);
  if (tokens.length === 0) {
    return null;
  }
  return {
    raw,
    normalized,
    tokens,
    contentTokens: getContentTokens(tokens),
  };
}

function buildUniqueCandidates(rawTexts: string[]): ClauseCandidate[] {
  const seen = new Set<string>();
  const candidates: ClauseCandidate[] = [];

  for (const raw of rawTexts) {
    const candidate = buildClauseCandidate(raw);
    if (!candidate || seen.has(candidate.normalized)) {
      continue;
    }
    seen.add(candidate.normalized);
    candidates.push(candidate);
  }

  return candidates;
}

function evaluateIntentGroups(
  clause: ClauseCandidate,
  intentGroups: IntentGroup[],
): { score: number; matchedPattern: string } | null {
  if (intentGroups.length === 0) {
    return null;
  }

  let anyFuzzy = false;
  const matchedLabels: string[] = [];

  for (const group of intentGroups) {
    const phrases = getAcceptedNormalizedPhrases(group.anyOf);
    if (phrases.length === 0) {
      return null;
    }

    let groupMatched = false;
    let groupExactMatched = false;
    let groupMatchedLabel = '';

    for (const phrase of phrases) {
      if (containsNormalizedPhrase(clause.normalized, phrase)) {
        groupMatched = true;
        groupExactMatched = true;
        groupMatchedLabel = phrase;
        break;
      }

      const phraseTokens = tokenizeNormalized(phrase);
      const fuzzyRes = containsPhraseTokensFuzzy(clause.tokens, phraseTokens);
      if (fuzzyRes.matched) {
        if (!groupMatched) {
          groupMatched = true;
          groupMatchedLabel = phrase;
        }
        if (!fuzzyRes.fuzzy) {
          groupExactMatched = true;
          groupMatchedLabel = phrase;
          break;
        }
      }
    }

    if (!groupMatched) {
      return null;
    }
    if (!groupExactMatched) {
      anyFuzzy = true;
    }
    matchedLabels.push(groupMatchedLabel);
  }

  return {
    score: anyFuzzy ? 0.92 : 0.95,
    matchedPattern: matchedLabels.join(' & '),
  };
}

function evaluateWeightedTokenOverlap(
  clause: ClauseCandidate,
  patternTokens: string[],
): { score: number; weightedRecall: number; matchedCount: number } {
  const patternContent = getContentTokens(patternTokens);
  if (patternContent.length === 0 || clause.contentTokens.length === 0) {
    return { score: 0, weightedRecall: 0, matchedCount: 0 };
  }

  const usedClauseIndices = new Set<number>();
  let totalPatternWeight = 0;
  let matchedWeight = 0;
  let matchedCount = 0;
  let usedFuzzy = false;

  for (const pToken of patternContent) {
    const weight = getTokenWeight(pToken);
    totalPatternWeight += weight;

    let exactIndex = -1;
    let fuzzyIndex = -1;

    for (let idx = 0; idx < clause.contentTokens.length; idx++) {
      if (usedClauseIndices.has(idx)) {
        continue;
      }
      const cToken = clause.contentTokens[idx];
      if (cToken === undefined) {
        continue;
      }
      const res = matchTokens(cToken, pToken);
      if (!res.matched) {
        continue;
      }
      if (!res.fuzzy) {
        exactIndex = idx;
        break;
      }
      if (fuzzyIndex === -1) {
        fuzzyIndex = idx;
      }
    }

    if (exactIndex !== -1) {
      usedClauseIndices.add(exactIndex);
      matchedWeight += weight;
      matchedCount += 1;
    } else if (fuzzyIndex !== -1) {
      usedClauseIndices.add(fuzzyIndex);
      matchedWeight += weight * 0.92;
      matchedCount += 1;
      usedFuzzy = true;
    }
  }

  if (matchedCount === 0 || totalPatternWeight === 0) {
    return { score: 0, weightedRecall: 0, matchedCount: 0 };
  }

  // Chặn trường hợp 1 từ rời rạc khớp bừa vào pattern nhiều từ khóa.
  if (patternContent.length >= 2 && matchedCount < 2) {
    return { score: 0, weightedRecall: 0, matchedCount };
  }

  const totalClauseWeight = clause.contentTokens.reduce(
    (sum, token) => sum + getTokenWeight(token),
    0,
  );
  const weightedRecall = matchedWeight / totalPatternWeight;
  const weightedPrecision =
    totalClauseWeight > 0 ? Math.min(1, matchedWeight / totalClauseWeight) : 0;

  let score = 0.8 * weightedRecall + 0.2 * weightedPrecision;
  if (usedFuzzy) {
    score *= 0.94;
  }

  return {
    score: roundScore(Math.min(0.99, score)),
    weightedRecall: roundScore(weightedRecall),
    matchedCount,
  };
}

function isBetterMatch(candidate: FactMatch, current: FactMatch): boolean {
  if (candidate.score !== current.score) {
    return candidate.score > current.score;
  }
  return METHOD_PRIORITY[candidate.method] > METHOD_PRIORITY[current.method];
}

function pickBetterMatch(
  current: FactMatch | null,
  candidate: FactMatch,
): FactMatch {
  if (current === null || isBetterMatch(candidate, current)) {
    return candidate;
  }
  return current;
}

function evaluateFact(
  fact: PatientFact,
  majorClauses: ClauseCandidate[],
  subClauses: ClauseCandidate[],
  fullMessage: ClauseCandidate,
  threshold: number,
): FactMatch | null {
  const acceptedPatterns = getAcceptedNormalizedPhrases(fact.questionPatterns);
  const intentGroups = fact.intentGroups ?? [];
  let best: FactMatch | null = null;

  // 1. Exact/phrase match theo questionPatterns (ưu tiên mệnh đề con trước).
  const phraseScopes = [...subClauses, ...majorClauses, fullMessage];
  for (const pattern of acceptedPatterns) {
    for (const clause of phraseScopes) {
      if (containsNormalizedPhrase(clause.normalized, pattern)) {
        best = pickBetterMatch(best, {
          factId: fact.id,
          fact,
          order: fact.order,
          stage: fact.stage,
          score: 1,
          method: 'exact_phrase',
          matchedClause: clause.raw,
          matchedPattern: pattern,
        });
        break;
      }
    }
  }

  if (best !== null) {
    return best;
  }

  // 2. intentGroups (AND giữa các nhóm, OR trong từng nhóm) trong phạm vi mệnh đề chính.
  if (intentGroups.length > 0) {
    const groupScopes = [...majorClauses, fullMessage];
    for (const clause of groupScopes) {
      const groupResult = evaluateIntentGroups(clause, intentGroups);
      if (groupResult) {
        best = pickBetterMatch(best, {
          factId: fact.id,
          fact,
          order: fact.order,
          stage: fact.stage,
          score: groupResult.score,
          method: 'intent_group',
          matchedClause: clause.raw,
          matchedPattern: groupResult.matchedPattern,
        });
        break;
      }
    }
  }

  if (best !== null) {
    return best;
  }

  // 3. Weighted token overlap có trọng số (kèm stopword filter + Levenshtein <= 1 cho từ >= 4 ký tự).
  // Nếu fact có intentGroups nhưng chưa thỏa AND, yêu cầu độ phủ từ khóa cao hơn để tránh khớp mảnh lẻ.
  const minRecallRequired =
    intentGroups.length > 0
      ? Math.max(threshold, INTENT_GROUP_FALLBACK_RECALL)
      : 0;
  const overlapScopes = [...subClauses, ...majorClauses];

  for (const pattern of acceptedPatterns) {
    const patternTokens = tokenizeNormalized(pattern);
    if (patternTokens.length === 0) {
      continue;
    }

    for (const clause of overlapScopes) {
      const overlap = evaluateWeightedTokenOverlap(clause, patternTokens);
      if (overlap.score >= threshold && overlap.weightedRecall >= minRecallRequired) {
        best = pickBetterMatch(best, {
          factId: fact.id,
          fact,
          order: fact.order,
          stage: fact.stage,
          score: overlap.score,
          method: 'token_overlap',
          matchedClause: clause.raw,
          matchedPattern: pattern,
        });
      }
    }
  }

  return best;
}

/**
 * Khớp 1 tin nhắn của Bác sĩ với danh sách PatientFact:
 * - Hỗ trợ đa ý trong cùng 1 tin nhắn (`allowMultiIntentPerMessage`)
 * - Tự dedupe để 1 `factId` chỉ trả về tối đa 1 lần trong cùng lượt
 * - Khi bật đa ý, kết quả luôn được sắp xếp theo `order` bảng kiểm tăng dần.
 */
export function matchMessageToFacts(
  message: string,
  facts: PatientFact[],
  options?: MatchOptions,
): FactMatch[] {
  const fullMessage = buildClauseCandidate(message.trim());
  if (!fullMessage || facts.length === 0) {
    return [];
  }

  const allowMultiIntent = options?.allowMultiIntentPerMessage ?? true;
  const threshold = clampThreshold(options?.matchThreshold, DEFAULT_MATCH_THRESHOLD);

  const majorRaw = splitMajorClauses(message);
  const subRaw = splitIntoClauses(message);
  const majorClauses = buildUniqueCandidates(
    majorRaw.length > 0 ? majorRaw : [message],
  );
  const subClauses = buildUniqueCandidates(
    subRaw.length > 0 ? subRaw : majorRaw,
  );

  const matchedById = new Map<string, FactMatch>();

  for (const fact of facts) {
    const match = evaluateFact(
      fact,
      majorClauses,
      subClauses,
      fullMessage,
      threshold,
    );
    if (!match) {
      continue;
    }
    const existing = matchedById.get(fact.id);
    if (!existing || isBetterMatch(match, existing)) {
      matchedById.set(fact.id, match);
    }
  }

  const dedupedMatches = Array.from(matchedById.values());
  if (dedupedMatches.length === 0) {
    return [];
  }

  if (!allowMultiIntent) {
    dedupedMatches.sort((a, b) => {
      if (a.score !== b.score) {
        return b.score - a.score;
      }
      if (METHOD_PRIORITY[a.method] !== METHOD_PRIORITY[b.method]) {
        return METHOD_PRIORITY[b.method] - METHOD_PRIORITY[a.method];
      }
      if (a.order !== b.order) {
        return a.order - b.order;
      }
      return a.factId.localeCompare(b.factId);
    });
    const best = dedupedMatches[0];
    return best ? [best] : [];
  }

  dedupedMatches.sort((a, b) => {
    if (a.order !== b.order) {
      return a.order - b.order;
    }
    return a.factId.localeCompare(b.factId);
  });

  return dedupedMatches;
}

function jaccardSimilarity(setA: Set<string>, setB: Set<string>): number {
  if (setA.size === 0 && setB.size === 0) {
    return 1;
  }
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function pickCanonicalLine(variants: string[]): string {
  const first = variants[0] ?? '';
  return variants.reduce((shortest, current) =>
    current.length < shortest.length ? current : shortest,
  first);
}

function buildSuggestedIntentGroups(cluster: RawIdeaCluster): IntentGroup[] {
  const variantCount = cluster.variantTokenSets.length;
  const rankedTokens = Array.from(cluster.tokenDocCounts.keys()).sort((a, b) => {
    const docDiff =
      (cluster.tokenDocCounts.get(b) ?? 0) - (cluster.tokenDocCounts.get(a) ?? 0);
    if (docDiff !== 0) {
      return docDiff;
    }
    const totalDiff =
      (cluster.tokenTotalCounts.get(b) ?? 0) -
      (cluster.tokenTotalCounts.get(a) ?? 0);
    if (totalDiff !== 0) {
      return totalDiff;
    }
    if (b.length !== a.length) {
      return b.length - a.length;
    }
    return a.localeCompare(b);
  });

  if (rankedTokens.length === 0) {
    return [];
  }

  if (variantCount <= 1) {
    return rankedTokens.slice(0, 3).map((token) => ({ anyOf: [token] }));
  }

  const sharedTokens = rankedTokens.filter(
    (token) => (cluster.tokenDocCounts.get(token) ?? 0) === variantCount,
  );
  const diffTokens = rankedTokens.filter(
    (token) => (cluster.tokenDocCounts.get(token) ?? 0) < variantCount,
  );

  const groups: IntentGroup[] = [];
  for (const token of sharedTokens.slice(0, 3)) {
    groups.push({ anyOf: [token] });
  }
  if (diffTokens.length > 0 && groups.length < 4) {
    groups.push({ anyOf: diffTokens.slice(0, 6) });
  }

  if (groups.length === 0) {
    groups.push({ anyOf: rankedTokens.slice(0, 6) });
  }

  return groups;
}

/**
 * Nhận danh sách nhiều dòng câu hỏi/đáp án thô dán từ tài liệu, tự chuẩn hóa,
 * gom trùng/gần trùng bằng Jaccard token overlap và đề xuất `questionPatterns`
 * cùng `intentGroups` để người dùng duyệt trước khi lưu JSON ca bệnh.
 */
export function filterAndMergeIdeas(
  rawLines: string[],
  threshold = DEFAULT_MERGE_JACCARD_THRESHOLD,
): FilteredIdeaCluster[] {
  const safeThreshold = clampThreshold(threshold, DEFAULT_MERGE_JACCARD_THRESHOLD);
  const clusters: RawIdeaCluster[] = [];

  for (const rawLine of rawLines) {
    const cleaned = stripLeadingBullet(rawLine);
    if (!cleaned) {
      continue;
    }
    const normalized = normalizeAnswer(cleaned);
    if (!normalized) {
      continue;
    }
    const tokens = getContentTokens(tokenizeNormalized(normalized));
    const tokenSet = new Set(tokens);
    if (tokenSet.size === 0) {
      continue;
    }

    let bestCluster: RawIdeaCluster | null = null;
    let bestSim = -1;

    for (const cluster of clusters) {
      if (cluster.variantNormalizedSet.has(normalized)) {
        bestCluster = cluster;
        bestSim = 1;
        break;
      }

      let maxVariantSim = jaccardSimilarity(tokenSet, cluster.unionTokens);
      for (const existingSet of cluster.variantTokenSets) {
        const sim = jaccardSimilarity(tokenSet, existingSet);
        if (sim > maxVariantSim) {
          maxVariantSim = sim;
        }
      }

      if (maxVariantSim >= safeThreshold && maxVariantSim > bestSim) {
        bestSim = maxVariantSim;
        bestCluster = cluster;
      }
    }

    if (!bestCluster) {
      const tokenDocCounts = new Map<string, number>();
      const tokenTotalCounts = new Map<string, number>();
      for (const token of tokenSet) {
        tokenDocCounts.set(token, 1);
      }
      for (const token of tokens) {
        tokenTotalCounts.set(token, (tokenTotalCounts.get(token) ?? 0) + 1);
      }

      clusters.push({
        canonical: cleaned,
        normalizedCanonical: normalized,
        variants: [cleaned],
        variantNormalizedSet: new Set([normalized]),
        variantTokenSets: [tokenSet],
        tokenDocCounts,
        tokenTotalCounts,
        unionTokens: new Set(tokenSet),
        mergedCount: 1,
      });
      continue;
    }

    bestCluster.mergedCount += 1;
    if (!bestCluster.variantNormalizedSet.has(normalized)) {
      bestCluster.variantNormalizedSet.add(normalized);
      bestCluster.variants.push(cleaned);
      bestCluster.variantTokenSets.push(tokenSet);
      for (const token of tokenSet) {
        bestCluster.tokenDocCounts.set(
          token,
          (bestCluster.tokenDocCounts.get(token) ?? 0) + 1,
        );
        bestCluster.unionTokens.add(token);
      }
      for (const token of tokens) {
        bestCluster.tokenTotalCounts.set(
          token,
          (bestCluster.tokenTotalCounts.get(token) ?? 0) + 1,
        );
      }
      bestCluster.canonical = pickCanonicalLine(bestCluster.variants);
      bestCluster.normalizedCanonical = normalizeAnswer(bestCluster.canonical);
    }
  }

  return clusters.map((cluster) => {
    const coreKeywords = Array.from(cluster.tokenDocCounts.keys())
      .sort((a, b) => {
        const docDiff =
          (cluster.tokenDocCounts.get(b) ?? 0) -
          (cluster.tokenDocCounts.get(a) ?? 0);
        if (docDiff !== 0) {
          return docDiff;
        }
        const totalDiff =
          (cluster.tokenTotalCounts.get(b) ?? 0) -
          (cluster.tokenTotalCounts.get(a) ?? 0);
        if (totalDiff !== 0) {
          return totalDiff;
        }
        if (b.length !== a.length) {
          return b.length - a.length;
        }
        return a.localeCompare(b);
      })
      .slice(0, 6);

    const questionPatterns = [
      cluster.canonical,
      ...cluster.variants.filter((v) => v !== cluster.canonical),
    ];

    return {
      canonical: cluster.canonical,
      normalizedCanonical: cluster.normalizedCanonical,
      variants: [...cluster.variants],
      mergedCount: cluster.mergedCount,
      coreKeywords,
      questionPatterns,
      intentGroups: buildSuggestedIntentGroups(cluster),
    };
  });
}

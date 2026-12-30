import type { OsceCase, PatientFact } from '../types/osce';
import { DEFAULT_MATCH_THRESHOLD, matchMessageToFacts } from './answerIdeaMatcher';
import { normalizeAnswer } from './matching';

export type LintSeverity = 'error' | 'warning';

export interface LintIssue {
  severity: LintSeverity;
  code: string;
  factId?: string;
  message: string;
}

export interface CaseLintStats {
  totalFacts: number;
  doctorAsksCount: number;
  patientAsksCount: number;
  requiredCount: number;
  optionalCount: number;
  totalPoints: number;
  requiredPoints: number;
  withSourceRefCount: number;
  sourceRefCoverage: number;
  errorCount: number;
  warningCount: number;
}

export interface CaseLintResult {
  errors: LintIssue[];
  warnings: LintIssue[];
  stats: CaseLintStats;
  isValid: boolean;
}

export type LinterMatchOptions = Partial<
  NonNullable<Parameters<typeof matchMessageToFacts>[2]>
> & {
  threshold?: number;
  matchThreshold?: number;
};

export interface DryRunMatchResult {
  query: string;
  matchedIds: string[];
  scores: number[];
  methods: string[];
  outOfScript: boolean;
}

interface FactSnapshot {
  id: string;
  order?: number;
  direction: 'doctor_asks' | 'patient_asks';
  dependsOn: string[];
  triggerAfterFactIds: string[];
  triggerAtOrder?: number;
  patientReply: string;
  patientPrompt: string;
  questionPatterns: string[];
  hasValidIntentGroups: boolean;
  points?: number;
  required: boolean;
  sourceRef: string;
}

type FactMatchItem = ReturnType<typeof matchMessageToFacts>[number];

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function hasUsableIntentGroups(raw: unknown): boolean {
  if (!Array.isArray(raw) || raw.length === 0) {
    return false;
  }

  return raw.some((group) => {
    if (typeof group === 'string') {
      return group.trim().length > 0;
    }
    if (Array.isArray(group)) {
      return group.some((item) => isNonEmptyString(item));
    }
    if (group && typeof group === 'object') {
      const record = group as Record<string, unknown>;
      const candidates = [
        record.patterns,
        record.phrases,
        record.keywords,
        record.tokens,
        record.terms,
        record.synonyms,
        record.anyOf,
        record.allOf,
      ];
      return candidates.some(
        (candidate) =>
          Array.isArray(candidate) && candidate.some((item) => isNonEmptyString(item)),
      );
    }
    return false;
  });
}

function readFactSnapshot(fact: PatientFact): FactSnapshot {
  const raw = fact as unknown as Record<string, unknown>;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const order =
    typeof raw.order === 'number' && Number.isFinite(raw.order)
      ? raw.order
      : undefined;
  const direction: 'doctor_asks' | 'patient_asks' =
    raw.direction === 'patient_asks' ? 'patient_asks' : 'doctor_asks';
  const dependsOn = toStringArray(raw.dependsOn)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  const triggerAfterFactIds = toStringArray(raw.triggerAfterFactIds)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  const triggerAtOrder =
    typeof raw.triggerAtOrder === 'number' && Number.isFinite(raw.triggerAtOrder)
      ? raw.triggerAtOrder
      : undefined;
  const patientReply = typeof raw.patientReply === 'string' ? raw.patientReply.trim() : '';
  const patientPrompt = typeof raw.patientPrompt === 'string' ? raw.patientPrompt.trim() : '';
  const questionPatterns = toStringArray(raw.questionPatterns);
  const hasValidIntentGroups = hasUsableIntentGroups(raw.intentGroups);
  const points =
    typeof raw.points === 'number' && Number.isFinite(raw.points)
      ? raw.points
      : undefined;
  const required = raw.required === true;
  const sourceRef = typeof raw.sourceRef === 'string' ? raw.sourceRef.trim() : '';

  return {
    id,
    order,
    direction,
    dependsOn,
    triggerAfterFactIds,
    triggerAtOrder,
    patientReply,
    patientPrompt,
    questionPatterns,
    hasValidIntentGroups,
    points,
    required,
    sourceRef,
  };
}

function isStation3(osceCase: OsceCase): boolean {
  const raw = osceCase as unknown as Record<string, unknown>;
  const stationValue = raw.station ?? raw.stationId ?? raw.stationNumber;
  if (stationValue === 3 || stationValue === '3') {
    return true;
  }
  if (typeof stationValue === 'string') {
    const normalized = stationValue.trim().toLowerCase();
    return (
      normalized === 'station3' ||
      normalized === 'station_3' ||
      normalized === 'station-3' ||
      normalized === 'tram3' ||
      normalized === 'tram_3' ||
      normalized === 'trạm 3'
    );
  }
  return false;
}

function canonicalizeCycle(cycleNodes: string[]): string {
  if (cycleNodes.length === 0) {
    return '';
  }
  let minIndex = 0;
  for (let i = 1; i < cycleNodes.length; i += 1) {
    if (cycleNodes[i] < cycleNodes[minIndex]) {
      minIndex = i;
    }
  }
  const rotated = [
    ...cycleNodes.slice(minIndex),
    ...cycleNodes.slice(0, minIndex),
  ];
  return rotated.join('->');
}

function detectDependencyCycles(
  adjacency: Map<string, string[]>,
): string[][] {
  const state = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const stackIndex = new Map<string, number>();
  const seenSignatures = new Set<string>();
  const cycles: string[][] = [];

  const dfs = (node: string): void => {
    state.set(node, 1);
    stackIndex.set(node, stack.length);
    stack.push(node);

    const neighbors = adjacency.get(node) ?? [];
    for (const next of neighbors) {
      if (!adjacency.has(next)) {
        continue;
      }
      const nextState = state.get(next) ?? 0;
      if (nextState === 0) {
        dfs(next);
      } else if (nextState === 1) {
        const startIdx = stackIndex.get(next);
        if (startIdx !== undefined) {
          const cycleBody = stack.slice(startIdx);
          const signature = canonicalizeCycle(cycleBody);
          if (!seenSignatures.has(signature)) {
            seenSignatures.add(signature);
            cycles.push([...cycleBody, next]);
          }
        }
      }
    }

    stack.pop();
    stackIndex.delete(node);
    state.set(node, 2);
  };

  for (const node of adjacency.keys()) {
    if ((state.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }

  return cycles;
}

export function lintOsceCase(osceCase: OsceCase): CaseLintResult {
  const errors: LintIssue[] = [];
  const warnings: LintIssue[] = [];

  const rawFacts = Array.isArray(osceCase.facts) ? osceCase.facts : [];
  const snapshots = rawFacts.map(readFactSnapshot);

  let doctorAsksCount = 0;
  let patientAsksCount = 0;
  let requiredCount = 0;
  let optionalCount = 0;
  let totalPoints = 0;
  let requiredPoints = 0;
  let withSourceRefCount = 0;

  if (snapshots.length === 0) {
    if (isStation3(osceCase)) {
      warnings.push({
        severity: 'warning',
        code: 'EMPTY_FACTS_STATION_3',
        message:
          'Trạm 3 hiện chưa có mục bảng kiểm nào (facts rỗng). Hãy nạp bảng kiểm chính thức trước khi chạy trạm.',
      });
    } else {
      errors.push({
        severity: 'error',
        code: 'EMPTY_FACTS',
        message: 'Danh sách facts đang rỗng; ca bệnh cần ít nhất 1 mục bảng kiểm.',
      });
    }
  }

  const idCounts = new Map<string, number>();
  const validIds = new Set<string>();
  const orderMap = new Map<number, string[]>();
  const normalizedPatternOwners = new Map<string, Set<string>>();
  const dependencyGraph = new Map<string, string[]>();

  snapshots.forEach((fact, index) => {
    const displayId = fact.id || `#${index + 1}`;

    if (fact.direction === 'patient_asks') {
      patientAsksCount += 1;
    } else {
      doctorAsksCount += 1;
    }

    if (fact.required) {
      requiredCount += 1;
      if (typeof fact.points === 'number' && fact.points > 0) {
        requiredPoints += fact.points;
      }
    } else {
      optionalCount += 1;
    }

    if (typeof fact.points === 'number' && fact.points > 0) {
      totalPoints += fact.points;
    }

    if (fact.sourceRef.length > 0) {
      withSourceRefCount += 1;
    }

    if (fact.id.length === 0) {
      errors.push({
        severity: 'error',
        code: 'MISSING_FACT_ID',
        message: `Mục ở vị trí #${index + 1} bị thiếu fact.id.`,
      });
    } else {
      validIds.add(fact.id);
      const nextCount = (idCounts.get(fact.id) ?? 0) + 1;
      idCounts.set(fact.id, nextCount);
      if (nextCount > 1) {
        errors.push({
          severity: 'error',
          code: 'DUPLICATE_FACT_ID',
          factId: fact.id,
          message: `Trùng fact.id "${fact.id}" (xuất hiện lần thứ ${nextCount}).`,
        });
      }

      const existingDeps = dependencyGraph.get(fact.id) ?? [];
      dependencyGraph.set(fact.id, [...existingDeps, ...fact.dependsOn]);
    }

    if (fact.order !== undefined) {
      const owners = orderMap.get(fact.order) ?? [];
      owners.push(displayId);
      orderMap.set(fact.order, owners);
    }
  });

  snapshots.forEach((fact, index) => {
    const factIdForIssue = fact.id || `#${index + 1}`;

    for (const depId of fact.dependsOn) {
      if (!validIds.has(depId)) {
        errors.push({
          severity: 'error',
          code: 'INVALID_DEPENDS_ON',
          factId: factIdForIssue,
          message: `Mục "${factIdForIssue}" có dependsOn trỏ tới id không tồn tại: "${depId}".`,
        });
      }
    }

    for (const triggerId of fact.triggerAfterFactIds) {
      if (!validIds.has(triggerId)) {
        errors.push({
          severity: 'error',
          code: 'INVALID_TRIGGER_AFTER_FACT_ID',
          factId: factIdForIssue,
          message: `Mục "${factIdForIssue}" có triggerAfterFactIds trỏ tới id không tồn tại: "${triggerId}".`,
        });
      }
    }

    if (fact.patientReply.length === 0) {
      errors.push({
        severity: 'error',
        code: 'MISSING_PATIENT_REPLY',
        factId: factIdForIssue,
        message: `Mục "${factIdForIssue}" đang thiếu nội dung phản hồi patientReply.`,
      });
    }

    const nonEmptyPatterns = fact.questionPatterns.filter(
      (pattern) => pattern.trim().length > 0,
    );
    if (nonEmptyPatterns.length === 0 && !fact.hasValidIntentGroups) {
      errors.push({
        severity: 'error',
        code: 'MISSING_MATCH_PATTERNS',
        factId: factIdForIssue,
        message: `Mục "${factIdForIssue}" thiếu cả questionPatterns lẫn intentGroups nên matcher không thể nhận diện.`,
      });
    }

    if (fact.direction === 'patient_asks') {
      if (fact.patientPrompt.length === 0) {
        errors.push({
          severity: 'error',
          code: 'MISSING_PATIENT_PROMPT',
          factId: factIdForIssue,
          message: `Mục hướng patient_asks "${factIdForIssue}" bị thiếu patientPrompt (câu bệnh nhân hỏi bác sĩ).`,
        });
      }

      if (
        fact.triggerAfterFactIds.length === 0 &&
        fact.triggerAtOrder === undefined
      ) {
        warnings.push({
          severity: 'warning',
          code: 'PATIENT_ASKS_DEFAULT_TRIGGER',
          factId: factIdForIssue,
          message: `Mục patient_asks "${factIdForIssue}" không khai báo triggerAfterFactIds hoặc triggerAtOrder (hệ thống sẽ dùng mốc kích hoạt mặc định).`,
        });
      }
    }

    fact.questionPatterns.forEach((rawPattern) => {
      const trimmed = rawPattern.trim();
      const normalized = normalizeAnswer(trimmed);

      if (trimmed.length < 2 || normalized.length < 2) {
        warnings.push({
          severity: 'warning',
          code: 'SHORT_QUESTION_PATTERN',
          factId: factIdForIssue,
          message: `Mục "${factIdForIssue}" có questionPattern quá ngắn (< 2 ký tự sau chuẩn hóa): "${rawPattern}".`,
        });
        return;
      }

      const owners = normalizedPatternOwners.get(normalized) ?? new Set<string>();
      owners.add(factIdForIssue);
      normalizedPatternOwners.set(normalized, owners);
    });

    if (fact.required && (fact.points === undefined || fact.points <= 0)) {
      warnings.push({
        severity: 'warning',
        code: 'NON_POSITIVE_REQUIRED_POINTS',
        factId: factIdForIssue,
        message: `Mục bắt buộc "${factIdForIssue}" (required: true) có points <= 0 (${fact.points ?? 0}).`,
      });
    }

    if (fact.sourceRef.length === 0) {
      warnings.push({
        severity: 'warning',
        code: 'MISSING_SOURCE_REF',
        factId: factIdForIssue,
        message: `Mục "${factIdForIssue}" chưa có sourceRef (tham chiếu nguồn bảng kiểm).`,
      });
    }
  });

  const cycles = detectDependencyCycles(dependencyGraph);
  for (const cycle of cycles) {
    errors.push({
      severity: 'error',
      code: 'DEPENDENCY_CYCLE',
      factId: cycle[0],
      message: `Phát hiện vòng lặp phụ thuộc trong dependsOn: ${cycle.join(' -> ')}.`,
    });
  }

  for (const [orderValue, factIds] of orderMap.entries()) {
    if (factIds.length > 1) {
      warnings.push({
        severity: 'warning',
        code: 'DUPLICATE_ORDER',
        factId: factIds[0],
        message: `Trùng thứ tự order=${orderValue} giữa các mục: ${factIds.join(', ')}.`,
      });
    }
  }

  for (const [normalizedPattern, ownerSet] of normalizedPatternOwners.entries()) {
    if (ownerSet.size > 1) {
      const owners = Array.from(ownerSet);
      warnings.push({
        severity: 'warning',
        code: 'DUPLICATE_QUESTION_PATTERN',
        factId: owners[0],
        message: `Mẫu câu "${normalizedPattern}" bị trùng nguyên văn (sau normalizeAnswer) giữa các mục khác nhau: ${owners.join(', ')}.`,
      });
    }
  }

  // Kiểm tra các quy tắc cấm / bị trừ điểm (forbiddenRules)
  if (Array.isArray(osceCase.forbiddenRules)) {
    const ruleIds = new Set<string>();
    for (const rule of osceCase.forbiddenRules) {
      if (!rule.id || !rule.id.trim()) {
        errors.push({
          severity: 'error',
          code: 'INVALID_FORBIDDEN_RULE_ID',
          message: 'Một quy tắc trong forbiddenRules đang thiếu id.',
        });
        continue;
      }
      if (ruleIds.has(rule.id)) {
        errors.push({
          severity: 'error',
          code: 'DUPLICATE_FORBIDDEN_RULE_ID',
          message: `Trùng id trong forbiddenRules: "${rule.id}".`,
        });
      }
      ruleIds.add(rule.id);

      if (typeof rule.penalty !== 'number' || !Number.isFinite(rule.penalty) || rule.penalty < 0) {
        errors.push({
          severity: 'error',
          code: 'INVALID_FORBIDDEN_RULE_PENALTY',
          message: `Quy tắc "${rule.id}" có penalty không hợp lệ (${rule.penalty}).`,
        });
      }

      if (rule.regex && rule.regex.trim().length > 0) {
        try {
          new RegExp(rule.regex, 'i');
        } catch {
          errors.push({
            severity: 'error',
            code: 'INVALID_FORBIDDEN_RULE_REGEX',
            message: `Quy tắc "${rule.id}" có regex lỗi cú pháp: "${rule.regex}".`,
          });
        }
      }
    }
  }

  const totalFacts = snapshots.length;
  const sourceRefCoverage =
    totalFacts > 0 ? withSourceRefCount / totalFacts : 0;

  return {
    errors,
    warnings,
    stats: {
      totalFacts,
      doctorAsksCount,
      patientAsksCount,
      requiredCount,
      optionalCount,
      totalPoints,
      requiredPoints,
      withSourceRefCount,
      sourceRefCoverage,
      errorCount: errors.length,
      warningCount: warnings.length,
    },
    isValid: errors.length === 0,
  };
}

function buildEffectiveMatchOptions(
  matchOptions?: LinterMatchOptions,
): Parameters<typeof matchMessageToFacts>[2] {
  if (!matchOptions) {
    return undefined;
  }

  const resolvedThreshold =
    matchOptions.matchThreshold ?? matchOptions.threshold;
  const merged: Record<string, unknown> = { ...matchOptions };

  if (
    typeof resolvedThreshold === 'number' &&
    Number.isFinite(resolvedThreshold)
  ) {
    if (merged.threshold === undefined) {
      merged.threshold = resolvedThreshold;
    }
    if (merged.matchThreshold === undefined) {
      merged.matchThreshold = resolvedThreshold;
    }
  }

  return merged as Parameters<typeof matchMessageToFacts>[2];
}

function extractFactMatchFields(match: FactMatchItem): {
  factId: string;
  score: number;
  method: string;
} {
  const rec = match as unknown as Record<string, unknown>;
  const nestedFact =
    rec.fact && typeof rec.fact === 'object'
      ? (rec.fact as Record<string, unknown>)
      : undefined;

  const factId =
    typeof rec.factId === 'string'
      ? rec.factId
      : typeof rec.id === 'string'
        ? rec.id
        : typeof nestedFact?.id === 'string'
          ? nestedFact.id
          : '';

  const score =
    typeof rec.score === 'number' && Number.isFinite(rec.score)
      ? rec.score
      : 0;

  const method =
    typeof rec.method === 'string'
      ? rec.method
      : typeof rec.matchMethod === 'string'
        ? rec.matchMethod
        : 'unknown';

  return { factId, score, method };
}

function normalizeQueryLines(rawQueries: string | readonly string[]): string[] {
  const lines =
    typeof rawQueries === 'string' ? rawQueries.split(/\r?\n/) : [...rawQueries];
  return lines.map((line) => line.trim()).filter((line) => line.length > 0);
}

export function dryRunMatchBatch(
  osceCase: OsceCase,
  rawQueries: string | readonly string[],
  matchOptions?: LinterMatchOptions,
): DryRunMatchResult[] {
  const queries = normalizeQueryLines(rawQueries);
  const facts = Array.isArray(osceCase.facts) ? osceCase.facts : [];
  const effectiveOptions = buildEffectiveMatchOptions(matchOptions);

  return queries.map((query) => {
    const rawMatches = matchMessageToFacts(query, facts, effectiveOptions);
    const matchedIds: string[] = [];
    const scores: number[] = [];
    const methods: string[] = [];

    for (const match of rawMatches) {
      const parsed = extractFactMatchFields(match);
      if (parsed.factId.length > 0) {
        matchedIds.push(parsed.factId);
        scores.push(parsed.score);
        methods.push(parsed.method);
      }
    }

    return {
      query,
      matchedIds,
      scores,
      methods,
      outOfScript: matchedIds.length === 0,
    };
  });
}

export { DEFAULT_MATCH_THRESHOLD };

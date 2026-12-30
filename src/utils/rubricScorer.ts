import type {
  FactDirection,
  ItemOutcome,
  PatientFact,
  PenaltyEvent,
  RubricConfig,
} from '../types/osce';

export interface RubricItemState {
  factId: string;
  stage: string;
  order: number;
  orderGroup?: string;
  direction: FactDirection;
  required: boolean;
  maxPoints: number;
  outcome: ItemOutcome;
  awardedPoints: number;
  askCount: number;
  firstAskedTurnIndex?: number;
  firstAskedElapsedSec?: number;
  skippedAfterOrder?: number;
  reason?: string;
}

export interface RubricTurnOutcome {
  factId: string;
  outcome: ItemOutcome;
  awardedPoints: number;
  maxPoints: number;
  reason?: string;
}

export interface RubricState {
  items: Record<string, RubricItemState>;
  orderedFactIds: string[];
  highestOrderReached: number;
  turnCount: number;
  duplicateCount: number;
  penaltyTotal: number;
  penaltyEvents: PenaltyEvent[];
  triggeredPenaltyRuleIds: string[];
  totalScore: number;
  maxScore: number;
}

export interface RubricSummary {
  totalScore: number;
  maxScore: number;
  penaltyTotal: number;
  penaltyEvents: PenaltyEvent[];
  pendingIds: string[];
  onTimeIds: string[];
  skippedIds: string[];
  lateRecoveredIds: string[];
  outOfOrderIds: string[];
  duplicateCount: number;
  /** Tỉ lệ % các mục đã hoàn thành đúng thứ tự (on_time / tổng mục đã hỏi), null nếu chưa hỏi mục nào */
  sequenceAccuracy: number | null;
  /** Danh sách các mục Bệnh nhân chủ động hỏi lại (BN -> BS) */
  patientQuestionIds: string[];
  /** Danh sách các mục BN hỏi lại mà Bác sĩ đã trả lời được */
  patientAnsweredIds: string[];
}

const SCORED_OUTCOMES: ReadonlySet<ItemOutcome> = new Set([
  'on_time',
  'late_recovered',
  'out_of_order',
]);

function roundPoints(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getFactMaxPoints(fact: PatientFact): number {
  if (typeof fact.points === 'number' && !Number.isNaN(fact.points)) {
    return roundPoints(Math.max(0, fact.points));
  }
  return fact.required ? 1 : 0;
}

function sortFactsByOrder(facts: PatientFact[]): PatientFact[] {
  return [...facts].sort((a, b) => {
    if (a.order !== b.order) {
      return a.order - b.order;
    }
    return a.id.localeCompare(b.id);
  });
}

function calculateTotalScore(
  items: Record<string, RubricItemState>,
  penaltyTotal = 0,
): number {
  let sum = 0;
  for (const item of Object.values(items)) {
    sum += item.awardedPoints;
  }
  return roundPoints(Math.max(0, sum - Math.max(0, penaltyTotal)));
}

/**
 * Tính điểm hỏi bù / hỏi sai thứ tự theo đúng chính sách `rubricConfig.latePolicy`.
 */
export function computeLateRecoveryPoints(
  fact: PatientFact,
  maxPoints: number,
  rubricConfig: RubricConfig,
): { awardedPoints: number; appliedPenalty: number } {
  if (rubricConfig.latePolicy === 'full') {
    return {
      awardedPoints: roundPoints(maxPoints),
      appliedPenalty: 0,
    };
  }

  if (rubricConfig.latePolicy === 'ignore') {
    return {
      awardedPoints: 0,
      appliedPenalty: roundPoints(maxPoints),
    };
  }

  const rawPenalty =
    fact.latePenalty ?? maxPoints * rubricConfig.defaultLatePenaltyRatio;
  const safePenalty = Math.max(0, rawPenalty);
  const awardedPoints = roundPoints(Math.max(0, maxPoints - safePenalty));
  const appliedPenalty = roundPoints(Math.max(0, maxPoints - awardedPoints));

  return {
    awardedPoints,
    appliedPenalty,
  };
}

function buildLateRecoveryReason(
  policy: RubricConfig['latePolicy'],
  stepRef: number,
  appliedPenalty: number,
): string {
  if (policy === 'ignore') {
    return 'Hỏi muộn — bỏ qua điểm';
  }
  if (policy === 'full') {
    return `Hỏi bù sau bước ${stepRef}`;
  }
  return `Hỏi bù sau bước ${stepRef} — trừ ${appliedPenalty} điểm`;
}

export function createInitialRubricState(facts: PatientFact[]): RubricState {
  const sortedFacts = sortFactsByOrder(facts);
  const items: Record<string, RubricItemState> = {};
  const orderedFactIds: string[] = [];
  let maxScore = 0;

  for (const fact of sortedFacts) {
    const maxPoints = getFactMaxPoints(fact);
    maxScore += maxPoints;
    orderedFactIds.push(fact.id);
    items[fact.id] = {
      factId: fact.id,
      stage: fact.stage,
      order: fact.order,
      ...(fact.orderGroup ? { orderGroup: fact.orderGroup } : {}),
      direction: fact.direction ?? 'doctor_asks',
      required: fact.required,
      maxPoints,
      outcome: 'pending',
      awardedPoints: 0,
      askCount: 0,
    };
  }

  return {
    items,
    orderedFactIds,
    highestOrderReached: Number.NEGATIVE_INFINITY,
    turnCount: 0,
    duplicateCount: 0,
    penaltyTotal: 0,
    penaltyEvents: [],
    triggeredPenaltyRuleIds: [],
    totalScore: 0,
    maxScore: roundPoints(maxScore),
  };
}

/**
 * Cập nhật tiến độ bảng kiểm cho 1 lượt hỏi (pure/immutable):
 * - Hỏi đúng thứ tự & đủ `dependsOn`: `on_time`
 * - Nhảy bước qua mục thấp hơn còn `pending`: đánh dấu mục đó `skipped`
 * - Hỏi bù mục `skipped` (hoặc mục có `order` < bước đã vượt qua): `late_recovered` theo `latePolicy`
 * - Chưa thỏa `dependsOn`: `out_of_order` (vẫn ghi nhận kèm lý do)
 * - Hỏi lại mục đã ghi nhận: `duplicate` (không cộng điểm lần 2)
 */
export function applyTurnMatches(
  state: RubricState,
  facts: PatientFact[],
  matchedFactIds: string[],
  rubricConfig: RubricConfig,
  elapsedSec: number,
): { nextState: RubricState; outcomes: RubricTurnOutcome[] } {
  const nextTurnIndex = state.turnCount + 1;
  const factsById = new Map<string, PatientFact>(facts.map((f) => [f.id, f]));

  const nextItems: Record<string, RubricItemState> = {};
  for (const [id, item] of Object.entries(state.items)) {
    nextItems[id] = { ...item };
  }

  let highestOrderReached = state.highestOrderReached;
  let duplicateCount = state.duplicateCount;
  const outcomes: RubricTurnOutcome[] = [];

  for (const factId of matchedFactIds) {
    const fact = factsById.get(factId);
    const item = nextItems[factId];
    if (!fact || !item) {
      continue;
    }

    // 1. Hỏi trùng mục đã ghi nhận -> duplicate, không cộng điểm lần 2.
    if (SCORED_OUTCOMES.has(item.outcome)) {
      item.askCount += 1;
      duplicateCount += 1;
      outcomes.push({
        factId,
        outcome: 'duplicate',
        awardedPoints: 0,
        maxPoints: item.maxPoints,
        reason: 'Đã hỏi trước đó — không cộng điểm lần 2',
      });
      continue;
    }

    // 2. Kiểm tra điều kiện tiên quyết `dependsOn`.
    const unmetDeps = (fact.dependsOn ?? []).filter((depId) => {
      const depItem = nextItems[depId];
      if (!depItem) {
        return false;
      }
      return !SCORED_OUTCOMES.has(depItem.outcome);
    });

    // Kiểm tra xem đã từng hỏi vượt qua bước này ra NGOÀI cùng orderGroup hay chưa.
    // Lưu ý: với mục `patient_asks` (BN chủ động hỏi lại), chỉ tính là hỏi bù muộn
    // khi `item.outcome === 'skipped'` (tức BS đã phớt lờ sau khi BN hỏi), KHÔNG phạt
    // chỉ vì BS đã hỏi 1 mục có `order` cao hơn trước khi BN kịp đặt câu hỏi.
    let jumpedPastOutsideGroup = false;
    let highestOutsideGroupOrder: number | null = null;
    if (item.direction === 'doctor_asks') {
      for (const orderedId of state.orderedFactIds) {
        const otherItem = nextItems[orderedId];
        if (!otherItem || otherItem.askCount === 0) {
          continue;
        }
        if (otherItem.order <= fact.order) {
          continue;
        }
        if (item.orderGroup && otherItem.orderGroup === item.orderGroup) {
          continue;
        }
        jumpedPastOutsideGroup = true;
        if (highestOutsideGroupOrder === null || otherItem.order > highestOutsideGroupOrder) {
          highestOutsideGroupOrder = otherItem.order;
        }
      }
    }

    if (unmetDeps.length > 0) {
      const { awardedPoints, appliedPenalty } = computeLateRecoveryPoints(
        fact,
        item.maxPoints,
        rubricConfig,
      );
      const depText = unmetDeps.join(', ');
      const reason =
        rubricConfig.latePolicy === 'deduct' && appliedPenalty > 0
          ? `Chưa thỏa bước tiên quyết (${depText}) — ghi nhận sai thứ tự, trừ ${appliedPenalty} điểm`
          : rubricConfig.latePolicy === 'ignore'
            ? `Chưa thỏa bước tiên quyết (${depText}) — bỏ qua điểm`
            : `Chưa thỏa bước tiên quyết (${depText}) — ghi nhận sai thứ tự`;

      item.outcome = 'out_of_order';
      item.awardedPoints = awardedPoints;
      item.askCount += 1;
      item.firstAskedTurnIndex = nextTurnIndex;
      item.firstAskedElapsedSec = elapsedSec;
      item.reason = reason;

      outcomes.push({
        factId,
        outcome: 'out_of_order',
        awardedPoints,
        maxPoints: item.maxPoints,
        reason,
      });
    } else if (item.outcome === 'skipped' || jumpedPastOutsideGroup) {
      // 3. Hỏi bù mục đã bị bỏ qua trước đó -> late_recovered.
      const stepRef =
        item.skippedAfterOrder ??
        highestOutsideGroupOrder ??
        (Number.isFinite(highestOrderReached) ? highestOrderReached : fact.order);
      const { awardedPoints, appliedPenalty } = computeLateRecoveryPoints(
        fact,
        item.maxPoints,
        rubricConfig,
      );
      const reason = buildLateRecoveryReason(
        rubricConfig.latePolicy,
        stepRef,
        appliedPenalty,
      );

      item.outcome = 'late_recovered';
      item.awardedPoints = awardedPoints;
      item.askCount += 1;
      item.firstAskedTurnIndex = nextTurnIndex;
      item.firstAskedElapsedSec = elapsedSec;
      item.reason = reason;

      outcomes.push({
        factId,
        outcome: 'late_recovered',
        awardedPoints,
        maxPoints: item.maxPoints,
        reason,
      });
    } else {
      // 4. Hỏi đúng thứ tự (hoặc đảo trong cùng orderGroup cho phép) -> on_time, đủ điểm.
      item.outcome = 'on_time';
      item.awardedPoints = item.maxPoints;
      item.askCount += 1;
      item.firstAskedTurnIndex = nextTurnIndex;
      item.firstAskedElapsedSec = elapsedSec;
      item.reason = item.orderGroup
        ? 'Đạt (trong nhóm cho phép đảo thứ tự)'
        : 'Đúng thứ tự bảng kiểm';

      outcomes.push({
        factId,
        outcome: 'on_time',
        awardedPoints: item.maxPoints,
        maxPoints: item.maxPoints,
        reason: item.reason,
      });
    }

    // 5. Nếu vừa hỏi bước cao hơn, tạm đánh dấu các mục BS hỏi (doctor_asks) thấp hơn đang pending là `skipped`.
    // Không đánh dấu skipped các mục cùng orderGroup (cho phép đảo thứ tự linh hoạt trong nhóm)
    // và không đánh dấu sớm các mục `patient_asks` chưa được bệnh nhân kích hoạt hỏi.
    for (const orderedId of state.orderedFactIds) {
      const otherItem = nextItems[orderedId];
      if (!otherItem || otherItem.factId === factId) {
        continue;
      }
      if (
        item.orderGroup &&
        otherItem.orderGroup === item.orderGroup
      ) {
        continue;
      }
      if (
        otherItem.direction === 'doctor_asks' &&
        otherItem.outcome === 'pending' &&
        otherItem.order < fact.order
      ) {
        otherItem.outcome = 'skipped';
        otherItem.skippedAfterOrder = fact.order;
        otherItem.reason = `Tạm bỏ qua khi chuyển sang bước ${fact.order}`;
        outcomes.push({
          factId: otherItem.factId,
          outcome: 'skipped',
          awardedPoints: 0,
          maxPoints: otherItem.maxPoints,
          reason: otherItem.reason,
        });
      }
    }

    if (fact.order > highestOrderReached) {
      highestOrderReached = fact.order;
    }
  }

  return {
    nextState: {
      items: nextItems,
      orderedFactIds: state.orderedFactIds,
      highestOrderReached,
      turnCount: nextTurnIndex,
      duplicateCount,
      penaltyTotal: state.penaltyTotal,
      penaltyEvents: state.penaltyEvents,
      triggeredPenaltyRuleIds: state.triggeredPenaltyRuleIds,
      totalScore: calculateTotalScore(nextItems, state.penaltyTotal),
      maxScore: state.maxScore,
    },
    outcomes,
  };
}

/**
 * Đánh dấu tường minh 1 mục đang `pending` thành `skipped` (ví dụ: Bác sĩ phớt lờ câu Bệnh nhân vừa hỏi lại).
 */
export function markSkippedFact(
  state: RubricState,
  factId: string,
  reason: string,
  afterOrder?: number,
): { nextState: RubricState; outcome: RubricTurnOutcome | null } {
  const existing = state.items[factId];
  if (!existing || existing.outcome !== 'pending') {
    return { nextState: state, outcome: null };
  }

  const nextItems: Record<string, RubricItemState> = {};
  for (const [id, item] of Object.entries(state.items)) {
    nextItems[id] = { ...item };
  }

  const target = nextItems[factId];
  target.outcome = 'skipped';
  target.skippedAfterOrder =
    afterOrder ??
    (Number.isFinite(state.highestOrderReached)
      ? state.highestOrderReached
      : target.order);
  target.reason = reason;

  return {
    nextState: {
      ...state,
      items: nextItems,
      totalScore: calculateTotalScore(nextItems, state.penaltyTotal),
    },
    outcome: {
      factId,
      outcome: 'skipped',
      awardedPoints: 0,
      maxPoints: target.maxPoints,
      reason,
    },
  };
}

/**
 * Cộng dồn các vi phạm quy tắc bị trừ điểm (mỗi ruleId chỉ trừ tối đa 1 lần mỗi phiên).
 */
export function applyPenaltyEvents(
  state: RubricState,
  events: PenaltyEvent[],
): RubricState {
  if (events.length === 0) {
    return state;
  }
  const seen = new Set(state.triggeredPenaltyRuleIds);
  const nextEvents = [...state.penaltyEvents];
  let nextPenaltyTotal = state.penaltyTotal;

  for (const ev of events) {
    if (seen.has(ev.ruleId)) {
      continue;
    }
    seen.add(ev.ruleId);
    nextEvents.push({ ...ev });
    nextPenaltyTotal = roundPoints(nextPenaltyTotal + Math.max(0, ev.penalty));
  }

  return {
    ...state,
    penaltyTotal: nextPenaltyTotal,
    penaltyEvents: nextEvents,
    triggeredPenaltyRuleIds: Array.from(seen),
    totalScore: calculateTotalScore(state.items, nextPenaltyTotal),
  };
}

export function getRubricSummary(state: RubricState): RubricSummary {
  const pendingIds: string[] = [];
  const onTimeIds: string[] = [];
  const skippedIds: string[] = [];
  const lateRecoveredIds: string[] = [];
  const outOfOrderIds: string[] = [];
  const patientQuestionIds: string[] = [];
  const patientAnsweredIds: string[] = [];

  for (const factId of state.orderedFactIds) {
    const item = state.items[factId];
    if (!item) {
      continue;
    }
    if (item.direction === 'patient_asks') {
      patientQuestionIds.push(factId);
      if (SCORED_OUTCOMES.has(item.outcome)) {
        patientAnsweredIds.push(factId);
      }
    }
    switch (item.outcome) {
      case 'pending':
        pendingIds.push(factId);
        break;
      case 'on_time':
        onTimeIds.push(factId);
        break;
      case 'skipped':
        skippedIds.push(factId);
        break;
      case 'late_recovered':
        lateRecoveredIds.push(factId);
        break;
      case 'out_of_order':
        outOfOrderIds.push(factId);
        break;
      case 'duplicate':
        // `duplicate` là sự kiện lặp ở lượt hỏi, trạng thái gốc của mục vẫn được giữ ở items.
        break;
    }
  }

  const totalAnswered =
    onTimeIds.length + lateRecoveredIds.length + outOfOrderIds.length;
  const sequenceAccuracy =
    totalAnswered > 0 ? Math.round((onTimeIds.length / totalAnswered) * 100) : null;

  return {
    totalScore: state.totalScore,
    maxScore: state.maxScore,
    penaltyTotal: state.penaltyTotal,
    penaltyEvents: state.penaltyEvents,
    pendingIds,
    onTimeIds,
    skippedIds,
    lateRecoveredIds,
    outOfOrderIds,
    duplicateCount: state.duplicateCount,
    sequenceAccuracy,
    patientQuestionIds,
    patientAnsweredIds,
  };
}

/**
 * Tìm mục chưa hoàn thành có `order` nhỏ nhất (bước tiếp theo đúng thứ tự bảng kiểm).
 * Ưu tiên mục `pending` / `skipped` theo đúng `order`, bỏ qua mục `patient_asks` chưa kích hoạt
 * trừ khi đó là câu đang chờ trả lời (`activePatientQuestionId`).
 */
export function getNextExpectedFact(
  state: RubricState,
  facts: PatientFact[],
  activePatientQuestionId?: string | null,
): PatientFact | null {
  const byId = new Map(facts.map((f) => [f.id, f]));
  if (activePatientQuestionId) {
    const active = byId.get(activePatientQuestionId);
    if (active) return active;
  }
  for (const factId of state.orderedFactIds) {
    const item = state.items[factId];
    if (!item) continue;
    if (item.outcome !== 'pending' && item.outcome !== 'skipped') continue;
    if (item.direction === 'patient_asks' && item.outcome === 'pending') continue;
    return byId.get(factId) ?? null;
  }
  return null;
}

/**
 * Rút gọn gợi ý bước tiếp theo còn ĐÚNG 2–3 từ ngắn (tuyệt đối không lộ dài).
 */
export function getShortNextStepHint(fact: PatientFact): string {
  const explicit = fact.shortHint?.trim();
  const source = explicit && explicit.length > 0
    ? explicit
    : fact.stage
        .replace(/^\s*(?:bước|mục|phần)\s*\d+\s*[·.:–—-]\s*/i, '')
        .split(/[·,&/()—–:-]/)[0]
        .trim();
  const words = source.split(/\s+/).filter(Boolean);
  if (words.length <= 3) {
    return words.join(' ');
  }
  return words.slice(0, 3).join(' ');
}

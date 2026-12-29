import { describe, expect, it } from 'vitest';
import type { PatientFact, RubricConfig } from '../../types/osce';
import {
  applyTurnMatches,
  createInitialRubricState,
  getRubricSummary,
} from '../rubricScorer';

// DEMO_SCHEMA_ONLY — dữ liệu kiểm thử bảng kiểm thuần túy, không phải ca bệnh thật.
const DEMO_FACTS: PatientFact[] = [
  {
    id: 'demo_f1',
    stage: 'DEMO_STAGE_1',
    order: 1,
    required: true,
    points: 2,
    questionPatterns: ['demo 1'],
    patientReply: 'DEMO_SCHEMA_ONLY reply 1',
  },
  {
    id: 'demo_f2',
    stage: 'DEMO_STAGE_2',
    order: 2,
    required: true,
    points: 2,
    questionPatterns: ['demo 2'],
    patientReply: 'DEMO_SCHEMA_ONLY reply 2',
  },
  {
    id: 'demo_f3',
    stage: 'DEMO_STAGE_3',
    order: 3,
    required: true,
    points: 2,
    questionPatterns: ['demo 3'],
    patientReply: 'DEMO_SCHEMA_ONLY reply 3',
  },
];

function makeConfig(overrides?: Partial<RubricConfig>): RubricConfig {
  return {
    latePolicy: 'deduct',
    defaultLatePenaltyRatio: 0.5,
    allowMultiIntentPerMessage: true,
    matchThreshold: 0.6,
    hintsEnabled: false,
    ...overrides,
  };
}

describe('rubricScorer (DEMO_SCHEMA_ONLY)', () => {
  it('hỏi đúng thứ tự 1 -> 2 -> 3: toàn bộ on_time và đạt 100% điểm', () => {
    const config = makeConfig();
    let state = createInitialRubricState(DEMO_FACTS);

    const t1 = applyTurnMatches(state, DEMO_FACTS, ['demo_f1'], config, 10);
    state = t1.nextState;
    const t2 = applyTurnMatches(state, DEMO_FACTS, ['demo_f2'], config, 20);
    state = t2.nextState;
    const t3 = applyTurnMatches(state, DEMO_FACTS, ['demo_f3'], config, 30);
    state = t3.nextState;

    const summary = getRubricSummary(state);
    expect(summary.onTimeIds).toEqual(['demo_f1', 'demo_f2', 'demo_f3']);
    expect(summary.skippedIds).toEqual([]);
    expect(summary.lateRecoveredIds).toEqual([]);
    expect(summary.outOfOrderIds).toEqual([]);
    expect(summary.totalScore).toBe(6);
    expect(summary.maxScore).toBe(6);
  });

  it('nhảy 1 -> 3: đánh dấu #2 là skipped', () => {
    const config = makeConfig();
    let state = createInitialRubricState(DEMO_FACTS);

    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f1'], config, 10).nextState;
    const t2 = applyTurnMatches(state, DEMO_FACTS, ['demo_f3'], config, 25);
    state = t2.nextState;

    const summary = getRubricSummary(state);
    expect(summary.onTimeIds).toEqual(['demo_f1', 'demo_f3']);
    expect(summary.skippedIds).toEqual(['demo_f2']);
    expect(t2.outcomes.find((o) => o.factId === 'demo_f2')?.outcome).toBe('skipped');
  });

  it('nhắn bù #2 với policy deduct (mặc định defaultLatePenaltyRatio và latePenalty riêng)', () => {
    const config = makeConfig({ latePolicy: 'deduct', defaultLatePenaltyRatio: 0.5 });
    let state = createInitialRubricState(DEMO_FACTS);
    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f1'], config, 10).nextState;
    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f3'], config, 20).nextState;

    const recover = applyTurnMatches(state, DEMO_FACTS, ['demo_f2'], config, 30);
    const outcome = recover.outcomes.find((o) => o.factId === 'demo_f2');
    expect(outcome?.outcome).toBe('late_recovered');
    expect(outcome?.awardedPoints).toBe(1);
    expect(recover.nextState.totalScore).toBe(5);

    const customPenaltyFacts: PatientFact[] = DEMO_FACTS.map((f) =>
      f.id === 'demo_f2' ? { ...f, latePenalty: 0.5 } : f,
    );
    let customState = createInitialRubricState(customPenaltyFacts);
    customState = applyTurnMatches(
      customState,
      customPenaltyFacts,
      ['demo_f1'],
      config,
      10,
    ).nextState;
    customState = applyTurnMatches(
      customState,
      customPenaltyFacts,
      ['demo_f3'],
      config,
      20,
    ).nextState;
    const customRecover = applyTurnMatches(
      customState,
      customPenaltyFacts,
      ['demo_f2'],
      config,
      30,
    );
    expect(
      customRecover.outcomes.find((o) => o.factId === 'demo_f2')?.awardedPoints,
    ).toBe(1.5);
  });

  it('nhắn bù #2 với policy ignore (0 điểm + đúng lý do)', () => {
    const config = makeConfig({ latePolicy: 'ignore' });
    let state = createInitialRubricState(DEMO_FACTS);
    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f1'], config, 10).nextState;
    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f3'], config, 20).nextState;

    const recover = applyTurnMatches(state, DEMO_FACTS, ['demo_f2'], config, 30);
    const outcome = recover.outcomes.find((o) => o.factId === 'demo_f2');
    expect(outcome?.outcome).toBe('late_recovered');
    expect(outcome?.awardedPoints).toBe(0);
    expect(outcome?.reason).toBe('Hỏi muộn — bỏ qua điểm');
    expect(recover.nextState.totalScore).toBe(4);
  });

  it('nhắn bù #2 với policy full (đủ điểm + ghi chú bước X)', () => {
    const config = makeConfig({ latePolicy: 'full' });
    let state = createInitialRubricState(DEMO_FACTS);
    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f1'], config, 10).nextState;
    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f3'], config, 20).nextState;

    const recover = applyTurnMatches(state, DEMO_FACTS, ['demo_f2'], config, 30);
    const outcome = recover.outcomes.find((o) => o.factId === 'demo_f2');
    expect(outcome?.outcome).toBe('late_recovered');
    expect(outcome?.awardedPoints).toBe(2);
    expect(outcome?.reason).toContain('Hỏi bù sau bước 3');
    expect(recover.nextState.totalScore).toBe(6);
  });

  it('chưa thỏa dependsOn -> gắn out_of_order kèm lý do', () => {
    const factsWithDep: PatientFact[] = DEMO_FACTS.map((f) =>
      f.id === 'demo_f3' ? { ...f, dependsOn: ['demo_f2'] } : f,
    );
    const config = makeConfig({ latePolicy: 'deduct', defaultLatePenaltyRatio: 0.5 });
    let state = createInitialRubricState(factsWithDep);

    const turn = applyTurnMatches(state, factsWithDep, ['demo_f3'], config, 15);
    const f3Outcome = turn.outcomes.find((o) => o.factId === 'demo_f3');
    expect(f3Outcome?.outcome).toBe('out_of_order');
    expect(f3Outcome?.awardedPoints).toBe(1);
    expect(f3Outcome?.reason).toContain('demo_f2');
  });

  it('hỏi lại mục đã ghi nhận -> duplicate và không cộng điểm lần 2', () => {
    const config = makeConfig();
    let state = createInitialRubricState(DEMO_FACTS);

    state = applyTurnMatches(state, DEMO_FACTS, ['demo_f1'], config, 10).nextState;
    const repeat = applyTurnMatches(state, DEMO_FACTS, ['demo_f1'], config, 20);
    const dupOutcome = repeat.outcomes[0];

    expect(dupOutcome?.outcome).toBe('duplicate');
    expect(dupOutcome?.awardedPoints).toBe(0);
    expect(repeat.nextState.totalScore).toBe(2);
    expect(getRubricSummary(repeat.nextState).duplicateCount).toBe(1);
  });
});

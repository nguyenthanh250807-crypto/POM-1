import { describe, expect, it } from 'vitest';
import type { OsceCase, RubricConfig } from '../../types/osce';
import {
  VARIANT_NAME,
  createVariantState,
  evaluateDoctorTurn,
} from './index';

/**
 * DEMO_SCHEMA_ONLY — Dữ liệu kiểm thử thuần cấu trúc (KHÔNG chứa dữ kiện lâm sàng thật).
 */
interface DemoFactInput {
  id: string;
  order: number;
  direction: 'doctor_asks' | 'patient_asks';
  label: string;
  maxPoints: number;
  acceptedPhrases: string[];
  requiredIdeas?: string[][];
  forbiddenPhrases?: string[];
  patientReply?: string;
  patientQuestion?: string;
  patientFollowUpReply?: string;
  triggerAfterFactIds?: string[];
  triggerAtOrder?: number;
}

function buildDemoCase(facts: DemoFactInput[]): OsceCase {
  return {
    id: 'DEMO_SCHEMA_ONLY_CASE_C',
    title: 'DEMO_SCHEMA_ONLY — Kiểm thử hội thoại 2 chiều bản C',
    outOfScriptReply: 'DEMO_SCHEMA_ONLY: Tôi chưa rõ ý anh chị, vui lòng hỏi cụ thể hơn ạ.',
    facts,
  } as unknown as OsceCase;
}

function buildDemoRubric(
  latePolicy: 'deduct' | 'ignore' | 'full' = 'deduct',
  extra: Record<string, unknown> = {},
): RubricConfig {
  return {
    latePolicy,
    lateDeductionRatio: 0.5,
    ...extra,
  } as unknown as RubricConfig;
}

function createStandardDemoCase(): OsceCase {
  return buildDemoCase([
    {
      id: 'demo_f1',
      order: 1,
      direction: 'doctor_asks',
      label: 'Chào hỏi và xác nhận mã phiếu mô phỏng',
      maxPoints: 1,
      acceptedPhrases: [
        'chào hỏi xác nhận mã phiếu',
        'xác nhận mã phiếu (mô phỏng)',
        'mã phiếu của bạn là gì',
      ],
      patientReply: 'Chào anh chị, mã phiếu mô phỏng của tôi là DEMO-01.',
    },
    {
      id: 'demo_f2',
      order: 2,
      direction: 'doctor_asks',
      label: 'Hỏi khung giờ đăng ký trạm',
      maxPoints: 1,
      acceptedPhrases: [
        'khung giờ đăng ký trạm',
        'đăng ký khung giờ nào',
        'giờ đăng ký',
      ],
      patientReply: 'Tôi đăng ký khung giờ buổi sáng ạ.',
    },
    {
      id: 'demo_p3',
      order: 3,
      direction: 'patient_asks',
      label: 'Trả lời câu hỏi BN giả lập về quy trình nộp phiếu',
      maxPoints: 2,
      acceptedPhrases: [
        'đúng rồi',
        'vâng bác',
        'chưa cần nộp ngay',
        'nộp phiếu sau khi hết giờ',
      ],
      forbiddenPhrases: ['nộp ngay lập tức'],
      patientQuestion: 'Cho tôi hỏi có phải nộp phiếu sau khi hết giờ không ạ?',
      patientFollowUpReply: 'Vâng, tôi hiểu quy trình nộp phiếu rồi, cảm ơn anh chị.',
      triggerAfterFactIds: ['demo_f1', 'demo_f2'],
    },
    {
      id: 'demo_f4',
      order: 4,
      direction: 'doctor_asks',
      label: 'Kiểm tra thiết bị ghi âm mô phỏng',
      maxPoints: 1,
      acceptedPhrases: [
        'kiểm tra thiết bị ghi âm',
        'thiết bị ghi âm hoạt động ổn không',
      ],
      patientReply: 'Thiết bị ghi âm đang bật và hoạt động bình thường ạ.',
    },
    {
      id: 'demo_p5',
      order: 5,
      direction: 'patient_asks',
      label: 'Trả lời câu hỏi BN giả lập về bước ký xác nhận cuối buổi',
      maxPoints: 2,
      acceptedPhrases: [
        'chưa cần',
        'ký xác nhận ở bàn thư ký',
        'cuối buổi mới ký xác nhận',
      ],
      patientQuestion: 'Bây giờ tôi có cần ký xác nhận luôn không ạ?',
      patientFollowUpReply: 'Dạ vâng, để cuối buổi tôi ra bàn thư ký ký xác nhận.',
      triggerAtOrder: 4,
    },
  ]);
}

describe('Variant C — Context-Aware Dialogue & Rubric Scorer (DEMO_SCHEMA_ONLY)', () => {
  it('exposes the exact VARIANT_NAME and initializes pure VariantState', () => {
    expect(VARIANT_NAME).toBe('C_Context_Aware_Dialogue');

    const demoCase = createStandardDemoCase();
    const state = createVariantState(demoCase, buildDemoRubric('deduct'));

    expect(state.activePatientQuestionId).toBeNull();
    expect(state.triggeredPatientQuestionIds).toEqual([]);
    expect(state.highestOrderReached).toBe(0);
    expect(state.itemOutcomes).toEqual({});
    expect(state.turnCount).toBe(0);
  });

  it('matches sequential doctor_asks turns on_time, triggers patient_asks via triggerAfterFactIds, and accepts valid short replies', () => {
    const demoCase = createStandardDemoCase();
    let state = createVariantState(demoCase, buildDemoRubric('deduct'));

    const turn1 = evaluateDoctorTurn(state, 'Chào bạn, cho tôi xác nhận mã phiếu mô phỏng ạ.');
    expect(turn1.report.outOfScript).toBe(false);
    expect(turn1.report.matched).toHaveLength(1);
    expect(turn1.report.matched[0].factId).toBe('demo_f1');
    expect(turn1.report.outcomes[0].outcome).toBe('on_time');
    expect(turn1.report.triggeredPatientQuestionId).toBeNull();
    expect(turn1.report.sequenceAccuracy).toBe(1);
    state = turn1.nextState;

    const turn2 = evaluateDoctorTurn(state, 'Bạn đăng ký khung giờ nào vậy?');
    expect(turn2.report.matched[0].factId).toBe('demo_f2');
    expect(turn2.report.outcomes[0].outcome).toBe('on_time');
    expect(turn2.report.triggeredPatientQuestionId).toBe('demo_p3');
    expect(turn2.nextState.activePatientQuestionId).toBe('demo_p3');
    expect(turn2.report.patientReply).toContain('khung giờ buổi sáng');
    expect(turn2.report.patientReply).toContain('nộp phiếu sau khi hết giờ');
    state = turn2.nextState;

    const turn3 = evaluateDoctorTurn(state, 'Đúng rồi.');
    expect(turn3.report.outOfScript).toBe(false);
    expect(turn3.report.answeredPatientQuestionId).toBe('demo_p3');
    expect(turn3.report.outcomes[0].outcome).toBe('on_time');
    expect(turn3.report.outcomes[0].awardedPoints).toBe(2);
    expect(turn3.nextState.activePatientQuestionId).toBeNull();
    expect(turn3.report.totalScore).toBe(4);
    expect(turn3.report.sequenceAccuracy).toBe(1);
  });

  it('does NOT hallucinate pass for short replies that are not in the active patient_asks patterns or have opposite negation', () => {
    const strictPatientCase = buildDemoCase([
      {
        id: 'demo_a1',
        order: 1,
        direction: 'doctor_asks',
        label: 'Bước mở đầu mô phỏng',
        maxPoints: 1,
        acceptedPhrases: ['bắt đầu mô phỏng'],
        patientReply: 'Tôi đã sẵn sàng.',
      },
      {
        id: 'demo_p2',
        order: 2,
        direction: 'patient_asks',
        label: 'Câu hỏi yêu cầu nêu rõ mã phòng',
        maxPoints: 2,
        acceptedPhrases: ['phòng số 3 tầng hai', 'tầng hai phòng số 3'],
        patientQuestion: 'Anh chị cho hỏi tôi cần di chuyển sang phòng nào ạ?',
        patientFollowUpReply: 'Cảm ơn anh chị, tôi sẽ lên phòng số 3 tầng hai.',
        triggerAfterFactIds: ['demo_a1'],
      },
    ]);

    let state = createVariantState(strictPatientCase, buildDemoRubric('deduct'));
    state = evaluateDoctorTurn(state, 'Chúng ta bắt đầu mô phỏng nhé.').nextState;
    expect(state.activePatientQuestionId).toBe('demo_p2');

    const badShort = evaluateDoctorTurn(state, 'Đúng rồi, vâng bác.');
    expect(badShort.report.outOfScript).toBe(true);
    expect(badShort.report.answeredPatientQuestionId).toBeNull();
    expect(badShort.report.totalScore).toBe(1);
    expect(badShort.nextState.activePatientQuestionId).toBe('demo_p2');

    let stdState = createVariantState(createStandardDemoCase(), buildDemoRubric('deduct'));
    stdState = evaluateDoctorTurn(
      stdState,
      'Chào bạn, xác nhận mã phiếu mô phỏng và cho hỏi khung giờ đăng ký trạm ạ.',
    ).nextState;
    expect(stdState.activePatientQuestionId).toBe('demo_p3');

    const negatedReply = evaluateDoctorTurn(stdState, 'Không đúng rồi, nộp ngay lập tức.');
    expect(negatedReply.report.outOfScript).toBe(true);
    expect(negatedReply.report.answeredPatientQuestionId).toBeNull();
    expect(negatedReply.nextState.activePatientQuestionId).toBe('demo_p3');
  });

  it('matches multiple doctor_asks ideas in a single message and orders patientReply by checklist order', () => {
    const demoCase = createStandardDemoCase();
    const state = createVariantState(demoCase, buildDemoRubric('deduct'));

    const turn = evaluateDoctorTurn(
      state,
      'Bạn đăng ký khung giờ nào? Với cho tôi xác nhận mã phiếu mô phỏng nhé.',
    );

    expect(turn.report.outOfScript).toBe(false);
    expect(turn.report.matched.map((m) => m.factId)).toEqual(['demo_f1', 'demo_f2']);
    expect(turn.report.outcomes.every((o) => o.outcome === 'on_time')).toBe(true);
    expect(turn.report.triggeredPatientQuestionId).toBe('demo_p3');

    const idxReply1 = turn.report.patientReply.indexOf('DEMO-01');
    const idxReply2 = turn.report.patientReply.indexOf('buổi sáng');
    expect(idxReply1).toBeGreaterThanOrEqual(0);
    expect(idxReply2).toBeGreaterThan(idxReply1);
  });

  it('applies duplicate soft penalty so fresh overlapping item wins over already-asked item and preserves earned points on true duplicate', () => {
    const overlapCase = buildDemoCase([
      {
        id: 'demo_d1',
        order: 1,
        direction: 'doctor_asks',
        label: 'Hỏi mã thẻ học viên',
        maxPoints: 1,
        acceptedPhrases: ['mã thẻ học viên', 'số thẻ học viên'],
        patientReply: 'Mã thẻ học viên của tôi là HV-001.',
      },
      {
        id: 'demo_d2',
        order: 2,
        direction: 'doctor_asks',
        label: 'Hỏi mã thẻ học viên nhóm thực hành',
        maxPoints: 1,
        acceptedPhrases: ['mã thẻ học viên nhóm thực hành', 'nhóm thực hành'],
        patientReply: 'Tôi thuộc nhóm thực hành số 4.',
      },
    ]);

    let state = createVariantState(overlapCase, buildDemoRubric('deduct'));
    const t1 = evaluateDoctorTurn(state, 'Cho tôi hỏi mã thẻ học viên của bạn.');
    expect(t1.report.matched).toHaveLength(1);
    expect(t1.report.matched[0].factId).toBe('demo_d1');
    expect(t1.report.totalScore).toBe(1);
    state = t1.nextState;

    const t2 = evaluateDoctorTurn(state, 'Thế mã thẻ học viên nhóm thực hành là mấy?');
    expect(t2.report.matched).toHaveLength(1);
    expect(t2.report.matched[0].factId).toBe('demo_d2');
    expect(t2.report.outcomes[0].outcome).toBe('on_time');
    expect(t2.report.totalScore).toBe(2);
    state = t2.nextState;

    const t3 = evaluateDoctorTurn(state, 'Cho hỏi lại số thẻ học viên của bạn.');
    expect(t3.report.matched).toHaveLength(1);
    expect(t3.report.matched[0].factId).toBe('demo_d1');
    expect(t3.report.outcomes[0].outcome).toBe('duplicate');
    expect(t3.report.outcomes[0].awardedPoints).toBe(0);
    expect(t3.report.totalScore).toBe(2);
    expect(t3.nextState.itemOutcomes['demo_d1'].askCount).toBe(2);
    expect(t3.nextState.itemOutcomes['demo_d1'].outcome).toBe('on_time');
  });

  it('handles out_of_order, skipped, and all 3 latePolicy modes (deduct, ignore, full)', () => {
    const policies: Array<{ policy: 'deduct' | 'ignore' | 'full'; expectedLatePoints: number }> = [
      { policy: 'deduct', expectedLatePoints: 0.5 },
      { policy: 'ignore', expectedLatePoints: 0 },
      { policy: 'full', expectedLatePoints: 1 },
    ];

    for (const { policy, expectedLatePoints } of policies) {
      const demoCase = createStandardDemoCase();
      let state = createVariantState(demoCase, buildDemoRubric(policy));

      state = evaluateDoctorTurn(state, 'Xác nhận mã phiếu mô phỏng giúp tôi.').nextState;

      const jumpTurn = evaluateDoctorTurn(state, 'Kiểm tra thiết bị ghi âm giúp tôi nhé.');
      const skippedOutcome = jumpTurn.report.outcomes.find((o) => o.factId === 'demo_f2');
      const jumpedOutcome = jumpTurn.report.outcomes.find((o) => o.factId === 'demo_f4');

      expect(skippedOutcome?.outcome).toBe('skipped');
      expect(skippedOutcome?.awardedPoints).toBe(0);
      expect(jumpTurn.nextState.itemOutcomes['demo_f2'].skippedAfterOrder).toBe(4);
      expect(jumpedOutcome?.outcome).toBe('out_of_order');
      expect(jumpTurn.report.sequenceAccuracy).not.toBeNull();
      expect(jumpTurn.report.sequenceAccuracy as number).toBeLessThan(1);
      expect(jumpTurn.report.triggeredPatientQuestionId).toBe('demo_p5');
      state = jumpTurn.nextState;

      const recoverTurn = evaluateDoctorTurn(
        state,
        'Chưa cần nhé, cuối buổi mới ký xác nhận. Ngoài ra bạn đăng ký khung giờ nào vậy?',
      );

      expect(recoverTurn.report.answeredPatientQuestionId).toBe('demo_p5');
      const p5Outcome = recoverTurn.report.outcomes.find((o) => o.factId === 'demo_p5');
      const f2Outcome = recoverTurn.report.outcomes.find((o) => o.factId === 'demo_f2');

      expect(p5Outcome?.outcome).toBe('on_time');
      expect(f2Outcome?.outcome).toBe('late_recovered');
      expect(f2Outcome?.awardedPoints).toBe(expectedLatePoints);
      expect(f2Outcome?.reason).toContain(policy);
    }
  });

  it('marks an ignored active patient_asks question as skipped and allows late_recovered on a later turn', () => {
    const demoCase = createStandardDemoCase();
    let state = createVariantState(demoCase, buildDemoRubric('deduct'));

    state = evaluateDoctorTurn(
      state,
      'Xác nhận mã phiếu mô phỏng và cho hỏi khung giờ đăng ký trạm.',
    ).nextState;
    expect(state.activePatientQuestionId).toBe('demo_p3');

    const skipTurn = evaluateDoctorTurn(state, 'Thiết bị ghi âm hoạt động ổn không?');
    const p3Skip = skipTurn.report.outcomes.find((o) => o.factId === 'demo_p3');
    expect(p3Skip?.outcome).toBe('skipped');
    expect(p3Skip?.awardedPoints).toBe(0);
    expect(skipTurn.report.triggeredPatientQuestionId).toBe('demo_p5');
    state = skipTurn.nextState;

    state = evaluateDoctorTurn(state, 'Chưa cần, ký xác nhận ở bàn thư ký nhé.').nextState;
    expect(state.activePatientQuestionId).toBeNull();

    const recoverPatient = evaluateDoctorTurn(
      state,
      'À lúc nãy bạn hỏi, nộp phiếu sau khi hết giờ nhé.',
    );
    expect(recoverPatient.report.answeredPatientQuestionId).toBe('demo_p3');
    const p3Recover = recoverPatient.report.outcomes.find((o) => o.factId === 'demo_p3');
    expect(p3Recover?.outcome).toBe('late_recovered');
    expect(p3Recover?.awardedPoints).toBe(1);
  });

  it('enforces multi-idea AND requirements (requiredIdeas), uses nextExpectedOrder boost to break ties, and flags ambiguous single-clause ties', () => {
    const multiAndAmbiguousCase = buildDemoCase([
      {
        id: 'demo_and_1',
        order: 1,
        direction: 'doctor_asks',
        label: 'Yêu cầu hỏi đủ 2 ý: mã phòng và thời lượng',
        maxPoints: 2,
        acceptedPhrases: [],
        requiredIdeas: [
          ['mã phòng', 'số phòng'],
          ['thời lượng', 'bao nhiêu phút'],
        ],
        patientReply: 'Mã phòng là P02 và thời lượng là 6 phút.',
      },
      {
        id: 'demo_tie_a',
        order: 2,
        direction: 'doctor_asks',
        label: 'Kiểm tra danh sách thí sinh đợt 1',
        maxPoints: 1,
        acceptedPhrases: ['kiểm tra danh sách thí sinh đợt một'],
        patientReply: 'Danh sách đợt 1 đã đủ.',
      },
      {
        id: 'demo_tie_b',
        order: 3,
        direction: 'doctor_asks',
        label: 'Kiểm tra danh sách thí sinh đợt 2',
        maxPoints: 1,
        acceptedPhrases: ['kiểm tra danh sách thí sinh đợt hai'],
        patientReply: 'Danh sách đợt 2 đã đủ.',
      },
    ]);

    let state = createVariantState(multiAndAmbiguousCase, buildDemoRubric('deduct'));

    const partial = evaluateDoctorTurn(state, 'Cho hỏi số phòng của trạm này là gì?');
    expect(partial.report.outOfScript).toBe(true);
    expect(partial.report.sequenceAccuracy).toBeNull();

    const complete = evaluateDoctorTurn(
      state,
      'Cho hỏi mã phòng là gì, và thời lượng bao nhiêu phút?',
    );
    expect(complete.report.outOfScript).toBe(false);
    expect(complete.report.matched[0].factId).toBe('demo_and_1');
    expect(complete.report.totalScore).toBe(2);
    state = complete.nextState;

    const ambig = evaluateDoctorTurn(state, 'Kiểm tra danh sách thí sinh giúp tôi.');
    expect(ambig.report.matched).toHaveLength(1);
    // Context boost resolves tie toward nextExpectedOrder (#2) while still reporting ambiguity
    expect(ambig.report.matched[0].factId).toBe('demo_tie_a');
    expect(ambig.report.ambiguousFactIds).toBeDefined();
    expect(ambig.report.ambiguousFactIds).toContain('demo_tie_a');
    expect(ambig.report.ambiguousFactIds).toContain('demo_tie_b');
  });

  it('keeps input VariantState strictly immutable across calls', () => {
    const demoCase = createStandardDemoCase();
    const initialState = createVariantState(demoCase, buildDemoRubric('deduct'));
    const snapshotBefore = JSON.stringify({
      activePatientQuestionId: initialState.activePatientQuestionId,
      triggeredPatientQuestionIds: initialState.triggeredPatientQuestionIds,
      highestOrderReached: initialState.highestOrderReached,
      itemOutcomes: initialState.itemOutcomes,
      turnCount: initialState.turnCount,
    });

    const result = evaluateDoctorTurn(initialState, 'Xác nhận mã phiếu mô phỏng ạ.');
    expect(result.nextState.turnCount).toBe(1);

    const snapshotAfter = JSON.stringify({
      activePatientQuestionId: initialState.activePatientQuestionId,
      triggeredPatientQuestionIds: initialState.triggeredPatientQuestionIds,
      highestOrderReached: initialState.highestOrderReached,
      itemOutcomes: initialState.itemOutcomes,
      turnCount: initialState.turnCount,
    });
    expect(snapshotAfter).toBe(snapshotBefore);
  });
});

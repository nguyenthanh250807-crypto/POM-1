import { describe, expect, it } from 'vitest';
import type { OsceCase, RubricConfig } from '../../types/osce';
import {
  VARIANT_NAME,
  createVariantState,
  evaluateDoctorTurn,
} from './index';

// Strict DEMO_SCHEMA_ONLY fixture (zero real clinical data)
function buildDemoCase(): OsceCase {
  const demo = {
    id: 'DEMO_SCHEMA_ONLY_VARIANT_B',
    title: 'DEMO_SCHEMA_ONLY — Kịch bản kiểm thử Schema 2 chiều',
    station: 1,
    facts: [
      {
        id: 'demo_name',
        order: 1,
        direction: 'doctor_asks',
        points: 1,
        label: 'Họ và tên bệnh nhân',
        acceptedPhrases: ['họ (và) tên', 'tên bệnh nhân', 'tên đầy đủ'],
        patientReply: '[DEMO_SCHEMA_ONLY] Tên mẫu là Nguyễn Văn Demo.',
      },
      {
        id: 'demo_phone',
        order: 2,
        direction: 'doctor_asks',
        points: 1,
        label: 'Số điện thoại liên hệ',
        acceptedPhrases: ['số điện thoại', 'liên hệ số máy'],
        patientReply: '[DEMO_SCHEMA_ONLY] Số điện thoại mẫu là 0900-000-001.',
      },
      {
        id: 'demo_address',
        order: 3,
        direction: 'doctor_asks',
        points: 1,
        label: 'Địa chỉ cư trú',
        acceptedPhrases: ['địa chỉ', 'nơi ở hiện tại'],
        patientReply: '[DEMO_SCHEMA_ONLY] Địa chỉ mẫu thuộc khu vực A.',
      },
      {
        id: 'demo_pq_confirm',
        order: 4,
        direction: 'patient_asks',
        points: 2,
        label: 'Bệnh nhân hỏi xác nhận quy trình',
        triggerAfterFactIds: ['demo_name', 'demo_phone'],
        patientQuestion:
          '[DEMO_SCHEMA_ONLY] Bác sĩ cho hỏi quy trình tiếp nhận này có được xác nhận không ạ?',
        acceptedAnswers: ['xác nhận quy trình', 'được xác nhận', 'hướng dẫn thủ tục tiếp theo'],
        patientAcknowledgement: '[DEMO_SCHEMA_ONLY] Dạ tôi đã nắm rõ quy trình xác nhận.',
      },
      {
        id: 'demo_personal_record',
        order: 5,
        direction: 'doctor_asks',
        points: 1,
        label: 'Tiền sử hồ sơ cá nhân',
        acceptedPhrases: ['tiền sử cá nhân', 'hồ sơ cá nhân'],
        patientReply: '[DEMO_SCHEMA_ONLY] Mã hồ sơ cá nhân mẫu: HS-CN-01.',
      },
      {
        id: 'demo_family_record',
        order: 6,
        direction: 'doctor_asks',
        points: 1,
        label: 'Tiền sử gia đình trong phiếu mẫu',
        acceptedPhrases: ['tiền sử gia đình', 'thông tin gia đình'],
        patientReply: '[DEMO_SCHEMA_ONLY] Mục gia đình trong phiếu mẫu: DEMO-GD-01.',
      },
      {
        id: 'demo_schedule',
        order: 7,
        direction: 'doctor_asks',
        points: 1,
        label: 'Thời điểm bắt đầu và bảo hiểm',
        acceptedPhrases: ['bắt đầu bao giờ', 'thời điểm bắt đầu', 'thông tin bảo hiểm'],
        patientReply: '[DEMO_SCHEMA_ONLY] Mốc bắt đầu mẫu: 08:00, thẻ DEMO-BH-01.',
      },
      {
        id: 'demo_pq_summary',
        order: 8,
        direction: 'patient_asks',
        points: 2,
        label: 'Bệnh nhân hỏi thời điểm nhận phiếu tóm tắt',
        triggerAtOrder: 6,
        patientQuestion:
          '[DEMO_SCHEMA_ONLY] Khi nào tôi nhận được phiếu tóm tắt vậy bác sĩ?',
        acceptedAnswers: ['nhận phiếu tóm tắt', 'sau khi hoàn tất', 'gửi bản tóm tắt'],
        patientAcknowledgement: '[DEMO_SCHEMA_ONLY] Cảm ơn bác sĩ về thông tin phiếu tóm tắt.',
      },
    ],
  };

  return demo as unknown as OsceCase;
}

function buildDemoRubric(latePolicy: 'deduct' | 'ignore' | 'full' = 'deduct'): RubricConfig {
  return {
    latePolicy,
    latePenaltyRatio: 0.5,
  } as unknown as RubricConfig;
}

describe('Variant B — Vietnamese Recall-First & Conversational Matching', () => {
  it('exports VARIANT_NAME and creates clean immutable initial state', () => {
    expect(VARIANT_NAME).toBe('B_Vietnamese_Recall_First');
    const state = createVariantState(buildDemoCase(), buildDemoRubric('deduct'));
    expect(state.turnCount).toBe(0);
    expect(state.highestOrderReached).toBe(0);
    expect(state.activePatientQuestionId).toBeNull();
    expect(state.triggeredPatientQuestionIds).toEqual([]);
    expect(state.itemOutcomes).toEqual({});

    const { nextState } = evaluateDoctorTurn(state, 'Cho hỏi họ và tên bác ạ');
    expect(state.turnCount).toBe(0);
    expect(state.itemOutcomes).toEqual({});
    expect(nextState.turnCount).toBe(1);
  });

  it('splits multi-intent comma-less Vietnamese questions and expands common abbreviations', () => {
    const state = createVariantState(buildDemoCase(), buildDemoRubric('deduct'));
    const { nextState, report } = evaluateDoctorTurn(
      state,
      'bn cho bs hỏi họ và tên còn sdt liên hệ với địa chỉ rồi cho hỏi thêm tsgd ạ'
    );

    const matchedIds = report.matched.map((m) => m.factId);
    expect(matchedIds).toContain('demo_name');
    expect(matchedIds).toContain('demo_phone');
    expect(matchedIds).toContain('demo_address');
    expect(matchedIds).toContain('demo_family_record');
    expect(report.outOfScript).toBe(false);
    expect(report.triggeredPatientQuestionId).toBe('demo_pq_confirm');
    expect(nextState.activePatientQuestionId).toBe('demo_pq_confirm');
    expect(report.patientReply).toContain('[DEMO_SCHEMA_ONLY] Tên mẫu là Nguyễn Văn Demo.');
    expect(report.patientReply).toContain('quy trình tiếp nhận này có được xác nhận không');
  });

  it('handles inverted word order, fuzzy typos, conversational synonyms, and abbreviations (bđ, bh, gđ, ko, k, dc, đc)', () => {
    const state = createVariantState(buildDemoCase(), buildDemoRubric('deduct'));

    const turn1 = evaluateDoctorTurn(state, 'đầy đủ tên họ bn là gì, dai chi ở đâu, bđ từ bh vậy ạ');
    const ids1 = turn1.report.matched.map((m) => m.factId);
    expect(ids1).toContain('demo_name');
    expect(ids1).toContain('demo_address');
    expect(ids1).toContain('demo_schedule');

    const turn2 = evaluateDoctorTurn(turn1.nextState, 'gđ có thông tin gì ko nói cho bs nghe đc k');
    expect(turn2.report.matched.map((m) => m.factId)).toContain('demo_family_record');

    // Conversational phrasing synonym ("ở đâu" -> "địa chỉ")
    const turn3 = evaluateDoctorTurn(
      createVariantState(buildDemoCase(), buildDemoRubric('deduct')),
      'bác ở đâu ạ'
    );
    expect(turn3.report.matched.map((m) => m.factId)).toContain('demo_address');
  });

  it('resolves single-clause conflict without false-matching sibling facts, while allowing multi-clause matches', () => {
    const state = createVariantState(buildDemoCase(), buildDemoRubric('deduct'));

    // Single clause specifically about "tiền sử gia đình" should NOT also trigger "tiền sử cá nhân"
    const single = evaluateDoctorTurn(state, 'cho hỏi tiền sử gia đình ạ');
    expect(single.report.matched.map((m) => m.factId)).toEqual(['demo_family_record']);

    // Vague single clause overlapping both siblings picks one winner and flags ambiguity
    const vague = evaluateDoctorTurn(state, 'cho em hỏi về ts ạ');
    expect(vague.report.matched.length).toBe(1);
    expect(vague.report.ambiguousFactIds).toBeDefined();
    expect(vague.report.ambiguousFactIds).toContain('demo_personal_record');
    expect(vague.report.ambiguousFactIds).toContain('demo_family_record');

    // Multi-clause asking both should match BOTH
    const multi = evaluateDoctorTurn(state, 'cho hỏi tiền sử cá nhân và tiền sử gia đình');
    expect(multi.report.matched.map((m) => m.factId)).toEqual([
      'demo_personal_record',
      'demo_family_record',
    ]);
  });

  it('returns strict neutral out-of-script reply and never hallucinates outside facts', () => {
    const state = createVariantState(buildDemoCase(), buildDemoRubric('deduct'));
    const { nextState, report } = evaluateDoctorTurn(
      state,
      'Hôm nay thời tiết ngoài đường có nắng không bác ăn cơm chưa'
    );

    expect(report.outOfScript).toBe(true);
    expect(report.matched).toEqual([]);
    expect(report.patientReply).toContain('[Chưa có thông tin trong tài liệu ca bệnh] —');
    expect(report.sequenceAccuracy).toBeNull();
    expect(report.totalScore).toBe(0);
    expect(nextState.turnCount).toBe(1);
  });

  it('handles 2-way patient_asks triggers (triggerAfterFactIds & triggerAtOrder) and duplicate detection', () => {
    let state = createVariantState(buildDemoCase(), buildDemoRubric('deduct'));

    // Turn 1: Ask order 1 & order 2 on time -> triggers demo_pq_confirm
    const t1 = evaluateDoctorTurn(state, 'Cho hỏi họ tên và số điện thoại của bác ạ');
    expect(t1.report.triggeredPatientQuestionId).toBe('demo_pq_confirm');
    expect(t1.report.sequenceAccuracy).toBe(1);
    state = t1.nextState;

    // Turn 2: Doctor answers active patient question on time
    const t2 = evaluateDoctorTurn(state, 'Dạ quy trình tiếp nhận đã được xác nhận đầy đủ rồi ạ.');
    expect(t2.report.answeredPatientQuestionId).toBe('demo_pq_confirm');
    expect(t2.nextState.activePatientQuestionId).toBeNull();
    expect(t2.nextState.itemOutcomes['demo_pq_confirm']?.outcome).toBe('on_time');
    expect(t2.nextState.itemOutcomes['demo_pq_confirm']?.awardedPoints).toBe(2);
    state = t2.nextState;

    // Turn 3: Re-ask demo_name -> duplicate (0 extra points, original points preserved)
    const t3 = evaluateDoctorTurn(state, 'Bác nhắc lại họ tên giúp em nhé');
    expect(t3.report.outcomes.some((o) => o.factId === 'demo_name' && o.outcome === 'duplicate')).toBe(
      true
    );
    expect(t3.report.totalScore).toBe(4);
    expect(t3.nextState.itemOutcomes['demo_name']?.askCount).toBe(2);
    state = t3.nextState;

    // Turn 4: Jump to order 6 -> triggers demo_pq_summary via triggerAtOrder: 6
    const t4 = evaluateDoctorTurn(state, 'Cho em hỏi tiền sử gia đình');
    expect(t4.report.triggeredPatientQuestionId).toBe('demo_pq_summary');
    expect(t4.nextState.activePatientQuestionId).toBe('demo_pq_summary');
  });

  it.each([
    { policy: 'deduct' as const, expectedDoctorLate: 0.5, expectedPatientLate: 1 },
    { policy: 'ignore' as const, expectedDoctorLate: 0, expectedPatientLate: 0 },
    { policy: 'full' as const, expectedDoctorLate: 1, expectedPatientLate: 2 },
  ])(
    'applies latePolicy="$policy" accurately for both doctor_asks and patient_asks recovery',
    ({ policy, expectedDoctorLate, expectedPatientLate }) => {
      let state = createVariantState(buildDemoCase(), buildDemoRubric(policy));

      // Skip demo_name (1) & demo_phone (2) by jumping straight to demo_address (3)
      const t1 = evaluateDoctorTurn(state, 'Địa chỉ nhà bác ở đâu ạ');
      expect(t1.nextState.itemOutcomes['demo_name']?.outcome).toBe('skipped');
      expect(t1.nextState.itemOutcomes['demo_phone']?.outcome).toBe('skipped');
      expect(t1.nextState.itemOutcomes['demo_address']?.outcome).toBe('out_of_order');
      state = t1.nextState;

      // Late recover demo_name and demo_phone -> triggers demo_pq_confirm
      const t2 = evaluateDoctorTurn(state, 'À cho em hỏi bù họ tên và số điện thoại ạ');
      expect(t2.nextState.itemOutcomes['demo_name']?.outcome).toBe('late_recovered');
      expect(t2.nextState.itemOutcomes['demo_name']?.awardedPoints).toBe(expectedDoctorLate);
      expect(t2.nextState.itemOutcomes['demo_phone']?.outcome).toBe('late_recovered');
      expect(t2.nextState.itemOutcomes['demo_phone']?.awardedPoints).toBe(expectedDoctorLate);
      expect(t2.report.triggeredPatientQuestionId).toBe('demo_pq_confirm');
      state = t2.nextState;

      // Ignore active patient question by asking another doctor_asks item
      const t3 = evaluateDoctorTurn(state, 'Cho em hỏi tiền sử cá nhân');
      expect(t3.nextState.itemOutcomes['demo_pq_confirm']?.outcome).toBe('skipped');
      expect(t3.nextState.activePatientQuestionId).toBeNull();
      state = t3.nextState;

      // Late recover the skipped patient question
      const t4 = evaluateDoctorTurn(
        state,
        'Xin lỗi lúc nãy chưa trả lời bác, quy trình này đã được xác nhận rồi ạ'
      );
      expect(t4.report.answeredPatientQuestionId).toBe('demo_pq_confirm');
      expect(t4.nextState.itemOutcomes['demo_pq_confirm']?.outcome).toBe('late_recovered');
      expect(t4.nextState.itemOutcomes['demo_pq_confirm']?.awardedPoints).toBe(expectedPatientLate);
    }
  );
});

import { describe, expect, it } from 'vitest';
import type { OsceCase, RubricConfig } from '../../types/osce';
import {
  OUT_OF_SCRIPT_REPLY,
  VARIANT_NAME,
  createVariantState,
  evaluateDoctorTurn,
} from './index';

/**
 * Dữ liệu hoàn toàn giả lập theo chuẩn DEMO_SCHEMA_ONLY.
 * KHÔNG chứa dữ kiện lâm sàng thật.
 */
function buildDemoCase(): OsceCase {
  const demo = {
    id: 'DEMO_SCHEMA_ONLY_CASE_01',
    title: 'DEMO_SCHEMA_ONLY — Kịch bản kiểm thử luồng 2 chiều',
    outOfScriptReply: OUT_OF_SCRIPT_REPLY,
    facts: [
      {
        id: 'demo_step_1_code',
        order: 1,
        label: 'DEMO_SCHEMA_ONLY: Xác nhận mã hồ sơ',
        direction: 'doctor_asks',
        questionPatterns: ['xác nhận mã hồ sơ', 'mã số hồ sơ'],
        intentGroups: [
          ['xác nhận', 'kiểm tra', 'cho biết'],
          ['mã hồ sơ', 'mã số'],
        ],
        patientReply: '[DEMO] Mã hồ sơ mẫu là DEMO-001.',
        points: 2,
      },
      {
        id: 'demo_step_2_schedule',
        order: 2,
        label: 'DEMO_SCHEMA_ONLY: Hỏi khung giờ hẹn',
        direction: 'doctor_asks',
        questionPatterns: ['khung giờ hẹn mẫu', 'thời gian chuyển lịch'],
        intentGroups: [
          ['khung giờ', 'thời gian'],
          ['chuyển lịch', 'tái kiểm'],
        ],
        patientReply: '[DEMO] Khung giờ hẹn mẫu là 09:00 sáng.',
        points: 2,
      },
      {
        id: 'demo_patient_q1',
        order: 3,
        label: 'DEMO_SCHEMA_ONLY: Bệnh nhân hỏi lại quy trình nộp phiếu',
        direction: 'patient_asks',
        triggerAfterFactIds: ['demo_step_1_code', 'demo_step_2_schedule'],
        patientQuestion: '[DEMO-BN hỏi lại] Xin hỏi tôi nộp phiếu mẫu ở quầy nào ạ?',
        questionPatterns: ['nộp phiếu tại quầy lễ tân tầng một', 'quầy tiếp nhận tầng một'],
        intentGroups: [
          ['nộp phiếu', 'gửi phiếu', 'đưa phiếu'],
          ['quầy lễ tân', 'quầy tiếp nhận'],
        ],
        patientReply: '[DEMO-BN phản hồi] Dạ tôi đã nắm rõ nơi nộp phiếu mẫu.',
        points: 2,
      },
      {
        id: 'demo_step_4_contact_primary',
        order: 4,
        label: 'DEMO_SCHEMA_ONLY: Thông tin liên hệ chính',
        direction: 'doctor_asks',
        questionPatterns: ['thông tin liên hệ chính'],
        intentGroups: [['thông tin liên hệ'], ['chính']],
        patientReply: '[DEMO] Thông tin liên hệ chính là đường dây nội bộ A.',
        points: 2,
      },
      {
        id: 'demo_step_5_contact_secondary',
        order: 5,
        label: 'DEMO_SCHEMA_ONLY: Thông tin liên hệ phụ',
        direction: 'doctor_asks',
        questionPatterns: ['thông tin liên hệ phụ'],
        intentGroups: [['thông tin liên hệ'], ['phụ']],
        patientReply: '[DEMO] Thông tin liên hệ phụ là số dự phòng B.',
        points: 2,
      },
      {
        id: 'demo_step_6_short_token',
        order: 6,
        label: 'DEMO_SCHEMA_ONLY: Mã số thẻ',
        direction: 'doctor_asks',
        questionPatterns: ['mã số thẻ'],
        intentGroups: [['mã số'], ['thẻ']],
        patientReply: '[DEMO] Mã số thẻ mẫu là T-04.',
        points: 2,
      },
    ],
  };

  return demo as unknown as OsceCase;
}

function buildRubric(latePolicy: 'deduct' | 'ignore' | 'full' = 'deduct'): RubricConfig {
  return {
    latePolicy,
    lateCreditRatio: 0.5,
  } as unknown as RubricConfig;
}

describe('Variant A — Precision-First (DEMO_SCHEMA_ONLY)', () => {
  it('khai báo đúng tên biến thể và khởi tạo state hợp lệ', () => {
    expect(VARIANT_NAME).toBe('A_Precision_First');
    const state = createVariantState(buildDemoCase(), buildRubric('deduct'));
    expect(state.turnCount).toBe(0);
    expect(state.activePatientQuestionId).toBeNull();
    expect(state.highestOrderReached).toBe(0);
    expect(state.itemOutcomes).toEqual({});
  });

  it('Tầng 1: khớp chính xác cụm questionPatterns có confidence cao và explanation minh bạch', () => {
    const initial = createVariantState(buildDemoCase(), buildRubric('deduct'));
    const { nextState, report } = evaluateDoctorTurn(
      initial,
      'Chào anh, vui lòng xác nhận mã hồ sơ giúp tôi.'
    );

    expect(report.outOfScript).toBe(false);
    expect(report.matched).toHaveLength(1);
    expect(report.matched[0]?.factId).toBe('demo_step_1_code');
    expect(report.matched[0]?.confidence).toBe('high');
    expect(report.matched[0]?.score).toBeGreaterThanOrEqual(0.9);
    expect(report.matched[0]?.explanation).toContain('xác nhận mã hồ sơ');
    expect(report.patientReply).toContain('[DEMO] Mã hồ sơ mẫu');
    expect(report.totalScore).toBe(2);
    expect(report.sequenceAccuracy).toBe(1);

    // Đảm bảo không làm biến đổi state ban đầu (immutability)
    expect(initial.turnCount).toBe(0);
    expect(initial.itemOutcomes).toEqual({});
    expect(nextState.turnCount).toBe(1);
  });

  it('Tầng 2: bắt buộc AND giữa mọi intentGroups và OR trong từng nhóm', () => {
    const initial = createVariantState(buildDemoCase(), buildRubric('deduct'));

    // Thiếu nhóm thứ 2 -> phải từ chối khớp (không nhận nhầm)
    const partial = evaluateDoctorTurn(initial, 'Anh vui lòng kiểm tra lại giúp tôi.');
    expect(partial.report.outOfScript).toBe(true);
    expect(partial.report.matched).toHaveLength(0);
    expect(partial.report.patientReply).toBe(OUT_OF_SCRIPT_REPLY);

    // Đủ cả 2 nhóm -> khớp Tầng 2
    const full = evaluateDoctorTurn(initial, 'Anh kiểm tra thời gian tái kiểm giúp tôi.');
    expect(full.report.outOfScript).toBe(false);
    expect(full.report.matched).toHaveLength(1);
    expect(full.report.matched[0]?.factId).toBe('demo_step_2_schedule');
    expect(full.report.matched[0]?.explanation).toContain('nhóm ý định');
  });

  it('Tầng 3 & chống fuzzy từ ngắn <= 4 ký tự: từ chối sai chính tả ở từ ngắn nhưng cho phép từ dài >= 5 ký tự', () => {
    const initial = createVariantState(buildDemoCase(), buildRubric('deduct'));

    // "thẻ" -> "the" (3 ký tự) bị gõ sai thành "thợ" -> "tho" -> KHÔNG được fuzzy khớp "mã số thẻ"
    const shortTypo = evaluateDoctorTurn(initial, 'Cho tôi biết mã số thợ.');
    expect(shortTypo.report.outOfScript).toBe(true);
    expect(shortTypo.report.matched).toHaveLength(0);
    expect(shortTypo.report.patientReply).toBe(OUT_OF_SCRIPT_REPLY);

    // Từ dài >= 5 ký tự ("chuyen" -> "chuyem", độ dài 6, sai 1 ký tự) trong intentGroup vẫn khớp bảo thủ
    const longWordTypo = evaluateDoctorTurn(initial, 'Cho tôi biết thời gian chuyem lịch.');
    expect(longWordTypo.report.outOfScript).toBe(false);
    expect(longWordTypo.report.matched[0]?.factId).toBe('demo_step_2_schedule');
    expect(longWordTypo.report.matched[0]?.explanation).toContain('từ dài');
  });

  it('tách mệnh đề bảo thủ: nhận đúng đa ý trong 1 lượt và không trộn từ xuyên mệnh đề', () => {
    const initial = createVariantState(buildDemoCase(), buildRubric('deduct'));

    // 2 câu hỏi trong cùng 1 lượt
    const multi = evaluateDoctorTurn(
      initial,
      'Vui lòng xác nhận mã hồ sơ? Ngoài ra cho biết khung giờ hẹn mẫu.'
    );
    expect(multi.report.outOfScript).toBe(false);
    expect(multi.report.matched.map((m) => m.factId)).toEqual([
      'demo_step_1_code',
      'demo_step_2_schedule',
    ]);
    // Sau khi xong bước 1 & 2, câu hỏi bệnh nhân demo_patient_q1 phải tự động kích hoạt
    expect(multi.report.triggeredPatientQuestionId).toBe('demo_patient_q1');
    expect(multi.nextState.activePatientQuestionId).toBe('demo_patient_q1');
    expect(multi.report.patientReply).toContain('[DEMO-BN hỏi lại]');

    // Chống trộn từ xuyên mệnh đề: mệnh đề 1 chỉ có "khung giờ", mệnh đề 2 chỉ có "tái kiểm" tách biệt bởi dấu chấm hỏi
    const crossClause = evaluateDoctorTurn(
      initial,
      'Khung giờ hôm nay thế nào? Tái kiểm có xa không?'
    );
    expect(crossClause.report.outOfScript).toBe(true);
    expect(crossClause.report.matched).toHaveLength(0);
  });

  it('từ chối đoán bừa khi mơ hồ giữa 2 mục điểm xấp xỉ nhau và chỉ giữ mục khi có 1 mục vượt trội', () => {
    const initial = createVariantState(buildDemoCase(), buildRubric('deduct'));

    // Mơ hồ giữa "thông tin liên hệ chính" và "thông tin liên hệ phụ"
    const ambiguous = evaluateDoctorTurn(initial, 'Anh cho tôi thông tin liên hệ nhé.');
    expect(ambiguous.report.outOfScript).toBe(true);
    expect(ambiguous.report.matched).toHaveLength(0);
    expect(ambiguous.report.patientReply).toBe(OUT_OF_SCRIPT_REPLY);
    expect(ambiguous.report.ambiguousFactIds).toBeDefined();
    expect(ambiguous.report.ambiguousFactIds).toContain('demo_step_4_contact_primary');
    expect(ambiguous.report.ambiguousFactIds).toContain('demo_step_5_contact_secondary');

    // Khi chỉ rõ "chính" -> mục 4 vượt trội, không còn mơ hồ
    const clearWinner = evaluateDoctorTurn(initial, 'Anh cho tôi thông tin liên hệ chính nhé.');
    expect(clearWinner.report.outOfScript).toBe(false);
    expect(clearWinner.report.ambiguousFactIds).toBeUndefined();
    expect(clearWinner.report.matched).toHaveLength(1);
    expect(clearWinner.report.matched[0]?.factId).toBe('demo_step_4_contact_primary');
  });

  it('xử lý đầy đủ luồng 2 chiều BN hỏi lại: trả lời đúng hạn, bỏ qua -> skipped, và trả lời bù theo 3 chính sách', () => {
    const demoCase = buildDemoCase();

    // 1) Trường hợp trả lời đúng hạn
    let stateOnTime = createVariantState(demoCase, buildRubric('deduct'));
    stateOnTime = evaluateDoctorTurn(
      stateOnTime,
      'Xác nhận mã hồ sơ? Khung giờ hẹn mẫu là lúc nào?'
    ).nextState;
    expect(stateOnTime.activePatientQuestionId).toBe('demo_patient_q1');

    const answered = evaluateDoctorTurn(
      stateOnTime,
      'Anh vui lòng nộp phiếu tại quầy lễ tân tầng một.'
    );
    expect(answered.report.answeredPatientQuestionId).toBe('demo_patient_q1');
    expect(answered.nextState.activePatientQuestionId).toBeNull();
    expect(answered.nextState.itemOutcomes['demo_patient_q1']?.outcome).toBe('on_time');
    expect(answered.nextState.itemOutcomes['demo_patient_q1']?.awardedPoints).toBe(2);

    // 2) Trường hợp bỏ qua câu hỏi BN rồi trả lời bù dưới 3 chính sách deduct / ignore / full
    const policies: Array<{ policy: 'deduct' | 'ignore' | 'full'; expectedLatePoints: number }> = [
      { policy: 'deduct', expectedLatePoints: 1 },
      { policy: 'ignore', expectedLatePoints: 0 },
      { policy: 'full', expectedLatePoints: 2 },
    ];

    for (const { policy, expectedLatePoints } of policies) {
      let s = createVariantState(demoCase, buildRubric(policy));
      s = evaluateDoctorTurn(s, 'Xác nhận mã hồ sơ? Khung giờ hẹn mẫu là khi nào?').nextState;
      expect(s.activePatientQuestionId).toBe('demo_patient_q1');

      // BS bỏ qua câu hỏi BN và hỏi tiếp mục 4
      const ignored = evaluateDoctorTurn(s, 'Cho biết thông tin liên hệ chính.');
      expect(ignored.nextState.activePatientQuestionId).toBeNull();
      expect(ignored.nextState.itemOutcomes['demo_patient_q1']?.outcome).toBe('skipped');
      expect(ignored.nextState.itemOutcomes['demo_patient_q1']?.awardedPoints).toBe(0);

      // BS trả lời bù ở lượt sau
      const recovered = evaluateDoctorTurn(
        ignored.nextState,
        'À về phiếu mẫu, anh gửi phiếu tại quầy tiếp nhận nhé.'
      );
      expect(recovered.report.answeredPatientQuestionId).toBe('demo_patient_q1');
      expect(recovered.nextState.itemOutcomes['demo_patient_q1']?.outcome).toBe('late_recovered');
      expect(recovered.nextState.itemOutcomes['demo_patient_q1']?.awardedPoints).toBe(
        expectedLatePoints
      );
    }
  });

  it('chấm đúng skipped -> late_recovered cho doctor_asks, duplicate, out_of_order và sequenceAccuracy', () => {
    const demoCase = buildDemoCase();
    let state = createVariantState(demoCase, buildRubric('deduct'));

    // Nhảy thẳng sang bước 2 -> bước 1 bị đánh dấu skipped
    const turn1 = evaluateDoctorTurn(state, 'Cho biết khung giờ hẹn mẫu.');
    state = turn1.nextState;
    expect(state.itemOutcomes['demo_step_1_code']?.outcome).toBe('skipped');
    expect(state.itemOutcomes['demo_step_1_code']?.skippedAfterOrder).toBe(2);
    expect(state.itemOutcomes['demo_step_2_schedule']?.outcome).toBe('on_time');
    expect(turn1.report.sequenceAccuracy).toBe(0.5);

    // Hỏi lại bước 2 -> duplicate (không cộng thêm điểm)
    const turn2 = evaluateDoctorTurn(state, 'Khung giờ hẹn mẫu là mấy giờ?');
    state = turn2.nextState;
    expect(
      turn2.report.outcomes.some(
        (o) => o.factId === 'demo_step_2_schedule' && o.outcome === 'duplicate'
      )
    ).toBe(true);
    expect(state.itemOutcomes['demo_step_2_schedule']?.askCount).toBe(2);
    expect(turn2.report.totalScore).toBe(2);

    // Hỏi bù bước 1 -> late_recovered (deduct -> 1 điểm)
    const turn3 = evaluateDoctorTurn(state, 'Tôi cần xác nhận mã hồ sơ.');
    state = turn3.nextState;
    expect(state.itemOutcomes['demo_step_1_code']?.outcome).toBe('late_recovered');
    expect(state.itemOutcomes['demo_step_1_code']?.awardedPoints).toBe(1);
    expect(turn3.report.totalScore).toBe(3);

    // Kiểm tra out_of_order khi state đã có highestOrderReached cao hơn một bước chưa ghi nhận
    const preAdvancedState = {
      ...createVariantState(demoCase, buildRubric('deduct')),
      highestOrderReached: 4,
    };
    const outOfOrderTurn = evaluateDoctorTurn(preAdvancedState, 'Tôi cần xác nhận mã hồ sơ.');
    expect(outOfOrderTurn.nextState.itemOutcomes['demo_step_1_code']?.outcome).toBe('out_of_order');
    expect(outOfOrderTurn.nextState.itemOutcomes['demo_step_1_code']?.awardedPoints).toBe(1);
  });

  it('kích hoạt patient_asks theo triggerAtOrder và kích hoạt mặc định sau khi xong các bước trước đó', () => {
    const orderTriggerCase = {
      id: 'DEMO_SCHEMA_ONLY_TRIGGER_ORDER',
      title: 'DEMO_SCHEMA_ONLY — Kích hoạt theo triggerAtOrder',
      outOfScriptReply: OUT_OF_SCRIPT_REPLY,
      facts: [
        {
          id: 'demo_a1',
          order: 1,
          direction: 'doctor_asks',
          questionPatterns: ['mã phiếu mẫu'],
          patientReply: '[DEMO] Mã phiếu là A1.',
          points: 1,
        },
        {
          id: 'demo_p_order',
          order: 2,
          direction: 'patient_asks',
          triggerAtOrder: 1,
          patientQuestion: '[DEMO-BN] Tôi cần ký tên vào ô nào?',
          questionPatterns: ['ký tên vào ô cuối trang'],
          patientReply: '[DEMO-BN] Dạ tôi đã rõ.',
          points: 1,
        },
        {
          id: 'demo_p_default',
          order: 3,
          direction: 'patient_asks',
          patientQuestion: '[DEMO-BN] Sau khi ký xong tôi nhận biên lai ở đâu?',
          questionPatterns: ['nhận biên lai tại cửa số hai'],
          patientReply: '[DEMO-BN] Cảm ơn bác sĩ.',
          points: 1,
        },
      ],
    } as unknown as OsceCase;

    let state = createVariantState(orderTriggerCase, buildRubric('full'));

    const turn1 = evaluateDoctorTurn(state, 'Vui lòng đọc mã phiếu mẫu.');
    state = turn1.nextState;
    expect(turn1.report.triggeredPatientQuestionId).toBe('demo_p_order');
    expect(state.activePatientQuestionId).toBe('demo_p_order');
    expect(turn1.report.patientReply).toContain('[DEMO-BN] Tôi cần ký tên vào ô nào?');

    // Sau khi trả lời xong demo_p_order, tất cả các bước trước order 3 đã xong -> demo_p_default tự động kích hoạt
    const turn2 = evaluateDoctorTurn(state, 'Anh vui lòng ký tên vào ô cuối trang.');
    state = turn2.nextState;
    expect(turn2.report.answeredPatientQuestionId).toBe('demo_p_order');
    expect(turn2.report.triggeredPatientQuestionId).toBe('demo_p_default');
    expect(state.activePatientQuestionId).toBe('demo_p_default');
  });
});

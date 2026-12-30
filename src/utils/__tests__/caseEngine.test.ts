import { describe, expect, it } from 'vitest';
import type { OsceCase } from '../../types/osce';
import {
  DEFAULT_RUBRIC_CONFIG,
  OUT_OF_SCRIPT_REPLY,
  createInitialCaseState,
  exportSessionJson,
  exportTranscriptMarkdown,
  finalizeSession,
  isUnheardFallbackReply,
  processDoctorMessage,
} from '../caseEngine';
import { buildReviewPrompt, buildRoleplayPrompt } from '../casePromptBuilder';

// DEMO_SCHEMA_ONLY — ca kiểm thử cấu trúc, tuyệt đối không chứa dữ kiện lâm sàng thật.
const DEMO_CASE: OsceCase = {
  caseId: 'DEMO_SCHEMA_ONLY_01',
  station: 1,
  title: 'DEMO_SCHEMA_ONLY — Kiểm thử Engine POM 1',
  durationSec: 360,
  patientProfile: {
    displayName: 'DEMO_PATIENT',
    openingLine: 'Xin chào, đây là câu mở đầu DEMO_SCHEMA_ONLY.',
    personaNote: 'Chỉ dùng dữ kiện mẫu để kiểm thử.',
  },
  facts: [
    {
      id: 'demo_step_1',
      stage: 'STAGE_A',
      order: 1,
      required: true,
      points: 2,
      questionPatterns: ['chào hỏi và xác nhận tên'],
      patientReply: 'Trả lời nguyên văn bước 1 [DEMO_SCHEMA_ONLY].',
      sourceRef: 'DEMO_REF_1',
    },
    {
      id: 'demo_step_2',
      stage: 'STAGE_B',
      order: 2,
      required: true,
      points: 2,
      questionPatterns: ['thời gian bắt đầu khi nào'],
      patientReply: 'Trả lời nguyên văn bước 2 [DEMO_SCHEMA_ONLY].',
    },
    {
      id: 'demo_step_3',
      stage: 'STAGE_C',
      order: 3,
      required: true,
      points: 2,
      dependsOn: ['demo_step_2'],
      questionPatterns: ['mức độ ảnh hưởng hiện tại'],
      patientReply: 'Trả lời nguyên văn bước 3 [DEMO_SCHEMA_ONLY].',
    },
  ],
};

describe('caseEngine & casePromptBuilder (DEMO_SCHEMA_ONLY)', () => {
  it('khởi tạo phiên kèm openingLine mặc định và cho phép tắt', () => {
    const withOpening = createInitialCaseState(DEMO_CASE, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_open',
      startedAt: '2026-12-29T08:00:00.000Z',
    });
    expect(withOpening.turns).toHaveLength(1);
    expect(withOpening.turns[0]?.text).toBe(DEMO_CASE.patientProfile.openingLine);

    const withoutOpening = createInitialCaseState(
      DEMO_CASE,
      DEFAULT_RUBRIC_CONFIG,
      { includeOpeningTurn: false },
    );
    expect(withoutOpening.turns).toHaveLength(0);
  });

  it('ghép nối patientReply nguyên văn theo đúng thứ tự order bảng kiểm khi hỏi gộp', () => {
    const initial = createInitialCaseState(DEMO_CASE, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_multi',
      startedAt: '2026-12-29T08:00:00.000Z',
    });

    const result = processDoctorMessage(
      initial,
      'Mức độ ảnh hưởng hiện tại? Thời gian bắt đầu khi nào? Chào hỏi và xác nhận tên.',
      45,
      '2026-12-29T08:00:45.000Z',
    );

    expect(result.outOfScript).toBe(false);
    expect(result.matches.map((m) => m.factId)).toEqual([
      'demo_step_1',
      'demo_step_2',
      'demo_step_3',
    ]);
    expect(result.patientReply).toBe(
      [
        'Trả lời nguyên văn bước 1 [DEMO_SCHEMA_ONLY].',
        'Trả lời nguyên văn bước 2 [DEMO_SCHEMA_ONLY].',
        'Trả lời nguyên văn bước 3 [DEMO_SCHEMA_ONLY].',
      ].join('\n'),
    );
    expect(result.nextState.rubricState.totalScore).toBe(6);
  });

  it('đánh dấu outOfScript và trả thông điệp trung lập khi câu hỏi ngoài kịch bản', () => {
    const initial = createInitialCaseState(DEMO_CASE, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_oos',
      startedAt: '2026-12-29T08:00:00.000Z',
    });

    const result = processDoctorMessage(
      initial,
      'Cho hỏi lịch chiếu phim cuối tuần này',
      15,
      '2026-12-29T08:00:15.000Z',
    );

    expect(result.outOfScript).toBe(true);
    expect(isUnheardFallbackReply(result.patientReply)).toBe(true);
    expect(result.doctorTurn?.outOfScript).toBe(true);
    expect(result.nextState.outOfScriptQuestions).toEqual([
      'Cho hỏi lịch chiếu phim cuối tuần này',
    ]);
  });

  it('finalizeSession + exportTranscriptMarkdown + exportSessionJson hoạt động sạch', () => {
    let state = createInitialCaseState(DEMO_CASE, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_final',
      startedAt: '2026-12-29T08:00:00.000Z',
    });

    state = processDoctorMessage(
      state,
      'Chào hỏi và xác nhận tên.',
      10,
      '2026-12-29T08:00:10.000Z',
    ).nextState;
    // Nhảy bước sang bước 3 khi bước 2 chưa hỏi -> out_of_order & demo_step_2 skipped.
    state = processDoctorMessage(
      state,
      'Mức độ ảnh hưởng hiện tại?',
      25,
      '2026-12-29T08:00:25.000Z',
    ).nextState;
    state = processDoctorMessage(
      state,
      'Câu hỏi hoàn toàn ngoài kịch bản',
      35,
      '2026-12-29T08:00:35.000Z',
    ).nextState;

    const finalized = finalizeSession(state, 325, '2026-12-29T08:00:35.000Z');
    expect(finalized.onTimeIds).toEqual(['demo_step_1']);
    expect(finalized.skippedIds).toEqual(['demo_step_2']);
    expect(finalized.outOfOrderIds).toEqual(['demo_step_3']);
    expect(finalized.lateRecoveredIds).toEqual([]);
    expect(finalized.outOfScriptQuestions).toEqual([
      'Câu hỏi hoàn toàn ngoài kịch bản',
    ]);
    expect(finalized.record.totalScore).toBe(3);
    expect(finalized.record.maxScore).toBe(6);

    const jsonText = exportSessionJson(finalized.record);
    const parsed = JSON.parse(jsonText) as { sessionId: string; totalScore: number };
    expect(parsed.sessionId).toBe('sess_final');
    expect(parsed.totalScore).toBe(3);

    const markdown = exportTranscriptMarkdown(finalized.record, DEMO_CASE);
    expect(markdown).toContain('DEMO_SCHEMA_ONLY_01');
    expect(markdown).toContain('`demo_step_2`');
    expect(markdown).toContain('skipped');
    expect(isUnheardFallbackReply(markdown)).toBe(true);
    expect(markdown).toContain('DEMO_REF_1');
  });

  it('buildRoleplayPrompt & buildReviewPrompt khóa cứng quy tắc cấm bịa ngoài facts', () => {
    const roleplayPrompt = buildRoleplayPrompt(DEMO_CASE);
    expect(roleplayPrompt).toContain(OUT_OF_SCRIPT_REPLY);
    expect(roleplayPrompt).toContain('DEMO_SCHEMA_ONLY');
    expect(roleplayPrompt).toContain('Trả lời nguyên văn bước 1 [DEMO_SCHEMA_ONLY].');
    expect(roleplayPrompt).toContain('KHÔNG');

    let state = createInitialCaseState(DEMO_CASE, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_prompt',
      startedAt: '2026-12-29T08:00:00.000Z',
    });
    state = processDoctorMessage(
      state,
      'Chào hỏi và xác nhận tên.',
      12,
      '2026-12-29T08:00:12.000Z',
    ).nextState;
    const finalized = finalizeSession(state, 348, '2026-12-29T08:00:12.000Z');

    const reviewPrompt = buildReviewPrompt(finalized.record, DEMO_CASE);
    expect(reviewPrompt).toContain('sess_prompt');
    expect(reviewPrompt).toContain('demo_step_1');
    expect(reviewPrompt).toContain('on_time');
    expect(reviewPrompt).toContain('KHÔNG');
    expect(reviewPrompt).toContain('Trạm 3');
  });

  it('kích hoạt câu Bệnh nhân hỏi lại (BN -> BS) theo thứ tự bảng kiểm và chấm câu trả lời của Bác sĩ', () => {
    const TWO_WAY_DEMO: OsceCase = {
      ...DEMO_CASE,
      caseId: 'demo_two_way_only',
      facts: [
        DEMO_CASE.facts[0],
        {
          id: 'demo_patient_q1',
          stage: 'DEMO_SCHEMA_ONLY · Bệnh nhân hỏi lại sau bước 1',
          order: 2,
          direction: 'patient_asks',
          patientPrompt: 'Bác sĩ ơi, bước tiếp theo tôi cần làm gì [DEMO_SCHEMA_ONLY]?',
          triggerAfterFactIds: ['demo_step_1'],
          patientReplyOnMiss: 'Tôi chưa rõ bước tiếp theo, bác sĩ nói lại giúp tôi [DEMO_SCHEMA_ONLY].',
          required: true,
          points: 2,
          latePenalty: 1,
          questionPatterns: ['giai thich buoc tiep theo', 'huong dan ke hoach tiep theo'],
          patientReply: 'Vâng tôi đã hiểu kế hoạch bác sĩ vừa giải thích [DEMO_SCHEMA_ONLY].',
        },
        {
          ...DEMO_CASE.facts[1],
          order: 3,
        },
      ],
    };

    let state = createInitialCaseState(TWO_WAY_DEMO, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_two_way_pass',
      startedAt: '2026-12-29T08:00:00.000Z',
    });
    expect(state.activePatientQuestionId).toBeNull();

    // Lượt 1: BS hoàn thành bước 1 -> BN trả lời bước 1 VÀ tự động hỏi lại demo_patient_q1
    const turn1 = processDoctorMessage(
      state,
      'Chào hỏi và xác nhận tên.',
      10,
      '2026-12-29T08:00:10.000Z',
    );
    state = turn1.nextState;
    expect(turn1.activePatientQuestionId).toBe('demo_patient_q1');
    expect(turn1.patientQuestionTurn?.isPatientQuestion).toBe(true);
    expect(turn1.patientQuestionTurn?.text).toContain('bước tiếp theo tôi cần làm gì');

    // Lượt 2: BS trả lời chưa trúng ý -> BN nhắc bằng patientReplyOnMiss và giữ câu hỏi mở
    const turnMiss = processDoctorMessage(
      state,
      'Thời tiết hôm nay đẹp quá.',
      20,
      '2026-12-29T08:00:20.000Z',
    );
    state = turnMiss.nextState;
    expect(turnMiss.outOfScript).toBe(true);
    expect(turnMiss.patientReply).toContain('chưa rõ bước tiếp theo');
    expect(state.activePatientQuestionId).toBe('demo_patient_q1');

    // Lượt 3: BS trả lời trúng ý câu BN hỏi -> chấm on_time đủ 2/2 điểm và đóng câu hỏi
    const turnAnswer = processDoctorMessage(
      state,
      'Tôi xin giải thích bước tiếp theo cho bác.',
      30,
      '2026-12-29T08:00:30.000Z',
    );
    state = turnAnswer.nextState;
    expect(turnAnswer.answeredPatientQuestionId).toBe('demo_patient_q1');
    expect(state.activePatientQuestionId).toBeNull();
    expect(state.rubricState.items['demo_patient_q1'].outcome).toBe('on_time');
    expect(state.rubricState.items['demo_patient_q1'].awardedPoints).toBe(2);
  });

  it('BS phớt lờ câu Bệnh nhân hỏi lại -> đánh dấu skipped, sau đó trả lời bù -> late_recovered trừ điểm (deduct)', () => {
    const TWO_WAY_DEMO: OsceCase = {
      ...DEMO_CASE,
      caseId: 'demo_two_way_skip',
      facts: [
        DEMO_CASE.facts[0],
        {
          id: 'demo_patient_q1',
          stage: 'DEMO_SCHEMA_ONLY · Bệnh nhân hỏi lại',
          order: 2,
          direction: 'patient_asks',
          patientPrompt: 'Câu hỏi kiểm tra từ bệnh nhân [DEMO_SCHEMA_ONLY]?',
          triggerAfterFactIds: ['demo_step_1'],
          required: true,
          points: 2,
          latePenalty: 1,
          questionPatterns: ['giai thich buoc tiep theo'],
          patientReply: 'Cảm ơn bác sĩ đã giải thích [DEMO_SCHEMA_ONLY].',
        },
        {
          ...DEMO_CASE.facts[1],
          order: 3,
        },
      ],
    };

    let state = createInitialCaseState(TWO_WAY_DEMO, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_two_way_skip',
      startedAt: '2026-12-29T08:00:00.000Z',
    });

    // Bước 1 -> kích hoạt demo_patient_q1
    state = processDoctorMessage(state, 'Chào hỏi và xác nhận tên.', 10).nextState;
    expect(state.activePatientQuestionId).toBe('demo_patient_q1');

    // BS phớt lờ câu BN hỏi, nhảy thẳng sang hỏi mục 3 (thời gian bắt đầu)
    const turnSkip = processDoctorMessage(state, 'Thời gian bắt đầu khi nào?', 25);
    state = turnSkip.nextState;
    expect(state.activePatientQuestionId).toBeNull();
    expect(state.rubricState.items['demo_patient_q1'].outcome).toBe('skipped');
    expect(state.rubricState.items['demo_step_2'].outcome).toBe('on_time');

    // BS quay lại trả lời bù câu BN hỏi -> late_recovered và trừ latePenalty (2 - 1 = 1 điểm)
    const turnRecover = processDoctorMessage(
      state,
      'Xin lỗi tôi giải thích bước tiếp theo cho bác nhé.',
      40,
    );
    state = turnRecover.nextState;
    expect(turnRecover.answeredPatientQuestionId).toBe('demo_patient_q1');
    expect(state.rubricState.items['demo_patient_q1'].outcome).toBe('late_recovered');
    expect(state.rubricState.items['demo_patient_q1'].awardedPoints).toBe(1);

    const finalized = finalizeSession(state, 320);
    expect(finalized.summary.patientQuestionIds).toEqual(['demo_patient_q1']);
    expect(finalized.summary.patientAnsweredIds).toEqual(['demo_patient_q1']);
    expect(finalized.summary.sequenceAccuracy).toBe(67);
    const md = exportTranscriptMarkdown(finalized.record, TWO_WAY_DEMO);
    expect(md).toContain('[Bệnh nhân hỏi lại]');
    expect(md).toContain('BN → BS');
  });
});

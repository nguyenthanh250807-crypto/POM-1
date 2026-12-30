import { describe, expect, it } from 'vitest';
import type { OsceCase } from '../../types/osce';
import {
  createInitialCaseState,
  finalizeSession,
  processDoctorMessage,
} from '../caseEngine';
import {
  applyPatientMoodToReply,
  getInitialPatientMood,
  MAX_SCORE_SCALE,
  scaleScoreTo10,
  updatePatientMood,
} from '../patientState';

function makeSampleCase(overrides?: Partial<OsceCase>): OsceCase {
  return {
    caseId: 'test_mood_case',
    station: 1,
    title: 'Ca test trạng thái bệnh nhân',
    durationSec: 360,
    primarySymptom: 'dau_bung',
    caseVariant: 'A',
    patientProfile: {
      displayName: 'Nguyễn Văn Test',
      openingLine: 'Chào bác sĩ ạ.',
    },
    facts: [
      {
        id: 'b1a_chao_hoi',
        stage: 'Chào hỏi',
        order: 1,
        required: true,
        points: 1,
        questionPatterns: ['chào bác', 'chào anh', 'xin chào'],
        patientReply: 'Dạ chào bác sĩ ạ.',
      },
      {
        id: 'b2b_bao_mat',
        stage: 'Bảo mật thông tin',
        order: 2,
        required: true,
        points: 1,
        questionPatterns: ['bảo mật', 'giữ kín thông tin'],
        patientReply: 'Dạ vâng, tôi yên tâm ạ.',
      },
      {
        id: 'b4_ly_do',
        stage: 'Lý do vào viện',
        order: 3,
        required: true,
        points: 2,
        questionPatterns: ['lý do khám', 'vì sao đi khám'],
        patientReply: 'Tôi đi khám vì bị đau bụng.',
      },
    ],
    forbiddenRules: [
      {
        id: 'forbid_rude_word',
        label: 'Lời nói thiếu lịch sự',
        patterns: ['cút'],
        penalty: 1,
        reason: 'Không được nói nặng lời với bệnh nhân.',
        patientNaturalReply: 'Tôi đến khám chứ không phải để bị nói nặng lời vậy.',
      },
      {
        id: 'forbid_no_confidentiality',
        label: 'Không cam kết bảo mật',
        patterns: ['không bảo mật'],
        penalty: 0.5,
        reason: 'Cần cam kết bảo mật thông tin bệnh nhân.',
        patientNaturalReply: 'Ơ nếu không bảo mật thì tôi ngại kể lắm.',
      },
    ],
    ...overrides,
  };
}

describe('patientState & 10-point scale', () => {
  it('khởi tạo trạng thái bệnh nhân phù hợp theo triệu chứng', () => {
    expect(getInitialPatientMood(makeSampleCase({ primarySymptom: 'dau_nguc' })).key).toBe('anxious');
    expect(getInitialPatientMood(makeSampleCase({ primarySymptom: 'kho_tho' })).key).toBe('anxious');
    expect(getInitialPatientMood(makeSampleCase({ primarySymptom: 'sot' })).key).toBe('tired');
    expect(getInitialPatientMood(makeSampleCase({ primarySymptom: 'dau_bung', caseVariant: 'B' })).key).toBe('guarded');
    expect(getInitialPatientMood(makeSampleCase({ primarySymptom: 'dau_bung', caseVariant: 'A' })).key).toBe('calm');
  });

  it('quy đổi thang điểm tối đa 10 chính xác và kẹp trong [0, 10]', () => {
    expect(MAX_SCORE_SCALE).toBe(10);
    expect(scaleScoreTo10(10, 20, 0)).toEqual({
      baseScore10: 5,
      moodDelta10: 0,
      finalScore10: 5,
      maxScore10: 10,
    });
    expect(scaleScoreTo10(20, 20, 0.25).finalScore10).toBe(10);
    expect(scaleScoreTo10(0, 20, -1).finalScore10).toBe(0);
    expect(scaleScoreTo10(16, 20, -1).finalScore10).toBe(7);
  });

  it('cập nhật trạng thái theo thái độ bác sĩ (lịch sự -> calm+, thô lỗ -> irritated, không bảo mật -> guarded)', () => {
    const start = getInitialPatientMood(makeSampleCase({ primarySymptom: 'dau_bung', caseVariant: 'B' }));
    expect(start.key).toBe('guarded');

    const calm = updatePatientMood({
      current: start,
      doctorMessage: 'Chào anh, em cam kết bảo mật thông tin nhé, anh đừng lo.',
      matchedFactIds: ['b1a_chao_hoi', 'b2b_bao_mat'],
      penalties: [],
      hasDuplicate: false,
      outOfScript: false,
      answeredPatientQuestion: false,
      skippedConfidentialityOrPermission: false,
      turnIndex: 1,
    });
    expect(calm.key).toBe('calm');
    expect(calm.comfortScore).toBeGreaterThanOrEqual(80);
    expect(calm.history.length).toBe(1);

    const irritated = updatePatientMood({
      current: calm,
      doctorMessage: 'cút đi',
      matchedFactIds: [],
      penalties: [
        {
          ruleId: 'forbid_rude_word',
          label: 'Lời nói thiếu lịch sự',
          penalty: 1,
          matchedClause: 'cút',
          reason: 'Thiếu lịch sự',
        },
      ],
      hasDuplicate: false,
      outOfScript: true,
      answeredPatientQuestion: false,
      skippedConfidentialityOrPermission: false,
      turnIndex: 2,
    });
    expect(irritated.key).toBe('irritated');
    expect(irritated.scoreDelta10).toBe(-1);

    const guarded = updatePatientMood({
      current: calm,
      doctorMessage: 'không bảo mật đâu',
      matchedFactIds: [],
      penalties: [
        {
          ruleId: 'forbid_no_confidentiality',
          label: 'Không cam kết bảo mật',
          penalty: 0.5,
          matchedClause: 'không bảo mật',
          reason: 'Không bảo mật',
        },
      ],
      hasDuplicate: false,
      outOfScript: true,
      answeredPatientQuestion: false,
      skippedConfidentialityOrPermission: false,
      turnIndex: 3,
    });
    expect(guarded.key).toBe('guarded');
    expect(guarded.scoreDelta10).toBe(-0.5);
  });

  it('điều chỉnh giọng điệu trả lời nhưng giữ nguyên 100% nội dung gốc và không ghi đè phản ứng phạt', () => {
    const c = makeSampleCase();
    const core = 'Tôi đi khám vì bị đau bụng.';
    const anxious = {
      key: 'anxious' as const,
      comfortScore: 50,
      scoreDelta10: -0.25,
      history: [],
    };
    const wrapped = applyPatientMoodToReply(core, anxious, c, 0);
    expect(wrapped).toContain(core);
    expect(wrapped.length).toBeGreaterThan(core.length);

    const penaltyReply = applyPatientMoodToReply(core, anxious, c, 0, { hasPenalty: true });
    expect(penaltyReply).toBe(core);
  });

  it('tích hợp end-to-end trong caseEngine: finalizeSession xuất score10/maxScore10 và patientMood', () => {
    const c = makeSampleCase();
    let state = createInitialCaseState(c);
    state = processDoctorMessage(state, 'chào anh', 5).nextState;
    state = processDoctorMessage(state, 'em cam kết bảo mật thông tin nhé', 12).nextState;
    state = processDoctorMessage(state, 'lý do khám của anh là gì ạ', 20).nextState;

    const finalized = finalizeSession(state, 320);
    expect(finalized.maxScore10).toBe(10);
    expect(finalized.record.maxScore10).toBe(10);
    expect(finalized.patientMood.key).toBe('calm');
    expect(finalized.score10).toBe(10);
    expect(finalized.record.patientMood?.comfortScore).toBeGreaterThanOrEqual(85);
  });
});

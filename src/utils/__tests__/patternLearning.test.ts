import { describe, expect, it } from 'vitest';
import type { OsceCase, OsceSessionRecord } from '../../types/osce';
import {
  DEFAULT_VI_SYNONYM_GROUPS,
  collectRecurringOutOfScript,
  expandPatternsWithSynonyms,
  learnPatternIntoCase,
  reassignOutOfScriptTurn,
} from '../patternLearning';

// DEMO_SCHEMA_ONLY — dữ liệu kiểm thử cấu trúc thuần túy, tuyệt đối không chứa dữ kiện lâm sàng thật.
const DEMO_CASE: OsceCase = {
  caseId: 'DEMO_SCHEMA_ONLY_LEARN',
  station: 1,
  title: 'DEMO_SCHEMA_ONLY — Kiểm thử gắn lại ý & tự học mẫu câu',
  durationSec: 360,
  patientProfile: {
    displayName: 'DEMO_PATIENT',
    openingLine: 'Câu mở đầu DEMO_SCHEMA_ONLY.',
  },
  facts: [
    {
      id: 'demo_f1',
      stage: 'DEMO_STAGE_1',
      order: 1,
      required: true,
      points: 2,
      questionPatterns: ['chào hỏi và xác nhận tên'],
      patientReply: 'Trả lời nguyên văn bước 1 [DEMO_SCHEMA_ONLY].',
    },
    {
      id: 'demo_f2',
      stage: 'DEMO_STAGE_2',
      order: 2,
      required: true,
      points: 2,
      dependsOn: ['demo_f1'],
      questionPatterns: ['thời gian bắt đầu khi nào'],
      patientReply: 'Trả lời nguyên văn bước 2 [DEMO_SCHEMA_ONLY].',
    },
    {
      id: 'demo_f3',
      stage: 'DEMO_STAGE_3',
      order: 3,
      required: true,
      points: 2,
      questionPatterns: ['mức độ ảnh hưởng hiện tại'],
      patientReply: 'Trả lời nguyên văn bước 3 [DEMO_SCHEMA_ONLY].',
    },
  ],
};

function makeBaseRecord(
  overrides?: Partial<OsceSessionRecord>,
): OsceSessionRecord {
  return {
    sessionId: 'sess_demo_1',
    caseId: DEMO_CASE.caseId,
    station: 1,
    caseTitle: DEMO_CASE.title,
    startedAt: '2026-12-29T10:00:00.000Z',
    endedAt: '2026-12-29T10:02:00.000Z',
    durationSec: 360,
    timeRemainingSec: 240,
    rubricConfig: {
      latePolicy: 'deduct',
      defaultLatePenaltyRatio: 0.5,
      allowMultiIntentPerMessage: true,
      matchThreshold: 0.6,
      hintsEnabled: false,
    },
    totalScore: 3,
    maxScore: 6,
    turns: [
      {
        id: 't1',
        timestampIso: '2026-12-29T10:00:00.000Z',
        elapsedSec: 0,
        role: 'patient',
        text: DEMO_CASE.patientProfile.openingLine,
      },
      {
        id: 't2',
        timestampIso: '2026-12-29T10:00:15.000Z',
        elapsedSec: 15,
        role: 'doctor',
        text: 'Xin phép xác minh danh tính trước nhé',
        matchedFactIds: [],
        outOfScript: true,
      },
      {
        id: 't3',
        timestampIso: '2026-12-29T10:00:15.000Z',
        elapsedSec: 15,
        role: 'patient',
        text: '[Chưa có thông tin trong tài liệu ca bệnh] — Bệnh nhân không có dữ kiện cho câu hỏi này trong kịch bản hiện tại.',
        matchedFactIds: [],
        outOfScript: true,
      },
      {
        id: 't4',
        timestampIso: '2026-12-29T10:00:40.000Z',
        elapsedSec: 40,
        role: 'doctor',
        text: 'Thời gian bắt đầu khi nào?',
        matchedFactIds: ['demo_f2'],
        outOfScript: false,
        outcomes: [
          {
            factId: 'demo_f2',
            outcome: 'out_of_order',
            awardedPoints: 1,
            maxPoints: 2,
          },
          {
            factId: 'demo_f1',
            outcome: 'skipped',
            awardedPoints: 0,
            maxPoints: 2,
          },
        ],
      },
      {
        id: 't5',
        timestampIso: '2026-12-29T10:00:40.000Z',
        elapsedSec: 40,
        role: 'patient',
        text: 'Trả lời nguyên văn bước 2 [DEMO_SCHEMA_ONLY].',
        matchedFactIds: ['demo_f2'],
        outOfScript: false,
      },
      {
        id: 't6',
        timestampIso: '2026-12-29T10:01:05.000Z',
        elapsedSec: 65,
        role: 'doctor',
        text: 'Mức độ ảnh hưởng hiện tại thế nào?',
        matchedFactIds: ['demo_f3'],
        outOfScript: false,
        outcomes: [
          {
            factId: 'demo_f3',
            outcome: 'on_time',
            awardedPoints: 2,
            maxPoints: 2,
          },
        ],
      },
      {
        id: 't7',
        timestampIso: '2026-12-29T10:01:05.000Z',
        elapsedSec: 65,
        role: 'patient',
        text: 'Trả lời nguyên văn bước 3 [DEMO_SCHEMA_ONLY].',
        matchedFactIds: ['demo_f3'],
        outOfScript: false,
      },
    ],
    ...overrides,
  };
}

describe('patternLearning (DEMO_SCHEMA_ONLY)', () => {
  it('reassignOutOfScriptTurn chấm lại đúng điểm, xóa outOfScript và giữ nguyên thứ tự lượt', () => {
    const original = makeBaseRecord();
    const originalTurnIds = original.turns.map((t) => t.id);

    const finalized = reassignOutOfScriptTurn(
      original,
      DEMO_CASE,
      't2',
      'demo_f1',
    );

    // Giữ nguyên thứ tự lượt và không mutate bản gốc.
    expect(finalized.record.turns.map((t) => t.id)).toEqual(originalTurnIds);
    expect(original.turns[1]?.outOfScript).toBe(true);
    expect(original.totalScore).toBe(3);

    // Lượt t2 và t3 không còn outOfScript; demo_f1 và demo_f2 đều thành on_time -> đủ 6/6 điểm.
    expect(finalized.record.turns[1]?.outOfScript).toBe(false);
    expect(finalized.record.turns[1]?.matchedFactIds).toEqual(['demo_f1']);
    expect(finalized.record.turns[2]?.outOfScript).toBe(false);
    expect(finalized.record.turns[2]?.text).toBe(
      'Trả lời nguyên văn bước 1 [DEMO_SCHEMA_ONLY].',
    );
    expect(finalized.onTimeIds).toEqual(['demo_f1', 'demo_f2', 'demo_f3']);
    expect(finalized.skippedIds).toEqual([]);
    expect(finalized.outOfOrderIds).toEqual([]);
    expect(finalized.outOfScriptQuestions).toEqual([]);
    expect(finalized.record.totalScore).toBe(6);
    expect(finalized.record.maxScore).toBe(6);
  });

  it('reassignOutOfScriptTurn chấm đúng late_recovered khi gắn lại ở lượt cuối sau bước cao hơn', () => {
    const lateRecord = makeBaseRecord({
      turns: [
        {
          id: 'l1',
          timestampIso: '2026-12-29T10:00:10.000Z',
          elapsedSec: 10,
          role: 'doctor',
          text: 'Chào hỏi và xác nhận tên.',
          matchedFactIds: ['demo_f1'],
          outOfScript: false,
        },
        {
          id: 'l2',
          timestampIso: '2026-12-29T10:00:25.000Z',
          elapsedSec: 25,
          role: 'doctor',
          text: 'Mức độ ảnh hưởng hiện tại?',
          matchedFactIds: ['demo_f3'],
          outOfScript: false,
        },
        {
          id: 'l3',
          timestampIso: '2026-12-29T10:00:45.000Z',
          elapsedSec: 45,
          role: 'doctor',
          text: 'Hỏi bổ sung về mốc khởi đầu',
          matchedFactIds: [],
          outOfScript: true,
        },
      ],
    });

    const finalized = reassignOutOfScriptTurn(
      lateRecord,
      DEMO_CASE,
      'l3',
      'demo_f2',
    );

    expect(finalized.onTimeIds).toEqual(['demo_f1', 'demo_f3']);
    expect(finalized.lateRecoveredIds).toEqual(['demo_f2']);
    expect(finalized.record.totalScore).toBe(5);
  });

  it('learnPatternIntoCase thêm mẫu mới và không thêm trùng sau khi normalizeAnswer', () => {
    const learned = learnPatternIntoCase(
      DEMO_CASE,
      'demo_f1',
      '  Xin phép xác minh họ tên  ',
    );
    expect(learned).not.toBe(DEMO_CASE);
    expect(learned.facts[0]?.questionPatterns).toContain(
      'Xin phép xác minh họ tên',
    );
    // Không mutate bản gốc.
    expect(DEMO_CASE.facts[0]?.questionPatterns).toHaveLength(1);

    // Trùng khác dấu / hoa-thường / dấu câu -> trả về nguyên bản.
    const dupCase = learnPatternIntoCase(
      learned,
      'demo_f1',
      'XIN PHEP XAC MINH HO TEN?!',
    );
    expect(dupCase).toBe(learned);
    expect(dupCase.facts[0]?.questionPatterns).toHaveLength(2);

    // Mẫu rỗng hoặc factId không tồn tại -> không đổi.
    expect(learnPatternIntoCase(learned, 'demo_f1', '   ')).toBe(learned);
    expect(learnPatternIntoCase(learned, 'unknown_id', 'mẫu mới')).toBe(learned);
  });

  it('collectRecurringOutOfScript gom câu trùng khác dấu/hoa-thường và sắp xếp giảm dần', () => {
    const s1 = makeBaseRecord({
      sessionId: 'sess_a',
      turns: [
        {
          id: 'a1',
          timestampIso: '2026-12-29T10:00:10.000Z',
          elapsedSec: 10,
          role: 'doctor',
          text: 'Cho hỏi thêm thông tin liên hệ?',
          outOfScript: true,
        },
        {
          id: 'a2',
          timestampIso: '2026-12-29T10:00:20.000Z',
          elapsedSec: 20,
          role: 'doctor',
          text: 'Ghi chú khung giờ hẹn',
          outOfScript: true,
        },
        {
          id: 'a3',
          timestampIso: '2026-12-29T10:00:20.000Z',
          elapsedSec: 20,
          role: 'patient',
          text: '[Chưa có thông tin trong tài liệu ca bệnh]',
          outOfScript: true,
        },
      ],
    });

    const s2 = makeBaseRecord({
      sessionId: 'sess_b',
      caseId: 'DEMO_SCHEMA_ONLY_CASE_2',
      turns: [
        {
          id: 'b1',
          timestampIso: '2026-12-29T11:00:10.000Z',
          elapsedSec: 10,
          role: 'doctor',
          text: 'cho hoi them thong tin lien he',
          outOfScript: true,
        },
        {
          id: 'b2',
          timestampIso: '2026-12-29T11:00:20.000Z',
          elapsedSec: 20,
          role: 'doctor',
          text: 'CHO HỎI THÊM THÔNG TIN LIÊN HỆ!',
          outOfScript: true,
        },
        {
          id: 'b3',
          timestampIso: '2026-12-29T11:00:30.000Z',
          elapsedSec: 30,
          role: 'doctor',
          text: 'Câu khớp kịch bản bình thường',
          outOfScript: false,
        },
      ],
    });

    const recurring = collectRecurringOutOfScript([s1, s2]);
    expect(recurring).toHaveLength(2);
    expect(recurring[0]?.count).toBe(3);
    expect(recurring[0]?.normalizedText).toBe('cho hoi them thong tin lien he');
    expect(recurring[0]?.sessionIds).toEqual(['sess_a', 'sess_b']);
    expect(recurring[0]?.caseIds).toEqual([
      DEMO_CASE.caseId,
      'DEMO_SCHEMA_ONLY_CASE_2',
    ]);
    expect(recurring[1]?.count).toBe(1);
    expect(recurring[1]?.normalizedText).toBe('ghi chu khung gio hen');
  });

  it('expandPatternsWithSynonyms mở rộng bằng từ điển synonyms.vi.json và khử trùng', () => {
    expect(DEFAULT_VI_SYNONYM_GROUPS.length).toBeGreaterThanOrEqual(10);

    const exactExpanded = expandPatternsWithSynonyms(['bắt đầu khi nào']);
    expect(exactExpanded).toContain('bắt đầu khi nào');
    expect(exactExpanded).toContain('khởi phát khi nào');
    expect(exactExpanded).toContain('từ bao giờ');

    const phraseExpanded = expandPatternsWithSynonyms(
      ['họ và tên của người tham gia'],
      [['họ và tên', 'họ tên', 'tên đầy đủ']],
    );
    expect(phraseExpanded).toContain('họ và tên của người tham gia');
    expect(phraseExpanded).toContain('ho ten cua nguoi tham gia');
    expect(phraseExpanded).toContain('ten day du cua nguoi tham gia');

    // Không có cụm nào trùng nhóm đồng nghĩa -> giữ nguyên đầu vào đã khử trùng.
    const untouched = expandPatternsWithSynonyms([
      'mẫu riêng biệt một',
      'MAU RIENG BIET MOT',
    ]);
    expect(untouched).toEqual(['mẫu riêng biệt một']);
  });
});

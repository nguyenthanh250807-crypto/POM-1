import { describe, expect, it } from 'vitest';
import type { PatientFact } from '../../types/osce';
import {
  filterAndMergeIdeas,
  levenshteinDistance,
  matchMessageToFacts,
  splitIntoClauses,
} from '../answerIdeaMatcher';

// DEMO_SCHEMA_ONLY — dữ liệu kiểm thử cấu trúc thuần túy, không phải dữ kiện lâm sàng thật.
const DEMO_FACTS: PatientFact[] = [
  {
    id: 'demo_greeting',
    stage: 'DEMO_STAGE_1',
    order: 1,
    required: true,
    points: 1,
    questionPatterns: ['chào hỏi và giới thiệu tên', 'xác nhận tên người tham gia'],
    patientReply: 'Phản hồi mẫu DEMO_SCHEMA_ONLY #1.',
  },
  {
    id: 'demo_timeframe',
    stage: 'DEMO_STAGE_2',
    order: 2,
    required: true,
    points: 2,
    questionPatterns: ['thời gian bắt đầu khi nào', 'bắt đầu từ bao giờ'],
    intentGroups: [
      { anyOf: ['thời điểm', 'thời gian', 'bao lâu'] },
      { anyOf: ['bắt đầu', 'khởi phát'] },
    ],
    patientReply: 'Phản hồi mẫu DEMO_SCHEMA_ONLY #2.',
  },
  {
    id: 'demo_level',
    stage: 'DEMO_STAGE_3',
    order: 3,
    required: true,
    points: 2,
    questionPatterns: ['mức độ ảnh hưởng hiện tại', 'đánh giá mức độ nghiêm trọng'],
    intentGroups: [
      { anyOf: ['mức độ', 'thang điểm'] },
      { anyOf: ['ảnh hưởng', 'nặng', 'nghiêm trọng'] },
    ],
    patientReply: 'Phản hồi mẫu DEMO_SCHEMA_ONLY #3.',
  },
];

describe('answerIdeaMatcher (DEMO_SCHEMA_ONLY)', () => {
  it('tách tin nhắn dài thành các mệnh đề con sạch', () => {
    const clauses = splitIntoClauses(
      '1. Chào hỏi và giới thiệu tên, đồng thời hỏi thời gian bắt đầu khi nào? Ngoài ra kiểm tra mức độ ảnh hưởng hiện tại.',
    );
    expect(clauses.length).toBeGreaterThanOrEqual(3);
  });

  it('khớp 1 tin nhắn gộp 3 ý và sắp xếp lại theo đúng order bảng kiểm', () => {
    const message =
      'Cho hỏi mức độ ảnh hưởng hiện tại? Thời gian bắt đầu khi nào, và chào hỏi và giới thiệu tên nhé.';
    const matches = matchMessageToFacts(message, DEMO_FACTS, {
      allowMultiIntentPerMessage: true,
    });
    expect(matches.map((m) => m.factId)).toEqual([
      'demo_greeting',
      'demo_timeframe',
      'demo_level',
    ]);
  });

  it('tôn trọng allowMultiIntentPerMessage = false (chỉ trả về 1 ý khớp tốt nhất)', () => {
    const message =
      'Chào hỏi và giới thiệu tên? Mức độ ảnh hưởng hiện tại thế nào?';
    const matches = matchMessageToFacts(message, DEMO_FACTS, {
      allowMultiIntentPerMessage: false,
    });
    expect(matches).toHaveLength(1);
  });

  it('khớp không dấu tiếng Việt và tự dedupe nếu 1 ý lặp lại nhiều lần', () => {
    const message =
      'chao hoi va gioi thieu ten, xac nhan ten nguoi tham gia, thoi gian bat dau khi nao';
    const matches = matchMessageToFacts(message, DEMO_FACTS);
    expect(matches.map((m) => m.factId)).toEqual([
      'demo_greeting',
      'demo_timeframe',
    ]);
  });

  it('hỗ trợ lỗi gõ Levenshtein <= 1 cho từ dài >= 4 ký tự và từ chối lỗi trên từ ngắn < 4 ký tự', () => {
    expect(levenshteinDistance('trieu', 'treu')).toBe(1);
    expect(levenshteinDistance('giang', 'gian')).toBe(1);

    const typoMatch = matchMessageToFacts(
      'thoi giann bat dau khi nao',
      DEMO_FACTS,
    );
    expect(typoMatch.map((m) => m.factId)).toContain('demo_timeframe');

    const overlapTypoFacts: PatientFact[] = [
      {
        id: 'demo_overlap_typo',
        stage: 'DEMO_TYPO',
        order: 1,
        required: true,
        points: 1,
        questionPatterns: ['phuong phap kiem chung'],
        patientReply: 'Phản hồi mẫu DEMO_SCHEMA_ONLY fuzzy overlap.',
      },
    ];
    // "phung" (5 ký tự) cách "phuong" (6 ký tự) đúng 1 thao tác Levenshtein -> token_overlap khớp.
    const overlapTypoMatch = matchMessageToFacts(
      'phung phap kiem chung',
      overlapTypoFacts,
    );
    expect(overlapTypoMatch).toHaveLength(1);
    expect(overlapTypoMatch[0]?.method).toBe('token_overlap');

    const shortWordFacts: PatientFact[] = [
      {
        id: 'demo_short',
        stage: 'DEMO_SHORT',
        order: 1,
        required: true,
        points: 1,
        questionPatterns: ['ban tin'],
        patientReply: 'Phản hồi mẫu DEMO_SCHEMA_ONLY ngắn.',
      },
    ];
    // "bin" khác "ban" (dài 3 < 4) nên không được khớp mờ; chỉ còn 1 từ khớp -> trả về [].
    const shortTypoMatch = matchMessageToFacts('bin tin', shortWordFacts);
    expect(shortTypoMatch).toEqual([]);
  });

  it('khớp intentGroups theo AND giữa các nhóm và OR trong từng nhóm', () => {
    const matchedBoth = matchMessageToFacts(
      'thoi diem khoi phat la gi',
      DEMO_FACTS,
    );
    expect(matchedBoth.map((m) => m.factId)).toEqual(['demo_timeframe']);

    // Chỉ thỏa nhóm 1 ("mức độ"), thiếu nhóm 2 ("ảnh hưởng" / "nặng" / "nghiêm trọng").
    const matchedPartial = matchMessageToFacts('cho hoi muc do', DEMO_FACTS);
    expect(matchedPartial).toEqual([]);
  });

  it('trả về [] cho câu hỏi ngoài kịch bản (không khớp bừa)', () => {
    expect(
      matchMessageToFacts('hom nay thoi tiet khu vuc nay the nao', DEMO_FACTS),
    ).toEqual([]);
    expect(
      matchMessageToFacts('cho toi biet gia xang ngay mai', DEMO_FACTS),
    ).toEqual([]);
  });

  it('filterAndMergeIdeas gộp đúng các dòng trùng/gần trùng bằng Jaccard', () => {
    const rawLines = [
      '- Hỏi thời gian bắt đầu khi nào?',
      'Hỏi thời gian bắt đầu khi nào',
      'Cho hỏi thời gian bắt đầu khi nào ạ',
      'Xác nhận mức độ ảnh hưởng hiện tại',
      '   ',
    ];
    const clusters = filterAndMergeIdeas(rawLines, 0.6);
    expect(clusters).toHaveLength(2);
    expect(clusters[0]?.mergedCount).toBe(3);
    expect(clusters[0]?.questionPatterns.length).toBeGreaterThanOrEqual(2);
    expect(clusters[0]?.intentGroups.length).toBeGreaterThanOrEqual(1);
    expect(clusters[0]?.coreKeywords).toContain('thoi');
    expect(clusters[1]?.mergedCount).toBe(1);
  });

  it('nhận diện câu hỏi tự nhiên qua từ điển đồng nghĩa và từ viết tắt tiếng Việt', () => {
    const facts: PatientFact[] = [
      {
        id: 'demo_reason',
        stage: 'DEMO_SCHEMA_ONLY · Lý do đến gặp',
        order: 3,
        required: true,
        questionPatterns: ['lý do đến khám', 'lý do hôm nay'],
        patientReply: 'Phản hồi lý do [DEMO_SCHEMA_ONLY].',
      },
      {
        id: 'demo_onset',
        stage: 'DEMO_SCHEMA_ONLY · Thời gian bắt đầu',
        order: 4,
        required: true,
        questionPatterns: ['thời gian bắt đầu', 'bắt đầu khi nào'],
        patientReply: 'Phản hồi thời gian [DEMO_SCHEMA_ONLY].',
      },
    ];

    expect(matchMessageToFacts('tại sao bác đến', facts).map((m) => m.factId)).toEqual([
      'demo_reason',
    ]);
    expect(matchMessageToFacts('vì sao đến', facts).map((m) => m.factId)).toEqual([
      'demo_reason',
    ]);
    expect(matchMessageToFacts('bđ khi nào', facts).map((m) => m.factId)).toEqual([
      'demo_onset',
    ]);
    // Câu thực sự ngoài kịch bản vẫn phải trả về rỗng
    expect(matchMessageToFacts('Hôm nay trời có mưa không?', facts)).toEqual([]);
  });
});

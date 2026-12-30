import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OsceCase, OsceSessionRecord } from '../../types/osce';

vi.mock('../caseEngine', () => ({
  computeChecklistFromRecord: vi.fn(),
  extractOutOfScriptQuestions: vi.fn(),
  formatClockSec: vi.fn((seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }),
}));

import {
  computeChecklistFromRecord,
  extractOutOfScriptQuestions,
  formatClockSec,
} from '../caseEngine';
import {
  buildPrintableReportHtml,
  buildShortCoachSummary,
  escapeHtml,
} from '../printableReport';

type MockChecklistList = ReturnType<typeof computeChecklistFromRecord>;

function makeDemoStation1Case(): OsceCase {
  return {
    id: 'DEMO_SCHEMA_ONLY_S1',
    caseId: 'DEMO_SCHEMA_ONLY_S1',
    title: 'DEMO_SCHEMA_ONLY — Khai thác triệu chứng hô hấp',
    station: 1,
    durationSec: 360,
    checklist: [
      {
        id: 'step-1',
        order: 1,
        title: 'Chào hỏi & giới thiệu bản thân',
        direction: 'doctor_asks',
        stage: 'Mở đầu',
        points: 1,
        source: 'DEMO_SCHEMA_ONLY',
      },
      {
        id: 'step-2',
        order: 2,
        title: 'Hỏi hoàn cảnh khởi phát triệu chứng',
        direction: 'doctor_asks',
        stage: 'Bệnh sử',
        points: 2,
        source: 'DEMO_SCHEMA_ONLY',
      },
      {
        id: 'step-3',
        order: 3,
        title: 'Giải đáp lo lắng khi BN hỏi lại',
        direction: 'patient_asks',
        stage: 'Tư vấn',
        points: 2,
        source: 'DEMO_SCHEMA_ONLY',
      },
      {
        id: 'step-4',
        order: 4,
        title: 'Hỏi tiền sử dị ứng thuốc',
        direction: 'doctor_asks',
        stage: 'Tiền sử',
        points: 2,
        source: 'DEMO_SCHEMA_ONLY',
      },
      {
        id: 'step-5',
        order: 5,
        title: 'Tóm tắt và kết thúc buổi khám',
        direction: 'doctor_asks',
        stage: 'Kết thúc',
        points: 1,
        source: 'DEMO_SCHEMA_ONLY',
      },
    ],
  } as unknown as OsceCase;
}

function makeDemoStation1Record(): OsceSessionRecord {
  return {
    id: 'session-demo-1',
    caseId: 'DEMO_SCHEMA_ONLY_S1',
    earnedScore: 4.5,
    maxScore: 8,
    sequenceAccuracy: 75,
    remainingSec: 125,
    latePolicy: 'deduct',
    hintsEnabled: false,
    finishedAt: '2026-12-29T10:30:00.000Z',
    turns: [
      {
        speaker: 'doctor',
        text: 'Chào bác, cháu là sinh viên y khoa. <script>alert("xss")</script>',
        remainingSec: 350,
      },
      {
        speaker: 'patient',
        text: 'Chào bác sĩ, liệu bệnh này có nguy hiểm không?',
        direction: 'patient_asks',
        remainingSec: 210,
      },
      {
        speaker: 'doctor',
        text: 'Cháu sẽ giải thích rõ sau khi hỏi thêm "tiền sử" & triệu chứng.',
        remainingSec: 195,
      },
    ],
  } as unknown as OsceSessionRecord;
}

function makeDemoSnapshotRows(): MockChecklistList {
  return [
    {
      itemId: 'step-1',
      order: 1,
      title: 'Chào hỏi & giới thiệu bản thân',
      direction: 'doctor_asks',
      stage: 'Mở đầu',
      outcome: 'on_time',
      earnedPoints: 1,
      maxPoints: 1,
      reason: 'Khớp đúng thứ tự',
      source: 'DEMO_SCHEMA_ONLY',
    },
    {
      itemId: 'step-2',
      order: 2,
      title: 'Hỏi hoàn cảnh khởi phát triệu chứng',
      direction: 'doctor_asks',
      stage: 'Bệnh sử',
      outcome: 'out_of_order',
      earnedPoints: 2,
      maxPoints: 2,
      reason: 'Hỏi sớm hơn thứ tự chuẩn',
      source: 'DEMO_SCHEMA_ONLY',
    },
    {
      itemId: 'step-3',
      order: 3,
      title: 'Giải đáp lo lắng khi BN hỏi lại',
      direction: 'patient_asks',
      stage: 'Tư vấn',
      outcome: 'late_recovered',
      earnedPoints: 1.5,
      maxPoints: 2,
      reason: 'Trả lời bù sau khi bị nhắc (trừ điểm)',
      source: 'DEMO_SCHEMA_ONLY',
    },
    {
      itemId: 'step-4',
      order: 4,
      title: 'Hỏi tiền sử dị ứng thuốc',
      direction: 'doctor_asks',
      stage: 'Tiền sử',
      outcome: 'skipped',
      earnedPoints: 0,
      maxPoints: 2,
      reason: 'Bỏ sót trong phiên',
      source: 'DEMO_SCHEMA_ONLY',
    },
    {
      itemId: 'step-5',
      order: 5,
      title: 'Tóm tắt và kết thúc buổi khám',
      direction: 'doctor_asks',
      stage: 'Kết thúc',
      outcome: 'pending',
      earnedPoints: 0,
      maxPoints: 1,
      reason: 'Chưa thực hiện trước khi hết giờ',
      source: 'DEMO_SCHEMA_ONLY',
    },
  ] as unknown as MockChecklistList;
}

describe('escapeHtml', () => {
  it('escapes script tags, quotes, ampersands, and angle brackets safely', () => {
    const raw = `<script>alert("xss" & 'payload')</script><img src=x onerror="hack()">`;
    const escaped = escapeHtml(raw);

    expect(escaped).toBe(
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;payload&#39;)&lt;/script&gt;&lt;img src=x onerror=&quot;hack()&quot;&gt;',
    );
    expect(escaped).not.toContain('<script>');
    expect(escaped).not.toContain('</script>');
  });

  it('preserves standard Vietnamese text without corruption', () => {
    const text = 'Bệnh nhân nam 45 tuổi, đau ngực trái 2 giờ';
    expect(escapeHtml(text)).toBe(text);
  });
});

describe('buildPrintableReportHtml', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('generates complete A4 printable HTML with checklist, transcript, out-of-script section, and XSS escaping', () => {
    const osceCase = makeDemoStation1Case();
    const record = makeDemoStation1Record();
    vi.mocked(computeChecklistFromRecord).mockReturnValue(makeDemoSnapshotRows());
    vi.mocked(extractOutOfScriptQuestions).mockReturnValue([
      'Bác có thể cho tôi xem <img src=x onerror="alert(1)"> không?',
    ]);

    const html = buildPrintableReportHtml(record, osceCase);

    expect(computeChecklistFromRecord).toHaveBeenCalledWith(record, osceCase);
    expect(extractOutOfScriptQuestions).toHaveBeenCalledWith(record);
    expect(formatClockSec).toHaveBeenCalledWith(125);

    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('@media print');
    expect(html).toContain('size: A4 portrait');
    expect(html).toContain('DEMO_SCHEMA_ONLY — Khai thác triệu chứng hô hấp');
    expect(html).toContain('Trạm 1');
    expect(html).toContain('4.5 / 8 (56%)');
    expect(html).toContain('75%');
    expect(html).toContain('02:05');

    // Required 6 table headers
    expect(html).toContain('>Bước<');
    expect(html).toContain('>Hướng<');
    expect(html).toContain('>Giai đoạn<');
    expect(html).toContain('>Trạng thái<');
    expect(html).toContain('>Điểm<');
    expect(html).toContain('>Lý do/Nguồn<');

    // Two-way directions
    expect(html).toContain('BS → BN');
    expect(html).toContain('BN → BS');

    // Handwritten feedback section
    expect(html).toContain('Nhận xét giảng viên / bạn cặp');

    // XSS prevention in transcript and out-of-script questions
    expect(html).not.toContain('<script>alert("xss")</script>');
    expect(html).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    expect(html).not.toContain('<img src=x onerror="alert(1)">');
    expect(html).toContain(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
    );
  });

  it('does not fabricate Station 3 criteria when checklist is empty (DEMO_SCHEMA_ONLY)', () => {
    const station3Case = {
      id: 'DEMO_SCHEMA_ONLY_S3',
      caseId: 'DEMO_SCHEMA_ONLY_S3',
      title: 'DEMO_SCHEMA_ONLY — Khung Trạm 3 chưa nạp bảng kiểm',
      station: 3,
      checklist: [],
    } as unknown as OsceCase;

    const station3Record = {
      id: 'session-s3-demo',
      caseId: 'DEMO_SCHEMA_ONLY_S3',
      remainingSec: 360,
      turns: [],
    } as unknown as OsceSessionRecord;

    vi.mocked(computeChecklistFromRecord).mockReturnValue(
      [] as unknown as MockChecklistList,
    );
    vi.mocked(extractOutOfScriptQuestions).mockReturnValue([]);

    const html = buildPrintableReportHtml(station3Record, station3Case);

    expect(html).toContain('Trạm 3');
    expect(html).toContain(
      'Trạm 3 chưa có bảng kiểm gốc được nạp trong ca này. Phiếu không tự tạo hoặc suy diễn tiêu chí chấm điểm.',
    );
    expect(html).toContain('Chưa ghi nhận lượt hội thoại nào trong phiên này.');
    expect(html).toContain('Không có câu hỏi ngoài kịch bản được ghi nhận.');
    expect(html).not.toContain('Hỏi tiền sử dị ứng thuốc');
  });
});

describe('buildShortCoachSummary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('outputs concise metrics and lists exact skipped checklist steps only', () => {
    const osceCase = makeDemoStation1Case();
    const record = makeDemoStation1Record();
    vi.mocked(computeChecklistFromRecord).mockReturnValue(makeDemoSnapshotRows());
    vi.mocked(extractOutOfScriptQuestions).mockReturnValue([
      'Câu hỏi ngoài kịch bản DEMO_SCHEMA_ONLY',
    ]);

    const summary = buildShortCoachSummary(record, osceCase);

    expect(summary).toContain(
      '[POM 1 OSCE] DEMO_SCHEMA_ONLY — Khai thác triệu chứng hô hấp (Trạm 1)',
    );
    expect(summary).toContain('Điểm: 4.5/8 (56%)');
    expect(summary).toContain('Còn lại: 02:05');
    expect(summary).toContain('Độ chính xác thứ tự: 75%');
    expect(summary).toContain(
      'Đúng lúc 1 | Bỏ sót 1 | Bổ sung muộn 1 | Sai thứ tự 1 | Chưa làm 1',
    );
    expect(summary).toContain('Bước bị bỏ sót (1):');
    expect(summary).toContain('  - Hỏi tiền sử dị ứng thuốc');
    expect(summary).not.toContain('  - Chào hỏi & giới thiệu bản thân');
    expect(summary).not.toContain('  - Tóm tắt và kết thúc buổi khám');
    expect(summary).toContain('Câu hỏi ngoài kịch bản: 1');
  });

  it('reports zero skipped steps accurately without fabricating missing items', () => {
    const osceCase = makeDemoStation1Case();
    const record = makeDemoStation1Record();
    vi.mocked(computeChecklistFromRecord).mockReturnValue([
      {
        itemId: 'step-1',
        order: 1,
        title: 'Chào hỏi & giới thiệu bản thân',
        direction: 'doctor_asks',
        stage: 'Mở đầu',
        outcome: 'on_time',
        earnedPoints: 1,
        maxPoints: 1,
      },
    ] as unknown as MockChecklistList);
    vi.mocked(extractOutOfScriptQuestions).mockReturnValue([]);

    const summary = buildShortCoachSummary(record, osceCase);

    expect(summary).toContain(
      'Đúng lúc 1 | Bỏ sót 0 | Bổ sung muộn 0 | Sai thứ tự 0 | Chưa làm 0',
    );
    expect(summary).toContain('Bước bị bỏ sót: Không có');
    expect(summary).not.toContain('Câu hỏi ngoài kịch bản');
  });

  it('handles Station 3 DEMO_SCHEMA_ONLY honestly when no rubric is loaded', () => {
    const station3Case = {
      id: 'DEMO_SCHEMA_ONLY_S3',
      caseId: 'DEMO_SCHEMA_ONLY_S3',
      title: 'DEMO_SCHEMA_ONLY — Trạm 3',
      station: 3,
      checklist: [],
    } as unknown as OsceCase;

    const station3Record = {
      id: 'session-s3-summary',
      caseId: 'DEMO_SCHEMA_ONLY_S3',
      remainingSec: 360,
      turns: [],
    } as unknown as OsceSessionRecord;

    vi.mocked(computeChecklistFromRecord).mockReturnValue(
      [] as unknown as MockChecklistList,
    );
    vi.mocked(extractOutOfScriptQuestions).mockReturnValue([]);

    const summary = buildShortCoachSummary(station3Record, station3Case);

    expect(summary).toContain('(Trạm 3)');
    expect(summary).toContain('Còn lại: 06:00');
    expect(summary).toContain('Chưa nạp bảng kiểm gốc Trạm 3.');
  });
});

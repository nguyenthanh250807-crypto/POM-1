import { describe, expect, it, vi } from 'vitest';
import type { FactDirection, OsceCase, OsceSessionRecord } from '../../types/osce';
import {
  COMMUNICATION_STYLE_DISCLAIMER,
  analyzeCommunicationStyle,
  buildSequenceComparison,
  computeWeakSpots,
  type TimelineOutcome,
} from '../sessionAnalytics';

interface DemoFact {
  id: string;
  order: number;
  stage: string;
  label: string;
  direction: FactDirection;
  maxPoints: number;
}

interface DemoTurn {
  id: string;
  role: 'doctor' | 'patient' | 'system';
  text: string;
  elapsedSec: number;
  evaluations?: Array<{
    factId: string;
    outcome: TimelineOutcome;
    isPatientQuestion?: boolean;
  }>;
}

interface DemoCaseFixture {
  id: string;
  title: string;
  station: number;
  facts: DemoFact[];
}

interface DemoSessionFixture {
  id: string;
  caseId: string;
  turns: DemoTurn[];
  checklistOutcomes: Record<string, { outcome: TimelineOutcome; awardedPoints: number }>;
}

// Mock computeChecklistFromRecord deterministically for DEMO_SCHEMA_ONLY fixtures
vi.mock('../caseEngine', () => ({
  computeChecklistFromRecord: (record: unknown, osceCase: unknown) => {
    const rec = record as DemoSessionFixture;
    const c = osceCase as DemoCaseFixture;
    return c.facts.map((fact) => {
      const state = rec.checklistOutcomes?.[fact.id] ?? {
        outcome: 'pending' as TimelineOutcome,
        awardedPoints: 0,
      };
      return {
        factId: fact.id,
        order: fact.order,
        stage: fact.stage,
        label: fact.label,
        direction: fact.direction,
        outcome: state.outcome,
        awardedPoints: state.awardedPoints,
        maxPoints: fact.maxPoints,
      };
    });
  },
  formatClockSec: (seconds: number) => {
    const safe = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  },
}));

function makeDemoCase(): DemoCaseFixture {
  return {
    id: 'DEMO_SCHEMA_ONLY_CASE_1',
    title: 'DEMO_SCHEMA_ONLY — Ca giả lập kiểm thử bảng kiểm',
    station: 1,
    facts: [
      {
        id: 'demo_fact_1',
        order: 1,
        stage: 'Mở đầu',
        label: 'DEMO_SCHEMA_ONLY: Chào hỏi và xác nhận danh tính',
        direction: 'doctor_asks',
        maxPoints: 1,
      },
      {
        id: 'demo_fact_2',
        order: 2,
        stage: 'Khai thác',
        label: 'DEMO_SCHEMA_ONLY: Khai thác lý do tiếp xúc',
        direction: 'doctor_asks',
        maxPoints: 2,
      },
      {
        id: 'demo_fact_3',
        order: 3,
        stage: 'Khai thác',
        label: 'DEMO_SCHEMA_ONLY: Khai thác diễn tiến mốc thời gian',
        direction: 'doctor_asks',
        maxPoints: 2,
      },
      {
        id: 'demo_fact_4',
        order: 4,
        stage: 'Tương tác 2 chiều',
        label: 'DEMO_SCHEMA_ONLY: Trả lời câu BN hỏi lại về quy trình',
        direction: 'patient_asks',
        maxPoints: 2,
      },
    ],
  };
}

describe('sessionAnalytics (DEMO_SCHEMA_ONLY)', () => {
  describe('buildSequenceComparison', () => {
    it('phát hiện đúng isJump = true và jumpFromOrder = 1 khi nhảy từ bước 1 sang bước 3', () => {
      const demoCase = makeDemoCase();
      const demoSession: DemoSessionFixture = {
        id: 'DEMO_SCHEMA_ONLY_SESSION_JUMP',
        caseId: demoCase.id,
        turns: [
          {
            id: 't1',
            role: 'doctor',
            text: 'Chào anh/chị, xin xác nhận họ tên giúp tôi ạ.',
            elapsedSec: 12,
            evaluations: [{ factId: 'demo_fact_1', outcome: 'on_time' }],
          },
          {
            id: 't2',
            role: 'doctor',
            text: 'Tình huống này bắt đầu từ khi nào và diễn tiến ra sao?',
            elapsedSec: 38,
            evaluations: [{ factId: 'demo_fact_3', outcome: 'out_of_order' }],
          },
          {
            id: 't3',
            role: 'doctor',
            text: 'Anh/chị có thể kể về lý do chính hôm nay không?',
            elapsedSec: 65,
            evaluations: [{ factId: 'demo_fact_2', outcome: 'late_recovered' }],
          },
          {
            id: 't4',
            role: 'doctor',
            text: 'Quy trình thực hiện gồm các bước sau đây để anh/chị yên tâm.',
            elapsedSec: 95,
            evaluations: [
              { factId: 'demo_fact_4', outcome: 'on_time', isPatientQuestion: true },
            ],
          },
        ],
        checklistOutcomes: {
          demo_fact_1: { outcome: 'on_time', awardedPoints: 1 },
          demo_fact_2: { outcome: 'late_recovered', awardedPoints: 1 },
          demo_fact_3: { outcome: 'out_of_order', awardedPoints: 1 },
          demo_fact_4: { outcome: 'on_time', awardedPoints: 2 },
        },
      };

      const result = buildSequenceComparison(
        demoSession as unknown as OsceSessionRecord,
        demoCase as unknown as OsceCase,
      );

      expect(result.expected.map((item) => item.order)).toEqual([1, 2, 3, 4]);
      expect(result.actual).toHaveLength(4);

      expect(result.actual[0]).toMatchObject({
        turnId: 't1',
        factId: 'demo_fact_1',
        order: 1,
        isJump: false,
        jumpFromOrder: null,
        isPatientQuestion: false,
      });

      expect(result.actual[1]).toMatchObject({
        turnId: 't2',
        factId: 'demo_fact_3',
        order: 3,
        outcome: 'out_of_order',
        isJump: true,
        jumpFromOrder: 1,
      });

      expect(result.actual[2]).toMatchObject({
        turnId: 't3',
        factId: 'demo_fact_2',
        order: 2,
        outcome: 'late_recovered',
        isJump: true,
        jumpFromOrder: 3,
      });

      expect(result.actual[3]).toMatchObject({
        turnId: 't4',
        factId: 'demo_fact_4',
        order: 4,
        direction: 'patient_asks',
        isPatientQuestion: true,
        isJump: true,
        jumpFromOrder: 2,
      });

      expect(result.summary.jumpCount).toBe(3);
      expect(result.summary.patientQuestionTotal).toBe(1);
      expect(result.summary.patientQuestionMissed).toBe(0);
    });

    it('không gắn cờ nhảy bước khi thực hiện tuần tự 1 -> 2 -> 3 -> 4', () => {
      const demoCase = makeDemoCase();
      const demoSession: DemoSessionFixture = {
        id: 'DEMO_SCHEMA_ONLY_SESSION_LINEAR',
        caseId: demoCase.id,
        turns: [
          {
            id: 't1',
            role: 'doctor',
            text: 'Chào anh/chị.',
            elapsedSec: 5,
            evaluations: [{ factId: 'demo_fact_1', outcome: 'on_time' }],
          },
          {
            id: 't2',
            role: 'doctor',
            text: 'Anh/chị kể về lý do đến gặp hôm nay nhé.',
            elapsedSec: 20,
            evaluations: [{ factId: 'demo_fact_2', outcome: 'on_time' }],
          },
          {
            id: 't3',
            role: 'doctor',
            text: 'Diễn tiến ra sao ạ?',
            elapsedSec: 40,
            evaluations: [{ factId: 'demo_fact_3', outcome: 'on_time' }],
          },
          {
            id: 't4',
            role: 'doctor',
            text: 'Tôi xin giải thích câu hỏi của anh/chị.',
            elapsedSec: 60,
            evaluations: [{ factId: 'demo_fact_4', outcome: 'on_time' }],
          },
        ],
        checklistOutcomes: {
          demo_fact_1: { outcome: 'on_time', awardedPoints: 1 },
          demo_fact_2: { outcome: 'on_time', awardedPoints: 2 },
          demo_fact_3: { outcome: 'on_time', awardedPoints: 2 },
          demo_fact_4: { outcome: 'on_time', awardedPoints: 2 },
        },
      };

      const result = buildSequenceComparison(
        demoSession as unknown as OsceSessionRecord,
        demoCase as unknown as OsceCase,
      );

      expect(result.actual.every((step) => !step.isJump)).toBe(true);
      expect(result.summary.jumpCount).toBe(0);
      expect(result.summary.onTimeCount).toBe(4);
    });
  });

  describe('computeWeakSpots', () => {
    it('đếm đúng skipped / late_recovered / out_of_order / pending qua nhiều phiên và sắp xếp giảm dần', () => {
      const demoCase = makeDemoCase();
      const sessions: DemoSessionFixture[] = [
        {
          id: 'DEMO_SCHEMA_ONLY_S1',
          caseId: demoCase.id,
          turns: [],
          checklistOutcomes: {
            demo_fact_1: { outcome: 'on_time', awardedPoints: 1 },
            demo_fact_2: { outcome: 'skipped', awardedPoints: 0 },
            demo_fact_3: { outcome: 'out_of_order', awardedPoints: 1 },
            demo_fact_4: { outcome: 'skipped', awardedPoints: 0 },
          },
        },
        {
          id: 'DEMO_SCHEMA_ONLY_S2',
          caseId: demoCase.id,
          turns: [],
          checklistOutcomes: {
            demo_fact_1: { outcome: 'on_time', awardedPoints: 1 },
            demo_fact_2: { outcome: 'late_recovered', awardedPoints: 1 },
            demo_fact_3: { outcome: 'on_time', awardedPoints: 2 },
            demo_fact_4: { outcome: 'pending', awardedPoints: 0 },
          },
        },
        {
          id: 'DEMO_SCHEMA_ONLY_S3',
          caseId: demoCase.id,
          turns: [],
          checklistOutcomes: {
            demo_fact_1: { outcome: 'on_time', awardedPoints: 1 },
            demo_fact_2: { outcome: 'skipped', awardedPoints: 0 },
            demo_fact_3: { outcome: 'on_time', awardedPoints: 2 },
            demo_fact_4: { outcome: 'skipped', awardedPoints: 0 },
          },
        },
      ];

      const casesById = {
        [demoCase.id]: demoCase as unknown as OsceCase,
      };

      const weakSpots = computeWeakSpots(
        sessions as unknown as OsceSessionRecord[],
        casesById,
        5,
      );

      expect(weakSpots.map((w) => w.factId)).toEqual([
        'demo_fact_4',
        'demo_fact_2',
        'demo_fact_3',
      ]);

      expect(weakSpots[0]).toMatchObject({
        factId: 'demo_fact_4',
        direction: 'patient_asks',
        appearances: 3,
        issueCount: 3,
        breakdown: {
          skipped: 2,
          pending: 1,
          late_recovered: 0,
          out_of_order: 0,
        },
        dominantOutcome: 'skipped',
      });

      expect(weakSpots[1]).toMatchObject({
        factId: 'demo_fact_2',
        appearances: 3,
        issueCount: 3,
        breakdown: {
          skipped: 2,
          late_recovered: 1,
          out_of_order: 0,
          pending: 0,
        },
      });

      expect(weakSpots[2]).toMatchObject({
        factId: 'demo_fact_3',
        appearances: 3,
        issueCount: 1,
        breakdown: {
          out_of_order: 1,
          skipped: 0,
          late_recovered: 0,
          pending: 0,
        },
        dominantOutcome: 'out_of_order',
      });

      const top2 = computeWeakSpots(sessions as unknown as OsceSessionRecord[], casesById, 2);
      expect(top2).toHaveLength(2);
    });
  });

  describe('analyzeCommunicationStyle', () => {
    it('đếm chính xác câu mở, câu đóng, lượt trần thuật và giữ nguyên chú thích minh bạch', () => {
      const demoSession: DemoSessionFixture = {
        id: 'DEMO_SCHEMA_ONLY_STYLE',
        caseId: 'DEMO_SCHEMA_ONLY_CASE_1',
        turns: [
          {
            id: 'd1',
            role: 'doctor',
            text: 'Chào anh/chị, anh/chị có thể kể về vấn đề hiện tại như thế nào?',
            elapsedSec: 10,
          },
          {
            id: 'p1',
            role: 'patient',
            text: 'Tôi muốn hỏi tại sao cần làm bước này phải không?',
            elapsedSec: 15,
          },
          {
            id: 'd2',
            role: 'doctor',
            text: 'Tình trạng này diễn tiến ra sao ạ?',
            elapsedSec: 25,
          },
          {
            id: 'd3',
            role: 'doctor',
            text: 'Anh/chị đã thực hiện bước kiểm tra trước đó chưa?',
            elapsedSec: 40,
          },
          {
            id: 'd4',
            role: 'doctor',
            text: 'Mục này xảy ra gần đây phải không ạ?',
            elapsedSec: 55,
          },
          {
            id: 'd5',
            role: 'doctor',
            text: 'Không sao đâu ạ, cảm ơn anh/chị đã hợp tác.',
            elapsedSec: 70,
          },
        ],
        checklistOutcomes: {},
      };

      const stats = analyzeCommunicationStyle(demoSession as unknown as OsceSessionRecord);

      expect(stats.totalDoctorTurns).toBe(5);
      expect(stats.openQuestionCount).toBe(2);
      expect(stats.closedQuestionCount).toBe(2);
      expect(stats.statementOrOtherCount).toBe(1);
      expect(stats.openQuestionRatio).toBeCloseTo(0.5, 5);
      expect(stats.closedQuestionRatio).toBeCloseTo(0.5, 5);
      expect(stats.avgWordCount).toBeGreaterThan(0);
      expect(stats.disclaimer).toBe(COMMUNICATION_STYLE_DISCLAIMER);
    });
  });
});

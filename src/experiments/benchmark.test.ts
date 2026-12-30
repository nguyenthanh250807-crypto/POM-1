import { describe, expect, it } from 'vitest';
import type { OsceCase, RubricConfig } from '../types/osce';
import { createInitialCaseState, processDoctorMessage } from '../utils/caseEngine';
import * as varA from './variantA';
import * as varB from './variantB';
import * as varC from './variantC';

const BENCH_CASE: OsceCase = {
  caseId: 'BENCH_DEMO_SCHEMA_ONLY',
  station: 1,
  title: 'DEMO_SCHEMA_ONLY — Benchmark A vs B vs C vs Prod',
  durationSec: 360,
  patientProfile: {
    displayName: 'DEMO_BN',
    openingLine: 'Xin chào bác sĩ.',
  },
  facts: [
    {
      id: 'f1',
      stage: 'Mục 1 · Chào hỏi & mã phiếu',
      order: 1,
      direction: 'doctor_asks',
      required: true,
      points: 2,
      latePenalty: 1,
      questionPatterns: ['chào hỏi xác nhận mã phiếu', 'xác nhận mã phiếu', 'mã phiếu'],
      patientReply: 'Mã phiếu của tôi là DEMO-01.',
    },
    {
      id: 'f2',
      stage: 'Mục 2 · Thời gian bắt đầu',
      order: 2,
      direction: 'doctor_asks',
      required: true,
      points: 2,
      latePenalty: 1,
      questionPatterns: ['thời gian bắt đầu', 'bắt đầu khi nào', 'bắt đầu lúc nào'],
      patientReply: 'Bắt đầu từ hôm qua.',
    },
    {
      id: 'p3',
      stage: 'Mục 3 · BN hỏi lại về quy trình',
      order: 3,
      direction: 'patient_asks',
      patientPrompt: 'Bác sĩ ơi, nộp phiếu lúc nào ạ?',
      triggerAfterFactIds: ['f1'],
      required: true,
      points: 2,
      latePenalty: 1,
      questionPatterns: ['nộp phiếu sau khi hết giờ', 'nộp sau khi xong'],
      patientReply: 'Vâng tôi rõ rồi.',
    },
    {
      id: 'f4',
      stage: 'Mục 4 · Mức độ ảnh hưởng',
      order: 4,
      direction: 'doctor_asks',
      required: true,
      points: 2,
      latePenalty: 1,
      dependsOn: ['f2'],
      questionPatterns: ['mức độ ảnh hưởng', 'ảnh hưởng nhiều không'],
      patientReply: 'Ảnh hưởng vừa phải.',
    },
  ],
};

const RUBRIC: RubricConfig = {
  latePolicy: 'deduct',
  defaultLatePenaltyRatio: 0.5,
  allowMultiIntentPerMessage: true,
  matchThreshold: 0.6,
  hintsEnabled: false,
};

interface EngineAdapter {
  name: string;
  runTurn: (msg: string) => {
    matchedIds: string[];
    outOfScript: boolean;
    triggeredPq: string | null;
    score: number;
  };
  runSequence: (msgs: string[]) => Array<{
    matchedIds: string[];
    outcomes: Record<string, { outcome: string; pts: number }>;
    triggeredPq: string | null;
    answeredPq: string | null;
    score: number;
  }>;
}

function makeProdAdapter(): EngineAdapter {
  return {
    name: 'Prod (Đợt 1+2)',
    runTurn: (msg) => {
      const s = createInitialCaseState(BENCH_CASE, RUBRIC);
      const r = processDoctorMessage(s, msg, 10);
      return {
        matchedIds: r.matches.map((m) => m.factId),
        outOfScript: r.outOfScript,
        triggeredPq: r.patientQuestionTurn?.patientQuestionFactId ?? null,
        score: r.nextState.rubricState.totalScore,
      };
    },
    runSequence: (msgs) => {
      let s = createInitialCaseState(BENCH_CASE, RUBRIC);
      return msgs.map((m, i) => {
        const r = processDoctorMessage(s, m, (i + 1) * 10);
        s = r.nextState;
        const outcomes: Record<string, { outcome: string; pts: number }> = {};
        for (const o of r.outcomes) outcomes[o.factId] = { outcome: o.outcome, pts: o.awardedPoints };
        return {
          matchedIds: r.matches.map((x) => x.factId),
          outcomes,
          triggeredPq: r.patientQuestionTurn?.patientQuestionFactId ?? null,
          answeredPq: r.answeredPatientQuestionId,
          score: s.rubricState.totalScore,
        };
      });
    },
  };
}

function makeVariantAdapter(
  name: string,
  mod: {
    createVariantState: typeof varA.createVariantState;
    evaluateDoctorTurn: typeof varA.evaluateDoctorTurn;
  },
): EngineAdapter {
  return {
    name,
    runTurn: (msg) => {
      const s = mod.createVariantState(BENCH_CASE, RUBRIC);
      const r = mod.evaluateDoctorTurn(s, msg);
      return {
        matchedIds: r.report.matched.map((m) => m.factId),
        outOfScript: r.report.outOfScript,
        triggeredPq: r.report.triggeredPatientQuestionId,
        score: r.report.totalScore,
      };
    },
    runSequence: (msgs) => {
      let s = mod.createVariantState(BENCH_CASE, RUBRIC);
      return msgs.map((m) => {
        const r = mod.evaluateDoctorTurn(s, m);
        s = r.nextState;
        const outcomes: Record<string, { outcome: string; pts: number }> = {};
        for (const o of r.report.outcomes) outcomes[o.factId] = { outcome: o.outcome, pts: o.awardedPoints };
        return {
          matchedIds: r.report.matched.map((x) => x.factId),
          outcomes,
          triggeredPq: r.report.triggeredPatientQuestionId,
          answeredPq: r.report.answeredPatientQuestionId,
          score: r.report.totalScore,
        };
      });
    },
  };
}

describe('Shared Benchmark: Prod vs Variant A vs Variant B vs Variant C', () => {
  const engines: EngineAdapter[] = [
    makeProdAdapter(),
    makeVariantAdapter(varA.VARIANT_NAME, varA),
    makeVariantAdapter(varB.VARIANT_NAME, varB),
    makeVariantAdapter(varC.VARIANT_NAME, varC),
  ];

  it('prints objective head-to-head comparison matrix', () => {
    const cases: Array<{ label: string; msg: string; expected: string[] }> = [
      { label: 'Exact phrase', msg: 'Chào hỏi xác nhận mã phiếu', expected: ['f1'] },
      { label: 'Unaccented', msg: 'xac nhan ma phieu', expected: ['f1'] },
      { label: '1-char typo', msg: 'thoi gian bat dsu', expected: ['f2'] },
      {
        label: 'Multi-intent',
        msg: 'Cho hỏi mã phiếu và thời gian bắt đầu',
        expected: ['f1', 'f2'],
      },
      {
        label: 'Abbrev VN',
        msg: 'xac nhan ma phieu va bđ khi nao',
        expected: ['f1', 'f2'],
      },
      { label: 'Out-of-script', msg: 'Hôm nay trời có mưa không?', expected: [] },
      { label: 'Noise short', msg: 'tôi cần hỏi thêm chút', expected: [] },
    ];

    const summary: Record<string, unknown> = {};
    for (const eng of engines) {
      const rows = cases.map((c) => {
        const res = eng.runTurn(c.msg);
        const got = [...res.matchedIds].sort().join(',');
        const exp = [...c.expected].sort().join(',');
        return `${c.label}: ${got === exp ? 'PASS' : `DIFF(got=[${got}])`}`;
      });
      const seq = eng.runSequence([
        'Xác nhận mã phiếu',
        'Nộp phiếu sau khi hết giờ nhé',
        'Mức độ ảnh hưởng',
        'Thời gian bắt đầu',
      ]);
      summary[eng.name] = {
        cases: rows,
        seq_t1_triggered_p3: seq[0]?.triggeredPq,
        seq_t2_answered_p3: seq[1]?.answeredPq,
        seq_t3_f4_outcome: seq[2]?.outcomes['f4']?.outcome ?? 'missing',
        seq_t4_f2_outcome: seq[3]?.outcomes['f2']?.outcome ?? 'missing',
        seq_t4_score: seq[3]?.score,
      };
    }

    console.log('\n=== BENCHMARK MATRIX ===\n' + JSON.stringify(summary, null, 2));
    expect(Object.keys(summary)).toHaveLength(4);
  });
});

import { describe, expect, it } from 'vitest';
import type { OsceCase, PatientFact } from '../../types/osce';
import { dryRunMatchBatch, lintOsceCase } from '../caseLinter';

function createDemoFact(overrides: Record<string, unknown> = {}): PatientFact {
  return {
    id: 'DEMO_SCHEMA_ONLY_fact_1',
    order: 1,
    direction: 'doctor_asks',
    questionPatterns: ['demo schema only kiem tra muc mot'],
    intentGroups: [],
    patientReply: 'DEMO_SCHEMA_ONLY phan hoi mau 1',
    points: 1,
    required: true,
    sourceRef: 'DEMO_SCHEMA_ONLY:section-1',
    ...overrides,
  } as unknown as PatientFact;
}

function createDemoCase(
  facts: PatientFact[],
  overrides: Record<string, unknown> = {},
): OsceCase {
  return {
    id: 'DEMO_SCHEMA_ONLY_case_1',
    title: 'DEMO_SCHEMA_ONLY Case',
    station: 1,
    facts,
    ...overrides,
  } as unknown as OsceCase;
}

describe('lintOsceCase (DEMO_SCHEMA_ONLY)', () => {
  it('passes cleanly with zero errors and warnings on a valid case and computes accurate stats', () => {
    const validCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_f1',
        order: 1,
        direction: 'doctor_asks',
        questionPatterns: ['demo schema only cau hoi mot'],
        patientReply: 'DEMO_SCHEMA_ONLY tra loi mot',
        points: 2,
        required: true,
        sourceRef: 'DEMO_SCHEMA_ONLY:item-1',
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_f2',
        order: 2,
        direction: 'patient_asks',
        patientPrompt: 'DEMO_SCHEMA_ONLY cau benh nhan hoi lai',
        triggerAfterFactIds: ['DEMO_SCHEMA_ONLY_f1'],
        questionPatterns: ['demo schema only cau tra loi hai'],
        patientReply: 'DEMO_SCHEMA_ONLY xac nhan hai',
        points: 3,
        required: false,
        sourceRef: 'DEMO_SCHEMA_ONLY:item-2',
      }),
    ]);

    const result = lintOsceCase(validCase);

    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
    expect(result.isValid).toBe(true);
    expect(result.stats).toMatchObject({
      totalFacts: 2,
      doctorAsksCount: 1,
      patientAsksCount: 1,
      requiredCount: 1,
      optionalCount: 1,
      totalPoints: 5,
      requiredPoints: 2,
      withSourceRefCount: 2,
      sourceRefCoverage: 1,
      errorCount: 0,
      warningCount: 0,
    });
  });

  it('reports EMPTY_FACTS as error on Station 1/2 and warning on Station 3', () => {
    const station1Empty = createDemoCase([], { station: 1 });
    const station3Empty = createDemoCase([], { station: 3 });

    const res1 = lintOsceCase(station1Empty);
    expect(res1.errors.some((e) => e.code === 'EMPTY_FACTS')).toBe(true);
    expect(res1.isValid).toBe(false);

    const res3 = lintOsceCase(station3Empty);
    expect(res3.errors).toHaveLength(0);
    expect(res3.warnings.some((w) => w.code === 'EMPTY_FACTS_STATION_3')).toBe(
      true,
    );
  });

  it('detects duplicate fact.id', () => {
    const demoCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_dup',
        order: 1,
        questionPatterns: ['demo schema only mau a'],
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_dup',
        order: 2,
        questionPatterns: ['demo schema only mau b'],
      }),
    ]);

    const result = lintOsceCase(demoCase);
    const dupError = result.errors.find((e) => e.code === 'DUPLICATE_FACT_ID');

    expect(dupError).toBeDefined();
    expect(dupError?.factId).toBe('DEMO_SCHEMA_ONLY_dup');
  });

  it('detects dependsOn and triggerAfterFactIds pointing to non-existent ids', () => {
    const demoCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_f1',
        order: 1,
        dependsOn: ['DEMO_SCHEMA_ONLY_missing_dep'],
        questionPatterns: ['demo schema only mau mot'],
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_f2',
        order: 2,
        direction: 'patient_asks',
        patientPrompt: 'DEMO_SCHEMA_ONLY hoi lai',
        triggerAfterFactIds: ['DEMO_SCHEMA_ONLY_missing_trigger'],
        questionPatterns: ['demo schema only mau hai'],
      }),
    ]);

    const result = lintOsceCase(demoCase);

    expect(
      result.errors.some(
        (e) =>
          e.code === 'INVALID_DEPENDS_ON' &&
          e.factId === 'DEMO_SCHEMA_ONLY_f1',
      ),
    ).toBe(true);
    expect(
      result.errors.some(
        (e) =>
          e.code === 'INVALID_TRIGGER_AFTER_FACT_ID' &&
          e.factId === 'DEMO_SCHEMA_ONLY_f2',
      ),
    ).toBe(true);
  });

  it('detects dependency cycles such as A -> B -> A and self-cycles', () => {
    const demoCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_A',
        order: 1,
        dependsOn: ['DEMO_SCHEMA_ONLY_B'],
        questionPatterns: ['demo schema only mau a'],
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_B',
        order: 2,
        dependsOn: ['DEMO_SCHEMA_ONLY_A'],
        questionPatterns: ['demo schema only mau b'],
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_SELF',
        order: 3,
        dependsOn: ['DEMO_SCHEMA_ONLY_SELF'],
        questionPatterns: ['demo schema only mau c'],
      }),
    ]);

    const result = lintOsceCase(demoCase);
    const cycleErrors = result.errors.filter(
      (e) => e.code === 'DEPENDENCY_CYCLE',
    );

    expect(cycleErrors.length).toBe(2);
    expect(
      cycleErrors.some(
        (e) =>
          e.message.includes('DEMO_SCHEMA_ONLY_A') &&
          e.message.includes('DEMO_SCHEMA_ONLY_B'),
      ),
    ).toBe(true);
    expect(
      cycleErrors.some((e) => e.message.includes('DEMO_SCHEMA_ONLY_SELF')),
    ).toBe(true);
  });

  it('detects missing patientReply, missing questionPatterns & intentGroups, and patient_asks missing patientPrompt', () => {
    const demoCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_broken_1',
        order: 1,
        direction: 'patient_asks',
        patientPrompt: '   ',
        patientReply: '',
        questionPatterns: [],
        intentGroups: [],
        triggerAtOrder: 1,
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_intent_only',
        order: 2,
        questionPatterns: [],
        intentGroups: [['demo', 'schema']],
        patientReply: 'DEMO_SCHEMA_ONLY reply ok',
      }),
    ]);

    const result = lintOsceCase(demoCase);

    expect(
      result.errors.some(
        (e) =>
          e.code === 'MISSING_PATIENT_REPLY' &&
          e.factId === 'DEMO_SCHEMA_ONLY_broken_1',
      ),
    ).toBe(true);
    expect(
      result.errors.some(
        (e) =>
          e.code === 'MISSING_MATCH_PATTERNS' &&
          e.factId === 'DEMO_SCHEMA_ONLY_broken_1',
      ),
    ).toBe(true);
    expect(
      result.errors.some(
        (e) =>
          e.code === 'MISSING_PATIENT_PROMPT' &&
          e.factId === 'DEMO_SCHEMA_ONLY_broken_1',
      ),
    ).toBe(true);
    expect(
      result.errors.some(
        (e) =>
          e.code === 'MISSING_MATCH_PATTERNS' &&
          e.factId === 'DEMO_SCHEMA_ONLY_intent_only',
      ),
    ).toBe(false);
  });

  it('detects warnings: duplicate order, short patterns, cross-fact duplicate normalized patterns, default trigger, non-positive required points, and missing sourceRef', () => {
    const demoCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_w1',
        order: 1,
        questionPatterns: ['x', 'DEMO SCHEMA ONLY Mau Trung Nhau'],
        points: 0,
        required: true,
        sourceRef: '',
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_w2',
        order: 1,
        direction: 'patient_asks',
        patientPrompt: 'DEMO_SCHEMA_ONLY hoi lai khong moc trigger',
        questionPatterns: ['  demo   schema   only   mau trung nhau  '],
        points: 1,
        required: false,
        sourceRef: 'DEMO_SCHEMA_ONLY:ref-2',
      }),
    ]);

    const result = lintOsceCase(demoCase);
    const warningCodes = result.warnings.map((w) => w.code);

    expect(warningCodes).toContain('DUPLICATE_ORDER');
    expect(warningCodes).toContain('SHORT_QUESTION_PATTERN');
    expect(warningCodes).toContain('DUPLICATE_QUESTION_PATTERN');
    expect(warningCodes).toContain('PATIENT_ASKS_DEFAULT_TRIGGER');
    expect(warningCodes).toContain('NON_POSITIVE_REQUIRED_POINTS');
    expect(warningCodes).toContain('MISSING_SOURCE_REF');
    expect(result.stats.sourceRefCoverage).toBeCloseTo(0.5);
  });
});

describe('dryRunMatchBatch (DEMO_SCHEMA_ONLY)', () => {
  it('matches in-script queries and flags out-of-script queries correctly', () => {
    const demoCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_m1',
        order: 1,
        questionPatterns: ['demo schema only kiem tra muc mot'],
      }),
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_m2',
        order: 2,
        questionPatterns: ['demo schema only kiem tra muc hai'],
      }),
    ]);

    const multilineInput = [
      'demo schema only kiem tra muc mot',
      '   ',
      'noi dung hoan toan ngoai kich ban xyz 98765',
      'demo schema only kiem tra muc hai',
    ].join('\n');

    const results = dryRunMatchBatch(demoCase, multilineInput);

    expect(results).toHaveLength(3);

    expect(results[0].query).toBe('demo schema only kiem tra muc mot');
    expect(results[0].outOfScript).toBe(false);
    expect(results[0].matchedIds).toContain('DEMO_SCHEMA_ONLY_m1');
    expect(results[0].scores.length).toBe(results[0].matchedIds.length);
    expect(results[0].methods.length).toBe(results[0].matchedIds.length);
    expect(results[0].scores[0]).toBeGreaterThan(0);

    expect(results[1].query).toBe('noi dung hoan toan ngoai kich ban xyz 98765');
    expect(results[1].outOfScript).toBe(true);
    expect(results[1].matchedIds).toEqual([]);
    expect(results[1].scores).toEqual([]);
    expect(results[1].methods).toEqual([]);

    expect(results[2].query).toBe('demo schema only kiem tra muc hai');
    expect(results[2].outOfScript).toBe(false);
    expect(results[2].matchedIds).toContain('DEMO_SCHEMA_ONLY_m2');
  });

  it('accepts an array of queries and optional matchOptions', () => {
    const demoCase = createDemoCase([
      createDemoFact({
        id: 'DEMO_SCHEMA_ONLY_m1',
        order: 1,
        questionPatterns: ['demo schema only kiem tra nguong'],
      }),
    ]);

    const results = dryRunMatchBatch(
      demoCase,
      ['demo schema only kiem tra nguong', 'cau khac khong lien quan'],
      { threshold: 0.6, matchThreshold: 0.6 },
    );

    expect(results).toHaveLength(2);
    expect(results[0].outOfScript).toBe(false);
    expect(results[0].matchedIds).toContain('DEMO_SCHEMA_ONLY_m1');
    expect(results[1].outOfScript).toBe(true);
  });
});

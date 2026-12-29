import { describe, expect, it } from 'vitest';
import {
  createEmptyOsceStore,
  isValidOsceCase,
  sanitizeRubricConfig,
} from '../osceStorage';

describe('osceStorage helpers', () => {
  it('defaults latePolicy to deduct and hintsEnabled to false', () => {
    const store = createEmptyOsceStore();
    expect(store.rubricConfig.latePolicy).toBe('deduct');
    expect(store.rubricConfig.hintsEnabled).toBe(false);
    expect(store.rubricConfig.allowMultiIntentPerMessage).toBe(true);
  });

  it('sanitizes invalid rubric config values safely', () => {
    const clean = sanitizeRubricConfig({
      latePolicy: 'invalid',
      defaultLatePenaltyRatio: 9,
      matchThreshold: -1,
      hintsEnabled: true,
    });
    expect(clean.latePolicy).toBe('deduct');
    expect(clean.defaultLatePenaltyRatio).toBe(0.5);
    expect(clean.matchThreshold).toBe(0.55);
    expect(clean.hintsEnabled).toBe(true);
  });

  it('validates OsceCase schema strictly', () => {
    expect(isValidOsceCase(null)).toBe(false);
    expect(isValidOsceCase({ caseId: 'x', station: 4 })).toBe(false);
    expect(
      isValidOsceCase({
        caseId: 'demo_schema_only',
        station: 1,
        title: 'Demo kỹ thuật',
        durationSec: 360,
        patientProfile: { displayName: 'BN mẫu', openingLine: 'Chào bác sĩ.' },
        facts: [
          {
            id: 'f1',
            stage: 'Bước 1',
            order: 1,
            required: true,
            questionPatterns: ['chao'],
            patientReply: 'Chào bác sĩ.',
          },
        ],
      }),
    ).toBe(true);
  });
});

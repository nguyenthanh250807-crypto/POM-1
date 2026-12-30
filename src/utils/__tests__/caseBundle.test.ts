import { describe, expect, it, vi } from 'vitest';
import type { OsceCase, StationNumber } from '../../types/osce';
import {
  buildBundleFilename,
  createCaseBundle,
  formatMergeSummary,
  mergeCaseBundles,
  parseCaseBundleJson,
} from '../caseBundle';

vi.mock('../osceStorage', () => ({
  isValidOsceCase: (raw: unknown): boolean => {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      return false;
    }
    const record = raw as Record<string, unknown>;
    return (
      typeof record.caseId === 'string' &&
      record.caseId.trim().length > 0 &&
      (record.station === 1 || record.station === 2 || record.station === 3) &&
      typeof record.title === 'string' &&
      record.title.trim().length > 0 &&
      Array.isArray(record.checklist)
    );
  },
  downloadJson: vi.fn(),
}));

interface DemoSchemaCaseFixture {
  caseId: string;
  station: StationNumber;
  title: string;
  tag: 'DEMO_SCHEMA_ONLY';
  checklist: Array<{ id: string; label: string }>;
}

function makeDemoSchemaCase(
  caseId: string,
  station: StationNumber = 1,
  title = `DEMO_SCHEMA_ONLY — ${caseId}`,
): OsceCase {
  const fixture: DemoSchemaCaseFixture = {
    caseId,
    station,
    title,
    tag: 'DEMO_SCHEMA_ONLY',
    checklist: [{ id: 'step_1', label: 'DEMO_SCHEMA_ONLY_STEP' }],
  };
  return fixture as unknown as OsceCase;
}

describe('caseBundle', () => {
  describe('createCaseBundle', () => {
    it('creates a version 1 bundle with trimmed metadata and cloned cases', () => {
      const demoCases = [
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_S1_01', 1),
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_S2_01', 2),
      ];

      const bundle = createCaseBundle(
        demoCases,
        '  Bộ đề DEMO_SCHEMA_ONLY nhóm 1  ',
        '  Chỉ dùng kiểm thử schema  ',
      );

      expect(bundle.bundleVersion).toBe(1);
      expect(bundle.bundleName).toBe('Bộ đề DEMO_SCHEMA_ONLY nhóm 1');
      expect(bundle.note).toBe('Chỉ dùng kiểm thử schema');
      expect(Number.isNaN(Date.parse(bundle.exportedAt))).toBe(false);
      expect(bundle.cases).toHaveLength(2);
      expect(bundle.cases[0]).not.toBe(demoCases[0]);
      expect(bundle.cases[0]?.caseId).toBe('DEMO_SCHEMA_ONLY_S1_01');
    });

    it('omits note when blank and uses fallback name when bundleName is empty', () => {
      const bundle = createCaseBundle(
        [makeDemoSchemaCase('DEMO_SCHEMA_ONLY_S3_01', 3)],
        '   ',
        '   ',
      );

      expect(bundle.bundleVersion).toBe(1);
      expect(bundle.bundleName.length).toBeGreaterThan(0);
      expect('note' in bundle).toBe(false);
    });
  });

  describe('parseCaseBundleJson', () => {
    it('rejects empty input and invalid JSON syntax', () => {
      const emptyResult = parseCaseBundleJson('   ');
      expect(emptyResult.ok).toBe(false);
      expect(emptyResult.validCases).toEqual([]);

      const malformedResult = parseCaseBundleJson('{ invalid json');
      expect(malformedResult.ok).toBe(false);
      expect(malformedResult.error).toContain('JSON');
    });

    it('rejects non-object root, unsupported bundleVersion, and non-array cases', () => {
      expect(parseCaseBundleJson('[]').ok).toBe(false);
      expect(
        parseCaseBundleJson(
          JSON.stringify({
            bundleVersion: 2,
            bundleName: 'DEMO_SCHEMA_ONLY',
            exportedAt: '2026-12-29T00:00:00.000Z',
            cases: [],
          }),
        ).ok,
      ).toBe(false);

      expect(
        parseCaseBundleJson(
          JSON.stringify({
            bundleVersion: '1',
            bundleName: 'DEMO_SCHEMA_ONLY',
            exportedAt: '2026-12-29T00:00:00.000Z',
            cases: [],
          }),
        ).ok,
      ).toBe(false);

      expect(
        parseCaseBundleJson(
          JSON.stringify({
            bundleVersion: 1,
            bundleName: 'DEMO_SCHEMA_ONLY',
            exportedAt: '2026-12-29T00:00:00.000Z',
            cases: 'not-an-array',
          }),
        ).ok,
      ).toBe(false);
    });

    it('separates valid DEMO_SCHEMA_ONLY cases from invalid entries without crashing', () => {
      const validCase1 = makeDemoSchemaCase('DEMO_SCHEMA_ONLY_VALID_1', 1);
      const validCase2 = makeDemoSchemaCase('DEMO_SCHEMA_ONLY_VALID_2', 2);

      const rawBundle = JSON.stringify({
        bundleVersion: 1,
        bundleName: 'DEMO_SCHEMA_ONLY Mixed Bundle',
        exportedAt: '2026-12-29T10:00:00.000Z',
        note: 'Kiểm thử tách ca lỗi',
        cases: [
          validCase1,
          null,
          { station: 1, title: 'Missing caseId', checklist: [] },
          {
            caseId: 'DEMO_SCHEMA_ONLY_BAD_STATION',
            station: 99,
            title: 'Invalid station',
            checklist: [],
          },
          validCase2,
        ],
      });

      const result = parseCaseBundleJson(rawBundle);

      expect(result.ok).toBe(true);
      expect(result.bundleMeta?.bundleName).toBe(
        'DEMO_SCHEMA_ONLY Mixed Bundle',
      );
      expect(result.bundleMeta?.note).toBe('Kiểm thử tách ca lỗi');
      expect(result.validCases).toHaveLength(2);
      expect(result.validCases.map((item) => item.caseId)).toEqual([
        'DEMO_SCHEMA_ONLY_VALID_1',
        'DEMO_SCHEMA_ONLY_VALID_2',
      ]);

      expect(result.invalidEntries).toHaveLength(3);
      expect(result.invalidEntries[0]?.index).toBe(1);
      expect(result.invalidEntries[1]?.index).toBe(2);
      expect(result.invalidEntries[1]?.reason).toContain('caseId');
      expect(result.invalidEntries[2]?.index).toBe(3);
      expect(result.invalidEntries[2]?.caseId).toBe(
        'DEMO_SCHEMA_ONLY_BAD_STATION',
      );
    });
  });

  describe('mergeCaseBundles', () => {
    it('handles "skip" strategy by preserving existing cases and skipping duplicates', () => {
      const existing = [
        makeDemoSchemaCase(
          'DEMO_SCHEMA_ONLY_A',
          1,
          'DEMO_SCHEMA_ONLY — Existing A',
        ),
      ];
      const incoming = [
        makeDemoSchemaCase(
          'DEMO_SCHEMA_ONLY_A',
          1,
          'DEMO_SCHEMA_ONLY — Incoming A',
        ),
        makeDemoSchemaCase(
          'DEMO_SCHEMA_ONLY_B',
          2,
          'DEMO_SCHEMA_ONLY — Incoming B',
        ),
      ];

      const result = mergeCaseBundles(existing, incoming, 'skip');

      expect(result.addedCount).toBe(1);
      expect(result.updatedCount).toBe(0);
      expect(result.skippedCount).toBe(1);
      expect(result.renamedMap).toEqual({});
      expect(result.merged).toHaveLength(2);
      expect(
        (result.merged[0] as unknown as DemoSchemaCaseFixture).title,
      ).toBe('DEMO_SCHEMA_ONLY — Existing A');
      expect(result.merged[1]?.caseId).toBe('DEMO_SCHEMA_ONLY_B');
    });

    it('handles "overwrite" strategy by replacing duplicate cases in place', () => {
      const existing = [
        makeDemoSchemaCase(
          'DEMO_SCHEMA_ONLY_A',
          1,
          'DEMO_SCHEMA_ONLY — Old A',
        ),
        makeDemoSchemaCase(
          'DEMO_SCHEMA_ONLY_C',
          3,
          'DEMO_SCHEMA_ONLY — Existing C',
        ),
      ];
      const incoming = [
        makeDemoSchemaCase(
          'DEMO_SCHEMA_ONLY_A',
          1,
          'DEMO_SCHEMA_ONLY — Updated A',
        ),
        makeDemoSchemaCase(
          'DEMO_SCHEMA_ONLY_D',
          2,
          'DEMO_SCHEMA_ONLY — New D',
        ),
      ];

      const result = mergeCaseBundles(existing, incoming, 'overwrite');

      expect(result.addedCount).toBe(1);
      expect(result.updatedCount).toBe(1);
      expect(result.skippedCount).toBe(0);
      expect(result.renamedMap).toEqual({});
      expect(result.merged).toHaveLength(3);
      expect(
        (result.merged[0] as unknown as DemoSchemaCaseFixture).title,
      ).toBe('DEMO_SCHEMA_ONLY — Updated A');
      expect(result.merged[1]?.caseId).toBe('DEMO_SCHEMA_ONLY_C');
      expect(result.merged[2]?.caseId).toBe('DEMO_SCHEMA_ONLY_D');
    });

    it('handles "rename" strategy with incremental _v2, _v3 suffixes without mutating inputs', () => {
      const existing = [
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_DUP', 1),
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_DUP_v2', 1),
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_BASE', 2),
      ];
      const incoming = [
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_DUP', 1),
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_BASE', 2),
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_NEW', 3),
      ];

      const result = mergeCaseBundles(existing, incoming, 'rename');

      expect(result.addedCount).toBe(3);
      expect(result.updatedCount).toBe(0);
      expect(result.skippedCount).toBe(0);
      expect(result.renamedMap).toEqual({
        DEMO_SCHEMA_ONLY_DUP: 'DEMO_SCHEMA_ONLY_DUP_v3',
        DEMO_SCHEMA_ONLY_BASE: 'DEMO_SCHEMA_ONLY_BASE_v2',
      });
      expect(result.merged.map((item) => item.caseId)).toEqual([
        'DEMO_SCHEMA_ONLY_DUP',
        'DEMO_SCHEMA_ONLY_DUP_v2',
        'DEMO_SCHEMA_ONLY_BASE',
        'DEMO_SCHEMA_ONLY_DUP_v3',
        'DEMO_SCHEMA_ONLY_BASE_v2',
        'DEMO_SCHEMA_ONLY_NEW',
      ]);

      expect(existing).toHaveLength(3);
      expect(incoming[0]?.caseId).toBe('DEMO_SCHEMA_ONLY_DUP');
    });

    it('handles duplicate caseIds appearing inside the same incoming bundle', () => {
      const incoming = [
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_SELF', 1),
        makeDemoSchemaCase('DEMO_SCHEMA_ONLY_SELF', 1),
      ];

      const renameResult = mergeCaseBundles([], incoming, 'rename');
      expect(renameResult.merged.map((item) => item.caseId)).toEqual([
        'DEMO_SCHEMA_ONLY_SELF',
        'DEMO_SCHEMA_ONLY_SELF_v2',
      ]);
      expect(renameResult.renamedMap).toEqual({
        DEMO_SCHEMA_ONLY_SELF: 'DEMO_SCHEMA_ONLY_SELF_v2',
      });

      const skipResult = mergeCaseBundles([], incoming, 'skip');
      expect(skipResult.merged).toHaveLength(1);
      expect(skipResult.skippedCount).toBe(1);
    });
  });

  describe('helpers', () => {
    it('builds safe json filename from Vietnamese bundle names', () => {
      const filename = buildBundleFilename('Bộ đề Trạm 1 - Nhóm Học!');
      expect(filename).toMatch(
        /^pom1-osce-bo-de-tram-1-nhom-hoc-\d{4}-\d{2}-\d{2}\.json$/,
      );
    });

    it('formats concise Vietnamese merge summary', () => {
      const summary = formatMergeSummary(
        'DEMO_SCHEMA_ONLY',
        {
          merged: [],
          addedCount: 2,
          updatedCount: 1,
          skippedCount: 1,
          renamedMap: { A: 'A_v2' },
        },
        1,
      );

      expect(summary).toContain('DEMO_SCHEMA_ONLY');
      expect(summary).toContain('thêm 2 ca');
      expect(summary).toContain('ghi đè 1 ca');
      expect(summary).toContain('bỏ qua 1 ca trùng');
      expect(summary).toContain('đổi mã 1 ca');
      expect(summary).toContain('loại 1 ca lỗi schema');
    });
  });
});

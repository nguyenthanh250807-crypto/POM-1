import { describe, expect, it } from 'vitest';
import { getAcceptedNormalizedPhrases, normalizeAnswer, splitParentheticalVariants } from '../matching';

describe('matching helpers', () => {
  it('normalizes Vietnamese diacritics, đ, and punctuation', () => {
    expect(normalizeAnswer('  Đau bụng — vùng thượng vị? ')).toBe('dau bung vung thuong vi');
    expect(normalizeAnswer('Bệnh nhân (Nam/45t)')).toBe('benh nhan nam 45t');
  });

  it('splits parenthetical variants cleanly', () => {
    expect(splitParentheticalVariants('Tiền sử gia đình (TSGĐ)')).toEqual([
      'Tiền sử gia đình (TSGĐ)',
      'Tiền sử gia đình',
      'TSGĐ',
    ]);
  });

  it('deduplicates accepted normalized phrases', () => {
    const out = getAcceptedNormalizedPhrases(['Họ tên', 'ho ten', 'Tên bệnh nhân (Họ tên)']);
    expect(out).toEqual(['ho ten', 'ten benh nhan ho ten', 'ten benh nhan']);
  });
});

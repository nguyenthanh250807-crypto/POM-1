/**
 * Tái sử dụng từ organ-atlas/src/utils/matching.ts (bỏ phụ thuộc OrganItem).
 */
export function normalizeAnswer(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[()[\],.;:/\\\-–—_?!]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitParentheticalVariants(label: string): string[] {
  const variants: string[] = [label];
  const insideMatches = label.match(/\(([^)]+)\)/g);
  if (insideMatches) {
    const outside = label.replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (outside) variants.push(outside);
    for (const m of insideMatches) {
      const inner = m.slice(1, -1).trim();
      if (inner) variants.push(inner);
    }
  }
  return variants;
}

export function getAcceptedNormalizedPhrases(candidates: string[]): string[] {
  const normalized = new Set<string>();
  for (const raw of candidates) {
    for (const variant of splitParentheticalVariants(raw)) {
      const n = normalizeAnswer(variant);
      if (n) normalized.add(n);
    }
  }
  return Array.from(normalized);
}

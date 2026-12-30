import type { OsceCase } from '../types/osce';
import { isValidOsceCase } from './osceStorage';

export interface OsceCaseBundle {
  bundleVersion: 1;
  bundleName: string;
  exportedAt: string;
  note?: string;
  cases: OsceCase[];
}

export type MergeBundleStrategy = 'skip' | 'overwrite' | 'rename';

export interface InvalidBundleCaseEntry {
  index: number;
  caseId?: string;
  reason: string;
}

export interface OsceCaseBundleMeta {
  bundleVersion: 1;
  bundleName: string;
  exportedAt: string;
  note?: string;
}

export interface ParseCaseBundleResult {
  ok: boolean;
  error?: string;
  bundleMeta?: OsceCaseBundleMeta;
  validCases: OsceCase[];
  invalidEntries: InvalidBundleCaseEntry[];
}

export interface MergeCaseBundlesResult {
  merged: OsceCase[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  renamedMap: Record<string, string>;
}

const DEFAULT_BUNDLE_NAME = 'Bộ đề OSCE POM 1';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function diagnoseInvalidCase(entry: unknown): { caseId?: string; reason: string } {
  if (!isPlainRecord(entry)) {
    return {
      reason: 'Phần tử không phải đối tượng JSON hợp lệ.',
    };
  }

  const rawCaseId = entry.caseId;
  const caseId =
    typeof rawCaseId === 'string' && rawCaseId.trim().length > 0
      ? rawCaseId.trim()
      : undefined;

  if (!caseId) {
    return {
      reason: 'Thiếu trường "caseId" hoặc "caseId" không phải chuỗi hợp lệ.',
    };
  }

  return {
    caseId,
    reason:
      'Ca bệnh không đạt kiểm tra schema OsceCase (thiếu trường bắt buộc hoặc sai kiểu dữ liệu).',
  };
}

function allocateRenamedCaseId(originalId: string, usedIds: Set<string>): string {
  const normalized = originalId.trim() || 'case';
  const baseId = normalized.replace(/_v\d+$/, '') || normalized;

  let suffix = 2;
  let candidate = `${baseId}_v${suffix}`;
  while (usedIds.has(candidate)) {
    suffix += 1;
    candidate = `${baseId}_v${suffix}`;
  }
  return candidate;
}

export function createCaseBundle(
  cases: OsceCase[],
  bundleName: string,
  note?: string,
): OsceCaseBundle {
  const cleanedName = bundleName.trim() || DEFAULT_BUNDLE_NAME;
  const cleanedNote = note?.trim();

  const bundle: OsceCaseBundle = {
    bundleVersion: 1,
    bundleName: cleanedName,
    exportedAt: new Date().toISOString(),
    cases: cases.map((item) => ({ ...item })),
  };

  if (cleanedNote) {
    bundle.note = cleanedNote;
  }

  return bundle;
}

export function parseCaseBundleJson(rawJson: string): ParseCaseBundleResult {
  if (typeof rawJson !== 'string' || rawJson.trim().length === 0) {
    return {
      ok: false,
      error: 'Nội dung file JSON trống.',
      validCases: [],
      invalidEntries: [],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: 'Không thể đọc file JSON (sai cú pháp JSON).',
      validCases: [],
      invalidEntries: [],
    };
  }

  if (!isPlainRecord(parsed)) {
    return {
      ok: false,
      error: 'Cấu trúc gốc của bộ đề phải là một đối tượng JSON.',
      validCases: [],
      invalidEntries: [],
    };
  }

  if (parsed.bundleVersion !== 1) {
    return {
      ok: false,
      error:
        'Phiên bản bộ đề không hợp lệ (chỉ hỗ trợ bundleVersion = 1).',
      validCases: [],
      invalidEntries: [],
    };
  }

  if (!Array.isArray(parsed.cases)) {
    return {
      ok: false,
      error: 'Trường "cases" bị thiếu hoặc không phải là mảng danh sách ca.',
      validCases: [],
      invalidEntries: [],
    };
  }

  const bundleName =
    typeof parsed.bundleName === 'string' && parsed.bundleName.trim().length > 0
      ? parsed.bundleName.trim()
      : DEFAULT_BUNDLE_NAME;

  const exportedAt =
    typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim().length > 0
      ? parsed.exportedAt.trim()
      : '';

  const note =
    typeof parsed.note === 'string' && parsed.note.trim().length > 0
      ? parsed.note.trim()
      : undefined;

  const validCases: OsceCase[] = [];
  const invalidEntries: InvalidBundleCaseEntry[] = [];

  parsed.cases.forEach((entry, index) => {
    if (isValidOsceCase(entry)) {
      validCases.push(entry);
      return;
    }

    const diagnosis = diagnoseInvalidCase(entry);
    invalidEntries.push({
      index,
      ...(diagnosis.caseId ? { caseId: diagnosis.caseId } : {}),
      reason: diagnosis.reason,
    });
  });

  const bundleMeta: OsceCaseBundleMeta = {
    bundleVersion: 1,
    bundleName,
    exportedAt,
    ...(note ? { note } : {}),
  };

  return {
    ok: true,
    bundleMeta,
    validCases,
    invalidEntries,
  };
}

export function mergeCaseBundles(
  existingCases: OsceCase[],
  incomingCases: OsceCase[],
  strategy: MergeBundleStrategy,
): MergeCaseBundlesResult {
  const merged: OsceCase[] = existingCases.map((item) => ({ ...item }));
  const indexById = new Map<string, number>();
  const usedIds = new Set<string>();

  merged.forEach((item, index) => {
    indexById.set(item.caseId, index);
    usedIds.add(item.caseId);
  });

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const renamedMap: Record<string, string> = {};

  for (const incoming of incomingCases) {
    const originalId = incoming.caseId;
    const existingIndex = indexById.get(originalId);

    if (existingIndex === undefined) {
      const cloned: OsceCase = { ...incoming };
      indexById.set(cloned.caseId, merged.length);
      usedIds.add(cloned.caseId);
      merged.push(cloned);
      addedCount += 1;
      continue;
    }

    if (strategy === 'skip') {
      skippedCount += 1;
      continue;
    }

    if (strategy === 'overwrite') {
      merged[existingIndex] = { ...incoming };
      updatedCount += 1;
      continue;
    }

    const nextId = allocateRenamedCaseId(originalId, usedIds);
    const renamedCase: OsceCase = {
      ...incoming,
      caseId: nextId,
    };
    indexById.set(nextId, merged.length);
    usedIds.add(nextId);
    merged.push(renamedCase);

    if (!(originalId in renamedMap)) {
      renamedMap[originalId] = nextId;
    } else {
      let duplicateOccurrence = 2;
      while (`${originalId}#${duplicateOccurrence}` in renamedMap) {
        duplicateOccurrence += 1;
      }
      renamedMap[`${originalId}#${duplicateOccurrence}`] = nextId;
    }

    addedCount += 1;
  }

  return {
    merged,
    addedCount,
    updatedCount,
    skippedCount,
    renamedMap,
  };
}

export function buildBundleFilename(bundleName: string): string {
  const slug = bundleName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeSlug = slug || 'osce-bundle';
  return `pom1-osce-${safeSlug}-${dateStamp}.json`;
}

export function formatMergeSummary(
  bundleName: string,
  result: MergeCaseBundlesResult,
  invalidCount = 0,
): string {
  const parts: string[] = [];

  if (result.addedCount > 0) {
    parts.push(`thêm ${result.addedCount} ca`);
  }
  if (result.updatedCount > 0) {
    parts.push(`ghi đè ${result.updatedCount} ca`);
  }
  if (result.skippedCount > 0) {
    parts.push(`bỏ qua ${result.skippedCount} ca trùng`);
  }

  const renamedCount = Object.keys(result.renamedMap).length;
  if (renamedCount > 0) {
    parts.push(`đổi mã ${renamedCount} ca`);
  }
  if (invalidCount > 0) {
    parts.push(`loại ${invalidCount} ca lỗi schema`);
  }

  const detail = parts.length > 0 ? parts.join(', ') : 'không có thay đổi';
  return `Đã nhập bộ đề "${bundleName}": ${detail}.`;
}

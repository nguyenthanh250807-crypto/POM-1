import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CheckSquare,
  Download,
  FileJson,
  Package,
  RefreshCw,
  ShieldAlert,
  Square,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { STATION_META } from '../types/osce';
import type { OsceCase, StationNumber } from '../types/osce';
import { downloadJson } from '../utils/osceStorage';
import {
  buildBundleFilename,
  createCaseBundle,
  formatMergeSummary,
  mergeCaseBundles,
  parseCaseBundleJson,
} from '../utils/caseBundle';
import type {
  MergeBundleStrategy,
  ParseCaseBundleResult,
} from '../utils/caseBundle';

export interface BundleShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  cases: OsceCase[];
  onImportCases: (nextCases: OsceCase[], summaryText: string) => void;
  initialTab?: 'export' | 'import';
}

type ModalTab = 'export' | 'import';
type StationFilter = 'all' | StationNumber;

const STATION_NUMBERS: readonly StationNumber[] = [1, 2, 3];

const STRATEGY_OPTIONS: ReadonlyArray<{
  value: MergeBundleStrategy;
  label: string;
  description: string;
}> = [
  {
    value: 'skip',
    label: 'Bỏ qua trùng',
    description: 'Giữ nguyên ca hiện có trên máy, chỉ thêm các ca chưa tồn tại.',
  },
  {
    value: 'overwrite',
    label: 'Ghi đè',
    description: 'Cập nhật ca trùng mã caseId bằng nội dung mới từ bộ đề nhập.',
  },
  {
    value: 'rename',
    label: 'Tự đổi mã',
    description: 'Giữ cả hai ca và tự động gắn hậu tố _v2, _v3… cho ca bị trùng.',
  },
];

function asRecord(value: unknown): Record<string, unknown> {
  return value as Record<string, unknown>;
}

function getStationLabel(station: StationNumber): string {
  const meta = asRecord(STATION_META[station]);
  const candidate =
    meta.shortTitle ?? meta.title ?? meta.label ?? meta.name;
  if (typeof candidate === 'string' && candidate.trim().length > 0) {
    return candidate.trim();
  }
  return `Trạm ${station}`;
}

function getCaseStation(item: OsceCase): StationNumber | null {
  const rec = asRecord(item);
  const raw = rec.station ?? rec.stationNumber;
  if (raw === 1 || raw === 2 || raw === 3) {
    return raw;
  }
  return null;
}

function getCaseTitle(item: OsceCase): string {
  const rec = asRecord(item);
  const candidate = rec.title ?? rec.caseTitle ?? rec.name;
  if (typeof candidate === 'string' && candidate.trim().length > 0) {
    return candidate.trim();
  }
  return item.caseId;
}

function formatExportedAt(iso: string): string {
  if (!iso) {
    return 'Không rõ thời gian xuất';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString('vi-VN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function BundleShareModal({
  isOpen,
  onClose,
  cases,
  onImportCases,
  initialTab = 'export',
}: BundleShareModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);

  // Export tab state
  const [bundleName, setBundleName] = useState<string>('');
  const [bundleNote, setBundleNote] = useState<string>('');
  const [stationFilter, setStationFilter] = useState<StationFilter>('all');
  const [selectedCaseIds, setSelectedCaseIds] = useState<Set<string>>(
    () => new Set(cases.map((item) => item.caseId)),
  );
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);

  // Import tab state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [fileReadError, setFileReadError] = useState<string | null>(null);
  const [parseResult, setParseResult] = useState<ParseCaseBundleResult | null>(
    null,
  );
  const [mergeStrategy, setMergeStrategy] =
    useState<MergeBundleStrategy>('skip');

  // Sync defaults when modal opens
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setActiveTab(initialTab);
    setSelectedCaseIds(new Set(cases.map((item) => item.caseId)));
    setExportFeedback(null);
  }, [isOpen, initialTab, cases]);

  // Close on Escape
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const stationCounts = useMemo(() => {
    const counts: Record<StationNumber, number> = { 1: 0, 2: 0, 3: 0 };
    for (const item of cases) {
      const station = getCaseStation(item);
      if (station !== null) {
        counts[station] += 1;
      }
    }
    return counts;
  }, [cases]);

  const filteredExportCases = useMemo(() => {
    if (stationFilter === 'all') {
      return cases;
    }
    return cases.filter((item) => getCaseStation(item) === stationFilter);
  }, [cases, stationFilter]);

  const selectedExportCases = useMemo(
    () => cases.filter((item) => selectedCaseIds.has(item.caseId)),
    [cases, selectedCaseIds],
  );

  const allFilteredSelected = useMemo(() => {
    if (filteredExportCases.length === 0) {
      return false;
    }
    return filteredExportCases.every((item) =>
      selectedCaseIds.has(item.caseId),
    );
  }, [filteredExportCases, selectedCaseIds]);

  const existingCaseIdSet = useMemo(
    () => new Set(cases.map((item) => item.caseId)),
    [cases],
  );

  const duplicateAnalysis = useMemo(() => {
    if (!parseResult?.ok) {
      return {
        duplicateCount: 0,
        duplicateIndices: new Set<number>(),
      };
    }

    const seen = new Set<string>(existingCaseIdSet);
    const duplicateIndices = new Set<number>();
    let duplicateCount = 0;

    parseResult.validCases.forEach((item, index) => {
      if (seen.has(item.caseId)) {
        duplicateCount += 1;
        duplicateIndices.add(index);
      } else {
        seen.add(item.caseId);
      }
    });

    return {
      duplicateCount,
      duplicateIndices,
    };
  }, [parseResult, existingCaseIdSet]);

  const mergePreview = useMemo(() => {
    if (!parseResult?.ok || parseResult.validCases.length === 0) {
      return null;
    }
    return mergeCaseBundles(cases, parseResult.validCases, mergeStrategy);
  }, [cases, parseResult, mergeStrategy]);

  if (!isOpen) {
    return null;
  }

  const toggleCaseSelection = (caseId: string) => {
    setExportFeedback(null);
    setSelectedCaseIds((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) {
        next.delete(caseId);
      } else {
        next.add(caseId);
      }
      return next;
    });
  };

  const handleToggleFilteredSelection = () => {
    setExportFeedback(null);
    setSelectedCaseIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredExportCases.forEach((item) => next.delete(item.caseId));
      } else {
        filteredExportCases.forEach((item) => next.add(item.caseId));
      }
      return next;
    });
  };

  const handleSelectAllCases = () => {
    setExportFeedback(null);
    setSelectedCaseIds(new Set(cases.map((item) => item.caseId)));
  };

  const handleClearAllCases = () => {
    setExportFeedback(null);
    setSelectedCaseIds(new Set());
  };

  const handleExportDownload = () => {
    if (selectedExportCases.length === 0) {
      return;
    }
    const effectiveName = bundleName.trim() || 'Bộ đề OSCE POM 1';
    const bundle = createCaseBundle(
      selectedExportCases,
      effectiveName,
      bundleNote,
    );
    const filename = buildBundleFilename(effectiveName);
    downloadJson(filename, bundle);
    setExportFeedback(
      `Đã tạo file "${filename}" gồm ${selectedExportCases.length} ca bệnh.`,
    );
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setSelectedFileName(file.name);
    setFileReadError(null);
    setParseResult(null);

    try {
      const rawText = await file.text();
      const parsed = parseCaseBundleJson(rawText);
      setParseResult(parsed);
    } catch {
      setFileReadError('Không thể đọc nội dung tệp đã chọn. Vui lòng thử lại.');
    }
  };

  const handleResetImport = () => {
    setSelectedFileName('');
    setFileReadError(null);
    setParseResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleConfirmImport = () => {
    if (!parseResult?.ok || !mergePreview) {
      return;
    }
    const importedBundleName =
      parseResult.bundleMeta?.bundleName ?? 'Bộ đề OSCE POM 1';
    const summaryText = formatMergeSummary(
      importedBundleName,
      mergePreview,
      parseResult.invalidEntries.length,
    );
    onImportCases(mergePreview.merged, summaryText);
    handleResetImport();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bundle-share-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-[#0b0f17] text-slate-100 shadow-2xl sm:rounded-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 bg-[#0f1623] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#7DD1FF]/30 bg-[#7DD1FF]/10 text-[#7DD1FF]">
              <Package className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="bundle-share-modal-title"
                className="text-base font-semibold text-slate-100 sm:text-lg"
              >
                Đóng gói &amp; chia sẻ bộ đề nhóm học
              </h2>
              <p className="text-xs text-slate-400">
                Xuất hoặc nhập nhiều ca Trạm 1–3 trong 1 file JSON duy nhất
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ chia sẻ bộ đề"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-2 border-b border-slate-800 bg-[#0f1623]/70 px-4 py-2.5 sm:px-5">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${
              activeTab === 'export'
                ? 'border-[#7DD1FF]/60 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                : 'border-slate-800 bg-[#0b0f17] text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <Download className="h-4 w-4" />
            <span>Xuất bộ đề</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition ${
              activeTab === 'import'
                ? 'border-[#7DD1FF]/60 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                : 'border-slate-800 bg-[#0b0f17] text-slate-400 hover:border-slate-700 hover:text-slate-200'
            }`}
          >
            <Upload className="h-4 w-4" />
            <span>Nhập bộ đề</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {activeTab === 'export' ? (
            <>
              {/* Privacy Warning */}
              <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-200">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <p>
                  Chỉ chia sẻ ca giả lập/giáo trình, không đính kèm thông tin
                  định danh bệnh nhân thật.
                </p>
              </div>

              {/* Bundle Metadata Form */}
              <div className="grid gap-3 rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
                <div>
                  <label
                    htmlFor="bundle-name-input"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Tên bộ đề
                  </label>
                  <input
                    id="bundle-name-input"
                    type="text"
                    value={bundleName}
                    onChange={(event) => {
                      setBundleName(event.target.value);
                      setExportFeedback(null);
                    }}
                    placeholder="VD: Bộ đề ôn thi POM 1 - Nhóm học buổi 4"
                    className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="bundle-note-input"
                    className="mb-1 block text-xs font-medium text-slate-300"
                  >
                    Ghi chú (tùy chọn)
                  </label>
                  <textarea
                    id="bundle-note-input"
                    rows={2}
                    value={bundleNote}
                    onChange={(event) => {
                      setBundleNote(event.target.value);
                      setExportFeedback(null);
                    }}
                    placeholder="VD: Gồm các ca Trạm 1–2 đã rà soát theo bảng kiểm lớp."
                    className="w-full resize-none rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                  />
                </div>
              </div>

              {/* Filter & Selection Toolbar */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setStationFilter('all')}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        stationFilter === 'all'
                          ? 'border-[#7DD1FF]/60 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                          : 'border-slate-800 bg-[#0f1623] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Tất cả ({cases.length})
                    </button>
                    {STATION_NUMBERS.map((station) => (
                      <button
                        key={station}
                        type="button"
                        onClick={() => setStationFilter(station)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          stationFilter === station
                            ? 'border-[#7DD1FF]/60 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                            : 'border-slate-800 bg-[#0f1623] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Trạm {station} ({stationCounts[station]})
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={handleToggleFilteredSelection}
                      disabled={filteredExportCases.length === 0}
                      className="text-[#7DD1FF] transition hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {allFilteredSelected ? 'Bỏ chọn mục lọc' : 'Chọn mục lọc'}
                    </button>
                    <span className="text-slate-600">|</span>
                    <button
                      type="button"
                      onClick={
                        selectedCaseIds.size === cases.length
                          ? handleClearAllCases
                          : handleSelectAllCases
                      }
                      disabled={cases.length === 0}
                      className="text-slate-300 transition hover:text-white hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {selectedCaseIds.size === cases.length
                        ? 'Bỏ chọn tất cả'
                        : 'Chọn tất cả'}
                    </button>
                  </div>
                </div>

                {/* Case Checklist */}
                <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-[#0f1623] p-2.5">
                  {filteredExportCases.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      {cases.length === 0
                        ? 'Chưa có ca bệnh nào trong thư viện để xuất.'
                        : 'Không có ca bệnh nào thuộc trạm đang lọc.'}
                    </div>
                  ) : (
                    filteredExportCases.map((item) => {
                      const isChecked = selectedCaseIds.has(item.caseId);
                      const station = getCaseStation(item);
                      const title = getCaseTitle(item);

                      return (
                        <button
                          key={item.caseId}
                          type="button"
                          onClick={() => toggleCaseSelection(item.caseId)}
                          className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition ${
                            isChecked
                              ? 'border-[#7DD1FF]/45 bg-[#7DD1FF]/10'
                              : 'border-slate-800/80 bg-[#0b0f17] hover:border-slate-700'
                          }`}
                        >
                          <span className="mt-0.5 shrink-0 text-[#7DD1FF]">
                            {isChecked ? (
                              <CheckSquare className="h-4 w-4" />
                            ) : (
                              <Square className="h-4 w-4 text-slate-500" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {station !== null && (
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-[#7DD1FF]">
                                  Trạm {station}
                                </span>
                              )}
                              <span className="truncate text-sm font-medium text-slate-100">
                                {title}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                              <span className="font-mono">{item.caseId}</span>
                              {station !== null && (
                                <span className="truncate text-slate-500">
                                  · {getStationLabel(station)}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {exportFeedback && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{exportFeedback}</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Import File Picker */}
              <div className="rounded-xl border border-dashed border-slate-700 bg-[#0f1623] p-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileChange}
                  className="hidden"
                />

                <div className="flex flex-col items-center justify-center gap-2.5 text-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#7DD1FF]/30 bg-[#7DD1FF]/10 text-[#7DD1FF]">
                    <FileJson className="h-5 w-5" />
                  </div>

                  {selectedFileName ? (
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-slate-100">
                        {selectedFileName}
                      </p>
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-1 text-xs font-medium text-[#7DD1FF] transition hover:border-[#7DD1FF]/50"
                        >
                          Chọn file khác
                        </button>
                        <button
                          type="button"
                          onClick={handleResetImport}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-800 px-2.5 py-1 text-xs text-slate-400 transition hover:text-slate-200"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div>
                        <p className="text-sm font-medium text-slate-200">
                          Chọn file bộ đề <span className="font-mono text-[#7DD1FF]">.json</span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-400">
                          Hệ thống sẽ kiểm tra cấu trúc từng ca bệnh trước khi gộp vào thư viện.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#7DD1FF]/50 bg-[#7DD1FF]/15 px-4 py-2 text-sm font-medium text-[#7DD1FF] transition hover:bg-[#7DD1FF]/25"
                      >
                        <Upload className="h-4 w-4" />
                        <span>Chọn tệp JSON</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Read / Parse Error */}
              {fileReadError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>{fileReadError}</span>
                </div>
              )}

              {parseResult && !parseResult.ok && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <div>
                    <p className="font-semibold text-rose-100">
                      File bộ đề không hợp lệ
                    </p>
                    <p className="mt-0.5 text-rose-200/90">
                      {parseResult.error}
                    </p>
                  </div>
                </div>
              )}

              {/* Valid Bundle Preview */}
              {parseResult?.ok && parseResult.bundleMeta && (
                <div className="space-y-3.5">
                  {/* Metadata summary */}
                  <div className="rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-100">
                        {parseResult.bundleMeta.bundleName}
                      </h3>
                      <span className="rounded-md border border-slate-700 bg-[#0b0f17] px-2 py-0.5 font-mono text-[11px] text-slate-400">
                        v{parseResult.bundleMeta.bundleVersion}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">
                      Xuất lúc: {formatExportedAt(parseResult.bundleMeta.exportedAt)}
                    </p>
                    {parseResult.bundleMeta.note && (
                      <p className="mt-2 rounded-lg border border-slate-800 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-300">
                        {parseResult.bundleMeta.note}
                      </p>
                    )}
                  </div>

                  {/* Stats Cards */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-center">
                      <p className="text-lg font-bold text-emerald-300">
                        {parseResult.validCases.length}
                      </p>
                      <p className="text-[11px] text-emerald-200/80">
                        Ca hợp lệ
                      </p>
                    </div>

                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-center">
                      <p className="text-lg font-bold text-rose-300">
                        {parseResult.invalidEntries.length}
                      </p>
                      <p className="text-[11px] text-rose-200/80">
                        Ca lỗi schema
                      </p>
                    </div>

                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-center">
                      <p className="text-lg font-bold text-amber-300">
                        {duplicateAnalysis.duplicateCount}
                      </p>
                      <p className="text-[11px] text-amber-200/80">
                        Trùng caseId
                      </p>
                    </div>
                  </div>

                  {/* Invalid Entries List */}
                  {parseResult.invalidEntries.length > 0 && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-3">
                      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                        <AlertTriangle className="h-4 w-4" />
                        <span>
                          Các ca bị loại ({parseResult.invalidEntries.length})
                        </span>
                      </div>
                      <ul className="max-h-28 space-y-1.5 overflow-y-auto text-xs text-rose-200/90">
                        {parseResult.invalidEntries.map((entry) => (
                          <li
                            key={`${entry.index}-${entry.caseId ?? 'unknown'}`}
                            className="rounded-lg border border-rose-500/20 bg-[#0b0f17]/80 px-2.5 py-1.5"
                          >
                            <span className="font-mono text-rose-300">
                              #{entry.index + 1}
                              {entry.caseId ? ` (${entry.caseId})` : ''}
                            </span>
                            : {entry.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Valid Cases Preview List */}
                  {parseResult.validCases.length > 0 && (
                    <div className="space-y-3">
                      <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-800 bg-[#0f1623] p-2.5">
                        {parseResult.validCases.map((item, index) => {
                          const isDuplicate =
                            duplicateAnalysis.duplicateIndices.has(index);
                          const station = getCaseStation(item);
                          return (
                            <div
                              key={`${item.caseId}-${index}`}
                              className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#0b0f17] px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {station !== null && (
                                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-medium text-[#7DD1FF]">
                                      Trạm {station}
                                    </span>
                                  )}
                                  <span className="truncate text-xs font-medium text-slate-100">
                                    {getCaseTitle(item)}
                                  </span>
                                </div>
                                <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                                  {item.caseId}
                                </p>
                              </div>

                              <span
                                className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                                  isDuplicate
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                {isDuplicate ? 'Trùng mã' : 'Mới'}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Strategy Selector */}
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-200">
                          Chiến lược khi trùng mã <span className="font-mono text-[#7DD1FF]">caseId</span>
                        </p>
                        <div className="grid gap-2 sm:grid-cols-3">
                          {STRATEGY_OPTIONS.map((option) => {
                            const selected = mergeStrategy === option.value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() => setMergeStrategy(option.value)}
                                className={`rounded-xl border p-2.5 text-left transition ${
                                  selected
                                    ? 'border-[#7DD1FF]/70 bg-[#7DD1FF]/15 text-slate-100'
                                    : 'border-slate-800 bg-[#0f1623] text-slate-400 hover:border-slate-700 hover:text-slate-200'
                                }`}
                              >
                                <p
                                  className={`text-xs font-semibold ${
                                    selected ? 'text-[#7DD1FF]' : 'text-slate-200'
                                  }`}
                                >
                                  {option.label}
                                </p>
                                <p className="mt-1 text-[11px] leading-snug text-slate-400">
                                  {option.description}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Merge Preview Banner */}
                      {mergePreview && (
                        <div className="rounded-xl border border-[#7DD1FF]/30 bg-[#7DD1FF]/10 px-3.5 py-2.5 text-xs text-slate-200">
                          <p className="font-medium text-[#7DD1FF]">
                            Dự kiến sau khi nhập:
                          </p>
                          <p className="mt-1 text-slate-300">
                            Thêm mới <strong>{mergePreview.addedCount}</strong> ·
                            Ghi đè <strong>{mergePreview.updatedCount}</strong> ·
                            Bỏ qua <strong>{mergePreview.skippedCount}</strong> ·
                            Tổng sau gộp:{' '}
                            <strong>{mergePreview.merged.length}</strong> ca.
                          </p>
                          {Object.keys(mergePreview.renamedMap).length > 0 && (
                            <p className="mt-1 font-mono text-[11px] text-slate-300">
                              Đổi mã:{' '}
                              {Object.entries(mergePreview.renamedMap)
                                .map(([fromId, toId]) => `${fromId} → ${toId}`)
                                .join(', ')}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800 bg-[#0f1623] px-4 py-3 sm:px-5">
          {activeTab === 'export' ? (
            <>
              <span className="text-xs text-slate-400">
                Đã chọn{' '}
                <strong className="text-slate-100">
                  {selectedExportCases.length}
                </strong>{' '}
                / {cases.length} ca
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 sm:text-sm"
                >
                  Đóng
                </button>
                <button
                  type="button"
                  onClick={handleExportDownload}
                  disabled={selectedExportCases.length === 0}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#7DD1FF] px-4 py-2 text-xs font-semibold text-[#0b0f17] transition hover:bg-[#9be0ff] disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                >
                  <Download className="h-4 w-4" />
                  <span>Tải file .json</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="text-xs text-slate-400">
                {parseResult?.ok
                  ? `${parseResult.validCases.length} ca sẵn sàng nhập`
                  : 'Chưa chọn bộ đề hợp lệ'}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 sm:text-sm"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={
                    !parseResult?.ok || parseResult.validCases.length === 0
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-[#7DD1FF] px-4 py-2 text-xs font-semibold text-[#0b0f17] transition hover:bg-[#9be0ff] disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Xác nhận nhập</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

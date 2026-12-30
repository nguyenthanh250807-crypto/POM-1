import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Award,
  BookOpenCheck,
  CheckCircle2,
  FlaskConical,
  ListChecks,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { OsceCase, PatientFact } from '../types/osce';
import {
  DEFAULT_MATCH_THRESHOLD,
  dryRunMatchBatch,
  lintOsceCase,
} from '../utils/caseLinter';
import type { DryRunMatchResult, LintIssue } from '../utils/caseLinter';

export interface CaseLinterModalProps {
  isOpen: boolean;
  onClose: () => void;
  osceCase: OsceCase | null;
  initialTab?: 'lint' | 'dryrun';
  onJumpToFact?: (factId: string) => void;
}

type ActiveTab = 'lint' | 'dryrun';
type IssueFilter = 'all' | 'error' | 'warning';

function getCaseTitle(osceCase: OsceCase): string {
  const raw = osceCase as unknown as Record<string, unknown>;
  if (typeof raw.title === 'string' && raw.title.trim().length > 0) {
    return raw.title.trim();
  }
  if (typeof raw.name === 'string' && raw.name.trim().length > 0) {
    return raw.name.trim();
  }
  if (typeof raw.id === 'string' && raw.id.trim().length > 0) {
    return raw.id.trim();
  }
  return 'Ca bệnh chưa đặt tên';
}

function collectSamplePatterns(facts: PatientFact[], limit = 6): string[] {
  const samples: string[] = [];
  for (const fact of facts) {
    const raw = fact as unknown as Record<string, unknown>;
    if (Array.isArray(raw.questionPatterns)) {
      const firstValid = raw.questionPatterns.find(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0,
      );
      if (firstValid) {
        samples.push(firstValid.trim());
      }
    }
    if (samples.length >= limit) {
      break;
    }
  }
  return samples;
}

function getMethodBadgeStyle(method: string): string {
  switch (method) {
    case 'exact_phrase':
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
    case 'intent_group':
      return 'border-[#7DD1FF]/40 bg-[#7DD1FF]/15 text-[#7DD1FF]';
    case 'token_overlap':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
    default:
      return 'border-slate-600/60 bg-slate-800/80 text-slate-300';
  }
}

function IssueRow({
  issue,
  onJumpToFact,
}: {
  issue: LintIssue;
  onJumpToFact?: (factId: string) => void;
}) {
  const isError = issue.severity === 'error';
  const targetFactId = issue.factId;

  return (
    <li
      className={`flex flex-col gap-1.5 rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
        isError
          ? 'border-rose-500/30 bg-rose-500/10 text-rose-100'
          : 'border-amber-500/30 bg-amber-500/10 text-amber-100'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {isError ? (
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
        ) : (
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
        )}
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide ${
            isError
              ? 'bg-rose-500/20 text-rose-200'
              : 'bg-amber-500/20 text-amber-200'
          }`}
        >
          {issue.code}
        </span>
        {targetFactId &&
          (onJumpToFact ? (
            <button
              type="button"
              onClick={() => onJumpToFact(targetFactId)}
              className="rounded border border-[#7DD1FF]/40 bg-[#0b0f17] px-2 py-0.5 font-mono text-xs text-[#7DD1FF] hover:bg-[#7DD1FF]/15"
              title="Đi tới mục này"
            >
              {targetFactId}
            </button>
          ) : (
            <span className="rounded border border-white/15 bg-[#0b0f17] px-2 py-0.5 font-mono text-xs text-slate-200">
              {targetFactId}
            </span>
          ))}
      </div>
      <p className="pl-6 text-xs leading-relaxed text-slate-200 sm:text-sm">
        {issue.message}
      </p>
    </li>
  );
}

export function CaseLinterModal({
  isOpen,
  onClose,
  osceCase,
  initialTab = 'lint',
  onJumpToFact,
}: CaseLinterModalProps) {
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialTab);
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all');
  const [rawQueries, setRawQueries] = useState<string>('');
  const [matchThreshold, setMatchThreshold] = useState<number>(
    DEFAULT_MATCH_THRESHOLD,
  );
  const [dryRunResults, setDryRunResults] = useState<DryRunMatchResult[]>([]);
  const [hasRunDryTest, setHasRunDryTest] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    setDryRunResults([]);
    setHasRunDryTest(false);
  }, [osceCase]);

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

  const lintResult = useMemo(() => {
    if (!osceCase) {
      return null;
    }
    return lintOsceCase(osceCase);
  }, [osceCase]);

  const nonEmptyQueryCount = useMemo(
    () =>
      rawQueries
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0).length,
    [rawQueries],
  );

  const dryRunSummary = useMemo(() => {
    const total = dryRunResults.length;
    const outOfScript = dryRunResults.filter((item) => item.outOfScript).length;
    return {
      total,
      matched: total - outOfScript,
      outOfScript,
    };
  }, [dryRunResults]);

  if (!isOpen || !osceCase || !lintResult) {
    return null;
  }

  const caseTitle = getCaseTitle(osceCase);
  const sourceRefPercent = Math.round(lintResult.stats.sourceRefCoverage * 100);

  const handleRunDryTest = () => {
    const results = dryRunMatchBatch(osceCase, rawQueries, {
      threshold: matchThreshold,
      matchThreshold,
    });
    setDryRunResults(results);
    setHasRunDryTest(true);
  };

  const handleLoadSamples = () => {
    const facts = Array.isArray(osceCase.facts) ? osceCase.facts : [];
    const samples = collectSamplePatterns(facts, 6);
    if (samples.length > 0) {
      setRawQueries(samples.join('\n'));
      setHasRunDryTest(false);
    }
  };

  const handleClearDryRun = () => {
    setRawQueries('');
    setDryRunResults([]);
    setHasRunDryTest(false);
  };

  const showErrors = issueFilter === 'all' || issueFilter === 'error';
  const showWarnings = issueFilter === 'all' || issueFilter === 'warning';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-linter-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0b0f17] text-slate-100 shadow-2xl">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-slate-800 bg-[#0f1623] px-4 py-3.5 sm:px-6">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#7DD1FF]" />
              <h2
                id="case-linter-modal-title"
                className="truncate text-base font-semibold text-white sm:text-lg"
              >
                Kiểm tra chất lượng bảng kiểm
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-400">
              {caseTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700/80 bg-[#0b0f17] p-1.5 text-slate-400 transition-colors hover:border-slate-600 hover:text-white"
            aria-label="Đóng cửa sổ kiểm tra"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Tab Navigation */}
        <div className="flex items-center gap-2 border-b border-slate-800 bg-[#0f1623]/70 px-4 py-2.5 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('lint')}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
              activeTab === 'lint'
                ? 'border border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <ListChecks className="h-4 w-4" />
            <span>Kiểm tra cấu trúc</span>
            {lintResult.errors.length > 0 && (
              <span className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-rose-300">
                {lintResult.errors.length}
              </span>
            )}
            {lintResult.warnings.length > 0 && (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300">
                {lintResult.warnings.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('dryrun')}
            className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
              activeTab === 'dryrun'
                ? 'border border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                : 'border border-transparent text-slate-400 hover:bg-white/5 hover:text-slate-200'
            }`}
          >
            <FlaskConical className="h-4 w-4" />
            <span>Thử nghiệm matcher (Dry-run)</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {activeTab === 'lint' ? (
            <div className="space-y-5">
              {/* Stats Grid */}
              <section
                aria-label="Tổng quan bảng kiểm"
                className="grid grid-cols-2 gap-3 lg:grid-cols-4"
              >
                <div className="rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Phân bổ hướng</span>
                    <ArrowRightLeft className="h-3.5 w-3.5 text-[#7DD1FF]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-white">
                    {lintResult.stats.totalFacts}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      mục
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    BS→BN:{' '}
                    <span className="font-medium text-slate-200">
                      {lintResult.stats.doctorAsksCount}
                    </span>{' '}
                    · BN→BS:{' '}
                    <span className="font-medium text-[#7DD1FF]">
                      {lintResult.stats.patientAsksCount}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Tổng điểm</span>
                    <Award className="h-3.5 w-3.5 text-[#7DD1FF]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-white">
                    {lintResult.stats.totalPoints}{' '}
                    <span className="text-xs font-normal text-slate-400">
                      điểm
                    </span>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Bắt buộc:{' '}
                    <span className="font-medium text-slate-200">
                      {lintResult.stats.requiredCount}
                    </span>{' '}
                    ({lintResult.stats.requiredPoints}đ)
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Tỉ lệ sourceRef</span>
                    <BookOpenCheck className="h-3.5 w-3.5 text-[#7DD1FF]" />
                  </div>
                  <p className="mt-1.5 text-lg font-semibold text-white">
                    {sourceRefPercent}%
                  </p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-[#7DD1FF] transition-all"
                      style={{ width: `${sourceRefPercent}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {lintResult.stats.withSourceRefCount}/
                    {lintResult.stats.totalFacts} mục có nguồn
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Kết quả kiểm định</span>
                    {lintResult.isValid ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
                    )}
                  </div>
                  <p
                    className={`mt-1.5 text-sm font-semibold ${
                      lintResult.isValid ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {lintResult.isValid ? 'Sẵn sàng chạy trạm' : 'Cần sửa lỗi'}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    <span className="text-rose-300">
                      {lintResult.stats.errorCount} lỗi
                    </span>{' '}
                    ·{' '}
                    <span className="text-amber-300">
                      {lintResult.stats.warningCount} cảnh báo
                    </span>
                  </p>
                </div>
              </section>

              {/* Filter bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg border border-slate-800 bg-[#0f1623] p-1 text-xs">
                  {(
                    [
                      {
                        key: 'all',
                        label: `Tất cả (${lintResult.errors.length + lintResult.warnings.length})`,
                      },
                      {
                        key: 'error',
                        label: `Lỗi (${lintResult.errors.length})`,
                      },
                      {
                        key: 'warning',
                        label: `Cảnh báo (${lintResult.warnings.length})`,
                      },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setIssueFilter(item.key)}
                      className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                        issueFilter === item.key
                          ? 'bg-[#7DD1FF]/20 text-[#7DD1FF]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Errors list */}
              {showErrors && (
                <section className="space-y-2.5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-rose-300">
                    <AlertCircle className="h-4 w-4" />
                    <span>Lỗi nghiêm trọng ({lintResult.errors.length})</span>
                  </h3>
                  {lintResult.errors.length === 0 ? (
                    <div className="flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 sm:text-sm">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      <span>
                        Không phát hiện lỗi cấu trúc nghiêm trọng nào trong bảng
                        kiểm.
                      </span>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {lintResult.errors.map((issue, idx) => (
                        <IssueRow
                          key={`err-${issue.code}-${issue.factId ?? 'none'}-${idx}`}
                          issue={issue}
                          onJumpToFact={onJumpToFact}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {/* Warnings list */}
              {showWarnings && (
                <section className="space-y-2.5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-300">
                    <AlertTriangle className="h-4 w-4" />
                    <span>Cảnh báo ({lintResult.warnings.length})</span>
                  </h3>
                  {lintResult.warnings.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-[#0f1623] px-4 py-3 text-xs text-slate-400 sm:text-sm">
                      Không có cảnh báo chất lượng nào.
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {lintResult.warnings.map((issue, idx) => (
                        <IssueRow
                          key={`warn-${issue.code}-${issue.factId ?? 'none'}-${idx}`}
                          issue={issue}
                          onJumpToFact={onJumpToFact}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Controls */}
              <div className="space-y-4 rounded-xl border border-slate-800 bg-[#0f1623] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="dry-run-queries-textarea"
                    className="text-sm font-medium text-slate-200"
                  >
                    Danh sách câu hỏi mẫu (1 câu / dòng)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleLoadSamples}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-xs text-slate-300 transition-colors hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Lấy mẫu từ bảng kiểm</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleClearDryRun}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-xs text-slate-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>
                </div>

                <textarea
                  id="dry-run-queries-textarea"
                  value={rawQueries}
                  onChange={(event) => setRawQueries(event.target.value)}
                  rows={5}
                  placeholder="Dán các câu hỏi mẫu tại đây, mỗi dòng một câu để kiểm tra bộ nhận diện..."
                  className="w-full rounded-xl border border-slate-700/90 bg-[#0b0f17] px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-[#7DD1FF] focus:outline-none focus:ring-1 focus:ring-[#7DD1FF]"
                />

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-1 flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5 text-xs text-slate-300">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-[#7DD1FF]" />
                      <label htmlFor="match-threshold-slider">
                        Ngưỡng matchThreshold:
                      </label>
                      <span className="rounded bg-[#0b0f17] px-1.5 py-0.5 font-mono font-semibold text-[#7DD1FF]">
                        {matchThreshold.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="match-threshold-slider"
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={matchThreshold}
                      onChange={(event) =>
                        setMatchThreshold(Number(event.target.value))
                      }
                      className="h-1.5 w-36 cursor-pointer accent-[#7DD1FF] sm:w-44"
                    />
                    {matchThreshold !== DEFAULT_MATCH_THRESHOLD && (
                      <button
                        type="button"
                        onClick={() =>
                          setMatchThreshold(DEFAULT_MATCH_THRESHOLD)
                        }
                        className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-[#7DD1FF]"
                        title="Đặt lại ngưỡng mặc định"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Mặc định ({DEFAULT_MATCH_THRESHOLD})</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400">
                      {nonEmptyQueryCount} câu
                    </span>
                    <button
                      type="button"
                      onClick={handleRunDryTest}
                      disabled={nonEmptyQueryCount === 0}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#7DD1FF] px-4 py-2 text-xs font-semibold text-[#0b0f17] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Chạy thử</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Dry-run Results */}
              {hasRunDryTest && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
                    <span>
                      Đã chạy{' '}
                      <strong className="text-white">
                        {dryRunSummary.total}
                      </strong>{' '}
                      câu
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-emerald-300">
                        Khớp: <strong>{dryRunSummary.matched}</strong>
                      </span>
                      <span className="text-rose-300">
                        Ngoài kịch bản:{' '}
                        <strong>{dryRunSummary.outOfScript}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0f1623]">
                    <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b border-slate-800 bg-[#0b0f17]/80 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="px-3.5 py-2.5 font-semibold">#</th>
                          <th className="px-3.5 py-2.5 font-semibold">
                            Câu hỏi mẫu
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold">
                            Khớp factId
                          </th>
                          <th className="px-3.5 py-2.5 font-semibold">
                            Phương pháp
                          </th>
                          <th className="px-3.5 py-2.5 text-right font-semibold">
                            Điểm số
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/80">
                        {dryRunResults.map((row, rowIndex) => (
                          <tr
                            key={`${rowIndex}-${row.query}`}
                            className="align-top transition-colors hover:bg-white/[0.02]"
                          >
                            <td className="px-3.5 py-3 font-mono text-slate-500">
                              {rowIndex + 1}
                            </td>
                            <td className="max-w-xs px-3.5 py-3 text-slate-100">
                              {row.query}
                            </td>
                            <td className="px-3.5 py-3">
                              {row.outOfScript ? (
                                <span className="inline-flex items-center rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-xs font-medium text-rose-300">
                                  Ngoài kịch bản
                                </span>
                              ) : (
                                <div className="flex flex-col gap-1">
                                  {row.matchedIds.map((id, idx) =>
                                    onJumpToFact ? (
                                      <button
                                        key={`${id}-${idx}`}
                                        type="button"
                                        onClick={() => onJumpToFact(id)}
                                        className="w-fit rounded border border-[#7DD1FF]/40 bg-[#0b0f17] px-2 py-0.5 font-mono text-xs text-[#7DD1FF] hover:bg-[#7DD1FF]/15"
                                      >
                                        {id}
                                      </button>
                                    ) : (
                                      <span
                                        key={`${id}-${idx}`}
                                        className="w-fit rounded border border-[#7DD1FF]/30 bg-[#0b0f17] px-2 py-0.5 font-mono text-xs text-[#7DD1FF]"
                                      >
                                        {id}
                                      </span>
                                    ),
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-3">
                              {row.outOfScript ? (
                                <span className="text-slate-500">—</span>
                              ) : (
                                <div className="flex flex-col gap-1">
                                  {row.methods.map((method, idx) => (
                                    <span
                                      key={`${method}-${idx}`}
                                      className={`w-fit rounded border px-2 py-0.5 font-mono text-[11px] ${getMethodBadgeStyle(method)}`}
                                    >
                                      {method}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-3 text-right font-mono">
                              {row.outOfScript ? (
                                <span className="text-slate-500">0.00</span>
                              ) : (
                                <div className="flex flex-col items-end gap-1">
                                  {row.scores.map((score, idx) => (
                                    <span
                                      key={`${score}-${idx}`}
                                      className="text-slate-200"
                                    >
                                      {score.toFixed(2)}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default CaseLinterModal;

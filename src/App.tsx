import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Download,
  Edit3,
  FileJson,
  History,
  Play,
  Plus,
  Settings2,
  Stethoscope,
  Trash2,
  Upload,
} from 'lucide-react';
import { CaseBuilderModal } from './components/CaseBuilderModal';
import QuizPanelShell from './components/QuizPanelShell';
import { RoleplayWorkspace } from './components/RoleplayWorkspace';
import { StationChecklistPanel } from './components/StationChecklistPanel';
import { TranscriptReviewModal } from './components/TranscriptReviewModal';
import { useQuizPanelLayout } from './hooks/useQuizPanelLayout';
import {
  DEFAULT_STATION_DURATION_SEC,
  STATION_META,
  type OsceCase,
  type RubricConfig,
  type StationNumber,
} from './types/osce';
import {
  createInitialCaseState,
  formatClockSec,
  type CaseEngineState,
  type FinalizedSession,
} from './utils/caseEngine';
import {
  deleteCustomCase,
  downloadJson,
  isValidOsceCase,
  loadOsceStore,
  saveOsceStore,
  saveSessionRecord,
  upsertCustomCase,
  type OsceStore,
} from './utils/osceStorage';

interface BuiltinCaseIndexEntry {
  caseId: string;
  file: string;
}

export default function App() {
  const stageRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panelLayout = useQuizPanelLayout();

  const [store, setStore] = useState<OsceStore>(() => loadOsceStore());
  const [builtinCases, setBuiltinCases] = useState<OsceCase[]>([]);
  const [selectedStation, setSelectedStation] = useState<StationNumber>(1);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [engineState, setEngineState] = useState<CaseEngineState | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );

  // Modals & notifications
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<OsceCase | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewFinalized, setReviewFinalized] = useState<FinalizedSession | null>(null);
  const [reviewEndedByTimeout, setReviewEndedByTimeout] = useState(false);
  const [freeContinueMode, setFreeContinueMode] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Load any official cases registered in public/cases/index.json (if present)
  useEffect(() => {
    let cancelled = false;
    const base = import.meta.env.BASE_URL || '/';
    fetch(`${base}cases/index.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then(async (indexData: { cases?: BuiltinCaseIndexEntry[] } | null) => {
        if (!indexData || !Array.isArray(indexData.cases) || indexData.cases.length === 0) {
          return;
        }
        const loaded: OsceCase[] = [];
        for (const entry of indexData.cases) {
          if (!entry || typeof entry.file !== 'string') continue;
          try {
            const caseRes = await fetch(`${base}cases/${entry.file.replace(/^\/+/, '')}`);
            if (!caseRes.ok) continue;
            const json: unknown = await caseRes.json();
            if (isValidOsceCase(json)) loaded.push(json);
          } catch {
            // Skip malformed optional built-in case
          }
        }
        if (!cancelled && loaded.length > 0) {
          setBuiltinCases(loaded);
        }
      })
      .catch(() => {
        // Offline or missing index is non-fatal
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Merge custom cases (taking precedence on matching caseId) with built-in cases
  const allCases = useMemo<OsceCase[]>(() => {
    const customIds = new Set(store.customCases.map((c) => c.caseId));
    return [
      ...store.customCases,
      ...builtinCases.filter((c) => !customIds.has(c.caseId)),
    ];
  }, [store.customCases, builtinCases]);

  const customCaseIdSet = useMemo(
    () => new Set(store.customCases.map((c) => c.caseId)),
    [store.customCases],
  );

  const stationCases = useMemo(
    () => allCases.filter((c) => c.station === selectedStation),
    [allCases, selectedStation],
  );

  const activeCase = useMemo(
    () => allCases.find((c) => c.caseId === activeCaseId) ?? null,
    [allCases, activeCaseId],
  );

  const effectiveDockMode = isDesktop
    ? panelLayout.dockMode
    : panelLayout.dockMode === 'side'
      ? 'bottom'
      : panelLayout.dockMode;

  const handleRubricConfigChange = useCallback((nextConfig: RubricConfig) => {
    setStore((prev) => {
      const next: OsceStore = {
        ...prev,
        updatedAt: new Date().toISOString(),
        rubricConfig: nextConfig,
      };
      saveOsceStore(next);
      return next;
    });
    setEngineState((prev) => (prev ? { ...prev, rubricConfig: nextConfig } : prev));
  }, []);

  const startCaseSession = useCallback(
    (targetCase: OsceCase) => {
      setSelectedStation(targetCase.station);
      setActiveCaseId(targetCase.caseId);
      setEngineState(createInitialCaseState(targetCase, store.rubricConfig));
      setReviewFinalized(null);
      setReviewOpen(false);
      setReviewEndedByTimeout(false);
      setFreeContinueMode(false);
      setNotice(null);
    },
    [store.rubricConfig],
  );

  const handleResetSession = useCallback(() => {
    if (!activeCase) return;
    setEngineState(createInitialCaseState(activeCase, store.rubricConfig));
    setReviewFinalized(null);
    setReviewOpen(false);
    setReviewEndedByTimeout(false);
    setFreeContinueMode(false);
  }, [activeCase, store.rubricConfig]);

  const handleSessionFinalized = useCallback(
    (finalized: FinalizedSession, endedByTimeout: boolean) => {
      setReviewFinalized(finalized);
      setReviewEndedByTimeout(endedByTimeout);
      setReviewOpen(true);
      setStore((prev) => saveSessionRecord(prev, finalized.record));
    },
    [],
  );

  const handleSaveCase = useCallback(
    (nextCase: OsceCase) => {
      const nextStore = upsertCustomCase(store, nextCase);
      setStore(nextStore);
      setBuilderOpen(false);
      setEditingCase(null);
      setSelectedStation(nextCase.station);
      setNotice({
        kind: 'ok',
        text: `Đã lưu tình huống "${nextCase.title}" (Trạm ${nextCase.station}, ${nextCase.facts.length} mục bảng kiểm).`,
      });
      if (activeCaseId === nextCase.caseId) {
        setEngineState(createInitialCaseState(nextCase, nextStore.rubricConfig));
      }
    },
    [store, activeCaseId],
  );

  const handleImportCaseFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isValidOsceCase(parsed)) {
        setNotice({
          kind: 'err',
          text: 'File JSON chưa đúng schema OsceCase (cần caseId, station 1–3, title, durationSec, patientProfile, facts[]).',
        });
        return;
      }
      const nextStore = upsertCustomCase(store, parsed);
      setStore(nextStore);
      setSelectedStation(parsed.station);
      setNotice({
        kind: 'ok',
        text: `Đã nhập "${parsed.title}" (Trạm ${parsed.station}) — bấm "Vào trạm" để bắt đầu.`,
      });
    } catch {
      setNotice({ kind: 'err', text: 'Không đọc được file JSON. Kiểm tra cú pháp và thử lại.' });
    }
  };

  const handleDownloadTemplate = (station: StationNumber) => {
    const template: OsceCase = {
      caseId: `template_station_${station}`,
      station,
      title:
        station === 3
          ? '[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]'
          : `Khuôn mẫu ${STATION_META[station].label} (chờ tài liệu gốc)`,
      durationSec: DEFAULT_STATION_DURATION_SEC,
      patientProfile: {
        displayName: '[Điền vai bệnh nhân theo ca bệnh gốc]',
        openingLine: '[Điền câu mở đầu nguyên văn]',
        personaNote: '',
      },
      facts:
        station === 3
          ? []
          : [
              {
                id: `s${station}_item_01`,
                stage: `[Tên bước 1 theo bảng kiểm Trạm ${station}]`,
                order: 1,
                direction: 'doctor_asks',
                required: true,
                points: 1,
                latePenalty: 0,
                promptHint: '[Câu hỏi mẫu — mặc định ẨN khi Gợi ý TẮT]',
                questionPatterns: [],
                intentGroups: [],
                patientReply: '[Lời đáp nguyên văn của bệnh nhân]',
                sourceRef: '',
                note: '',
              },
              {
                id: `s${station}_patient_q1`,
                stage: `[Câu bệnh nhân chủ động hỏi lại — Trạm ${station}]`,
                order: 2,
                direction: 'patient_asks',
                patientPrompt: '[Câu nguyên văn Bệnh nhân hỏi lại Bác sĩ theo kịch bản]',
                triggerAfterFactIds: [`s${station}_item_01`],
                patientReplyOnMiss: '',
                required: true,
                points: 1,
                latePenalty: 0,
                promptHint: '[Tiêu chí ý Bác sĩ cần trả lời — ẨN khi Gợi ý TẮT]',
                questionPatterns: [],
                intentGroups: [],
                patientReply: '[Phản hồi của Bệnh nhân khi Bác sĩ trả lời đạt]',
                sourceRef: '',
                note: '',
              },
            ],
      sourceFile: '',
    };
    downloadJson(`pom1-station${station}-template.json`, template);
  };

  const handleDeleteCase = (caseId: string) => {
    const nextStore = deleteCustomCase(store, caseId);
    setStore(nextStore);
    if (activeCaseId === caseId) {
      setActiveCaseId(null);
      setEngineState(null);
    }
    setNotice({ kind: 'info', text: 'Đã xóa tình huống khỏi bộ nhớ cục bộ.' });
  };

  const stationMeta = STATION_META[selectedStation];

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0b0f17] text-slate-100">
      {/* Header */}
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          {activeCase ? (
            <button
              type="button"
              onClick={() => {
                setActiveCaseId(null);
                setEngineState(null);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1 text-xs font-medium text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Thư viện ca</span>
            </button>
          ) : (
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#7DD1FF]/15 text-[#7DD1FF] ring-1 ring-[#7DD1FF]/40">
              <Stethoscope className="h-4 w-4" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-100">
              POM 1 OSCE
            </h1>
            <p className="hidden truncate text-[10px] text-slate-400 sm:block">
              Chạy trạm giao tiếp 2 chiều BS ↔ BN · Chỉ gõ tự do · 06:00
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportCaseFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => {
              setEditingCase(null);
              setBuilderOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#7DD1FF] px-2.5 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-sky-300"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo ca</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            <Upload className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Nhập JSON</span>
          </button>
          {activeCase && !panelOpen ? (
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#7DD1FF]/40 bg-[#7DD1FF]/10 px-2.5 py-1.5 text-xs font-semibold text-[#7DD1FF] hover:bg-[#7DD1FF]/20"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Bảng kiểm</span>
            </button>
          ) : null}
        </div>
      </header>

      {/* Station tabs bar (shown in library view) */}
      {!activeCase ? (
        <nav className="no-scrollbar flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-800 bg-[#0f1623]/70 px-3 py-1.5">
          <div className="flex shrink-0 items-center gap-1.5">
            {([1, 2, 3] as StationNumber[]).map((st) => {
              const count = allCases.filter((c) => c.station === st).length;
              const active = selectedStation === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSelectedStation(st)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? 'border-[#7DD1FF]/70 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                      : 'border-slate-700/80 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span>Trạm {st}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => handleDownloadTemplate(selectedStation)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Tải khuôn mẫu Trạm {selectedStation}</span>
          </button>
        </nav>
      ) : null}

      {/* Main Content */}
      {activeCase && engineState ? (
        <section
          ref={stageRef}
          className={`relative flex min-h-0 flex-1 overflow-hidden ${
            panelOpen && effectiveDockMode === 'side' ? 'flex-row' : 'flex-col'
          }`}
        >
          <RoleplayWorkspace
            osceCase={activeCase}
            rubricConfig={store.rubricConfig}
            engineState={engineState}
            onEngineStateChange={setEngineState}
            onSessionFinalized={handleSessionFinalized}
            onResetSession={handleResetSession}
            isFreeContinueMode={freeContinueMode}
            onOpenReview={reviewFinalized ? () => setReviewOpen(true) : undefined}
            className="min-h-0 min-w-0 flex-1"
          />

          {panelOpen ? (
            <QuizPanelShell
              dockMode={panelLayout.dockMode}
              effectiveDockMode={effectiveDockMode}
              collapsed={panelLayout.collapsed}
              sideWidth={panelLayout.sideWidth}
              bottomHeight={panelLayout.bottomHeight}
              floatRect={panelLayout.floatRect}
              containerRef={stageRef}
              title="Bảng kiểm & Cấu hình"
              compactSummary={`Trạm ${activeCase.station} · ${engineState.rubricState.totalScore}/${engineState.rubricState.maxScore}đ`}
              onChangeDockMode={panelLayout.setDockMode}
              onToggleCollapsed={panelLayout.toggleCollapsed}
              onResizeSide={panelLayout.setSideWidth}
              onResizeBottom={panelLayout.setBottomHeight}
              onChangeFloatRect={panelLayout.setFloatRect}
              onResetLayout={panelLayout.resetPanelLayout}
              onClose={() => setPanelOpen(false)}
              closeTitle="Ẩn khung bảng kiểm"
            >
              <StationChecklistPanel
                osceCase={activeCase}
                rubricState={engineState.rubricState}
                rubricConfig={store.rubricConfig}
                onRubricConfigChange={handleRubricConfigChange}
              />
            </QuizPanelShell>
          ) : null}
        </section>
      ) : (
        <main className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
          <div className="mx-auto max-w-4xl space-y-4">
            {notice ? (
              <div
                className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                  notice.kind === 'err'
                    ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                    : notice.kind === 'ok'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      : 'border-sky-500/40 bg-sky-500/10 text-sky-100'
                }`}
              >
                <span>{notice.text}</span>
                <button
                  type="button"
                  onClick={() => setNotice(null)}
                  className="shrink-0 text-[10px] font-semibold underline opacity-80 hover:opacity-100"
                >
                  Đóng
                </button>
              </div>
            ) : null}

            {/* Station Overview */}
            <div className="rounded-2xl border border-slate-800 bg-[#0f1623] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-100">{stationMeta.label}</h2>
                  <p className="mt-1 text-xs text-slate-400">{stationMeta.description}</p>
                </div>
                <span className="rounded-full border border-[#7DD1FF]/35 bg-[#7DD1FF]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#7DD1FF]">
                  06:00 · Gợi ý TẮT · Hỏi bù: {store.rubricConfig.latePolicy}
                </span>
              </div>

              {selectedStation === 3 ? (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/30 p-3 text-xs text-amber-100">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <strong>[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]</strong>{' '}
                    — Vui lòng cung cấp yêu cầu và bảng kiểm Trạm 3 để nạp đúng dữ liệu.
                  </div>
                </div>
              ) : null}
            </div>

            {/* Station Cases */}
            {stationCases.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {stationCases.map((c) => {
                  const patientAskCount = c.facts.filter(
                    (f) => (f.direction ?? 'doctor_asks') === 'patient_asks',
                  ).length;
                  const isCustom = customCaseIdSet.has(c.caseId);
                  return (
                    <article
                      key={c.caseId}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-[#0f1623] p-4 transition hover:border-[#7DD1FF]/45"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-semibold text-slate-100">{c.title}</h3>
                          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                            {formatClockSec(c.durationSec)}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                          BN: {c.patientProfile.displayName} — &ldquo;{c.patientProfile.openingLine}&rdquo;
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
                          <span className="rounded-full border border-slate-700 bg-[#0b0f17] px-2 py-0.5 text-slate-300">
                            {c.facts.length} mục bảng kiểm
                          </span>
                          {patientAskCount > 0 ? (
                            <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-violet-200">
                              {patientAskCount} câu BN hỏi lại
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <button
                          type="button"
                          onClick={() => startCaseSession(c)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#7DD1FF] px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-300"
                        >
                          <Play className="h-3.5 w-3.5" />
                          Vào trạm
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCase(c);
                            setBuilderOpen(true);
                          }}
                          title="Chỉnh sửa ca bệnh / bảng kiểm"
                          className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0b0f17] p-2 text-slate-300 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadJson(`${c.caseId}.json`, c)}
                          title="Xuất JSON"
                          className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0b0f17] p-2 text-slate-300 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        {isCustom ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteCase(c.caseId)}
                            title="Xóa tình huống"
                            className="inline-flex items-center justify-center rounded-xl border border-slate-700 bg-[#0b0f17] p-2 text-slate-400 hover:border-rose-400/50 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/80 bg-[#0f1623]/40 px-4 py-10 text-center">
                <FileJson className="h-9 w-9 text-slate-500" />
                <p className="mt-2 text-sm font-semibold text-slate-200">
                  Chưa có tình huống nào cho Trạm {selectedStation}
                </p>
                <p className="mt-1 max-w-md text-xs text-slate-400">
                  Repo giữ trống để tuân thủ quy tắc trung thực y khoa (không tự bịa ca bệnh). Bấm <strong>Tạo ca</strong> để dán danh sách ý từ bảng kiểm vào bộ lọc đa đáp án, hoặc <strong>Nhập JSON</strong>.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCase(null);
                      setBuilderOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#7DD1FF] px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tạo ca từ bộ lọc ý
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadTemplate(selectedStation)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] px-3.5 py-2 text-xs font-medium text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải khuôn mẫu JSON
                  </button>
                </div>
              </div>
            )}

            {/* Recent completed sessions */}
            {store.sessions.length > 0 ? (
              <section className="rounded-2xl border border-slate-800 bg-[#0f1623] p-4">
                <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
                  <History className="h-3.5 w-3.5 text-[#7DD1FF]" />
                  Các phiên đã hoàn thành gần đây ({store.sessions.length})
                </h3>
                <div className="space-y-1.5">
                  {store.sessions.slice(0, 6).map((s) => (
                    <div
                      key={s.sessionId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0b0f17] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-[#7DD1FF]">
                          Trạm {s.station}
                        </span>
                        <span className="font-medium text-slate-200">{s.caseTitle}</span>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
                        <span className="text-[#7DD1FF]">
                          {s.totalScore}/{s.maxScore}đ
                        </span>
                        <span>còn {formatClockSec(s.timeRemainingSec)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </main>
      )}

      {/* Case Builder Modal (with smart multi-idea filter) */}
      <CaseBuilderModal
        isOpen={builderOpen}
        onClose={() => {
          setBuilderOpen(false);
          setEditingCase(null);
        }}
        initialCase={editingCase}
        defaultStation={selectedStation}
        onSaveCase={handleSaveCase}
      />

      {/* Transcript Review Modal */}
      {activeCase ? (
        <TranscriptReviewModal
          isOpen={reviewOpen}
          onClose={() => setReviewOpen(false)}
          finalized={reviewFinalized}
          osceCase={activeCase}
          endedByTimeout={reviewEndedByTimeout}
          onContinueFreeText={() => {
            setFreeContinueMode(true);
            setReviewOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}

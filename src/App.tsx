import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileJson,
  Pause,
  Play,
  RotateCcw,
  Send,
  Settings2,
  Stethoscope,
  Trash2,
  Upload,
} from 'lucide-react';
import QuizPanelShell from './components/QuizPanelShell';
import { useQuizPanelLayout } from './hooks/useQuizPanelLayout';
import {
  DEFAULT_STATION_DURATION_SEC,
  STATION_META,
  type LateOrderPolicy,
  type OsceCase,
  type StationNumber,
} from './types/osce';
import {
  deleteCustomCase,
  downloadJson,
  isValidOsceCase,
  loadOsceStore,
  saveOsceStore,
  upsertCustomCase,
  type OsceStore,
} from './utils/osceStorage';

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const LATE_POLICY_META: Record<LateOrderPolicy, { label: string; desc: string }> = {
  deduct: {
    label: 'Trừ điểm',
    desc: 'Khi lỡ quên bước rồi nhắn lại hỏi bù: vẫn ghi nhận nhưng trừ điểm theo tỉ lệ/mức cấu hình.',
  },
  ignore: {
    label: 'Bỏ qua',
    desc: 'Bệnh nhân vẫn trả lời để giữ mạch giao tiếp, nhưng mục hỏi muộn tính 0 điểm.',
  },
  full: {
    label: 'Tính đủ',
    desc: 'Vẫn cộng đủ điểm mục khi hỏi bù trước khi hết giờ (chỉ ghi chú lệch thứ tự).',
  },
};

export default function App() {
  const stageRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panelLayout = useQuizPanelLayout();

  const [store, setStore] = useState<OsceStore>(() => loadOsceStore());
  const [selectedStation, setSelectedStation] = useState<StationNumber>(1);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true,
  );

  // Timer 06:00 (360s) countdown state
  const [remainingSec, setRemainingSec] = useState<number>(DEFAULT_STATION_DURATION_SEC);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [draftMessage, setDraftMessage] = useState<string>('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setNotice({
            kind: 'info',
            text: 'Đã hết 06:00. Khi tích hợp bộ chấm ở Đợt 1–2, biên bản xem lại sẽ tự mở tại đây.',
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const stationCases = useMemo(
    () => store.customCases.filter((c) => c.station === selectedStation),
    [store.customCases, selectedStation],
  );

  const activeCase: OsceCase | null = useMemo(
    () => stationCases.find((c) => c.caseId === activeCaseId) ?? stationCases[0] ?? null,
    [stationCases, activeCaseId],
  );

  const effectiveDockMode = isDesktop
    ? panelLayout.dockMode
    : panelLayout.dockMode === 'side'
      ? 'bottom'
      : panelLayout.dockMode;

  const { rubricConfig } = store;

  const updateRubricConfig = (patch: Partial<OsceStore['rubricConfig']>) => {
    setStore((prev) => {
      const next: OsceStore = {
        ...prev,
        updatedAt: new Date().toISOString(),
        rubricConfig: { ...prev.rubricConfig, ...patch },
      };
      saveOsceStore(next);
      return next;
    });
  };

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
      setActiveCaseId(parsed.caseId);
      setRemainingSec(parsed.durationSec || DEFAULT_STATION_DURATION_SEC);
      setTimerRunning(false);
      setNotice({ kind: 'ok', text: `Đã nhập tình huống "${parsed.title}" (Trạm ${parsed.station}).` });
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
                stage: `[Tên bước theo bảng kiểm Trạm ${station}]`,
                order: 1,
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
            ],
      sourceFile: '',
    };
    downloadJson(`pom1-station${station}-template.json`, template);
  };

  const handleDeleteCase = (caseId: string) => {
    const nextStore = deleteCustomCase(store, caseId);
    setStore(nextStore);
    if (activeCaseId === caseId) setActiveCaseId(null);
    setNotice({ kind: 'info', text: 'Đã xóa tình huống khỏi bộ nhớ cục bộ.' });
  };

  const handleSendDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftMessage.trim()) return;
    setNotice({
      kind: 'info',
      text: 'Khung UI đã sẵn sàng. Engine chọn lọc đa ý (answerIdeaMatcher.ts) & bộ chấm thứ tự (rubricScorer.ts) sẽ ghép từ gói Gemini Web Đợt 1.',
    });
    setDraftMessage('');
  };

  const timerToneClass =
    remainingSec <= 30
      ? 'border-rose-500/50 bg-rose-500/15 text-rose-200'
      : remainingSec <= 60
        ? 'border-amber-500/50 bg-amber-500/15 text-amber-200'
        : 'border-slate-700 bg-[#0b0f17] text-slate-100';

  const stationMeta = STATION_META[selectedStation];

  return (
    <div className="flex h-dvh w-full flex-col overflow-hidden bg-[#0b0f17] text-slate-100">
      {/* Header */}
      <header className="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#7DD1FF]/15 text-[#7DD1FF] ring-1 ring-[#7DD1FF]/40">
            <Stethoscope className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-100">
              POM 1 OSCE
            </h1>
            <p className="hidden truncate text-[10px] text-slate-400 sm:block">
              Chạy trạm giao tiếp Bác sĩ · Bệnh nhân · Chỉ gõ tự do
            </p>
          </div>
        </div>

        {/* Countdown 06:00 + Hints toggle + Settings panel button */}
        <div className="flex items-center gap-1.5">
          <div
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-xs font-bold ${timerToneClass}`}
            title="Đồng hồ đếm ngược mặc định 6 phút (360 giây)"
          >
            <Clock className="h-3.5 w-3.5" />
            <span>{formatCountdown(remainingSec)}</span>
            <button
              type="button"
              onClick={() => setTimerRunning((v) => !v)}
              disabled={remainingSec === 0}
              aria-label={timerRunning ? 'Tạm dừng đồng hồ' : 'Bắt đầu đếm ngược'}
              className="rounded p-0.5 hover:bg-white/10 disabled:opacity-40"
            >
              {timerRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setRemainingSec(activeCase?.durationSec ?? DEFAULT_STATION_DURATION_SEC);
              }}
              aria-label="Đặt lại đồng hồ 06:00"
              className="rounded p-0.5 hover:bg-white/10"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => updateRubricConfig({ hintsEnabled: !rubricConfig.hintsEnabled })}
            aria-pressed={rubricConfig.hintsEnabled}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
              rubricConfig.hintsEnabled
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-[#7DD1FF]/50'
            }`}
          >
            {rubricConfig.hintsEnabled ? (
              <Eye className="h-3.5 w-3.5" />
            ) : (
              <EyeOff className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Gợi ý:</span>
            <span>{rubricConfig.hintsEnabled ? 'BẬT' : 'TẮT'}</span>
          </button>

          {!panelOpen && (
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2 py-1 text-[11px] font-semibold text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Bảng kiểm</span>
            </button>
          )}
        </div>
      </header>

      {/* Station tabs bar */}
      <nav className="no-scrollbar flex shrink-0 items-center justify-between gap-2 overflow-x-auto border-b border-slate-800 bg-[#0f1623]/70 px-3 py-1.5">
        <div className="flex shrink-0 items-center gap-1.5">
          {([1, 2, 3] as StationNumber[]).map((st) => {
            const count = store.customCases.filter((c) => c.station === st).length;
            const active = selectedStation === st;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setSelectedStation(st);
                  setActiveCaseId(null);
                  setTimerRunning(false);
                  setRemainingSec(DEFAULT_STATION_DURATION_SEC);
                }}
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

        <div className="flex shrink-0 items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportCaseFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => handleDownloadTemplate(selectedStation)}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Tải khuôn mẫu Trạm {selectedStation}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#7DD1FF]/40 bg-[#7DD1FF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#7DD1FF] hover:bg-[#7DD1FF]/20"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Nhập JSON ca</span>
          </button>
        </div>
      </nav>

      {/* Main split area with movable QuizPanelShell */}
      <section
        ref={stageRef}
        className={`relative flex min-h-0 flex-1 overflow-hidden ${
          panelOpen && effectiveDockMode === 'side' ? 'flex-row' : 'flex-col'
        }`}
      >
        {/* Roleplay stage (typing-only) */}
        <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:p-4">
            {notice && (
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
            )}

            {/* Honest Station Banner */}
            <div className="rounded-2xl border border-slate-800 bg-[#0f1623] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-100">{stationMeta.label}</h2>
                  <p className="mt-1 text-xs text-slate-400">{stationMeta.description}</p>
                </div>
                <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  Khung UI sẵn sàng · Chờ bảng kiểm gốc
                </span>
              </div>

              {selectedStation === 3 && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/35 bg-amber-950/30 p-3 text-xs text-amber-100">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div>
                    <strong>[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]</strong>{' '}
                    — Vui lòng cung cấp yêu cầu và bảng kiểm Trạm 3 để nạp đúng dữ liệu.
                  </div>
                </div>
              )}
            </div>

            {/* Imported cases list or honest empty state */}
            {stationCases.length > 0 ? (
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Tình huống đã nạp ({stationCases.length})
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {stationCases.map((c) => {
                    const isSelected = activeCase?.caseId === c.caseId;
                    return (
                      <div
                        key={c.caseId}
                        className={`flex items-start justify-between gap-2 rounded-xl border p-3 transition ${
                          isSelected
                            ? 'border-[#7DD1FF]/60 bg-[#7DD1FF]/10'
                            : 'border-slate-800 bg-[#0f1623] hover:border-slate-700'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveCaseId(c.caseId);
                            setTimerRunning(false);
                            setRemainingSec(c.durationSec || DEFAULT_STATION_DURATION_SEC);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-semibold text-slate-100">
                            {c.title}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {c.facts.length} mục bảng kiểm · {formatCountdown(c.durationSec)}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCase(c.caseId)}
                          title="Xóa tình huống"
                          className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700/80 bg-[#0f1623]/40 px-4 py-10 text-center">
                <FileJson className="h-8 w-8 text-slate-500" />
                <p className="mt-2 text-xs font-semibold text-slate-200">
                  Chưa có tình huống nào cho Trạm {selectedStation}
                </p>
                <p className="mt-1 max-w-md text-[11px] text-slate-400">
                  Repo giữ trống để tuân thủ quy tắc trung thực y khoa (không tạo ca bệnh giả). Bạn có thể tải khuôn mẫu JSON phía trên hoặc gửi bảng kiểm gốc để nạp vào.
                </p>
              </div>
            )}

            {/* Active case preview bubble */}
            {activeCase && (
              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-[#7DD1FF]">
                  Bệnh nhân · {activeCase.patientProfile.displayName}
                </div>
                <p className="mt-1 text-xs text-slate-200">
                  {activeCase.patientProfile.openingLine}
                </p>
              </div>
            )}
          </div>

          {/* Typing-only input bar (NO MCQ, NO letter slots) */}
          <form
            onSubmit={handleSendDraft}
            className="flex shrink-0 items-end gap-2 border-t border-slate-800 bg-[#0f1623] p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]"
          >
            <textarea
              rows={2}
              value={draftMessage}
              onChange={(e) => setDraftMessage(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSendDraft(e);
                }
              }}
              placeholder="Đóng vai Bác sĩ: gõ câu hỏi / lời tư vấn (hỗ trợ gõ gộp nhiều ý, Enter để gửi)..."
              className="min-h-[44px] flex-1 resize-none rounded-xl border border-slate-700 bg-[#0b0f17] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
            />
            <button
              type="submit"
              disabled={!draftMessage.trim() || remainingSec === 0}
              className="inline-flex h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#7DD1FF] px-3.5 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Gửi</span>
            </button>
          </form>
        </main>

        {/* Movable QuizPanelShell (Side / Bottom / Float) */}
        {panelOpen && (
          <QuizPanelShell
            dockMode={panelLayout.dockMode}
            effectiveDockMode={effectiveDockMode}
            collapsed={panelLayout.collapsed}
            sideWidth={panelLayout.sideWidth}
            bottomHeight={panelLayout.bottomHeight}
            floatRect={panelLayout.floatRect}
            containerRef={stageRef}
            title="Cấu hình & Bảng kiểm"
            compactSummary={`Trạm ${selectedStation} · ${formatCountdown(remainingSec)}`}
            onChangeDockMode={panelLayout.setDockMode}
            onToggleCollapsed={panelLayout.toggleCollapsed}
            onResizeSide={panelLayout.setSideWidth}
            onResizeBottom={panelLayout.setBottomHeight}
            onChangeFloatRect={panelLayout.setFloatRect}
            onResetLayout={panelLayout.resetPanelLayout}
            onClose={() => setPanelOpen(false)}
            closeTitle="Ẩn khung bảng kiểm"
          >
            <div className="space-y-4 text-xs">
              {/* Late order recovery policy */}
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Khi lỡ quên bước rồi nhắn lại hỏi bù
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-[#0b0f17] p-1">
                  {(['deduct', 'ignore', 'full'] as LateOrderPolicy[]).map((policy) => {
                    const active = rubricConfig.latePolicy === policy;
                    return (
                      <button
                        key={policy}
                        type="button"
                        onClick={() => updateRubricConfig({ latePolicy: policy })}
                        className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
                          active
                            ? 'bg-[#7DD1FF]/20 text-[#7DD1FF] ring-1 ring-[#7DD1FF]/60'
                            : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                        }`}
                      >
                        {LATE_POLICY_META[policy].label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] leading-relaxed text-slate-400">
                  {LATE_POLICY_META[rubricConfig.latePolicy].desc}
                </p>

                {rubricConfig.latePolicy === 'deduct' && (
                  <label className="block space-y-1 rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-300">Tỉ lệ trừ mặc định (tự chỉnh theo rubric)</span>
                      <span className="font-mono font-bold text-[#7DD1FF]">
                        -{Math.round(rubricConfig.defaultLatePenaltyRatio * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={Math.round(rubricConfig.defaultLatePenaltyRatio * 100)}
                      onChange={(e) =>
                        updateRubricConfig({
                          defaultLatePenaltyRatio: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-[#7DD1FF]"
                    />
                    <span className="block text-[10px] text-slate-500">
                      Giá trị này là cấu hình tạm; sẽ dùng đúng mức trừ từ bảng kiểm POM 1 gốc nếu có.
                    </span>
                  </label>
                )}
              </div>

              {/* Multi-intent toggle */}
              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
                <label className="flex cursor-pointer items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-slate-200">
                    Lọc nhiều ý trong 1 tin nhắn
                  </span>
                  <input
                    type="checkbox"
                    checked={rubricConfig.allowMultiIntentPerMessage}
                    onChange={(e) =>
                      updateRubricConfig({ allowMultiIntentPerMessage: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#7DD1FF]"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Ngưỡng khớp ý (matchThreshold)</span>
                    <span className="font-mono text-slate-200">
                      {rubricConfig.matchThreshold.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={90}
                    step={5}
                    value={Math.round(rubricConfig.matchThreshold * 100)}
                    onChange={(e) =>
                      updateRubricConfig({ matchThreshold: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-[#7DD1FF]"
                  />
                </label>
              </div>

              {/* Checklist preview governed by Hints toggle */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Bảng kiểm Trạm {selectedStation}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {activeCase ? `${activeCase.facts.length} mục` : '0 mục'}
                  </span>
                </div>

                {!rubricConfig.hintsEnabled ? (
                  <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-[11px] text-slate-400">
                    Gợi ý đang <strong className="text-slate-200">TẮT</strong> để sát điều kiện chạy trạm thật. Bật nút <strong>Gợi ý</strong> trên thanh tiêu đề nếu muốn xem các bước/câu hỏi mẫu.
                  </div>
                ) : activeCase && activeCase.facts.length > 0 ? (
                  <ul className="space-y-1.5">
                    {[...activeCase.facts]
                      .sort((a, b) => a.order - b.order)
                      .map((f) => (
                        <li
                          key={f.id}
                          className="rounded-lg border border-slate-800 bg-[#0b0f17] px-2.5 py-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-slate-200">
                            <span className="truncate">
                              #{f.order} · {f.stage}
                            </span>
                            {f.required && (
                              <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-0.5 text-[9px] text-[#7DD1FF]">
                                Bắt buộc
                              </span>
                            )}
                          </div>
                          {f.promptHint && (
                            <p className="mt-0.5 text-[10px] text-slate-400">{f.promptHint}</p>
                          )}
                        </li>
                      ))}
                  </ul>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-700 bg-[#0b0f17] p-3 text-[11px] text-slate-400">
                    Chưa có mục bảng kiểm nào để hiển thị.
                  </div>
                )}
              </div>
            </div>
          </QuizPanelShell>
        )}
      </section>
    </div>
  );
}

import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Play,
  Shuffle,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEFAULT_STATION_DURATION_SEC, STATION_META } from '../types/osce';
import type { OsceCase, StationNumber } from '../types/osce';
import { formatClockSec } from '../utils/caseEngine';
import {
  isSoundEnabled,
  playStationChime,
  setSoundEnabled,
  unlockStationAudio,
} from '../utils/stationChime';

export type CircuitRestDurationSec = 0 | 30 | 60;

export interface CircuitLeg {
  station: StationNumber;
  caseId: string;
  caseItem: OsceCase;
  durationSec: number;
  selectionMode: 'random' | 'manual';
}

export interface CircuitSkippedStation {
  station: StationNumber;
  reason: 'no_cases' | 'user_skipped';
}

export interface CircuitPlan {
  id: string;
  createdAt: string;
  legs: CircuitLeg[];
  skippedStations: CircuitSkippedStation[];
  restDurationSec: CircuitRestDurationSec;
  soundEnabled: boolean;
}

export interface ExamCircuitModalProps {
  isOpen: boolean;
  cases: OsceCase[];
  onClose: () => void;
  onStartCircuit: (plan: CircuitPlan) => void;
  defaultRestDurationSec?: CircuitRestDurationSec;
}

export interface ExamCircuitStatusBarProps {
  plan: CircuitPlan;
  currentLegIndex: number;
  /** Nếu > 0, hiển thị trạng thái đếm ngược nghỉ chuyển trạm giữa 2 chặng. */
  restRemainingSec?: number | null;
  /** Đánh dấu chặng cuối đã hoàn thành để đổi nhãn nút sang "Hoàn tất chuỗi". */
  isLastLegComplete?: boolean;
  onNextStation: () => void;
  onExitCircuit: () => void;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
}

const STATION_ORDER: readonly StationNumber[] = [1, 2, 3];
const REST_OPTIONS: readonly { value: CircuitRestDurationSec; label: string; hint: string }[] = [
  { value: 0, label: '0s', hint: 'Vào ngay' },
  { value: 30, label: '30s', hint: 'Mặc định' },
  { value: 60, label: '60s', hint: 'Thư thả' },
];

type StationSelectionValue = 'random' | 'skip' | string;

function createCircuitId(): string {
  return `circuit_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getSafeDurationSec(caseItem: OsceCase): number {
  return Number.isFinite(caseItem.durationSec) && caseItem.durationSec > 0
    ? caseItem.durationSec
    : DEFAULT_STATION_DURATION_SEC;
}

export function ExamCircuitModal({
  isOpen,
  cases,
  onClose,
  onStartCircuit,
  defaultRestDurationSec = 30,
}: ExamCircuitModalProps) {
  const casesByStation = useMemo<Record<StationNumber, OsceCase[]>>(() => {
    const grouped: Record<StationNumber, OsceCase[]> = { 1: [], 2: [], 3: [] };
    for (const item of cases) {
      if (item.station === 1 || item.station === 2 || item.station === 3) {
        grouped[item.station].push(item);
      }
    }
    return grouped;
  }, [cases]);

  const [selections, setSelections] = useState<Record<StationNumber, StationSelectionValue>>({
    1: 'random',
    2: 'random',
    3: 'random',
  });
  const [restDurationSec, setRestDurationSec] =
    useState<CircuitRestDurationSec>(defaultRestDurationSec);
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());

  // Đồng bộ lại trạng thái khi mở modal hoặc danh sách ca bệnh thay đổi
  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setSoundOn(isSoundEnabled());
    setRestDurationSec(defaultRestDurationSec);
    setSelections((prev) => {
      const next: Record<StationNumber, StationSelectionValue> = { ...prev };
      for (const station of STATION_ORDER) {
        const available = casesByStation[station];
        if (available.length === 0) {
          next[station] = 'skip';
        } else if (
          prev[station] !== 'random' &&
          prev[station] !== 'skip' &&
          !available.some((c) => c.caseId === prev[station])
        ) {
          next[station] = 'random';
        } else if (prev[station] === 'skip' && available.length > 0) {
          next[station] = 'random';
        }
      }
      return next;
    });
  }, [isOpen, casesByStation, defaultRestDurationSec]);

  // Đóng modal bằng phím Escape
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

  const summary = useMemo(() => {
    let activeStationCount = 0;
    let totalStationSec = 0;
    const skippedLabels: string[] = [];

    for (const station of STATION_ORDER) {
      const available = casesByStation[station];
      const choice = selections[station];

      if (available.length === 0 || choice === 'skip') {
        skippedLabels.push(`Trạm ${station}`);
        continue;
      }

      activeStationCount += 1;
      if (choice === 'random') {
        totalStationSec += DEFAULT_STATION_DURATION_SEC;
      } else {
        const picked = available.find((c) => c.caseId === choice);
        totalStationSec += picked ? getSafeDurationSec(picked) : DEFAULT_STATION_DURATION_SEC;
      }
    }

    const totalRestSec = activeStationCount > 1 ? (activeStationCount - 1) * restDurationSec : 0;
    return {
      activeStationCount,
      estimatedTotalSec: totalStationSec + totalRestSec,
      skippedLabels,
    };
  }, [casesByStation, restDurationSec, selections]);

  if (!isOpen) {
    return null;
  }

  const handleToggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) {
      unlockStationAudio();
    }
  };

  const handlePreviewChime = () => {
    unlockStationAudio();
    playStationChime('transition', { force: true });
  };

  const handleStart = () => {
    if (summary.activeStationCount === 0) {
      return;
    }

    unlockStationAudio();
    setSoundEnabled(soundOn);

    const legs: CircuitLeg[] = [];
    const skippedStations: CircuitSkippedStation[] = [];

    for (const station of STATION_ORDER) {
      const available = casesByStation[station];
      const choice = selections[station];

      if (available.length === 0) {
        skippedStations.push({ station, reason: 'no_cases' });
        continue;
      }

      if (choice === 'skip') {
        skippedStations.push({ station, reason: 'user_skipped' });
        continue;
      }

      let pickedCase: OsceCase | undefined;
      let selectionMode: 'random' | 'manual' = 'manual';

      if (choice === 'random') {
        const randomIndex = Math.floor(Math.random() * available.length);
        pickedCase = available[randomIndex];
        selectionMode = 'random';
      } else {
        pickedCase = available.find((c) => c.caseId === choice) ?? available[0];
        selectionMode = 'manual';
      }

      if (!pickedCase) {
        skippedStations.push({ station, reason: 'no_cases' });
        continue;
      }

      legs.push({
        station,
        caseId: pickedCase.caseId,
        caseItem: pickedCase,
        durationSec: getSafeDurationSec(pickedCase),
        selectionMode,
      });
    }

    if (legs.length === 0) {
      return;
    }

    const plan: CircuitPlan = {
      id: createCircuitId(),
      createdAt: new Date().toISOString(),
      legs,
      skippedStations,
      restDurationSec,
      soundEnabled: soundOn,
    };

    onStartCircuit(plan);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="exam-circuit-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-[#0b0f17] text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800/90 bg-[#0f1623] px-4 py-3.5 sm:px-5">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#7DD1FF]/30 bg-[#7DD1FF]/10 px-2.5 py-0.5 text-xs font-medium text-[#7DD1FF]">
              <Timer className="h-3.5 w-3.5" aria-hidden="true" />
              Chế độ phòng thi thật • {formatClockSec(DEFAULT_STATION_DURATION_SEC)}/trạm
            </div>
            <h2
              id="exam-circuit-modal-title"
              className="mt-1.5 text-lg font-semibold text-slate-50"
            >
              Chạy liên hoàn 3 trạm POM 1
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Thi nối tiếp từng trạm theo thời gian thực. Trạm chưa có dữ liệu gốc sẽ tự động bỏ qua.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ cấu hình chạy trạm"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-800 bg-[#0b0f17] text-slate-400 transition-colors hover:border-slate-700 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Danh sách 3 trạm */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              Chọn tình huống cho từng trạm
            </h3>

            {STATION_ORDER.map((station) => {
              const meta = STATION_META[station];
              const available = casesByStation[station];
              const hasCases = available.length > 0;
              const currentSelection = selections[station];
              const selectedCase =
                hasCases && currentSelection !== 'random' && currentSelection !== 'skip'
                  ? available.find((c) => c.caseId === currentSelection)
                  : undefined;

              return (
                <div
                  key={station}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    hasCases && currentSelection !== 'skip'
                      ? 'border-slate-700/80 bg-[#0f1623]'
                      : 'border-slate-800/80 bg-[#0f1623]/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-md bg-[#7DD1FF]/15 px-2 py-0.5 text-xs font-semibold text-[#7DD1FF]">
                          Trạm {station}
                        </span>
                        <span className="truncate text-sm font-medium text-slate-100">
                          {meta.label}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{meta.description}</p>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        hasCases
                          ? 'bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-500/30'
                          : 'bg-amber-500/10 text-amber-300 ring-1 ring-amber-500/30'
                      }`}
                    >
                      {hasCases ? `${available.length} ca sẵn sàng` : '0 ca bệnh'}
                    </span>
                  </div>

                  {!hasCases ? (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                      <span>Chưa có ca bệnh — sẽ bỏ qua trạm này</span>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-2">
                      <label htmlFor={`circuit-station-${station}`} className="sr-only">
                        Chọn ca cho Trạm {station}
                      </label>
                      <select
                        id={`circuit-station-${station}`}
                        value={currentSelection}
                        onChange={(event) => {
                          const value = event.target.value;
                          setSelections((prev) => ({ ...prev, [station]: value }));
                        }}
                        className="min-h-[44px] w-full rounded-xl border border-slate-700 bg-[#0b0f17] px-3 text-sm text-slate-100 focus:border-[#7DD1FF] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD1FF]/40"
                      >
                        <option value="random">
                          Ngẫu nhiên ({available.length} ca có sẵn)
                        </option>
                        {available.map((item) => (
                          <option key={item.caseId} value={item.caseId}>
                            {item.title} — {formatClockSec(getSafeDurationSec(item))}
                          </option>
                        ))}
                        <option value="skip">Bỏ qua trạm này</option>
                      </select>

                      {currentSelection === 'random' && (
                        <p className="flex items-center gap-1.5 text-xs text-slate-400">
                          <Shuffle className="h-3.5 w-3.5 text-[#7DD1FF]" aria-hidden="true" />
                          Hệ thống tự động bốc ngẫu nhiên 1 ca trong Trạm {station} khi bắt đầu.
                        </p>
                      )}

                      {selectedCase && (
                        <p className="text-xs text-slate-400">
                          Người bệnh:{' '}
                          <span className="text-slate-200">
                            {selectedCase.patientProfile.displayName}
                          </span>{' '}
                          • Thời lượng:{' '}
                          <span className="text-[#7DD1FF]">
                            {formatClockSec(getSafeDurationSec(selectedCase))}
                          </span>
                        </p>
                      )}

                      {currentSelection === 'skip' && (
                        <p className="text-xs text-slate-500">
                          Trạm {station} sẽ được bỏ qua trong lượt chạy liên hoàn này.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Cấu hình thời gian nghỉ & âm báo */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Thời gian nghỉ chuyển trạm */}
            <div className="rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                <Clock className="h-3.5 w-3.5 text-[#7DD1FF]" aria-hidden="true" />
                Nghỉ chuyển trạm
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Khoảng nghỉ đọc đề trước khi vào trạm tiếp theo.
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {REST_OPTIONS.map((option) => {
                  const isActive = restDurationSec === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setRestDurationSec(option.value)}
                      className={`flex min-h-[44px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 text-center transition-colors ${
                        isActive
                          ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-[#7DD1FF]'
                          : 'border-slate-700/80 bg-[#0b0f17] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="text-sm font-semibold">{option.label}</span>
                      <span className="text-[10px] opacity-80">{option.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Chuông âm báo */}
            <div className="rounded-xl border border-slate-800 bg-[#0f1623] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-slate-300 uppercase">
                  {soundOn ? (
                    <Volume2 className="h-3.5 w-3.5 text-[#7DD1FF]" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                  )}
                  Chuông âm báo
                </div>

                <button
                  type="button"
                  onClick={handlePreviewChime}
                  className="rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF]"
                >
                  Nghe thử
                </button>
              </div>

              <p className="mt-1 text-xs text-slate-400">
                Báo nhẹ ở mốc 01:00, 00:30, hết giờ (00:00) và khi chuyển trạm.
              </p>

              <button
                type="button"
                role="switch"
                aria-checked={soundOn}
                onClick={handleToggleSound}
                className={`mt-3 flex min-h-[44px] w-full items-center justify-between rounded-xl border px-3 transition-colors ${
                  soundOn
                    ? 'border-[#7DD1FF]/60 bg-[#7DD1FF]/10 text-slate-100'
                    : 'border-slate-700/80 bg-[#0b0f17] text-slate-400'
                }`}
              >
                <span className="text-sm font-medium">
                  {soundOn ? 'Đang bật chuông phòng thi' : 'Đang tắt âm báo'}
                </span>
                <span
                  className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
                    soundOn ? 'bg-[#7DD1FF]' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-[#0b0f17] transition-transform ${
                      soundOn ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-800/90 bg-[#0f1623] px-4 py-3.5 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-400">
              {summary.activeStationCount > 0 ? (
                <>
                  <span className="font-semibold text-slate-200">
                    {summary.activeStationCount} trạm hoạt động
                  </span>{' '}
                  • Dự kiến{' '}
                  <span className="font-semibold text-[#7DD1FF]">
                    {formatClockSec(summary.estimatedTotalSec)}
                  </span>
                  {summary.skippedLabels.length > 0 && (
                    <span className="block text-[11px] text-slate-500">
                      Bỏ qua: {summary.skippedLabels.join(', ')}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-amber-300">
                  Cần ít nhất 1 trạm có ca bệnh để bắt đầu chạy liên hoàn.
                </span>
              )}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl border border-slate-700 bg-[#0b0f17] px-4 text-sm font-medium text-slate-300 transition-colors hover:border-slate-600 hover:text-slate-100"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleStart}
                disabled={summary.activeStationCount === 0}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#7DD1FF] px-5 text-sm font-semibold text-[#0b0f17] transition-colors hover:bg-[#99dcff] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                Bắt đầu chạy trạm
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ExamCircuitStatusBar({
  plan,
  currentLegIndex,
  restRemainingSec = null,
  isLastLegComplete = false,
  onNextStation,
  onExitCircuit,
  soundEnabled,
  onToggleSound,
}: ExamCircuitStatusBarProps) {
  const [localSoundOn, setLocalSoundOn] = useState<boolean>(() =>
    typeof soundEnabled === 'boolean' ? soundEnabled : plan.soundEnabled,
  );

  useEffect(() => {
    setLocalSoundOn(plan.soundEnabled);
  }, [plan.id, plan.soundEnabled]);

  const effectiveSoundOn = typeof soundEnabled === 'boolean' ? soundEnabled : localSoundOn;
  const totalLegs = plan.legs.length;

  if (totalLegs === 0) {
    return null;
  }

  const safeIndex = Math.min(Math.max(currentLegIndex, 0), totalLegs - 1);
  const currentLeg = plan.legs[safeIndex];
  if (!currentLeg) {
    return null;
  }
  const isFinalLeg = safeIndex >= totalLegs - 1;
  const isResting = typeof restRemainingSec === 'number' && restRemainingSec > 0;

  const handleSoundButtonClick = () => {
    const next = !effectiveSoundOn;
    setLocalSoundOn(next);
    setSoundEnabled(next);
    if (next) {
      unlockStationAudio();
    }
    onToggleSound?.(next);
  };

  const nextButtonLabel = isResting
    ? 'Vào trạm ngay'
    : isFinalLeg
      ? isLastLegComplete
        ? 'Hoàn tất chuỗi'
        : 'Kết thúc chuỗi'
      : 'Chuyển trạm tiếp';

  return (
    <div
      role="region"
      aria-label="Thanh tiến độ chạy liên hoàn các trạm OSCE"
      className="rounded-2xl border border-[#7DD1FF]/30 bg-[#0f1623] px-3.5 py-2.5 text-slate-100 shadow-lg"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        {/* Bên trái: tiến độ & thông tin trạm hiện tại */}
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#7DD1FF]/15 px-2.5 py-1 text-xs font-semibold text-[#7DD1FF]">
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
            Chặng {safeIndex + 1}/{totalLegs}
          </span>

          {/* Dải chấm tiến độ các trạm */}
          <div className="flex items-center gap-1" aria-hidden="true">
            {plan.legs.map((leg, idx) => {
              const isDone = idx < safeIndex || (idx === safeIndex && isLastLegComplete);
              const isCurrent = idx === safeIndex && !isLastLegComplete;
              return (
                <span
                  key={`${leg.station}-${leg.caseId}-${idx}`}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                    isDone
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : isCurrent
                        ? 'bg-[#7DD1FF] text-[#0b0f17]'
                        : 'bg-[#0b0f17] text-slate-400'
                  }`}
                >
                  {isDone && <CheckCircle2 className="h-3 w-3" />}
                  T{leg.station}
                </span>
              );
            })}
          </div>

          <div className="min-w-0 truncate text-xs text-slate-300">
            <span className="font-medium text-slate-100">
              {STATION_META[currentLeg.station].label}:
            </span>{' '}
            <span className="text-slate-400">{currentLeg.caseItem.title}</span>
          </div>

          {isResting && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-200">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Nghỉ chuyển trạm: {formatClockSec(restRemainingSec)}
            </span>
          )}
        </div>

        {/* Bên phải: âm thanh + nút điều hướng */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleSoundButtonClick}
            title={effectiveSoundOn ? 'Tắt chuông âm báo' : 'Bật chuông âm báo'}
            aria-label={effectiveSoundOn ? 'Tắt chuông âm báo' : 'Bật chuông âm báo'}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-slate-700 bg-[#0b0f17] text-slate-300 transition-colors hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF]"
          >
            {effectiveSoundOn ? (
              <Volume2 className="h-4 w-4 text-[#7DD1FF]" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onNextStation}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#7DD1FF] px-3.5 text-xs font-semibold text-[#0b0f17] transition-colors hover:bg-[#99dcff] sm:text-sm"
          >
            {nextButtonLabel}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onExitCircuit}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-[#0b0f17] px-3.5 text-xs font-medium text-slate-300 transition-colors hover:border-rose-400/60 hover:text-rose-300 sm:text-sm"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Thoát chuỗi
          </button>
        </div>
      </div>
    </div>
  );
}

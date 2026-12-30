export type StationChimeKind = 'one_min' | 'thirty_sec' | 'timeout' | 'transition';

export interface PlayStationChimeOptions {
  /** Bỏ qua cờ tắt âm trong localStorage (hữu ích cho nút "Nghe thử"). */
  force?: boolean;
}

const SOUND_STORAGE_KEY = 'pom1_osce_sound_enabled_v1';

let fallbackSoundEnabled = true;
let sharedAudioContext: AudioContext | null = null;

interface WindowWithWebkitAudio extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface ToneSpec {
  frequency: number;
  startOffsetSec: number;
  durationSec: number;
  gain: number;
  type: OscillatorType;
  harmonicFrequency?: number;
  harmonicGain?: number;
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithWebkitAudio;
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  try {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) {
      return null;
    }

    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new AudioCtx();
    }

    return sharedAudioContext;
  } catch {
    return null;
  }
}

/**
 * Kiểm tra trạng thái bật/tắt âm báo trạm thi (mặc định: true).
 * An toàn với môi trường không có localStorage (SSR/jsdom/chế độ ẩn danh).
 */
export function isSoundEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return fallbackSoundEnabled;
    }
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    if (raw === null) {
      return fallbackSoundEnabled;
    }
    const parsed = raw === 'true';
    fallbackSoundEnabled = parsed;
    return parsed;
  } catch {
    return fallbackSoundEnabled;
  }
}

/**
 * Lưu trạng thái bật/tắt âm báo trạm thi vào localStorage.
 */
export function setSoundEnabled(enabled: boolean): void {
  fallbackSoundEnabled = enabled;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
    }
  } catch {
    // Bỏ qua nếu localStorage bị chặn bởi trình duyệt
  }
}

/**
 * Mở khóa AudioContext trong một sự kiện chạm/click của người dùng
 * để các mốc cảnh báo tự động (01:00, 00:30, 00:00) phát được ổn định.
 */
export function unlockStationAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      return;
    }
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {
        // Không ném lỗi khi trình duyệt vẫn chặn autoplay
      });
    }
  } catch {
    // Bỏ qua an toàn trên môi trường không hỗ trợ Web Audio API
  }
}

function getTonePattern(kind: StationChimeKind): ToneSpec[] {
  switch (kind) {
    case 'one_min':
      // 1 bíp nhẹ cảnh báo còn 1 phút
      return [
        {
          frequency: 880,
          startOffsetSec: 0,
          durationSec: 0.18,
          gain: 0.16,
          type: 'sine',
        },
      ];
    case 'thirty_sec':
      // 2 bíp ngắn cảnh báo còn 30 giây
      return [
        {
          frequency: 987.77,
          startOffsetSec: 0,
          durationSec: 0.12,
          gain: 0.18,
          type: 'sine',
        },
        {
          frequency: 987.77,
          startOffsetSec: 0.19,
          durationSec: 0.12,
          gain: 0.18,
          type: 'sine',
        },
      ];
    case 'timeout':
      // 3 tiếng chuông dài rõ báo hết giờ trạm
      return [
        {
          frequency: 783.99,
          startOffsetSec: 0,
          durationSec: 0.32,
          gain: 0.22,
          type: 'triangle',
          harmonicFrequency: 1567.98,
          harmonicGain: 0.06,
        },
        {
          frequency: 783.99,
          startOffsetSec: 0.42,
          durationSec: 0.32,
          gain: 0.22,
          type: 'triangle',
          harmonicFrequency: 1567.98,
          harmonicGain: 0.06,
        },
        {
          frequency: 659.25,
          startOffsetSec: 0.84,
          durationSec: 0.46,
          gain: 0.24,
          type: 'triangle',
          harmonicFrequency: 1318.51,
          harmonicGain: 0.07,
        },
      ];
    case 'transition':
      // 1 âm chuyển trạm êm
      return [
        {
          frequency: 523.25,
          startOffsetSec: 0,
          durationSec: 0.42,
          gain: 0.15,
          type: 'sine',
          harmonicFrequency: 783.99,
          harmonicGain: 0.06,
        },
      ];
  }
}

function scheduleTone(ctx: AudioContext, baseTime: number, tone: ToneSpec): void {
  const startTime = baseTime + tone.startOffsetSec;
  const endTime = startTime + tone.durationSec;
  const attackTime = Math.min(0.015, tone.durationSec * 0.25);

  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();

  osc.type = tone.type;
  osc.frequency.setValueAtTime(tone.frequency, startTime);

  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(tone.gain, startTime + attackTime);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(endTime + 0.02);

  if (tone.harmonicFrequency && tone.harmonicGain) {
    const harmonicOsc = ctx.createOscillator();
    const harmonicGainNode = ctx.createGain();

    harmonicOsc.type = 'sine';
    harmonicOsc.frequency.setValueAtTime(tone.harmonicFrequency, startTime);

    harmonicGainNode.gain.setValueAtTime(0.0001, startTime);
    harmonicGainNode.gain.linearRampToValueAtTime(tone.harmonicGain, startTime + attackTime);
    harmonicGainNode.gain.exponentialRampToValueAtTime(0.0001, endTime);

    harmonicOsc.connect(harmonicGainNode);
    harmonicGainNode.connect(ctx.destination);

    harmonicOsc.start(startTime);
    harmonicOsc.stop(endTime + 0.02);
  }
}

/**
 * Phát âm báo trạm thi bằng Web Audio API (không cần file âm thanh ngoài).
 * Trả về true nếu đã lên lịch phát thành công, false nếu tắt tiếng hoặc môi trường không hỗ trợ.
 */
export function playStationChime(
  kind: StationChimeKind,
  options?: PlayStationChimeOptions,
): boolean {
  if (!options?.force && !isSoundEnabled()) {
    return false;
  }

  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) {
      return false;
    }

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx.resume().catch(() => {
        // Không ném lỗi khi autoplay chưa được cấp phép
      });
    }

    const baseTime = ctx.currentTime + 0.01;
    const tones = getTonePattern(kind);
    for (const tone of tones) {
      scheduleTone(ctx, baseTime, tone);
    }

    return true;
  } catch {
    return false;
  }
}

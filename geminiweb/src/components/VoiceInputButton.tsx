import { Mic, MicOff } from 'lucide-react';

export interface VoiceInputButtonProps {
  isSupported: boolean;
  isListening: boolean;
  disabled?: boolean;
  error?: string | null;
  interimText?: string;
  /** Nếu true, ẩn hoàn toàn nút khi trình duyệt không hỗ trợ Web Speech API. */
  hideWhenUnsupported?: boolean;
  onToggle: () => void;
  className?: string;
}

export function VoiceInputButton({
  isSupported,
  isListening,
  disabled = false,
  error = null,
  interimText = '',
  hideWhenUnsupported = false,
  onToggle,
  className = '',
}: VoiceInputButtonProps) {
  if (!isSupported && hideWhenUnsupported) {
    return null;
  }

  const isDisabled = !isSupported || disabled;

  const tooltip = !isSupported
    ? 'Trình duyệt hiện tại không hỗ trợ nhập giọng nói tiếng Việt'
    : isListening
      ? interimText
        ? `Đang nghe: "${interimText}" — nhấn để dừng`
        : 'Đang nghe tiếng Việt — nhấn để dừng'
      : error
        ? error
        : 'Nhập câu hỏi bằng giọng nói tiếng Việt (kiểm tra lại trước khi gửi)';

  const stateClasses = !isSupported
    ? 'border-slate-800 bg-[#0b0f17]/70 text-slate-500 opacity-60 cursor-not-allowed'
    : isListening
      ? 'border-rose-400/75 bg-rose-500/15 text-rose-300 shadow-[0_0_0_2px_rgba(244,63,94,0.18)] hover:bg-rose-500/20'
      : error
        ? 'border-amber-400/60 bg-[#0f1623] text-amber-300 hover:border-amber-300 hover:bg-amber-500/10'
        : 'border-slate-700/80 bg-[#0f1623] text-slate-300 hover:border-[#7DD1FF]/60 hover:bg-[#7DD1FF]/10 hover:text-[#7DD1FF]';

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={isDisabled}
      title={tooltip}
      aria-label={tooltip}
      aria-pressed={isListening}
      className={[
        'relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border px-3 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#7DD1FF]/70 disabled:cursor-not-allowed disabled:opacity-55',
        stateClasses,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {isListening && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-1 -right-1 flex h-2.5 w-2.5"
        >
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500" />
        </span>
      )}

      {!isSupported ? (
        <MicOff className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Mic
          className={`h-4 w-4 ${isListening ? 'animate-pulse text-rose-300' : ''}`}
          aria-hidden="true"
        />
      )}
    </button>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  readonly [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionResultListLike {
  readonly length: number;
  readonly [index: number]: SpeechRecognitionResultLike | undefined;
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  readonly error: string;
  readonly message?: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

export interface UseVoiceInputOptions {
  /** Ngôn ngữ nhận dạng giọng nói, mặc định tiếng Việt ('vi-VN'). */
  lang?: string;
  /** Cho phép tiếp tục nghe nhiều câu liên tiếp cho đến khi người dùng bấm dừng. */
  continuous?: boolean;
  /** Hiển thị văn bản tạm thời trong lúc người dùng đang nói. */
  interimResults?: boolean;
  /** Callback nhận đoạn văn bản đã chốt để nối vào ô nhập tự do. */
  onFinalTranscript?: (text: string) => void;
}

export interface UseVoiceInputReturn {
  isSupported: boolean;
  isListening: boolean;
  interimText: string;
  error: string | null;
  startListening: () => void;
  stopListening: () => void;
  toggleListening: () => void;
}

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithSpeechRecognition;
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function mapSpeechErrorToVietnamese(errorCode: string): string | null {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Bạn đã từ chối quyền sử dụng micro. Vui lòng cấp quyền micro trong trình duyệt rồi thử lại.';
    case 'audio-capture':
      return 'Không tìm thấy micro hoặc micro đang được ứng dụng khác sử dụng.';
    case 'no-speech':
      return 'Không nghe thấy giọng nói. Hãy nói rõ gần micro và thử lại.';
    case 'network':
      return 'Lỗi kết nối mạng khi nhận dạng giọng nói. Vui lòng kiểm tra Internet.';
    case 'language-not-supported':
      return 'Trình duyệt không hỗ trợ nhận dạng ngôn ngữ tiếng Việt.';
    case 'aborted':
      return null;
    default:
      return 'Không thể nhận dạng giọng nói lúc này. Vui lòng thử lại hoặc gõ trực tiếp.';
  }
}

export function useVoiceInput(options: UseVoiceInputOptions = {}): UseVoiceInputReturn {
  const {
    lang = 'vi-VN',
    continuous = false,
    interimResults = true,
    onFinalTranscript,
  } = options;

  const isSupported = getSpeechRecognitionConstructor() !== null;

  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const isListeningRef = useRef(false);
  const isMountedRef = useRef(true);
  const onFinalTranscriptRef = useRef<((text: string) => void) | undefined>(onFinalTranscript);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const cleanupRecognition = useCallback((shouldAbort: boolean) => {
    const instance = recognitionRef.current;
    if (!instance) {
      return;
    }

    instance.onstart = null;
    instance.onend = null;
    instance.onerror = null;
    instance.onresult = null;

    if (shouldAbort) {
      try {
        instance.abort();
      } catch {
        // Bỏ qua lỗi khi phiên nhận dạng đã dừng trước đó
      }
    }

    recognitionRef.current = null;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isListeningRef.current = false;
      cleanupRecognition(true);
    };
  }, [cleanupRecognition]);

  const stopListening = useCallback(() => {
    const instance = recognitionRef.current;
    isListeningRef.current = false;

    if (isMountedRef.current) {
      setIsListening(false);
      setInterimText('');
    }

    if (!instance) {
      return;
    }

    try {
      instance.stop();
    } catch {
      cleanupRecognition(true);
    }
  }, [cleanupRecognition]);

  const startListening = useCallback(() => {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      if (isMountedRef.current) {
        setError('Trình duyệt hiện tại không hỗ trợ nhập giọng nói. Vui lòng dùng Chrome hoặc Edge.');
      }
      return;
    }

    if (isListeningRef.current) {
      return;
    }

    cleanupRecognition(true);
    setError(null);
    setInterimText('');

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = lang;
      recognition.continuous = continuous;
      recognition.interimResults = interimResults;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        isListeningRef.current = true;
        if (isMountedRef.current) {
          setIsListening(true);
          setError(null);
        }
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        if (!isMountedRef.current) {
          return;
        }

        const finalParts: string[] = [];
        const interimParts: string[] = [];

        const startIdx = Math.max(0, event.resultIndex);
        for (let i = startIdx; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript?.trim() ?? '';
          if (!transcript) {
            continue;
          }

          if (result?.isFinal) {
            finalParts.push(transcript);
          } else {
            interimParts.push(transcript);
          }
        }

        setInterimText(interimParts.join(' '));

        if (finalParts.length > 0) {
          const mergedFinal = finalParts.join(' ').trim();
          if (mergedFinal) {
            onFinalTranscriptRef.current?.(mergedFinal);
          }
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        isListeningRef.current = false;
        if (!isMountedRef.current) {
          return;
        }

        setIsListening(false);
        setInterimText('');
        const mappedMessage = mapSpeechErrorToVietnamese(event.error);
        if (mappedMessage) {
          setError(mappedMessage);
        }
      };

      recognition.onend = () => {
        isListeningRef.current = false;
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
        if (isMountedRef.current) {
          setIsListening(false);
          setInterimText('');
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      isListeningRef.current = false;
      cleanupRecognition(true);
      if (isMountedRef.current) {
        setIsListening(false);
        setError('Không thể khởi động micro. Vui lòng kiểm tra quyền truy cập và thử lại.');
      }
    }
  }, [cleanupRecognition, continuous, interimResults, lang]);

  const toggleListening = useCallback(() => {
    if (isListeningRef.current) {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  return {
    isSupported,
    isListening,
    interimText,
    error,
    startListening,
    stopListening,
    toggleListening,
  };
}

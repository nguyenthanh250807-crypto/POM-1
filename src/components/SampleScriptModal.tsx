import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Eye,
  EyeOff,
  MessageSquareHeart,
  Play,
  X,
} from 'lucide-react';
import type { OsceCase } from '../types/osce';
import { formatClockSec } from '../utils/caseEngine';

interface SampleScriptModalProps {
  osceCase: OsceCase;
  onClose: () => void;
  onStartStudy: (c: OsceCase) => void;
}

export function SampleScriptModal({
  osceCase,
  onClose,
  onStartStudy,
}: SampleScriptModalProps) {
  const [showPatientReplies, setShowPatientReplies] = useState(false);

  const sortedFacts = useMemo(
    () =>
      [...osceCase.facts].sort((a, b) =>
        a.order !== b.order ? a.order - b.order : a.id.localeCompare(b.id),
      ),
    [osceCase.facts],
  );

  const isRetired = useMemo(
    () => osceCase.facts.some((f) => f.id === 'b3_nghe_truoc_huu'),
    [osceCase.facts],
  );

  const forbiddenRules = osceCase.forbiddenRules ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sample-script-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0f1623] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-slate-800 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-[#7DD1FF]/40 bg-[#7DD1FF]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#7DD1FF]">
                <BookOpen className="h-3 w-3" aria-hidden="true" />
                Phần học · Kịch bản mẫu
              </span>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                {formatClockSec(osceCase.durationSec)}
              </span>
              {isRetired ? (
                <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  Ca nghỉ hưu — nhớ hỏi nghề trước hưu
                </span>
              ) : null}
            </div>
            <h2
              id="sample-script-title"
              className="mt-1.5 text-sm font-bold text-slate-100 sm:text-base"
            >
              {osceCase.title}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {osceCase.patientProfile.displayName}
              {osceCase.patientProfile.personaNote
                ? ` · ${osceCase.patientProfile.personaNote}`
                : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng kịch bản mẫu"
            className="shrink-0 rounded-lg border border-slate-700 bg-[#0b0f17] p-1.5 text-slate-400 transition hover:border-slate-500 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0b0f17]/70 px-4 py-2.5 sm:px-5">
          <p className="text-xs text-slate-300">
            Đọc lướt <strong>{sortedFacts.length} mục cần hỏi</strong> theo đúng thứ tự trước khi vào luyện giao tiếp.
          </p>
          <button
            type="button"
            onClick={() => setShowPatientReplies((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              showPatientReplies
                ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                : 'border-slate-700 bg-[#0f1623] text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]'
            }`}
          >
            {showPatientReplies ? (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                Ẩn lời thoại mẫu của BN
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Hiện lời thoại mẫu của BN
              </>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {/* Opening line */}
          <div className="rounded-xl border border-slate-800 bg-[#0b0f17] px-3.5 py-2.5">
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              Câu mở đầu của bệnh nhân
            </span>
            <p className="mt-1 text-xs leading-relaxed text-slate-200">
              “{osceCase.patientProfile.openingLine}”
            </p>
          </div>

          {/* Checklist sample script */}
          <div className="space-y-2">
            {sortedFacts.map((fact) => {
              const isPatientAsk = (fact.direction ?? 'doctor_asks') === 'patient_asks';
              const sampleQuestion =
                fact.questionPatterns?.[0]?.trim() ||
                fact.promptHint?.trim() ||
                fact.shortHint?.trim() ||
                fact.stage;
              return (
                <div
                  key={fact.id}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                    isPatientAsk
                      ? 'border-violet-400/35 bg-violet-950/20'
                      : 'border-slate-800 bg-[#0b0f17]/80'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-200">
                      #{fact.order}
                    </span>
                    <span className="font-semibold text-slate-200">{fact.stage}</span>
                    {isPatientAsk ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold text-violet-200">
                        <MessageSquareHeart className="h-3 w-3" aria-hidden="true" />
                        BN chủ động hỏi lại
                      </span>
                    ) : null}
                    {!fact.required ? (
                      <span className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-slate-400">
                        Bổ sung
                      </span>
                    ) : null}
                  </div>

                  {isPatientAsk ? (
                    <div className="mt-1.5 space-y-1">
                      {fact.patientPrompt ? (
                        <p className="text-violet-100">
                          <span className="font-semibold text-violet-300">BN hỏi:</span> “{fact.patientPrompt}”
                        </p>
                      ) : null}
                      <p className="text-slate-300">
                        <span className="font-semibold text-[#7DD1FF]">Hướng phản hồi gợi ý:</span>{' '}
                        {fact.promptHint || sampleQuestion}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-1.5 space-y-1">
                      <p className="text-slate-100">
                        <span className="font-semibold text-[#7DD1FF]">Câu hỏi mẫu:</span>{' '}
                        “{sampleQuestion}”
                      </p>
                      {fact.promptHint && fact.promptHint !== sampleQuestion ? (
                        <p className="text-[11px] text-slate-400">
                          Mục tiêu: {fact.promptHint}
                        </p>
                      ) : null}
                    </div>
                  )}

                  {showPatientReplies && fact.patientReply ? (
                    <p className="mt-2 rounded-lg border border-emerald-500/20 bg-emerald-950/20 px-2.5 py-1.5 text-[11px] leading-relaxed text-emerald-100">
                      <span className="font-semibold text-emerald-300">
                        {isPatientAsk ? 'Phản hồi mẫu của BN: ' : 'BN trả lời mẫu: '}
                      </span>
                      {fact.patientReply}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Forbidden rules */}
          {forbiddenRules.length > 0 ? (
            <section className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-3.5">
              <h3 className="flex items-center gap-1.5 text-xs font-bold text-rose-200">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                Những lỗi / bẫy cần tránh trong ca này
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-rose-100/90">
                {forbiddenRules.map((rule) => (
                  <li key={rule.id} className="leading-relaxed">
                    • <strong>{rule.label}:</strong> {rule.reason}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <p className="text-[11px] leading-relaxed text-slate-500">
            Kịch bản mẫu được trích trực tiếp từ bảng kiểm luyện tập của ca học này; không tự bịa chẩn đoán, tên/liều thuốc hay thang điểm thi chính thức.
          </p>
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 bg-[#0b0f17]/80 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-700 bg-[#0f1623] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartStudy(osceCase);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#7DD1FF] px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-300"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Vào học ca này
          </button>
        </footer>
      </div>
    </div>
  );
}

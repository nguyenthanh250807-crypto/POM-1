/**
 * Hệ thống Trạng thái Bệnh nhân (Patient Mood / Demeanor) & Quy đổi thang điểm 10.
 *
 * Nguyên tắc trung thực:
 * - Không bịa thêm dữ kiện y khoa, chẩn đoán, tên thuốc hay liều dùng.
 * - Khi điều chỉnh giọng điệu câu trả lời theo trạng thái BN, LUÔN giữ nguyên 100% nội dung gốc.
 * - Điểm quy đổi tối đa là 10/10 phục vụ luyện tập giao tiếp lâm sàng.
 */
import type {
  OsceCase,
  PatientMoodKey,
  PatientMoodSnapshot,
  PenaltyEvent,
} from '../types/osce';
import { normalizeAnswer } from './matching';
import { getPersonaVoice } from './unexpectedFallbacks';

export const MAX_SCORE_SCALE = 10;

export interface PatientMoodMeta {
  key: PatientMoodKey;
  label: string;
  shortLabel: string;
  description: string;
  emoji: string;
  badgeClass: string;
  barClass: string;
  defaultDelta10: number;
}

export const PATIENT_MOOD_META: Record<PatientMoodKey, PatientMoodMeta> = {
  calm: {
    key: 'calm',
    label: 'Bình tĩnh · Hợp tác',
    shortLabel: 'Hợp tác',
    description: 'Bệnh nhân tin tưởng và trả lời đầy đủ, rõ ràng.',
    emoji: '🙂',
    badgeClass: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200',
    barClass: 'bg-emerald-400',
    defaultDelta10: 0,
  },
  tired: {
    key: 'tired',
    label: 'Mệt mỏi · Đau nhiều',
    shortLabel: 'Mệt mỏi',
    description: 'Bệnh nhân mệt do triệu chứng, có xu hướng trả lời ngắn gọn hơn.',
    emoji: '😮‍💨',
    badgeClass: 'border-slate-400/40 bg-slate-500/15 text-slate-200',
    barClass: 'bg-slate-400',
    defaultDelta10: 0,
  },
  anxious: {
    key: 'anxious',
    label: 'Lo lắng · Hồi hộp',
    shortLabel: 'Lo lắng',
    description: 'Bệnh nhân lo sợ về tình trạng bệnh, cần bác sĩ hỏi nhẹ nhàng và trấn an.',
    emoji: '😟',
    badgeClass: 'border-amber-400/45 bg-amber-500/15 text-amber-200',
    barClass: 'bg-amber-400',
    defaultDelta10: -0.25,
  },
  guarded: {
    key: 'guarded',
    label: 'Dè dặt · Ngại ngùng',
    shortLabel: 'Dè dặt',
    description: 'Bệnh nhân còn e ngại chia sẻ do thiếu xin phép hoặc cam kết bảo mật.',
    emoji: '🤐',
    badgeClass: 'border-violet-400/45 bg-violet-500/15 text-violet-200',
    barClass: 'bg-violet-400',
    defaultDelta10: -0.5,
  },
  irritated: {
    key: 'irritated',
    label: 'Cáu gắt · Khó chịu',
    shortLabel: 'Khó chịu',
    description: 'Bệnh nhân không hài lòng vì cách xưng hô, thái độ hoặc bị trách móc/ngắt lời.',
    emoji: '😠',
    badgeClass: 'border-rose-400/45 bg-rose-500/15 text-rose-200',
    barClass: 'bg-rose-400',
    defaultDelta10: -1.0,
  },
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface Score10Result {
  baseScore10: number;
  moodDelta10: number;
  finalScore10: number;
  maxScore10: number;
}

/**
 * Quy đổi điểm bảng kiểm gốc (rawScore / rawMaxScore) sang thang điểm tối đa 10
 * và cộng/trừ ảnh hưởng từ trạng thái bệnh nhân (kẹp trong [0, 10]).
 */
export function scaleScoreTo10(
  rawScore: number,
  rawMaxScore: number,
  moodDelta10 = 0,
): Score10Result {
  const safeMax = rawMaxScore > 0 ? rawMaxScore : 0;
  const baseScore10 =
    safeMax > 0 ? clamp(round2((Math.max(0, rawScore) / safeMax) * MAX_SCORE_SCALE), 0, MAX_SCORE_SCALE) : 0;
  const safeDelta = round2(moodDelta10);
  const finalScore10 = clamp(round2(baseScore10 + safeDelta), 0, MAX_SCORE_SCALE);
  return {
    baseScore10,
    moodDelta10: safeDelta,
    finalScore10,
    maxScore10: MAX_SCORE_SCALE,
  };
}

export function formatScore10(value: number): string {
  const rounded = round2(clamp(value, 0, MAX_SCORE_SCALE));
  return Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(1).replace(/\.0$/, '');
}

export function computePatientMoodScoreDelta10(
  key: PatientMoodKey,
  comfortScore: number,
): number {
  if (key === 'calm') {
    // Nếu bác sĩ giao tiếp tốt khiến độ tin cậy rất cao (>= 85), thưởng nhẹ +0.25đ trên thang 10
    return comfortScore >= 85 ? 0.25 : 0;
  }
  return PATIENT_MOOD_META[key].defaultDelta10;
}

/**
 * Khởi tạo trạng thái bệnh nhân ban đầu dựa trên triệu chứng ca bệnh (deterministic).
 */
export function getInitialPatientMood(osceCase: OsceCase): PatientMoodSnapshot {
  const primary = osceCase.primarySymptom;
  const secondary = osceCase.secondarySymptom;

  let key: PatientMoodKey = 'calm';
  let comfortScore = 70;
  let lastReason = 'Bệnh nhân bước vào phòng khám trong tâm trạng bình tĩnh, sẵn sàng hợp tác.';

  if (primary === 'dau_nguc' || secondary === 'dau_nguc' || primary === 'kho_tho' || secondary === 'kho_tho') {
    key = 'anxious';
    comfortScore = 58;
    lastReason = 'Bệnh nhân hơi lo lắng vì triệu chứng khó chịu ở ngực / khó thở.';
  } else if (primary === 'sot' || primary === 'tieu_chay' || primary === 'non') {
    key = 'tired';
    comfortScore = 62;
    lastReason = 'Bệnh nhân đang khá mệt do triệu chứng hiện tại.';
  } else if (osceCase.caseVariant === 'B') {
    key = 'guarded';
    comfortScore = 60;
    lastReason = 'Bệnh nhân còn hơi e ngại lúc mới gặp, cần chào hỏi và cam kết bảo mật.';
  }

  return {
    key,
    comfortScore,
    scoreDelta10: computePatientMoodScoreDelta10(key, comfortScore),
    lastReason,
    history: [],
  };
}

const EMPATHY_RE =
  /(?:đừng lo|dung lo|yên tâm|yen tam|không sao đâu|khong sao dau|thông cảm|thong cam|bình tĩnh|binh tinh|chào|xin phép|bảo mật|cảm ơn|cam on|vất vả|vat va|cố gắng|co gang|khó chịu lắm|kho chiu lam|chia sẻ|chia se|đồng cảm|dong cam|em hiểu|cháu hiểu|mình hiểu|tôi hiểu)/i;

const POSITIVE_FACT_DELTA: Record<string, { delta: number; reason: string }> = {
  b1a_chao_hoi: { delta: 5, reason: 'Chào hỏi lịch sự, đúng lứa tuổi' },
  b1b_gioi_thieu_nvyt: { delta: 5, reason: 'Giới thiệu rõ vai trò nhân viên y tế' },
  b2a_xin_phep: { delta: 7, reason: 'Xin phép trước khi hỏi bệnh / ghi chép' },
  b2b_bao_mat: { delta: 12, reason: 'Cam kết bảo mật giúp bệnh nhân yên tâm chia sẻ' },
  b_tom_tat_cls: { delta: 6, reason: 'Tóm tắt rõ ràng và hướng dẫn bước tiếp theo' },
};

export interface UpdatePatientMoodInput {
  current: PatientMoodSnapshot;
  doctorMessage: string;
  matchedFactIds: ReadonlyArray<string>;
  penalties: ReadonlyArray<PenaltyEvent>;
  hasDuplicate: boolean;
  outOfScript: boolean;
  answeredPatientQuestion: boolean;
  skippedConfidentialityOrPermission: boolean;
  turnIndex: number;
}

/**
 * Cập nhật trạng thái bệnh nhân sau 1 lượt hội thoại của Bác sĩ (pure/immutable).
 */
export function updatePatientMood(input: UpdatePatientMoodInput): PatientMoodSnapshot {
  const {
    current,
    doctorMessage,
    matchedFactIds,
    penalties,
    hasDuplicate,
    outOfScript,
    answeredPatientQuestion,
    skippedConfidentialityOrPermission,
    turnIndex,
  } = input;

  let nextComfort = current.comfortScore;
  let nextKey: PatientMoodKey = current.key;
  const reasons: string[] = [];

  // 1. Tác động từ vi phạm quy tắc / thái độ
  let hasRudeOrBlame = false;
  let hasNoConfidentiality = false;
  for (const p of penalties) {
    if (p.ruleId === 'forbid_no_confidentiality') {
      nextComfort -= 22;
      hasNoConfidentiality = true;
      reasons.push('Không cam kết bảo mật khiến bệnh nhân dè dặt hơn');
    } else if (
      p.ruleId === 'forbid_rude_word' ||
      p.ruleId === 'forbid_dismissive_cutting' ||
      p.ruleId === 'forbid_doubt_patient_lying'
    ) {
      nextComfort -= 28;
      hasRudeOrBlame = true;
      reasons.push(`Thái độ chưa phù hợp (${p.label})`);
    } else if (p.ruleId === 'forbid_blame_why' || p.ruleId === 'forbid_wrong_pronoun') {
      nextComfort -= 18;
      hasRudeOrBlame = true;
      reasons.push(`Cách hỏi/xưng hô gây khó chịu (${p.label})`);
    } else {
      nextComfort -= 10;
      reasons.push(`Vi phạm quy tắc (${p.label})`);
    }
  }

  // 2. Tác động tích cực khi hỏi đúng các bước tạo thiện cảm / đồng cảm
  let gainedTrust = false;
  for (const fid of matchedFactIds) {
    const bonus = POSITIVE_FACT_DELTA[fid];
    if (bonus) {
      nextComfort += bonus.delta;
      gainedTrust = true;
      reasons.push(bonus.reason);
    }
  }

  if (answeredPatientQuestion) {
    nextComfort += 8;
    gainedTrust = true;
    reasons.push('Trả lời thấu đáo câu hỏi ngược của bệnh nhân');
  }

  const normMsg = normalizeAnswer(doctorMessage);
  if (penalties.length === 0 && normMsg && EMPATHY_RE.test(doctorMessage)) {
    nextComfort += 6;
    gainedTrust = true;
    if (reasons.length === 0) {
      reasons.push('Lời nói thể hiện sự đồng cảm, trấn an');
    }
  }

  // 3. Tác động nhẹ khi bỏ qua bảo mật/xin phép, hỏi lặp, hoặc hỏi lan man ngoài kịch bản
  if (skippedConfidentialityOrPermission && penalties.length === 0) {
    nextComfort -= 6;
    if (reasons.length === 0) {
      reasons.push('Bỏ qua bước xin phép / bảo mật');
    }
  }
  if (hasDuplicate && penalties.length === 0) {
    nextComfort -= 4;
    if (reasons.length === 0) {
      reasons.push('Hỏi lặp lại ý đã trả lời khiến bệnh nhân hơi mệt');
    }
  }
  if (outOfScript && penalties.length === 0) {
    nextComfort -= 2;
  }

  nextComfort = clamp(Math.round(nextComfort), 0, 100);

  // 4. Quy tắc chuyển đổi trạng thái rõ ràng, dễ hiểu với người học
  if (hasRudeOrBlame) {
    nextKey = 'irritated';
  } else if (hasNoConfidentiality) {
    nextKey = 'guarded';
  } else if (nextComfort < 35) {
    nextKey = 'irritated';
  } else if (skippedConfidentialityOrPermission && nextComfort < 60 && current.key !== 'irritated') {
    nextKey = 'guarded';
  } else if (gainedTrust && nextComfort >= 68) {
    nextKey = 'calm';
  } else if (gainedTrust && current.key === 'irritated' && nextComfort >= 50) {
    nextKey = 'guarded';
  } else if (gainedTrust && current.key === 'guarded' && nextComfort >= 62) {
    nextKey = 'calm';
  } else if (gainedTrust && current.key === 'anxious' && nextComfort >= 65) {
    nextKey = 'calm';
  } else if (nextComfort < 48 && current.key === 'calm') {
    nextKey = 'tired';
  } else if (nextComfort >= 78 && current.key === 'tired') {
    nextKey = 'calm';
  }

  const lastReason = reasons.length > 0 ? reasons.join(' · ') : current.lastReason;
  const nextHistory =
    nextKey !== current.key
      ? [
          ...current.history,
          {
            turnIndex,
            from: current.key,
            to: nextKey,
            reason: lastReason ?? 'Thay đổi trong quá trình hỏi bệnh',
            comfortScore: nextComfort,
          },
        ]
      : current.history;

  return {
    key: nextKey,
    comfortScore: nextComfort,
    scoreDelta10: computePatientMoodScoreDelta10(nextKey, nextComfort),
    lastReason,
    history: nextHistory,
  };
}

/**
 * Điều chỉnh nhẹ giọng điệu câu trả lời theo trạng thái hiện tại của bệnh nhân.
 * Quy tắc bắt buộc:
 * - LUÔN giữ nguyên 100% nội dung dữ kiện gốc `reply` (không cắt mất thông tin y khoa, không bịa thêm triệu chứng).
 * - Chỉ áp dụng cho lời đáp bình thường (không ghi đè phản ứng khi vi phạm quy tắc).
 */
export function applyPatientMoodToReply(
  reply: string,
  mood: PatientMoodSnapshot,
  osceCase: OsceCase,
  turnSeq: number,
  options?: { isDuplicate?: boolean; hasPenalty?: boolean; isUnheard?: boolean },
): string {
  const clean = reply.trim();
  if (!clean) return clean;
  if (options?.hasPenalty || options?.isUnheard) return clean;

  const voice = osceCase.isPool16
    ? getPersonaVoice(osceCase)
    : { selfPronoun: 'tôi', doctorPronoun: 'bác sĩ' };
  const s = voice.selfPronoun;
  const d = voice.doctorPronoun;

  if (mood.key === 'calm') {
    return clean;
  }

  // Nếu BS hỏi lặp lúc BN đang khó chịu / mệt mỏi
  if (options?.isDuplicate) {
    if (mood.key === 'irritated') {
      return `Thì lúc nãy ${s} nói rồi mà: ${clean}`;
    }
    if (mood.key === 'tired') {
      return `Ừm… ${s} hơi mệt nên nhắc lại ngắn thôi: ${clean}`;
    }
  }

  const slot = Math.abs(Math.floor(turnSeq / 2)) % 3;

  switch (mood.key) {
    case 'anxious':
      if (slot === 0) return `${clean} (${s} hơi lo, không biết có sao không ${d}?)`;
      if (slot === 1) return `Dạ… ${clean}`;
      return `${clean} — nhờ ${d} xem kỹ giúp ${s} với ạ.`;
    case 'tired':
      if (slot === 0) return `Ừm… ${clean}`;
      if (slot === 1) return `${clean} (${s} hơi mệt nên nói gọn vậy nhé).`;
      return clean;
    case 'guarded':
      if (slot === 0) return `À… ${clean}`;
      if (slot === 1) return `${clean} — chuyện này ${d} giữ kín giúp ${s} nhé.`;
      return `Thực ra là… ${clean}`;
    case 'irritated':
      if (slot === 0) return `${clean} (${d} hỏi nhẹ nhàng chút giúp ${s} nhé).`;
      if (slot === 1) return `Nói thật là… ${clean}`;
      return `${clean} — mong ${d} hỏi gọn rõ để ${s} còn trả lời.`;
    default:
      return clean;
  }
}

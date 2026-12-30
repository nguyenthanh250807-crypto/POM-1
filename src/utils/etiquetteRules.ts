import type { OsceCase, PenaltyEvent, SymptomKey } from '../types/osce';
import { normalizeAnswer } from './matching';
import { pickBankReply } from './patientReplyBank';

interface VoiceInfo {
  selfPronoun: string;
  doctorPronoun: string;
  gender: 'male' | 'female';
  age: number;
}

const SYMPTOM_VI: Record<SymptomKey, string> = {
  dau_dau: 'đau đầu',
  dau_nguc: 'đau ngực',
  dau_bung: 'đau bụng',
  ho: 'ho',
  sot: 'sốt',
  non: 'nôn',
  kho_tho: 'khó thở',
  tieu_chay: 'tiêu chảy',
};

const SYMPTOM_PRESENCE_REGEX: Array<{ key: SymptomKey; regex: RegExp; natureRe?: RegExp }> = [
  {
    key: 'dau_dau',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?dau\s+dau|dau\s+dau\s+khong|kem\s+dau\s+dau|hay\s+dau\s+dau|dau\s+dau\s+nhu\s+nao|dau\s+dau\s+the\s+nao|^dau\s+dau$)\b/,
  },
  {
    key: 'dau_nguc',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?dau\s+nguc|dau\s+nguc\s+khong|kem\s+dau\s+nguc|hay\s+dau\s+nguc|dau\s+nguc\s+nhu\s+nao|dau\s+nguc\s+the\s+nao|^dau\s+nguc$)\b/,
  },
  {
    key: 'dau_bung',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?dau\s+bung|dau\s+bung\s+khong|kem\s+dau\s+bung|hay\s+dau\s+bung|dau\s+bung\s+nhu\s+nao|dau\s+bung\s+the\s+nao|^dau\s+bung$)\b/,
  },
  {
    key: 'sot',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?sot|sot\s+khong|kem\s+sot|hay\s+sot|sot\s+nhu\s+nao|sot\s+the\s+nao|may\s+do|bao\s+nhieu\s+do|nhiet\s+do|^sot$)\b/,
  },
  {
    key: 'ho',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?ho|bi\s+ho\s+khong|kem\s+ho|hay\s+ho|ho\s+nhu\s+nao|ho\s+the\s+nao|co\s+(?:dom|dam)|(?:dom|dam)\s+mau\s+(?:gi|chi)|(?:dom|dam)\s+nhu\s+nao|tinh\s+chat\s+(?:dom|dam)|^ho$|^dom$|^dam$)\b/,
    natureRe: /\b(?:dom|dam|ho\s+nhu\s+nao|ho\s+the\s+nao)\b/,
  },
  {
    key: 'non',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?(?:buon\s+|mac\s+)?(?:non|oi)|(?:non|oi|mac\s+oi)\s+(?:khong|hong|khum|ko|k)|kem\s+(?:non|oi|mac\s+oi)|hay\s+(?:non|oi)|(?:non|oi)\s+(?:nhu|the|ra)\s*(?:nao|sao)|oi\s+mua|bai\s+non|chat\s+non|dich\s+non|(?:non|oi)\s+ra\s+gi|tinh\s+chat\s+bai\s+non|^non$|^oi$|^buon\s+non$|^mac\s+oi$)\b/,
    natureRe: /\b(?:bai\s+non|chat\s+non|dich\s+non|nhu\s+nao|the\s+nao|ra\s+gi)\b/,
  },
  {
    key: 'kho_tho',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?(?:kho\s+tho|hut\s+hoi|ngop\s+tho|ngop)|(?:kho\s+tho|hut\s+hoi|ngop)\s+(?:khong|hong|khum|ko|k)|kem\s+(?:kho\s+tho|hut\s+hoi)|hay\s+kho\s+tho|kho\s+tho\s+nhu\s+nao|kho\s+tho\s+the\s+nao|^kho\s+tho$|^hut\s+hoi$|^ngop$)\b/,
  },
  {
    key: 'tieu_chay',
    regex: /\b(?:co\s+(?:kem\s+|bi\s+)?(?:tieu\s+chay|di\s+ngoai|di\s+cau|di\s+ia|tao\s+thao\s+ruot)|(?:tieu\s+chay|di\s+cau|tao\s+thao\s+ruot)\s+(?:khong|hong|khum|ko|k)|kem\s+(?:tieu\s+chay|di\s+cau)|hay\s+(?:tieu\s+chay|di\s+ngoai|di\s+cau)|phan\s+(?:nhu|the|ra)\s*(?:nao|sao)|tinh\s+chat\s+phan|mau\s+phan|phan\s+mau\s+(?:gi|chi)|^tieu\s+chay$|^phan$|^di\s+cau$)\b/,
    natureRe: /\b(?:phan)\b/,
  },
];

const CASE_VOICE_MAP: Record<string, VoiceInfo> = {
  s1_dau_dau_a: { selfPronoun: 'mình', doctorPronoun: 'bạn', gender: 'female', age: 23 },
  s1_dau_dau_b: { selfPronoun: 'chú', doctorPronoun: 'cháu', gender: 'male', age: 58 },
  s1_dau_nguc_a: { selfPronoun: 'cô', doctorPronoun: 'cháu', gender: 'female', age: 64 },
  s1_dau_nguc_b: { selfPronoun: 'mình', doctorPronoun: 'bạn', gender: 'male', age: 31 },
  s1_dau_bung_a: { selfPronoun: 'em', doctorPronoun: 'anh chị', gender: 'female', age: 19 },
  s1_dau_bung_b: { selfPronoun: 'chú', doctorPronoun: 'cháu', gender: 'male', age: 52 },
  s1_ho_a: { selfPronoun: 'bà', doctorPronoun: 'cháu', gender: 'female', age: 69 },
  s1_ho_b: { selfPronoun: 'mình', doctorPronoun: 'bạn', gender: 'male', age: 29 },
  s1_sot_a: { selfPronoun: 'tôi', doctorPronoun: 'bạn', gender: 'female', age: 36 },
  s1_sot_b: { selfPronoun: 'chú', doctorPronoun: 'cháu', gender: 'male', age: 44 },
  s1_non_a: { selfPronoun: 'mình', doctorPronoun: 'bạn', gender: 'female', age: 25 },
  s1_non_b: { selfPronoun: 'bác', doctorPronoun: 'cháu', gender: 'male', age: 61 },
  s1_kho_tho_a: { selfPronoun: 'bà', doctorPronoun: 'cháu', gender: 'female', age: 71 },
  s1_kho_tho_b: { selfPronoun: 'em', doctorPronoun: 'anh chị', gender: 'male', age: 21 },
  s1_tieu_chay_a: { selfPronoun: 'mình', doctorPronoun: 'bạn', gender: 'female', age: 28 },
  s1_tieu_chay_b: { selfPronoun: 'chú', doctorPronoun: 'cháu', gender: 'male', age: 47 },
};

function cap(w: string): string {
  return w.charAt(0).toUpperCase() + w.slice(1);
}

function getVoice(osceCase: OsceCase): VoiceInfo | null {
  if (!osceCase.isPool16) return null;
  const known = CASE_VOICE_MAP[osceCase.caseId];
  if (known) return known;
  return null;
}

const POLITE_MARKER_RE =
  /(?:^|\s)(?:ạ|giúp|vui\s+lòng|xin\s+phép|xin\s+hỏi|làm\s+ơn|nhé|nha|nhỉ|cho\s+(?:em|cháu|tôi|mình|con)|(?:em|cháu|tôi|mình)\s+hỏi|(?:bác|cô|chú|bà|ông|anh|chị|bạn)\s+ơi)(?:\s|$|[.,?!])/i;

// Dùng chữ CÓ DẤU để tuyệt đối không bắt nhầm ("mày" != "mấy", "im đi" != "tìm đi", "nêu" != "nếu").
const RUDE_WORDS_RE =
  /(?:^|[\s,.;:?!])(?:mày|tao|đồ\s+ngu|mày\s+ngu|ngu\s+thế|óc\s+chó|ngậm\s+mồm|im\s+mồm|câm\s+mồm|cút\s+đi|cút|lượn\s+đi|lượn|lão\s+già|bà\s+già|ông\s+già|con\s+mụ|thằng\s+này|con\s+này|im\s+đi|điên\s+à|đồ\s+điên|láo\s+toét|đm|dm|vcl|vl|cc)(?:$|[\s,.;:?!])/i;

const IMPOLITE_COMMAND_RE =
  /(?:^|[\s,.;:?!])(?:nêu\s+tên|nêu\s+tuổi|nêu\s+nghề|nêu\s+địa\s+chỉ|nêu\s+lý\s+do|nêu\s+triệu\s+chứng|đọc\s+tên|đọc\s+tuổi|đọc\s+địa\s+chỉ|khai\s+báo|khai\s+tên|khai\s+tuổi|liệt\s+kê\s+triệu\s+chứng|kể\s+hết\s+đi|nói\s+nhanh|nói\s+lẹ|nói\s+gọn\s+lại|nhanh\s+cái\s+tay|lề\s+mề\s+quá|lẹ\s+lên|nhanh\s+lên|trả\s+lời\s+đi|đọc\s+đi)(?:$|[\s,.;:?!])/i;

const ACCUSE_LYING_RE =
  /(?:^|[\s,.;:?!])(?:nói\s+dối|nói\s+xạo|xạo\s+quá|chém\s+gió|bịa\s+chuyện|giấu\s+bệnh|không\s+tin\s+đâu|bốc\s+phét|đùa\s+tôi\s+à)(?:$|[\s,.;:?!])/i;

const DISMISSIVE_CUTTING_RE =
  /(?:^|[\s,.;:?!])(?:kệ\s+(?:chú|bác|cô|bà|ông|em|bạn|anh|chị|mẹ)|mặc\s+kệ|thôi\s+mệt|đừng\s+kể\s+nữa|nói\s+ít\s+thôi|kể\s+ít\s+thôi|không\s+quan\s+tâm|ko\s+quan\s+tâm|k\s+quan\s+tâm|mặc\s+xác)(?:$|[\s,.;:?!])/i;

const NO_CONFIDENTIALITY_RE =
  /\b(?:khong|ko|k|khoi)\s+(?:bao\s+mat|giu\s+kin|kin\s+dao)\b/;

const YOUNGER_PRONOUN_TO_ELDER_RE =
  /(?:^|[\s,.;:?!])(?:(?:chào|hỏi)\s+(?:em|bạn|cậu|nhóc)|(?:em|bạn|cậu|nhóc)\s+(?:ơi|bị|đau|ho|sốt|nôn|tên|bao\s+nhiêu|mấy\s+tuổi|làm\s+nghề|ở\s+đâu|đang|đã|thấy|ngủ|ăn))(?=$|[\s,.;:?!])/i;

const SISTER_TO_SENIOR_RE =
  /(?:^|[\s,.;:?!])(?:chào\s+chị|chị\s+(?:ơi|bị|đau|ho|sốt|nôn|tên|bao\s+nhiêu|mấy\s+tuổi|làm\s+nghề|ở\s+đâu))(?=$|[\s,.;:?!])/i;

const ELDER_PRONOUN_TO_YOUNG_RE =
  /(?:^|[\s,.;:?!])(?:(?:chào|hỏi)\s+(?:ông|bà|cụ|bác)|(?:ông|bà|cụ|bác)\s+(?:ơi|bị|có|đau|ho|sốt|nôn|tên|bao\s+nhiêu|mấy\s+tuổi|bao\s+tuổi|làm\s+nghề|ở\s+đâu|đang|đã|thấy))(?=$|[\s,.;:?!])/i;

/**
 * Đánh giá quy tắc giao tiếp (cách xưng hô & ý thức hỏi lịch sự) GIỮ NGUYÊN DẤU TIẾNG VIỆT
 * để tránh mọi báo nhầm do bỏ dấu ("mày" ≠ "mấy", "nêu" ≠ "nếu", "em xin phép" ≠ "em bị").
 * Mỗi rule chỉ trừ tối đa 1 lần mỗi phiên (dedupe qua `alreadyTriggeredRuleIds`).
 */
export function evaluateEtiquetteRules(
  rawMessage: string,
  osceCase: OsceCase,
  alreadyTriggeredRuleIds: ReadonlyArray<string>,
): { events: PenaltyEvent[]; patientNaturalReplies: string[] } {
  const voice = getVoice(osceCase);
  if (!voice) {
    return { events: [], patientNaturalReplies: [] };
  }

  const seen = new Set(alreadyTriggeredRuleIds);
  const events: PenaltyEvent[] = [];
  const patientNaturalReplies: string[] = [];
  const S = cap(voice.selfPronoun);
  const s = voice.selfPronoun;
  const d = voice.doctorPronoun;

  // 1. Xưng hô thô lỗ / thiếu tôn trọng ("mày", "tao", "bà già", "cút", "im đi"...)
  if (!seen.has('forbid_rude_addressing')) {
    const m = rawMessage.match(RUDE_WORDS_RE);
    if (m) {
      seen.add('forbid_rude_addressing');
      events.push({
        ruleId: 'forbid_rude_addressing',
        label: 'Xưng hô / lời nói thiếu tôn trọng',
        penalty: 1,
        matchedClause: m[0].trim(),
        reason:
          'Giao tiếp y khoa bắt buộc tôn trọng người bệnh; tránh dùng từ ngữ thô lỗ, hạ thấp hoặc xưng hô mày/tao.',
        sourceRef: 'Untitled 2.md · Chào hỏi & giao tiếp tôn trọng',
      });
      patientNaturalReplies.push(
        `${S} đến khám chứ không phải để bị nói nặng lời vậy đâu ${d} nhé.`,
      );
    }
  }

  // 2. Xưng hô chưa phù hợp lứa tuổi (gọi người >= 55 tuổi là "em/bạn/nhóc", hoặc gọi người <= 25 tuổi là "ông/bà/cụ")
  if (!seen.has('forbid_age_mismatch_addressing')) {
    const lower = rawMessage.toLowerCase();
    // Tránh bắt nhầm khi BS tự xưng ("em hỏi", "em xin phép", "em là bác sĩ")
    const cleanedForTarget = lower
      .replace(/\bem\s+(?:là|xin|hỏi|chào|cảm\s+ơn|ghi|nghe|khám|gửi|mong|đợi|hiểu|rõ|biết)\b/g, '')
      .replace(/\bchào\s+em\s+là\b/g, '');

    let badPhrase: string | null = null;
    if (voice.age >= 55) {
      const m = cleanedForTarget.match(YOUNGER_PRONOUN_TO_ELDER_RE);
      if (m) {
        badPhrase = m[0].trim();
      } else if (voice.age >= 65) {
        const mSis = cleanedForTarget.match(SISTER_TO_SENIOR_RE);
        if (mSis) badPhrase = mSis[0].trim();
      }
    } else if (voice.age <= 32) {
      const m = cleanedForTarget.match(ELDER_PRONOUN_TO_YOUNG_RE);
      if (m) badPhrase = m[0].trim();
    }

    if (badPhrase) {
      seen.add('forbid_age_mismatch_addressing');
      events.push({
        ruleId: 'forbid_age_mismatch_addressing',
        label: 'Xưng hô chưa phù hợp lứa tuổi',
        penalty: 0.5,
        matchedClause: badPhrase,
        reason:
          voice.age >= 55
            ? 'Người bệnh lớn tuổi — cần xưng hô lễ phép (bác/cô/chú/bà/ông), không gọi là em/bạn.'
            : 'Người bệnh còn trẻ — nên xưng hô phù hợp lứa tuổi (em/bạn/anh/chị), tránh gọi ông/bà.',
        sourceRef: 'Untitled 2.md · Bước 1 (xưng hô phù hợp lứa tuổi)',
      });
      patientNaturalReplies.push(
        voice.age >= 55
          ? `${S} đáng tuổi lớn rồi, gọi ${s} cho phải phép nhé.`
          : `${S} còn trẻ lắm, gọi ${s} nghe hơi ngại đấy.`,
      );
    }
  }

  // 3. Hỏi cộc lốc / ra lệnh thiếu lịch sự ("nêu tên tuổi", "khai báo", "đọc tên", "nói nhanh"...)
  if (!seen.has('forbid_impolite_command')) {
    const hasPolite = POLITE_MARKER_RE.test(rawMessage);
    const m = rawMessage.match(IMPOLITE_COMMAND_RE);
    if (m && !hasPolite) {
      seen.add('forbid_impolite_command');
      events.push({
        ruleId: 'forbid_impolite_command',
        label: 'Hỏi cộc lốc / thiếu lịch sự',
        penalty: 0.5,
        matchedClause: m[0].trim(),
        reason:
          'Nên dùng câu hỏi lịch sự, có chủ ngữ và từ đệm tôn trọng (vd: "Cho em hỏi...", "Bác cho cháu biết... ạ").',
        sourceRef: 'Untitled 2.md · Ý thức & thái độ giao tiếp',
      });
      patientNaturalReplies.push(
        `Hỏi cộc vậy ${s} hơi ngại đấy, lần sau hỏi nhẹ nhàng giúp ${s} nhé.`,
      );
    }
  }

  // 4. Nghi ngờ / quy kết bệnh nhân nói dối ("nói dối à", "nói xạo", "chém gió", "giấu bệnh")
  if (!seen.has('forbid_doubt_patient_lying')) {
    const m = rawMessage.match(ACCUSE_LYING_RE);
    if (m) {
      seen.add('forbid_doubt_patient_lying');
      events.push({
        ruleId: 'forbid_doubt_patient_lying',
        label: 'Nghi ngờ / quy kết bệnh nhân nói dối',
        penalty: 0.5,
        matchedClause: m[0].trim(),
        reason:
          'Giao tiếp y khoa cần giữ thái độ tin cậy, không phán xét; tránh nói người bệnh bịa chuyện hay giấu bệnh.',
        sourceRef: 'Untitled 2.md · Tạo niềm tin & tôn trọng người bệnh',
      });
      patientNaturalReplies.push(
        `${S} đi khám để chữa bệnh chứ nói dối ${d} làm gì đâu ạ, có sao ${s} kể vậy thôi.`,
      );
    }
  }

  // 5. Thái độ thờ ơ / cắt ngang người bệnh ("kệ chú", "thôi mệt", "nói ít thôi", "đừng kể nữa")
  if (!seen.has('forbid_dismissive_cutting')) {
    const m = rawMessage.match(DISMISSIVE_CUTTING_RE);
    if (m) {
      seen.add('forbid_dismissive_cutting');
      events.push({
        ruleId: 'forbid_dismissive_cutting',
        label: 'Thái độ thờ ơ / cắt ngang lời người bệnh',
        penalty: 0.5,
        matchedClause: m[0].trim(),
        reason:
          'Giao tiếp y khoa yêu cầu lắng nghe, kiên nhẫn và tôn trọng người bệnh; tránh nói "kệ...", "thôi mệt", "đừng kể nữa", "nói ít thôi".',
        sourceRef: 'Untitled 2.md · Thái độ lắng nghe & tôn trọng',
      });
      patientNaturalReplies.push(pickBankReply('dismissive_attitude', voice, 0));
    }
  }

  // 6. Phủ định bảo mật thông tin ("k bảo mật", "không bảo mật", "khỏi bảo mật")
  if (!seen.has('forbid_no_confidentiality')) {
    const normRaw = normalizeAnswer(rawMessage);
    const m = normRaw.match(NO_CONFIDENTIALITY_RE);
    if (m) {
      seen.add('forbid_no_confidentiality');
      events.push({
        ruleId: 'forbid_no_confidentiality',
        label: 'Phủ định cam kết bảo mật thông tin',
        penalty: 0.5,
        matchedClause: m[0].trim(),
        reason:
          'Nhân viên y tế phải tôn trọng và cam kết bảo mật thông tin người bệnh, không được nói "không bảo mật" / "khỏi giữ kín".',
        sourceRef: 'Untitled 2.md · Bước 2b (Cam kết bảo mật)',
      });
      patientNaturalReplies.push(pickBankReply('no_confidentiality', voice, 0));
    }
  }

  return { events, patientNaturalReplies };
}

/**
 * Khi bác sĩ hỏi ngắn gọn về 1 trong 8 triệu chứng (vd: "có kèm sốt không?" trên ca Ho + Sốt,
 * hoặc "nôn", "nôn như nào", "tính chất bãi nôn", "hay nôn không" trên ca KHÔNG có nôn):
 * - Nếu LÀ 1 trong 2 triệu chứng chính -> xác nhận ngắn gọn "Có ạ..." và trả topic ('tc1' | 'tc2')
 * - Nếu KHÔNG PHẢI triệu chứng chính -> trả lời tự nhiên "Không ạ, [chú/cô/mình] không bị ... đâu."
 *   thay vì báo lỗi máy móc `[Chưa có thông tin trong tài liệu ca bệnh]`.
 */
export function matchMainSymptomPresenceQuestion(
  message: string,
  osceCase: OsceCase,
): { topic: 'tc1' | 'tc2' | null; reply: string } | null {
  if (!osceCase.isPool16) return null;
  const norm = normalizeAnswer(message);
  if (!norm) return null;
  const voice = getVoice(osceCase);
  if (!voice) return null;

  for (const probe of SYMPTOM_PRESENCE_REGEX) {
    if (!probe.regex.test(norm)) continue;
    const label = SYMPTOM_VI[probe.key];
    if (osceCase.primarySymptom === probe.key) {
      return {
        topic: 'tc1',
        reply: `Có ạ, ${voice.selfPronoun} có bị ${label} kèm theo.`,
      };
    }
    if (osceCase.secondarySymptom === probe.key) {
      return {
        topic: 'tc2',
        reply: `Có ạ, ${voice.selfPronoun} có bị ${label} kèm theo.`,
      };
    }
    // Triệu chứng không có trong ca bệnh -> trả lời phủ định ngắn gọn, tự nhiên
    const isNatureAsk = probe.natureRe?.test(norm) ?? false;
    return {
      topic: null,
      reply: isNatureAsk
        ? `${cap(voice.selfPronoun)} không bị ${label} đâu ${voice.doctorPronoun} ạ.`
        : `Không ạ, ${voice.selfPronoun} không bị ${label}.`,
    };
  }

  // Câu hỏi chung về "đau như nào" / "có đau không"
  // - Trên ca có `tc1_patient_ask_mo_ta_dau` (BN chưa biết diễn tả, nhờ BS gợi ý từ):
  if (
    osceCase.facts.some((f) => f.id === 'tc1_patient_ask_mo_ta_dau') &&
    /\b(?:dau\s+nhu\s+nao|dau\s+the\s+nao|dau\s+ra\s+sao|dau\s+kieu\s+gi)\b/.test(norm)
  ) {
    return {
      topic: 'tc1',
      reply: `${cap(voice.selfPronoun)} hơi khó tự tả kiểu đau, ${voice.doctorPronoun} gợi ý vài từ như âm ỉ, nhói hay căng tức giúp ${voice.selfPronoun} được không ạ?`,
    };
  }
  // - Trên ca KHÔNG có triệu chứng đau nào:
  const hasAnyPain =
    osceCase.primarySymptom === 'dau_dau' ||
    osceCase.primarySymptom === 'dau_nguc' ||
    osceCase.primarySymptom === 'dau_bung' ||
    osceCase.secondarySymptom === 'dau_dau' ||
    osceCase.secondarySymptom === 'dau_nguc' ||
    osceCase.secondarySymptom === 'dau_bung';
  if (!hasAnyPain && /\b(?:dau\s+nhu\s+nao|dau\s+the\s+nao|dau\s+ra\s+sao|dau\s+kieu\s+gi|co\s+dau\s+khong|bi\s+dau\s+khong|^dau$)\b/.test(norm)) {
    return {
      topic: null,
      reply: `${cap(voice.selfPronoun)} không bị đau ở đâu đâu ${voice.doctorPronoun} ạ.`,
    };
  }

  // Câu hỏi nghề cũ ("trước làm", "trước đây làm gì", "nghề cũ") ở ca CHƯA nghỉ hưu
  const hasRetiredFact = osceCase.facts.some((f) => f.id === 'b3_nghe_truoc_huu');
  if (
    !hasRetiredFact &&
    /\b(?:truoc\s+lam|truoc\s+day\s+(?:lam|nghe)|nghe\s+cu|cong\s+viec\s+cu|truoc\s+kia\s+lam|hoi\s+truoc\s+lam|luc\s+truoc\s+lam)\b/.test(
      norm,
    )
  ) {
    return {
      topic: null,
      reply: `${cap(voice.selfPronoun)} vẫn chưa nghỉ hưu đâu ${voice.doctorPronoun} ạ, trước giờ vẫn làm công việc hiện tại thôi.`,
    };
  }

  return null;
}

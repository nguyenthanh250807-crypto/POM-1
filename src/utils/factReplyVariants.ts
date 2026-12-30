import type { OsceCase, PatientFact } from '../types/osce';
import { getPersonaVoice } from './unexpectedFallbacks';

type VoiceGroup = 'young' | 'elder';

interface VTokens {
  S: string;
  s: string;
  d: string;
  D: string;
  group: VoiceGroup;
}

type Tpl = (v: VTokens) => string;

function cap(word: string): string {
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** Hàm băm ổn định từ `sessionId` để mỗi phiên học có chuỗi biến thể khác nhau. */
export function hashSessionSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getTokens(osceCase: OsceCase): VTokens {
  const voice = getPersonaVoice(osceCase);
  return {
    S: cap(voice.selfPronoun),
    s: voice.selfPronoun,
    d: voice.doctorPronoun,
    D: cap(voice.doctorPronoun),
    group: voice.age >= 42 ? 'elder' : 'young',
  };
}

/**
 * Ngân hàng câu mở đầu đa biến thể (rút từ Phần 1 file 1.000 câu nói thực tế).
 * TUYỆT ĐỐI không lộ tên, tuổi, nghề, địa chỉ hay 2 triệu chứng chính!
 */
const OPENING_LINE_BANK: Record<VoiceGroup, ReadonlyArray<Tpl>> = {
  young: [
    ({ s, d }) => `Chào ${d}, mấy hôm nay trong người ${s} thấy khó chịu quá nên đi khám.`,
    ({ S, d, s }) => `${S} chào ${d} ạ, hôm nay ${s} thấy người không được khỏe nên ghé kiểm tra.`,
    ({ s, d }) => `Chào ${d}, ${s} vào khám vì mấy hôm nay người mệt quá.`,
    ({ s, d }) => `Dạ ${s} chào ${d}, mấy hôm nay sức khỏe khác thường quá nên đi xem thử.`,
    ({ S, d, s }) => `${S} chào ${d} ạ, người nhà khuyên mãi nên hôm nay ${s} mới đi khám.`,
    ({ s, d }) => `Chào ${d}, mấy hôm nay người cứ uể oải nên ${s} tranh thủ đi khám cho yên tâm.`,
  ],
  elder: [
    ({ s, d }) => `Chào ${d}, mấy hôm nay trong người ${s} khó chịu quá nên vào khám.`,
    ({ S, d, s }) => `${S} chào ${d}, hôm nay ${s} thấy người không được ổn nên đi kiểm tra.`,
    ({ s, d }) => `Chào ${d}, mấy hôm nay ${s} mệt trong người lắm nên nhờ ${d} xem giúp.`,
    ({ S, d }) => `${S} chào ${d} nhé, mấy hôm nay trong người cứ thấy khác thường quá.`,
    ({ s, d }) => `Chào ${d}, con cháu khuyên mãi nên hôm nay ${s} mới chịu vào khám đấy.`,
    ({ s, d }) => `Chào ${d}, ${s} mới tới phòng khám, nhờ ${d} hỏi thăm giúp ${s} nhé.`,
  ],
};

/**
 * Ngân hàng đa biến thể cho 5 bước giao tiếp phổ quát (lấy trực tiếp từ bộ 1.000 câu nói).
 * Giữ nguyên ý nghĩa đúng bảng kiểm, tuyệt đối không bịa dữ kiện y khoa.
 */
const UNIVERSAL_STEP_BANK: Record<string, Record<VoiceGroup, ReadonlyArray<Tpl>>> = {
  b1a_chao_hoi: {
    young: [
      ({ d }) => `Dạ chào ${d} ạ.`,
      ({ s, d }) => `Chào ${d}, hôm nay ${s} thấy người mệt nên đi khám ạ.`,
      ({ s, d }) => `Dạ chào ${d}, nhờ ${d} khám giúp ${s} hôm nay với ạ.`,
      ({ s, d }) => `Chào ${d} ạ, ${s} mới tới phòng khám.`,
      ({ s, d }) => `Dạ ${s} chào ${d}, ${s} sẵn sàng trả lời rồi ạ.`,
    ],
    elder: [
      ({ d }) => `Chào ${d} nhé.`,
      ({ s, d }) => `Chào ${d}, hôm nay ${s} thấy trong người khó chịu nên vào khám.`,
      ({ s, d }) => `Ừ chào ${d}, nhờ ${d} xem giúp ${s} với nhé.`,
      ({ s, d }) => `Chào ${d} ạ, mấy hôm nay ${s} mệt quá.`,
      ({ s, d }) => `Ừ chào ${d}, ${s} ngồi đây nghe rồi.`,
    ],
  },
  b1b_gioi_thieu_nvyt: {
    young: [
      ({ s, d }) => `Dạ vâng, chào ${d}, mong ${d} xem giúp ${s} nhé.`,
      ({ s }) => `À vâng, ${s} nghe rõ rồi ạ.`,
      ({ s, d }) => `Dạ vâng, nghe ${d} giới thiệu lịch sự vậy ${s} thấy thoải mái hơn rồi ạ.`,
      ({ s, d }) => `Vâng, chào ${d}, có gì ${s} kể hết cho ${d} nghe nhé.`,
      ({ s, d }) => `Dạ được ạ, nhờ ${d} hỏi thăm giúp ${s} với nhé.`,
    ],
    elder: [
      ({ s, d }) => `À vâng, chào ${d}, nhờ ${d} hỏi thăm xem giúp ${s} nhé.`,
      ({ s, d }) => `Ừ, ${s} nghe rõ rồi ${d} ạ.`,
      ({ s, d }) => `À ra là ${d} trực ở đây, có gì ${s} kể hết cho ${d} nghe.`,
      ({ d }) => `Vâng chào ${d}, may quá gặp ${d} hỏi bệnh giúp.`,
      ({ s, d }) => `Ừ được rồi ${d}, ${s} hợp tác hết mình nhé.`,
    ],
  },
  b2a_xin_phep: {
    young: [
      ({ d }) => `Dạ vâng, ${d} cứ hỏi thoải mái ạ.`,
      ({ s, d }) => `Dạ được ạ, ${d} cứ hỏi và ghi chép giúp ${s} nhé.`,
      ({ d }) => `Dạ không ngại gì đâu, ${d} cứ vừa hỏi vừa ghi đi ạ.`,
      ({ s, d }) => `Vâng ạ, ${s} sẵn sàng rồi, ${d} cứ hỏi từng câu nhé.`,
      ({ d }) => `Được thôi ${d} ạ, ${d} cứ ghi lại cho khỏi quên.`,
    ],
    elder: [
      ({ s, d }) => `Được chứ, ${d} cứ hỏi đi ${s} trả lời.`,
      ({ d }) => `Ừ, ${d} cứ ghi chép đi cho nhớ.`,
      ({ s, d }) => `Thoải mái thôi ${d}, ${d} cần hỏi gì cứ hỏi ${s} nhé.`,
      ({ s, d }) => `Vâng, ${d} cứ vừa hỏi vừa ghi đi, ${s} nói chậm cho kịp chép.`,
      ({ d }) => `Được rồi ${d}, bắt đầu hỏi đi nhé.`,
    ],
  },
  b2b_bao_mat: {
    young: [
      ({ s, d }) => `Dạ nghe ${d} nói bảo mật vậy ${s} yên tâm rồi ạ.`,
      ({ s, d }) => `Vâng, cảm ơn ${d}, được giữ kín vậy ${s} sẽ kể thật hết ạ.`,
      ({ s, d }) => `Dạ yên tâm rồi ạ, ${d} giữ kín thông tin giúp ${s} là tốt quá rồi.`,
      ({ s, d }) => `Nghe ${d} cam kết bảo mật vậy ${s} nhẹ cả người ạ.`,
      ({ s, d }) => `Dạ vâng, thế thì ${s} yên tâm chia sẻ với ${d} rồi ạ.`,
    ],
    elder: [
      ({ s, d }) => `Thế thì ${s} yên tâm chia sẻ rồi ${d} ạ.`,
      ({ s }) => `Ừ, giữ kín thông tin giúp ${s} là tốt quá rồi.`,
      ({ s, d }) => `Nghe ${d} bảo mật vậy ${s} nhẹ cả người, có gì ${s} kể thật hết nhé.`,
      ({ s, d }) => `Vâng, cảm ơn ${d}, thế thì ${s} yên tâm nói hết rồi.`,
      ({ s, d }) => `Ừ được vậy thì tốt quá, ${s} không ngại chia sẻ nữa đâu ${d}.`,
    ],
  },
  b_tom_tat_cls: {
    young: [
      ({ s, d }) => `Dạ đúng như ${d} vừa tóm tắt rồi ạ, ${s} đồng ý đi làm xét nghiệm kiểm tra cho yên tâm.`,
      ({ s, d }) => `Vâng, đúng hết rồi ạ, cảm ơn ${d}, để ${s} đi làm kiểm tra thêm ngay ạ.`,
      ({ s }) => `Dạ chuẩn ý ${s} vừa kể rồi, ${s} sẽ đi làm xét nghiệm theo hướng dẫn ạ.`,
      ({ s, d }) => `Đúng rồi ${d} ạ, giờ ${s} chờ bác sĩ khám và làm kiểm tra cần thiết nhé.`,
      ({ s, d }) => `Vâng đầy đủ hết rồi ạ, cảm ơn ${d} đã lắng nghe kỹ giúp ${s} nhé.`,
    ],
    elder: [
      ({ s, d }) => `Đúng rồi đấy ${d} ạ, ${s} đồng ý đi làm xét nghiệm cho rõ ràng.`,
      ({ d }) => `Vâng, nghe theo ${d}, cứ làm kiểm tra thêm cho yên tâm ${d} ạ.`,
      ({ s, d }) => `Đầy đủ và chính xác hết rồi, ${s} sẽ đi làm xét nghiệm theo hướng dẫn, cảm ơn ${d}!`,
      ({ s, d }) => `Đúng như ${s} vừa kể rồi đấy, cảm ơn ${d} hỏi han cẩn thận nhé.`,
      ({ d }) => `Ừ đúng hết rồi, giờ ${d} cho làm kiểm tra thêm giúp nhé, cảm ơn ${d}!`,
    ],
  },
};

const COMMON_LOWER_START_RE =
  /^(?:Chú|Cô|Bác|Bà|Ông|Em|Mình|Tôi|Đây|Hôm|Từ|Bắt|Mới|Sáng|Chiều|Tối|Đêm|Đau|Sốt|Ho|Nôn|Khó|Phân|Kiểu|Mức|Trước|Ở|Trong|Quanh|Nhà|Phòng|Khu|Môi|Chỗ|Mấy|Còn|Vừa|Lúc|Khi|Nếu|Cứ|Thấy|Thường|Trung|Bình|Rải|Hai|Ba|Bốn|Năm|Một|Không|Có|Chưa|Ngoài|Mệt|Hơi|Nhìn|Cặp|Nhiệt|Người|Từng|Chỉ|Đợt|Bếp|Quán|Cơn|Buổi|Tầm|Khoảng|Giữa|Vùng|Ngực|Đầu|Bụng|Đầy|Ăn|Uống|Ngủ|Nằm|Ngồi|Đi|Chạy|Bị|Gặp|Lần|Sau|Ngay|Do|Vẫn|Hầu|Cũng)\b/;

function lowerFirstIfCommon(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  if (COMMON_LOWER_START_RE.test(trimmed)) {
    return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  }
  return trimmed;
}

function stripTrailingPeriod(text: string): string {
  return text.trim().replace(/[.]+$/, '').trim();
}

function getFactCategory(factId: string):
  | 'name'
  | 'age'
  | 'job'
  | 'address'
  | 'retired_prev'
  | 'reason'
  | 'history'
  | 'clinical' {
  if (factId === 'b3a_ten') return 'name';
  if (factId === 'b3b_tuoi') return 'age';
  if (factId === 'b3c_nghe_nghiep') return 'job';
  if (factId === 'b3d_dia_chi') return 'address';
  if (factId === 'b3_nghe_truoc_huu') return 'retired_prev';
  if (factId === 'b4_ly_do') return 'reason';
  if (factId.startsWith('tiensu_')) return 'history';
  return 'clinical';
}

/**
 * Bọc câu trả lời gốc theo nhiều cách mở/kết tự nhiên mà **giữ nguyên 100% nội dung dữ kiện thật**
 * (tên, tuổi, con số, triệu chứng, phủ định, trạng thái nghỉ hưu — không bịa, không lược bỏ).
 */
function buildFaithfulWrappers(
  original: string,
  category: ReturnType<typeof getFactCategory>,
  v: VTokens,
  isShort: boolean,
): string[] {
  const clean = original.trim();
  if (!clean) return [clean];
  const lower = lowerFirstIfCommon(clean);
  const noDot = stripTrailingPeriod(lower);
  const { s, d } = v;
  const alreadyDa = /^(?:Dạ|Vâng|Ừ|À)\b/i.test(clean);
  const alreadyEndA = /(?:ạ|nhé|đấy|nha|nhỉ)[.!?]?$/i.test(clean);
  const endA = alreadyEndA ? '.' : ` ${d} ạ.`;
  const endShort = alreadyEndA ? '.' : ' ạ.';

  if (alreadyDa) {
    // Tránh lặp kép "Dạ dạ..." — chỉ tạo biến thể đuôi ngắn gọn tự nhiên
    const baseNoDot = stripTrailingPeriod(clean);
    return isShort
      ? [clean, `${baseNoDot}.`, clean.replace(/^Dạ\s+/i, 'Vâng ')]
      : [clean, `${baseNoDot}, đúng vậy đấy ${d}.`, clean.replace(/^Dạ\s+/i, 'Vâng, ')];
  }

  // Câu rất ngắn (vd: "Ho khan thôi, không có đờm.") giữ độ dài gọn (< 60 ký tự)
  if (isShort) {
    return [
      clean,
      `Dạ ${noDot}${endShort}`,
      `Vâng, ${noDot}.`,
      `${stripTrailingPeriod(clean)} ${d} ạ.`,
      `À ${noDot}${endShort}`,
    ];
  }

  switch (category) {
    case 'name':
      return [
        clean,
        `Dạ ${lower}`,
        `Vâng ${d}, ${noDot}.`,
        `À ${noDot}${endA}`,
      ];
    case 'age':
      return [
        clean,
        `Dạ năm nay ${noDot}.`,
        `Vâng, ${noDot}${endA}`,
        `À ${lower}`,
      ];
    case 'job':
    case 'address':
      return [
        clean,
        `Dạ ${lower}`,
        `Vâng, ${noDot}${endA}`,
        `Hiện tại thì ${lower}`,
      ];
    case 'retired_prev':
      return [
        clean,
        `Dạ, ${lower}`,
        `Vâng ${d}, ${noDot}.`,
        `Hồi trước khi nghỉ thì ${noDot}.`,
      ];
    case 'reason':
      return [
        clean,
        `Dạ ${lower}`,
        `Vâng ${d}, ${noDot}.`,
        `À đúng rồi, ${lower}`,
        `${stripTrailingPeriod(clean)} ${d} ạ.`,
      ];
    case 'history':
      return [
        clean,
        `Theo ${s} nhớ thì ${lower}`,
        `Dạ ${lower}`,
        `Vâng ${d}, ${noDot}.`,
        `Nói thật với ${d} là ${lower}`,
      ];
    default:
      return [
        clean,
        `Dạ ${lower}`,
        `Theo ${s} để ý thì ${lower}`,
        `Vâng ${d}, ${noDot}.`,
        `À ${noDot}${endA}`,
        `Cụ thể là ${lower}`,
      ];
  }
}

/**
 * Tạo câu mở đầu tự nhiên đa biến thể cho phiên học/thi `isPool16` dựa trên `sessionId`.
 * Tuyệt đối không lộ tên, tuổi hay 2 triệu chứng chính!
 */
export function getVariedOpeningLine(
  osceCase: OsceCase,
  sessionId: string,
  fallbackOpening: string,
): string {
  if (!osceCase.isPool16) return fallbackOpening;
  const v = getTokens(osceCase);
  const bank = OPENING_LINE_BANK[v.group];
  const idx = hashSessionSeed(`${sessionId}:opening`) % bank.length;
  return bank[idx](v);
}

/**
 * Trả lời đa biến thể cho từng `fact` của 16 ca (`isPool16`):
 * - Khác nhau giữa các phiên học/thi (seed từ `sessionId`) để không học vẹt cố định.
 * - Khác nhau khi bác sĩ hỏi lặp lại cùng 1 câu trong cùng phiên (`askCount >= 2`).
 * - Giữ nguyên 100% dữ kiện y khoa gốc (không bịa, không lược bỏ, không lộ nghề cũ).
 */
export function renderVariedFactReply(
  fact: PatientFact,
  osceCase: OsceCase,
  sessionId: string,
  askCount: number,
  turnSeq: number,
): string {
  const original = fact.patientReply?.trim() ?? '';
  if (!osceCase.isPool16) return original;
  // Các câu `patient_asks` trả lời phản hồi riêng giữ đúng kịch bản
  if ((fact.direction ?? 'doctor_asks') === 'patient_asks') return original;

  const v = getTokens(osceCase);
  const seed = hashSessionSeed(`${sessionId}:${fact.id}`);

  // 1. Nhóm bước giao tiếp phổ quát -> dùng trực tiếp bộ câu nói 1.000 câu
  const universal = UNIVERSAL_STEP_BANK[fact.id];
  if (universal) {
    const pool = universal[v.group];
    const idx = (seed + Math.max(0, askCount - 1) + Math.floor(turnSeq / 2)) % pool.length;
    return pool[idx](v);
  }

  // 2. Nhóm dữ kiện hành chính & lâm sàng -> giữ nguyên 100% cốt lõi sự thật, đổi cách mở/kết
  const category = getFactCategory(fact.id);
  const isShort = original.length <= 42;
  const variants = buildFaithfulWrappers(original, category, v, isShort);

  // Khi bác sĩ hỏi lặp lại lần >= 2 trong cùng 1 phiên, ưu tiên câu mở đầu "nhắc lại" tự nhiên
  if (askCount >= 2 && original.length > 0 && !isShort) {
    const repeatPrefixes: Tpl[] = [
      ({ s }) => `Như ${s} vừa nói rồi, `,
      ({ S }) => `${S} nhắc lại nhé, `,
      ({ s, d }) => `Vâng ${d}, đúng như ${s} kể lúc nãy, `,
    ];
    const base = variants[(seed + askCount) % variants.length];
    const pIdx = (seed + askCount) % repeatPrefixes.length;
    const prefix = repeatPrefixes[pIdx](v);
    const cleanedCore = lowerFirstIfCommon(original);
    // Xoay giữa biến thể thường và câu có tiền tố nhắc lại
    if (askCount % 2 === 0 && cleanedCore.length + prefix.length <= 165) {
      return `${prefix}${cleanedCore}`;
    }
    return base;
  }

  const idx = (seed + Math.max(0, askCount - 1)) % variants.length;
  return variants[idx];
}

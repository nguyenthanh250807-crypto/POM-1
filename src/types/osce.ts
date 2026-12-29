/**
 * Schema nền tảng cho repo pom1-osce.
 * Tuyệt đối không chứa dữ liệu y khoa giả; Trạm 3 chờ tài liệu gốc từ người dùng.
 */
export const DEFAULT_STATION_DURATION_SEC = 360; // 6 phút đếm ngược

export type StationNumber = 1 | 2 | 3;
export type FactDirection = 'doctor_asks' | 'patient_asks';
export type LateOrderPolicy = 'deduct' | 'ignore' | 'full';
export type ItemOutcome =
  | 'pending'
  | 'on_time'
  | 'skipped'
  | 'late_recovered'
  | 'out_of_order'
  | 'duplicate';

export interface StationMeta {
  station: StationNumber;
  label: string;
  description: string;
  hasOfficialTemplate: boolean;
}

export const STATION_META: Record<StationNumber, StationMeta> = {
  1: {
    station: 1,
    label: 'Trạm 1 · Khai thác thông tin',
    description: 'Bác sĩ khai thác thông tin từ bệnh nhân (chờ bảng kiểm POM 1 gốc).',
    hasOfficialTemplate: false,
  },
  2: {
    station: 2,
    label: 'Trạm 2 · Cung cấp thông tin',
    description: 'Bác sĩ cung cấp / giải thích thông tin cho bệnh nhân (chờ bảng kiểm POM 1 gốc).',
    hasOfficialTemplate: false,
  },
  3: {
    station: 3,
    label: 'Trạm 3 · Chưa xác định',
    description: '[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]',
    hasOfficialTemplate: false,
  },
};

export interface IntentGroup {
  /** Các cụm trong cùng nhóm có quan hệ OR; giữa các nhóm là AND */
  anyOf: string[];
}

export interface PatientFact {
  id: string;
  stage: string;
  order: number;
  /** Hướng giao tiếp: mặc định 'doctor_asks' (BS hỏi -> BN trả lời); 'patient_asks' (BN chủ động hỏi lại -> BS trả lời để chấm) */
  direction?: FactDirection;
  dependsOn?: string[];
  /** Chỉ dùng khi direction === 'patient_asks': câu hỏi nguyên văn BN chủ động hỏi lại BS */
  patientPrompt?: string;
  /** Chỉ dùng khi direction === 'patient_asks': tự kích hoạt sau khi BS hoàn tất các factId này */
  triggerAfterFactIds?: string[];
  /** Chỉ dùng khi direction === 'patient_asks': tự kích hoạt khi BS đạt tới bước order >= triggerAtOrder */
  triggerAtOrder?: number;
  /** Phản hồi trung lập của BN khi BS trả lời chưa đúng/chưa đủ ý câu BN hỏi lại */
  patientReplyOnMiss?: string;
  required: boolean;
  /** Điểm mục lấy từ bảng kiểm gốc (để trống nếu chưa có bảng kiểm chấm điểm) */
  points?: number;
  /** Số điểm trừ riêng khi hỏi bù (chỉ dùng khi policy === 'deduct') */
  latePenalty?: number;
  /** Câu hỏi gợi ý — mặc định ẨN, chỉ hiện khi người học bật công tắc Gợi ý */
  promptHint?: string;
  /** Từ khóa / cụm câu hỏi BS (hoặc cụm ý chấm câu trả lời của BS khi direction === 'patient_asks') */
  questionPatterns: string[];
  /** Nhóm ý nâng cao (AND giữa nhóm, OR trong nhóm) */
  intentGroups?: IntentGroup[];
  /** Lời đáp nguyên văn của bệnh nhân (hoặc phản hồi tiếp nhận khi BS trả lời đạt câu BN hỏi lại) */
  patientReply: string;
  sourceRef?: string;
  note?: string;
}

export interface OsceCase {
  caseId: string;
  station: StationNumber;
  title: string;
  durationSec: number;
  patientProfile: {
    displayName: string;
    openingLine: string;
    personaNote?: string;
  };
  facts: PatientFact[];
  sourceFile?: string;
}

export interface RubricConfig {
  latePolicy: LateOrderPolicy;
  /** Tỉ lệ trừ mặc định (0..1) khi latePolicy === 'deduct' và mục không có latePenalty riêng */
  defaultLatePenaltyRatio: number;
  allowMultiIntentPerMessage: boolean;
  matchThreshold: number;
  /** Mặc định TẮT gợi ý để giống chạy trạm thật */
  hintsEnabled: boolean;
}

export const DEFAULT_RUBRIC_CONFIG: RubricConfig = {
  latePolicy: 'deduct',
  defaultLatePenaltyRatio: 0.5,
  allowMultiIntentPerMessage: true,
  matchThreshold: 0.6,
  hintsEnabled: false,
};

export interface SessionTurn {
  id: string;
  timestampIso: string;
  elapsedSec: number;
  role: 'doctor' | 'patient' | 'system';
  text: string;
  matchedFactIds?: string[];
  outOfScript?: boolean;
  /** True nếu lượt này là câu Bệnh nhân chủ động hỏi lại Bác sĩ */
  isPatientQuestion?: boolean;
  /** Mã mục bảng kiểm gắn với câu Bệnh nhân vừa hỏi lại */
  patientQuestionFactId?: string;
  /** Mã câu hỏi của Bệnh nhân mà lượt này của Bác sĩ đã trả lời */
  answeredPatientQuestionId?: string;
  outcomes?: Array<{
    factId: string;
    outcome: ItemOutcome;
    awardedPoints: number;
    maxPoints: number;
    reason?: string;
  }>;
}

export interface OsceSessionRecord {
  sessionId: string;
  caseId: string;
  station: StationNumber;
  caseTitle: string;
  startedAt: string;
  endedAt: string;
  durationSec: number;
  timeRemainingSec: number;
  rubricConfig: RubricConfig;
  totalScore: number;
  maxScore: number;
  turns: SessionTurn[];
}

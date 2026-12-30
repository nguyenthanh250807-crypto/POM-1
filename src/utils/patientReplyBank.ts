/**
 * Ngân hàng câu nói bệnh nhân đa biến thể theo tình huống giao tiếp thực tế (`POM-1` OSCE Trạm 1).
 * Tổng hợp & chuẩn hóa từ bộ ngân hàng câu nói đời thường 16 ca (phân tách giọng trẻ/ngang tuổi vs trung niên/lớn tuổi).
 *
 * Ràng buộc trung thực y khoa (`user_global`):
 * - 100% giọng người thường, không thuật ngữ chuyên môn y khoa.
 * - Tuyệt đối không bịa chẩn đoán, tên thuốc, liều thuốc hay chỉ số xét nghiệm/sinh hiệu chưa đo.
 * - Không tự lộ tên, số tuổi, nghề cũ (4 ca nghỉ hưu) hay triệu chứng chính khi chưa hỏi lý do.
 * - Xoay vòng biến thể theo `turnSeq` để không lặp câu liên tiếp.
 */

export type ReplyVoiceGroup = 'young' | 'elder';

export interface VoiceTokens {
  S: string;
  s: string;
  d: string;
  D: string;
  group: ReplyVoiceGroup;
}

type TemplateFn = (v: VoiceTokens) => string;

interface DualBank {
  young: ReadonlyArray<TemplateFn>;
  elder: ReadonlyArray<TemplateFn>;
}

const REPLY_BANKS = {
  no_confidentiality: {
    young: [
      ({ s, d }) => `Ủa sao lại không bảo mật ạ? Vậy ${s} hơi ngại chia sẻ đó ${d}...`,
      ({ s, d }) => `Nghe ${d} nói không bảo mật vậy ${s} thấy lo quá, chuyện sức khỏe riêng tư mà...`,
      ({ s, D }) => `${D} nói thật hay đùa thế, không bảo mật thì ${s} không yên tâm kể đâu.`,
    ],
    elder: [
      ({ s, d }) => `Ơ nếu không bảo mật thì ${s} hơi ngại kể thật lắm ${d} ạ.`,
      ({ s, D }) => `${D} nói không bảo mật làm ${s} thấy không yên tâm chút nào cả.`,
      ({ s, d }) => `Sao lại không bảo mật hả ${d}? Thế thì ${s} ngại nói hết ra lắm...`,
    ],
  },
  dismissive_attitude: {
    young: [
      ({ s, d }) => `Nghe ${d} nói lạnh nhạt thế ${s} thấy hơi ngại đó ạ, ${d} hỏi tiếp giúp ${s} nhé.`,
      ({ S, d }) => `Ơ sao ${d} lại nói vậy ạ? ${S} đang mệt thật mà...`,
      ({ s, d }) => `Dạ... vậy ${s} xin lỗi, để ${s} nói ngắn gọn lại, ${d} hỏi từng ý giúp ${s} nhé.`,
    ],
    elder: [
      ({ s, d }) => `Ơ kìa ${d}, ${s} đang ốm đau vào nhờ khám mà sao ${d} nói lạnh nhạt thế?`,
      ({ s, d }) => `À ừ, thế để ${s} nói vắn tắt lại cho ${d} đỡ mất thời gian nhé.`,
      ({ S, D }) => `${D} bận hay mệt à? ${S} cũng chỉ muốn kể cho rõ để yên tâm khám thôi.`,
    ],
  },
  reaction_surprise: {
    young: [
      ({ s, d }) => `Dạ vâng, bị nhiều vậy nên ${s} mới thấy mệt lả và phải đi khám ngay đó ${d} ạ.`,
      ({ s }) => `Ừ, thấy bất thường quá nên ${s} mới lo phải đi kiểm tra liền.`,
      ({ s, d }) => `Vâng, thế nên ${s} mới sốt ruột vào viện hỏi ${d} đây ạ.`,
    ],
    elder: [
      ({ s, d }) => `Ừ, cứ bị suốt thế làm ${s} mệt rũ cả người nên mới phải vào viện đấy ${d} ạ.`,
      ({ s, d }) => `Đúng rồi, thấy nhiều quá nên ${s} mới lo mà đi khám ngay đây ${d}.`,
      ({ s, d }) => `Vâng, có tuổi rồi bị vậy mệt lắm ${d} ạ, nên ${s} mới đi kiểm tra cho chắc.`,
    ],
  },
  reaction_praise: {
    young: [
      ({ s, d }) => `Dạ vâng, nghe ${d} nói vậy ${s} cũng yên tâm hơn ạ.`,
      ({ s }) => `Dạ ${s} cũng cố giữ gìn chứ không dám chủ quan đâu ạ.`,
      ({ d }) => `Cảm ơn ${d}, ${d} hỏi tiếp phần ${d} cần biết nhé.`,
    ],
    elder: [
      ({ s, d }) => `Ừ, ${s} cũng nghĩ thế cho an toàn, nghe ${d} nói vậy ${s} yên tâm hơn rồi.`,
      ({ s, d }) => `Vâng, ${s} không dám chủ quan nên mới vào hỏi ${d} cho chắc đấy ạ.`,
      ({ s, d }) => `Dạ cảm ơn ${d}, ${d} cứ hỏi tiếp chuyện khám cho ${s} nhé.`,
    ],
  },
  reaction_minimize: {
    young: [
      ({ s }) => `Dạ mới nghe thì vậy nhưng cứ âm ỉ làm ${s} khó chịu, không làm việc nổi đâu ạ.`,
      ({ s, d }) => `Nhìn có vẻ nhẹ vậy thôi chứ trong người ${s} vẫn mệt lắm ${d} ạ.`,
      ({ s }) => `Dạ vâng, chỉ có vậy thôi nhưng mấy hôm chưa dứt nên ${s} vẫn hơi lo.`,
    ],
    elder: [
      ({ d }) => `Ừ nghe thì tưởng nhẹ nhưng đến lúc nó lên cơn cũng mệt lắm ${d} ạ.`,
      ({ s }) => `Chỉ có vậy thôi nhưng cứ kéo dài nên ${s} thấy bất an, đi khám cho yên tâm.`,
      ({ d }) => `Có tuổi rồi bị chút cũng thấy mệt trong người lắm ${d} ạ.`,
    ],
  },
  reaction_empathy: {
    young: [
      ({ s, d }) => `Dạ cảm ơn ${d}, mấy hôm nay ${s} cũng ráng chịu mãi mới đi khám đó ạ.`,
      ({ s, d }) => `Nghe ${d} thông cảm vậy ${s} thấy đỡ căng thẳng hơn nhiều, cảm ơn ${d} nhé.`,
      ({ d }) => `Vâng, cảm ơn ${d} hỏi thăm, mong lát khám xong cho đỡ mệt hơn ạ.`,
    ],
    elder: [
      ({ d }) => `Ừ cảm ơn ${d} hỏi thăm, có tuổi rồi ốm chút là mệt lắm ${d} ạ.`,
      ({ s, d }) => `Nghe ${d} nói nhẹ nhàng vậy ${s} thấy yên tâm hẳn, cảm ơn ${d} nhé.`,
      ({ s, d }) => `Vâng, mấy hôm nay mệt trong người quá, nhờ ${d} hỏi kỹ giúp ${s} nhé.`,
    ],
  },
  reaction_alarm: {
    young: [
      ({ s, d }) => `Dạ nghe ${d} nói vậy ${s} cũng hơi lo, mong là không có gì nặng ạ.`,
      ({ s }) => `Ừ, ${s} cũng thấy bất thường nên mới tranh thủ đi kiểm tra liền đó ạ.`,
      ({ s, d }) => `Nghe ${d} nói mà ${s} hơi run rồi đấy, nhờ ${d} xem kỹ giúp ${s} nhé.`,
    ],
    elder: [
      ({ s, d }) => `Ôi nghe ${d} nói thế ${s} cũng lo quá, không biết có sao không ${d} nhỉ?`,
      ({ s, d }) => `Thế nên ${s} mới phải tranh thủ vào viện khám ngay cho yên tâm đấy ${d} ạ.`,
      ({ s, d }) => `Dạ ${s} cũng thấy lo nên mới nhờ ${d} kiểm tra kỹ giúp đây ạ.`,
    ],
  },
  reaction_age_compliment: {
    young: [
      ({ s, d }) => `Dạ cảm ơn ${d} nhé, giờ ${d} hỏi tiếp chuyện khám bệnh giúp ${s} ạ.`,
      ({ s, d }) => `Hihi cảm ơn ${d}, mà mấy hôm nay người ${s} mệt lắm, mình khám tiếp nhé.`,
    ],
    elder: [
      ({ s, d }) => `Cảm ơn ${d} quá khen, người đang mệt nên ${d} tranh thủ hỏi khám giúp ${s} nhé.`,
      ({ d }) => `Ừ cảm ơn ${d} nhé, có tuổi rồi cũng ráng giữ gìn, mình tiếp tục khám nha ${d}.`,
    ],
  },
  followup_better_yet: {
    young: [
      ({ s, d }) => `Dạ chỉ dịu tạm một chút thôi chứ vẫn chưa đỡ hẳn nên ${s} mới phải đi khám đó ${d} ạ.`,
      () => `Chưa đỡ hẳn đâu ạ, vẫn còn thấy mệt và khó chịu trong người lắm.`,
      ({ d }) => `Làm vậy chỉ bớt được chốc lát rồi đâu lại vào đấy ${d} ạ.`,
    ],
    elder: [
      ({ d }) => `Chỉ dễ chịu được chốc lát rồi đâu lại vào đấy ${d} ạ, chưa đỡ hẳn đâu.`,
      ({ s, d }) => `Vẫn chưa đỡ hẳn nên hôm nay ${s} mới phải vào viện khám đấy ${d}.`,
      ({ d }) => `Cũng chỉ tạm dịu chút thôi chứ trong người vẫn còn khó chịu lắm ${d} ạ.`,
    ],
  },
  followup_recurrence: {
    young: [
      ({ s, d }) => `Thấy nó cứ lặp đi lặp lại không dứt nên hôm nay ${s} mới xin nghỉ đi khám luôn đó ${d} ạ.`,
      ({ s }) => `Vẫn hay bị lại mỗi khi gặp lúc khó chịu nên ${s} muốn kiểm tra cho yên tâm ạ.`,
      ({ s, d }) => `Sau đó thấy vẫn không hết hẳn mà người cứ mệt thêm nên ${s} tới gặp ${d} luôn.`,
    ],
    elder: [
      ({ s, d }) => `Thì thấy mấy hôm nó cứ lặp đi lặp lại không dứt nên hôm nay ${s} mới vào khám đây ${d}.`,
      ({ s, d }) => `Sau đó thấy người mệt hơn nên ${s} mới phải đi kiểm tra cho yên tâm đấy ${d} ạ.`,
      ({ s }) => `Vẫn cứ bị lại chứ không tự hết hẳn được nên ${s} mới lo.`,
    ],
  },
  followup_fear_emotion: {
    young: [
      ({ d }) => `Dạ cũng hơi lo ${d} ạ, tại mấy hôm rồi chưa thấy hết hẳn nên muốn khám cho yên tâm.`,
      () => `Có chứ ạ, tự dưng trong người khó chịu mấy hôm liền ai mà chẳng lo.`,
      ({ S, d }) => `${S} chỉ mong ${d} kiểm tra kỹ giúp xem có sao không để còn yên tâm nghỉ ngơi thôi.`,
    ],
    elder: [
      ({ d }) => `Lo lắm chứ ${d}, có tuổi rồi thấy trong người khác lạ là bất an ngay.`,
      ({ s, d }) => `Cũng lo nên ${s} mới tranh thủ đi khám cho rõ ràng đấy ${d} ạ.`,
      ({ S, d }) => `${S} chỉ mong kiểm tra kỹ giúp xem có sao không để còn yên tâm thôi ${d}.`,
    ],
  },
  followup_why_happened: {
    young: [
      ({ s, d }) => `Dạ ${s} cũng không rõ sao tự dưng lại bị vậy nên mới đi khám nhờ ${d} xem giúp ạ.`,
      ({ S, d }) => `${S} cũng không biết nguyên nhân thế nào nữa, nhờ ${d} kiểm tra giúp nhé.`,
    ],
    elder: [
      ({ S, d }) => `${S} cũng chẳng biết sao lại bị vậy nên mới vào viện hỏi ${d} đây.`,
      ({ s, d }) => `Chịu thôi ${d} ạ, tự dưng nó phát ra thế, nhờ ${d} khám giúp ${s} nhé.`,
    ],
  },
  short_backchannel: {
    young: [
      ({ d }) => `Dạ vâng, ${d} cứ hỏi tiếp phần ${d} cần nhé.`,
      ({ s, d }) => `Dạ ${s} vẫn đang nghe đây, ${d} hỏi tiếp đi ạ.`,
      ({ s, d }) => `Vâng ạ, ${d} cần hỏi thêm gì cứ hỏi ${s} nhé.`,
    ],
    elder: [
      ({ s, d }) => `Ừ, ${d} cần biết thêm gì cứ hỏi ${s} trả lời nhé.`,
      ({ s, d }) => `Vâng, ${d} cứ hỏi tiếp đi ${s} nghe đây ạ.`,
      ({ s, d }) => `Được rồi ${d}, ${d} hỏi tiếp chuyện khám giúp ${s} nhé.`,
    ],
  },
  rushing_interrupt: {
    young: [
      ({ s, d }) => `Dạ ${s} đang cố trả lời gọn nhất có thể đây ạ, ${d} cứ hỏi tiếp đi.`,
      ({ s, d }) => `Vâng, thế ${d} cần hỏi ý nào cứ hỏi để ${s} trả lời nhanh gọn nhé.`,
    ],
    elder: [
      ({ s, d }) => `À ừ, để ${s} nói ngắn gọn lại cho ${d} đỡ mất thời gian nhé.`,
      ({ s, d }) => `Dạ ${s} cũng đang cố nói ngắn gọn đây, ${d} cứ từ từ hỏi từng ý giúp ${s} nhé.`,
    ],
  },
} satisfies Record<string, DualBank>;

export type PatientReplyBankKey = keyof typeof REPLY_BANKS;

export function pickBankReply(
  key: PatientReplyBankKey,
  voice: { selfPronoun: string; doctorPronoun: string; age: number },
  turnSeq = 0,
): string {
  const bank = REPLY_BANKS[key];
  const group: ReplyVoiceGroup = voice.age >= 42 ? 'elder' : 'young';
  const pool = bank[group];
  const idx = Math.abs(Math.floor(turnSeq / 2) + turnSeq) % pool.length;
  const s = voice.selfPronoun;
  const d = voice.doctorPronoun;
  return pool[idx]({
    S: s.charAt(0).toUpperCase() + s.slice(1),
    s,
    d,
    D: d.charAt(0).toUpperCase() + d.slice(1),
    group,
  });
}

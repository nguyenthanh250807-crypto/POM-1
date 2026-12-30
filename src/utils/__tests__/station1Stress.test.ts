import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OsceCase, RubricConfig } from '../../types/osce';
import { matchMessageToFacts } from '../answerIdeaMatcher';
import {
  createInitialCaseState,
  isUnheardFallbackReply,
  processDoctorMessage,
} from '../caseEngine';

const CASES_DIR = path.resolve(process.cwd(), 'public/cases');
const loadCase = (file: string): OsceCase =>
  JSON.parse(fs.readFileSync(path.join(CASES_DIR, file), 'utf8')) as OsceCase;

const RUBRIC: RubricConfig = {
  latePolicy: 'deduct',
  defaultLatePenaltyRatio: 0.5,
  allowMultiIntentPerMessage: true,
  matchThreshold: 0.6,
  hintsEnabled: false,
};

describe('Station 1 Unexpected / Adversarial Stress Test (External Calgary-Cambridge / OPQRST / SOCRATES / VN Regional)', () => {
  const c1 = loadCase('s1_dau_dau_non.json');
  const c2 = loadCase('s1_dau_nguc_kho_tho.json');
  const c3 = loadCase('s1_dau_bung_tieu_chay.json');
  const c4 = loadCase('s1_sot_ho.json');

  it('handles regional Vietnamese, colloquialisms, and common abbreviations', () => {
    const checks: Array<{ label: string; c: OsceCase; msg: string; expectIds: string[] }> = [
      // Abbreviations in greeting/intro
      {
        label: 'Greeting abbrev sv y3',
        c: c1,
        msg: 'chao anh, em la sv y3 phu trach kham hom nay',
        expectIds: ['b1a_chao_hoi', 'b1b_gioi_thieu_nvyt'],
      },
      {
        label: 'Greeting abbrev nvyt',
        c: c2,
        msg: 'cháu chào bác, cháu là nvyt trực hôm nay',
        expectIds: ['b1a_chao_hoi', 'b1b_gioi_thieu_nvyt'],
      },
      // Confidentiality & note-taking colloquial
      {
        label: 'Permission & privacy natural',
        c: c1,
        msg: 'anh cho phép tôi hỏi thăm và giữ kín toàn bộ thông tin nhé',
        expectIds: ['b2a_xin_phep', 'b2b_bao_mat'],
      },
      // Screenshot exact split turns
      { label: 'Screenshot 1/8: chào bác ạ', c: c1, msg: 'chào bác ạ', expectIds: ['b1a_chao_hoi'] },
      { label: 'Screenshot 1/9: em là nhân viên y tế ạ', c: c1, msg: 'em là nhân viên y tế ạ', expectIds: ['b1b_gioi_thieu_nvyt'] },
      { label: 'Screenshot 2: em xin phép thăm khám cho bác', c: c1, msg: 'em xin phép thăm khám cho bác', expectIds: ['b2a_xin_phep'] },
      { label: 'Screenshot 3: em xin phép khám và hứa bảo mật ạ', c: c1, msg: 'em xin phép khám và hứa bảo mật ạ', expectIds: ['b2a_xin_phep', 'b2b_bao_mat'] },
      { label: 'Screenshot 4: bác tên gì ạ', c: c1, msg: 'bác tên gì ạ', expectIds: ['b3a_ten'] },
      { label: 'Screenshot 4/10: bác làm nghề gì ạ (NO flex_anh_huong!)', c: c1, msg: 'bác làm nghề gì ạ', expectIds: ['b3c_nghe_nghiep'] },
      { label: 'Screenshot 5: bác thường hay nôn lúc nào ạ', c: c1, msg: 'bác thường hay nôn lúc nào ạ', expectIds: ['tc2_non_thoi_gian'] },
      { label: 'Screenshot 6: tần số nôn', c: c1, msg: 'tần số nôn', expectIds: ['tc2_non_so_lan'] },
      { label: 'Pain location NOT matching address', c: c1, msg: 'anh đau đầu ở đâu?', expectIds: ['tc1_dau_dau_vi_tri'] },
      { label: 'Address alone matching b3d', c: c1, msg: 'bác sống ở đâu ạ?', expectIds: ['b3d_dia_chi'] },
      // Admin retired abbrev
      {
        label: 'Retired abbrev trc khi nghi huu',
        c: c2,
        msg: 'trc khi nghi huu bac lam gi a',
        expectIds: ['b3_nghe_truoc_huu'],
      },
      // Reason for visit (natural Calgary-Cambridge open question)
      {
        label: 'Reason open phrasing',
        c: c1,
        msg: 'anh co the ke hom nay dieu gi dua anh den gap bac si?',
        expectIds: ['b4_ly_do'],
      },
      // Southern / regional terms for vomiting (ói / mửa) & diarrhea (đi tiêu / đi cầu)
      {
        label: 'Vomiting regional ói count',
        c: c1,
        msg: 'một ngày anh ói mấy lần rồi',
        expectIds: ['tc2_non_so_lan'],
      },
      {
        label: 'Vomiting regional mửa onset',
        c: c1,
        msg: 'anh bắt đầu mửa từ khi nào',
        expectIds: ['tc2_non_thoi_gian'],
      },
      {
        label: 'Vomiting projectile alt phrasing',
        c: c1,
        msg: 'ói có văng mạnh ra xa không hay ra một phần thức ăn',
        expectIds: ['tc2_non_tinh_chat_muc_do'],
      },
      {
        label: 'Diarrhea regional đi tiêu count',
        c: c3,
        msg: 'một ngày chị đi tiêu mấy lần',
        expectIds: ['tc2_tieu_chay_so_lan'],
      },
      {
        label: 'Diarrhea regional đi cầu onset',
        c: c3,
        msg: 'chị bắt đầu đi cầu lỏng từ bao giờ',
        expectIds: ['tc2_tieu_chay_thoi_gian'],
      },
      {
        label: 'Diarrhea regional stool bã cà phê / máu / nhầy',
        c: c3,
        msg: 'phân đi cầu có lẫn máu hay đen như bã cà phê không',
        expectIds: ['tc2_tieu_chay_tinh_chat_phan'],
      },
      // OPQRST chest pain phrasing
      {
        label: 'Chest pain đè ép / bóp nghẹt / sau xương ức',
        c: c2,
        msg: 'đau ngực có cảm giác đè ép hay bóp nghẹt không',
        expectIds: ['tc1_dau_nguc_muc_do'],
      },
      {
        label: 'Chest pain radiation lên cằm / tay trái',
        c: c2,
        msg: 'đau ngực có lan lên cằm hay xuống tay trái không',
        expectIds: ['tc1_dau_nguc_vi_tri'],
      },
      // Cough & Fever natural phrasing
      {
        label: 'Fever thermometer bnh do',
        c: c4,
        msg: 'chú cặp nhiệt sốt bnh độ rồi',
        expectIds: ['tc1_sot_muc_do_dien_tien'],
      },
      {
        label: 'Cough khạc đờm màu gì k',
        c: c4,
        msg: 'chú có khạc đờm màu gì ko',
        expectIds: ['tc2_ho_tinh_chat_dom'],
      },
      // Abdominal pain SOCRATES (thượng vị, hạ sườn, hố chậu)
      {
        label: 'Abdominal pain vùng thượng vị / hạ sườn',
        c: c3,
        msg: 'chị đau bụng ở vùng thượng vị hay hạ sườn',
        expectIds: ['tc1_dau_bung_vi_tri'],
      },
      // Summary + CLS with short Vietnamese phrasing
      {
        label: 'Summary + CLS natural',
        c: c1,
        msg: 'mình tổng kết lại các ý vừa hỏi nhé, anh xem đủ chưa rồi đi làm xét nghiệm',
        expectIds: ['b_tom_tat_cls'],
      },
      // Family history abbrev tsgd
      {
        label: 'Family history abbrev tsgd',
        c: c4,
        msg: 'tsgd có ai bị tương tự ko',
        expectIds: ['tiensu_gia_dinh'],
      },
    ];

    const diffs: string[] = [];
    for (const row of checks) {
      const got = matchMessageToFacts(row.msg, row.c.facts).map((m) => m.factId);
      const ok =
        got.length === row.expectIds.length &&
        row.expectIds.every((id) => got.includes(id));
      if (!ok) {
        diffs.push(`[MISS] ${row.label}: "${row.msg}" => got=[${got.join(',')}], expect=[${row.expectIds.join(',')}]`);
      }
    }
    expect(diffs, diffs.join('\n')).toEqual([]);
  });

  it('bắt chính xác bẫy forbiddenRules kể cả viết tắt (ko/k) và từ vùng miền (ói/mửa/đi cầu/đi tiêu)', () => {
    const traps: Array<{ label: string; c: OsceCase; msg: string; ruleId: string }> = [
      { label: 'Abbrev blame ko', c: c1, msg: 'tại sao ko đi khám sớm', ruleId: 'forbid_blame_why' },
      { label: 'Abbrev blame k', c: c3, msg: 'vì sao k đi viện luôn', ruleId: 'forbid_blame_why' },
      { label: 'No subject blame', c: c1, msg: 'vì sao không đi khám?', ruleId: 'forbid_blame_why' },
      { label: 'Blame tự mua thuốc', c: c3, msg: 'sao lại làm thế tự mua thuốc uống', ruleId: 'forbid_blame_why' },
      { label: 'Regional ói position', c: c1, msg: 'anh ói ở chỗ nào?', ruleId: 'forbid_loc_non' },
      { label: 'Regional mửa duration', c: c1, msg: 'mỗi lần mửa kéo dài bao lâu?', ruleId: 'forbid_dur_non' },
      { label: 'Regional đi cầu position', c: c3, msg: 'chị đi cầu ở vùng nào?', ruleId: 'forbid_loc_tieu_chay' },
      { label: 'Regional đi tiêu duration', c: c3, msg: 'đi tiêu kéo dài bao lâu?', ruleId: 'forbid_dur_tieu_chay' },
      { label: 'Regional khó thở chỗ nào', c: c2, msg: 'bác khó thở chỗ nào?', ruleId: 'forbid_loc_kho_tho' },
      { label: 'Ho vị trí', c: c4, msg: 'chú bị ho ở vùng nào?', ruleId: 'forbid_loc_ho' },
      { label: 'Sốt hướng lan', c: c4, msg: 'hướng lan của cơn sốt thế nào?', ruleId: 'forbid_loc_sot' },
    ];

    const diffs: string[] = [];
    for (const t of traps) {
      const res = processDoctorMessage(createInitialCaseState(t.c, RUBRIC), t.msg, 10);
      const ids = res.penalties.map((p) => p.ruleId);
      if (!ids.includes(t.ruleId)) {
        diffs.push(`[TRAP MISSED] ${t.label}: "${t.msg}" => got=[${ids.join(',')}], expect=[${t.ruleId}]`);
      }
    }
    expect(diffs, diffs.join('\n')).toEqual([]);
  });

  it('KHÔNG phạt nhầm câu hỏi lâm sàng hợp lệ & KHÔNG bịa dữ kiện với câu curveball', () => {
    const safeQueries: Array<{ c: OsceCase; msg: string }> = [
      { c: c1, msg: 'anh đau đầu ở đâu và có buồn nôn không?' },
      { c: c2, msg: 'đau ngực ở vùng nào có kèm khó thở không?' },
      { c: c3, msg: 'đau bụng ở đâu kèm tiêu chảy không?' },
      { c: c3, msg: 'cơn đau bụng kéo dài bao lâu, một ngày đi ngoài mấy lần?' },
      { c: c4, msg: 'chú họ tên gì, địa chỉ ở đâu?' },
      { c: c4, msg: 'sốt và ho bắt đầu từ khi nào?' },
      { c: c4, msg: 'vì sao hôm nay chú đến khám?' },
      { c: c1, msg: 'nôn xong anh có đỡ đau đầu không?' },
      { c: c2, msg: 'bác có thấy khó thở khi nằm đầu thấp không?' },
      { c: c3, msg: 'bị đi ngoài mấy hôm rồi ạ?' },
      { c: c1, msg: 'trước khi đi khám anh đã uống thuốc gì chưa?' },
      { c: c1, msg: 'mẹ anh có bị đau đầu giống vậy không?' },
      { c: c2, msg: 'có ho không, đau ngực ở đâu?' },
      { c: c4, msg: 'chú có sốt không, có đau đầu ở vị trí nào kèm theo không?' },
    ];

    const falsePositives: string[] = [];
    for (const q of safeQueries) {
      const res = processDoctorMessage(createInitialCaseState(q.c, RUBRIC), q.msg, 10);
      if (res.penalties.length > 0) {
        falsePositives.push(`[FALSE PENALTY] "${q.msg}" => ${res.penalties.map((p) => p.ruleId).join(',')}`);
      }
    }
    expect(falsePositives, falsePositives.join('\n')).toEqual([]);

    // Curveball out-of-script queries -> must return OUT_OF_SCRIPT_REPLY
    const curveballs = [
      'bác sĩ ơi kê đơn thuốc luôn đi',
      'có phải anh bị ung thư não không?',
      'hôm nay giá xét nghiệm hết bao nhiêu tiền?',
    ];
    for (const cb of curveballs) {
      const res = processDoctorMessage(createInitialCaseState(c1, RUBRIC), cb, 10);
      expect(res.outOfScript, cb).toBe(true);
      expect(isUnheardFallbackReply(res.patientReply), cb).toBe(true);
    }
  });

  it('chặn phủ định ngược nghĩa ở intentGroups (vd: "không bảo mật", "không xin phép")', () => {
    const negRes = processDoctorMessage(
      createInitialCaseState(c1, RUBRIC),
      'tôi không xin phép và không bảo mật thông tin của anh đâu',
      5,
    );
    expect(negRes.matches.map((m) => m.factId)).toEqual([]);
  });

  it('Ca 4 chấp nhận mô tả TRƯỚC 1 LOẠI sốt (đúng yêu cầu Untitled 2.md)', () => {
    let s4 = createInitialCaseState(c4, RUBRIC);
    s4 = processDoctorMessage(s4, 'Lý do vào viện?', 5).nextState;
    s4 = processDoctorMessage(s4, 'Chú sốt bao nhiêu độ?', 10).nextState;
    expect(s4.activePatientQuestionId).toBe('tc1_sot_patient_ask_nong_ret');

    const oneType = processDoctorMessage(
      s4,
      'Sốt nóng là người nóng bừng và vã mồ hôi, chú có thấy giống không?',
      15,
    );
    expect(oneType.answeredPatientQuestionId).toBe('tc1_sot_patient_ask_nong_ret');
  });

  it('chịu tải đầu vào nhiễu/cực đoan (rỗng, emoji, spam, HTML, siêu dài, Anh-Việt)', () => {
    const s0 = createInitialCaseState(c1, RUBRIC);
    expect(processDoctorMessage(s0, '   ', 1).doctorTurn).toBeNull();
    expect(processDoctorMessage(s0, '??? 😀👍', 2).outOfScript).toBe(true);
    expect(processDoctorMessage(s0, '<script>alert(1)</script>', 3).outOfScript).toBe(true);
    expect(processDoctorMessage(s0, '38.5', 4).outOfScript).toBe(true);

    const start = Date.now();
    const huge = 'chào '.repeat(250) + 'em là sinh viên y';
    const resHuge = processDoctorMessage(s0, huge, 5);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(resHuge.matches.map((m) => m.factId)).toContain('b1a_chao_hoi');
    expect(resHuge.matches.map((m) => m.factId)).toContain('b1b_gioi_thieu_nvyt');
  });

  it('phối hợp đa ý cực lớn (B1 + B2 + B3 + B4 trong 1 tin nhắn) & bỏ qua câu BN hỏi lại rồi trả lời bù', () => {
    const s0 = createInitialCaseState(c1, RUBRIC);
    const mega = processDoctorMessage(
      s0,
      'Chào anh, em là sinh viên y phụ trách khám. Em xin phép hỏi bệnh và cam kết bảo mật thông tin. Anh cho em hỏi họ tên, tuổi, nghề nghiệp, địa chỉ hiện tại? Hôm nay lý do anh vào viện là gì ạ?',
      12,
    );
    expect(mega.matches.map((m) => m.factId)).toEqual([
      'b1a_chao_hoi',
      'b1b_gioi_thieu_nvyt',
      'b2a_xin_phep',
      'b2b_bao_mat',
      'b3a_ten',
      'b3b_tuoi',
      'b3c_nghe_nghiep',
      'b3d_dia_chi',
      'b4_ly_do',
    ]);

    // Trigger patient_asks ở Ca 1 rồi phớt lờ -> skipped -> trả lời bù -> late_recovered
    let sSkip = processDoctorMessage(mega.nextState, 'Đau đầu ở vị trí nào?', 20).nextState;
    expect(sSkip.activePatientQuestionId).toBe('tc1_patient_ask_mo_ta_dau');
    sSkip = processDoctorMessage(sSkip, 'Anh bắt đầu nôn từ khi nào?', 30).nextState;
    expect(sSkip.activePatientQuestionId).toBeNull();
    expect(sSkip.rubricState.items['tc1_patient_ask_mo_ta_dau'].outcome).toBe('skipped');
    const recovered = processDoctorMessage(sSkip, 'À kiểu đau âm ỉ hay đau nhói ạ?', 40);
    expect(recovered.answeredPatientQuestionId).toBe('tc1_patient_ask_mo_ta_dau');
    expect(recovered.nextState.rubricState.items['tc1_patient_ask_mo_ta_dau'].outcome).toBe(
      'late_recovered',
    );
  });
});

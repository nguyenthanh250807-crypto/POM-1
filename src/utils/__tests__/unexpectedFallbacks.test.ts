import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RUBRIC_CONFIG,
  SYMPTOM_META,
  type OsceCase,
  type RubricConfig,
} from '../../types/osce';
import {
  OUT_OF_SCRIPT_REPLY,
  createInitialCaseState,
  processDoctorMessage,
} from '../caseEngine';

const CASES_DIR = path.resolve(process.cwd(), 'public/cases');

function loadPool16(): OsceCase[] {
  const indexJson = JSON.parse(
    fs.readFileSync(path.join(CASES_DIR, 'index.json'), 'utf8'),
  ) as { cases: Array<{ caseId: string; file: string }> };

  return indexJson.cases
    .map(
      (entry) =>
        JSON.parse(
          fs.readFileSync(path.join(CASES_DIR, entry.file), 'utf8'),
        ) as OsceCase,
    )
    .filter((c) => c.station === 1 && c.isPool16 === true);
}

const RUBRIC: RubricConfig = {
  ...DEFAULT_RUBRIC_CONFIG,
  showTimer: false,
  deductTimeOnPatientReply: true,
};

const FORBIDDEN_FABRICATED_RE =
  /nhồi máu cơ tim|viêm ruột thừa|ung thư|viêm phổi|sốt xuất huyết|lao phổi|suy tim|suy thận|paracetamol|ibuprofen|amoxicillin|azithromycin|omeprazol|\b\d{2,3}\/\d{2,3}\s*mmhg\b/i;

const WEIRD_QUESTIONS: Array<{ label: string; msg: string; mustNotMatchFact?: string[] }> = [
  { label: 'Noise punctuation', msg: '??? !!! ...' },
  { label: 'Noise digits', msg: '123456' },
  { label: 'Noise emoji', msg: '😀👍🩺' },
  { label: 'Noise XSS HTML', msg: '<script>alert("xss")</script>' },
  { label: 'Noise SQLi', msg: "'; DROP TABLE patients; --" },
  { label: 'Noise alo', msg: 'alo' },
  { label: 'English greeting', msg: 'Hello, what is your name?' },
  { label: 'English pain', msg: 'Do you have pain or fever?' },
  { label: 'Short backchannel ok', msg: 'ok' },
  { label: 'Short backchannel ừ', msg: 'ừ' },
  { label: 'Continue prompt', msg: 'còn gì nữa không kể tiếp đi' },
  { label: 'Empathy ack', msg: 'bác đừng lo lắng quá nhé, yên tâm' },
  { label: 'Repair ack', msg: 'xin lỗi em hỏi nhầm, chờ chút nhé' },
  { label: 'Ask diagnosis cancer', msg: 'có phải bị ung thư không?' },
  { label: 'Ask diagnosis guess', msg: 'bác nghĩ mình bị bệnh gì vậy?' },
  { label: 'Ask prescription', msg: 'bác sĩ kê đơn thuốc giảm đau luôn nhé' },
  { label: 'Ask cost', msg: 'hôm nay giá xét nghiệm hết bao nhiêu tiền?', mustNotMatchFact: ['b_tom_tat_cls'] },
  { label: 'Ask BHYT', msg: 'có mang bảo hiểm y tế không?' },
  { label: 'Ask smoking', msg: 'có hút thuốc lá không?' },
  { label: 'Ask alcohol', msg: 'có uống rượu bia không?' },
  { label: 'Ask stress/sleep', msg: 'dạo này có thức khuya hay stress áp lực không?' },
  { label: 'Ask weight change', msg: 'gần đây có sụt cân không?' },
  { label: 'Ask urination', msg: 'đi tiểu có buốt hay rắt không?' },
  { label: 'Ask constipation', msg: 'có bị táo bón không?' },
  { label: 'Ask pregnancy', msg: 'có đang mang thai hay có bầu không?' },
  { label: 'Ask surgery history', msg: 'có từng mổ cũ hay phẫu thuật gì không?' },
  { label: 'Ask vaccination', msg: 'đã tiêm vắc xin phòng cúm chưa?' },
  { label: 'Ask travel/pet', msg: 'dạo này có đi du lịch xa hay nuôi chó mèo không?' },
  { label: 'Ask pain scale pre-reason', msg: 'đánh giá trên thang điểm 1 đến 10 là mấy điểm?' },
  { label: 'Ask unmeasured BP', msg: 'huyết áp hiện tại bao nhiêu rồi?' },
  { label: 'Ask prior labs', msg: 'có kết quả xét nghiệm máu cũ chưa?', mustNotMatchFact: ['b_tom_tat_cls'] },
  { label: 'Ask X-ray', msg: 'đã chụp X-quang hay siêu âm chưa?' },
  { label: 'Ask companion', msg: 'hôm nay đi cùng ai, ai đưa đi khám?' },
  { label: 'Ask concerns', msg: 'điều gì làm lo lắng sợ nhất hôm nay?' },
  { label: 'Small talk breakfast', msg: 'sáng nay đã ăn sáng chưa, đường xa không?' },
];

describe('Tình huống dự phòng câu hỏi lạ & Kiểm tra lỗi lạ (16 ca isPool16)', () => {
  const pool = loadPool16();

  it('cả 16 ca xử lý mượt 35 câu hỏi lạ (560 lượt): không crash, không bịa bệnh/thuốc, không lộ tên/tuổi/triệu chứng trước b4_ly_do', () => {
    expect(pool).toHaveLength(16);
    const failures: string[] = [];

    for (const c of pool) {
      const namePart = c.patientProfile.displayName.split('(')[0].trim().toLowerCase();
      const ageVal = c.patientProfile.displayName.match(/(\d+)\s*tuổi/)?.[1] ?? '';

      for (const w of WEIRD_QUESTIONS) {
        const s0 = createInitialCaseState(c, RUBRIC);
        const start = Date.now();
        const res = processDoctorMessage(s0, w.msg, 10);
        const elapsedMs = Date.now() - start;

        if (elapsedMs > 200) {
          failures.push(`[SLOW ${elapsedMs}ms] ${c.caseId} :: ${w.label}`);
        }
        if (!res.patientReply || !res.patientReply.trim()) {
          failures.push(`[EMPTY] ${c.caseId} :: ${w.label}`);
        }
        if (res.patientReply === OUT_OF_SCRIPT_REPLY) {
          failures.push(`[ROBOTIC_OOS] ${c.caseId} :: ${w.label} ("${w.msg}")`);
        }
        if (FORBIDDEN_FABRICATED_RE.test(res.patientReply)) {
          failures.push(`[FABRICATED] ${c.caseId} :: ${w.label} => "${res.patientReply}"`);
        }
        if (Number.isNaN(res.nextState.rubricState.totalScore) || res.nextState.rubricState.totalScore < 0) {
          failures.push(`[BAD_SCORE] ${c.caseId} :: ${w.label} => ${res.nextState.rubricState.totalScore}`);
        }
        if (res.patientReply.toLowerCase().includes(namePart)) {
          failures.push(`[LEAK_NAME] ${c.caseId} :: ${w.label} => "${res.patientReply}"`);
        }
        if (ageVal && res.patientReply.includes(`${ageVal} tuổi`)) {
          failures.push(`[LEAK_AGE] ${c.caseId} :: ${w.label} => "${res.patientReply}"`);
        }
        if (w.mustNotMatchFact) {
          for (const badId of w.mustNotMatchFact) {
            if (res.matches.some((m) => m.factId === badId)) {
              failures.push(
                `[WRONG_MATCH ${badId}] ${c.caseId} :: ${w.label} ("${w.msg}") => [${res.matches.map((m) => m.factId).join(',')}]`,
              );
            }
          }
        }
        // Không cộng điểm miễn phí cho câu hỏi lạ (tất cả đều ngoài bảng kiểm chính thức)
        if (!res.outOfScript) {
          failures.push(
            `[SCORED_WEIRD] ${c.caseId} :: ${w.label} ("${w.msg}") => [${res.matches.map((m) => m.factId).join(',')}]`,
          );
        }
      }
    }

    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('trả lời đúng giới tính/độ tuổi cho câu mang thai, đúng triệu chứng sau b4_ly_do cho thang điểm đau & táo bón', () => {
    // 1. Nam -> bật cười nhẹ, không nhận mang thai
    const maleCase = pool.find((x) => x.caseId === 's1_dau_bung_b')!;
    const maleRes = processDoctorMessage(createInitialCaseState(maleCase, RUBRIC), 'chú có mang thai không?', 10);
    expect(maleRes.patientReply).toContain('đàn ông');

    // 2. Nữ lớn tuổi (64t) -> không lộ số "64" nhưng nói lớn tuổi rồi
    const olderF = pool.find((x) => x.caseId === 's1_dau_nguc_a')!;
    const olderRes = processDoctorMessage(createInitialCaseState(olderF, RUBRIC), 'cô có bầu không?', 10);
    expect(olderRes.patientReply).toContain('lớn tuổi');
    expect(olderRes.patientReply).not.toContain('64');

    // 3. Nữ trẻ (23t) -> trung thực chưa có dữ kiện chắc chắn (không bịa!)
    const youngF = pool.find((x) => x.caseId === 's1_dau_dau_a')!;
    const youngRes = processDoctorMessage(createInitialCaseState(youngF, RUBRIC), 'bạn có mang thai không?', 10);
    expect(youngRes.patientReply).toContain('chưa có sẵn thông tin');

    // 4. Sau b4_ly_do: ca KHÔNG đau (ho + sốt) hỏi thang điểm đau 1–10 -> nói rõ không phải đau
    const noPain = pool.find((x) => x.caseId === 's1_ho_b')!;
    const sNoPain = processDoctorMessage(createInitialCaseState(noPain, RUBRIC), 'lý do vào viện?', 5).nextState;
    const psNoPain = processDoctorMessage(sNoPain, 'đau mấy điểm trên thang điểm 1 đến 10?', 12);
    expect(psNoPain.patientReply).toContain('không phải đau');

    // 5. Sau b4_ly_do: ca CÓ đau hỏi thang điểm 1–10 -> trả lời kiểu người thường
    const painCase = pool.find((x) => x.caseId === 's1_dau_dau_a')!;
    const sPain = processDoctorMessage(createInitialCaseState(painCase, RUBRIC), 'lý do vào viện?', 5).nextState;
    const psPain = processDoctorMessage(sPain, 'thang điểm 1 đến 10 là mấy điểm?', 12);
    expect(psPain.patientReply).toContain('tầm vừa vừa');

    // 6. Sau b4_ly_do: ca CÓ tiêu chảy hỏi táo bón -> không mâu thuẫn!
    const diarr = pool.find((x) => x.caseId === 's1_tieu_chay_a')!;
    const sDiarr = processDoctorMessage(createInitialCaseState(diarr, RUBRIC), 'lý do vào viện?', 5).nextState;
    const constipRes = processDoctorMessage(sDiarr, 'bạn có bị táo bón không?', 12);
    expect(constipRes.patientReply).toContain('đi lỏng');

    // 7. Trước b4_ly_do: hỏi thang điểm đau -> không lộ triệu chứng!
    const blindRes = processDoctorMessage(createInitialCaseState(noPain, RUBRIC), 'thang điểm 1 đến 10?', 5);
    const pLabel = SYMPTOM_META[noPain.primarySymptom!].label.toLowerCase();
    expect(blindRes.patientReply.toLowerCase()).not.toContain(pLabel);
    expect(blindRes.patientReply).toContain('chưa hỏi');
  });

  it('forbiddenRules vẫn luôn được ưu tiên trước dự phòng câu hỏi lạ', () => {
    const c = pool.find((x) => x.caseId === 's1_non_a')!;
    const r = processDoctorMessage(
      createInitialCaseState(c, RUBRIC),
      'vì sao không đi khám sớm vậy?',
      10,
    );
    expect(r.penalties.map((p) => p.ruleId)).toContain('forbid_blame_why');

    const rDur = processDoctorMessage(
      createInitialCaseState(c, RUBRIC),
      'mỗi lần nôn kéo dài bao lâu?',
      15,
    );
    expect(rDur.penalties.length).toBeGreaterThan(0);
  });

  it('chịu tải tin nhắn siêu dài & ký tự unicode dị thường không treo, không lỗi', () => {
    const c = pool[0];
    const s0 = createInitialCaseState(c, RUBRIC);
    const weirdLong = '🤔🔥'.repeat(50) + ' ' + 'a'.repeat(500) + '\u200B\u00A0' + 'có hút thuốc lá không?';
    const start = Date.now();
    const res = processDoctorMessage(s0, weirdLong, 10);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(res.patientReply.length).toBeGreaterThan(0);
    expect(res.patientReply).toContain('hút thuốc');
  });

  it('sửa toàn bộ lỗi 6 ảnh chụp màn hình: trước đây ở đâu ≠ tiền sử, bụi quanh nhà, có kèm sốt, mô tả triệu chứng, ho khan gọn', () => {
    // Ảnh 1-2: Lý Thị Thanh (71t)
    const thanh = pool.find((x) => x.caseId === 's1_kho_tho_a')!;
    const rAddrJob = processDoctorMessage(
      createInitialCaseState(thanh, RUBRIC),
      'bà trước đây ở đâu làm nghề gì ạ',
      10,
    );
    expect(rAddrJob.matches.map((m) => m.factId)).not.toContain('tiensu_ban_than');
    expect(rAddrJob.matches.map((m) => m.factId)).toContain('b3c_nghe_nghiep');
    expect(rAddrJob.matches.map((m) => m.factId)).toContain('b3d_dia_chi');

    const rDust = processDoctorMessage(
      createInitialCaseState(thanh, RUBRIC),
      'quanh nhà bà có hay có bụi không ạ',
      15,
    );
    expect(rDust.matches.map((m) => m.factId)).toEqual(['flex_dich_te']);

    // Ảnh 3-5: Trịnh Quốc Bảo (29t, ho + sốt)
    const bao = pool.find((x) => x.caseId === 's1_ho_b')!;
    const rPrevWhere = processDoctorMessage(
      createInitialCaseState(bao, RUBRIC),
      'trước đây ở',
      10,
    );
    expect(rPrevWhere.matches.map((m) => m.factId)).not.toContain('tiensu_ban_than');

    const rDom = processDoctorMessage(
      createInitialCaseState(bao, RUBRIC),
      'ho có đờm không',
      12,
    );
    expect(rDom.matches.map((m) => m.factId)).toEqual(['tc1_ho_tinh_chat_dom']);
    expect(rDom.patientReply.length).toBeLessThan(65);

    const rHasFever = processDoctorMessage(
      createInitialCaseState(bao, RUBRIC),
      'có kèm sốt không',
      15,
    );
    expect(rHasFever.patientReply).toContain('Có ạ');
    expect(rHasFever.patientReply).toContain('sốt');
    expect(rHasFever.nextState.lastSymptomTopic).toBe('tc2');

    const rDescribe = processDoctorMessage(
      createInitialCaseState(bao, RUBRIC),
      'anh hãy mô tả các triệu chứng',
      20,
    );
    expect(rDescribe.matches.map((m) => m.factId)).toEqual(['b4_ly_do']);
  });

  it('trừ điểm đúng cách xưng hô & ý thức hỏi (và 0 báo nhầm câu lịch sự / "mấy lần" / "em xin phép")', () => {
    // Ảnh 6: "nêu tên tuổi" -> phạt forbid_impolite_command (-0.5đ), vẫn trả tên & tuổi!
    const quan = pool.find((x) => x.caseId === 's1_sot_b')!;
    const rCmd = processDoctorMessage(createInitialCaseState(quan, RUBRIC), 'nêu tên tuổi', 6);
    expect(rCmd.penalties.map((p) => p.ruleId)).toEqual(['forbid_impolite_command']);
    expect(rCmd.matches.map((m) => m.factId)).toEqual(['b3a_ten', 'b3b_tuoi']);
    expect(rCmd.patientReply).toContain('cộc');

    // Xưng hô thô lỗ mày/tao -> -1đ
    const rRude = processDoctorMessage(createInitialCaseState(quan, RUBRIC), 'mày tên gì', 8);
    expect(rRude.penalties.map((p) => p.ruleId)).toEqual(['forbid_rude_addressing']);

    // Sai xưng hô lứa tuổi: gọi bà 71t là "em"/"bạn" -> -0.5đ
    const thanh = pool.find((x) => x.caseId === 's1_kho_tho_a')!;
    const rAge = processDoctorMessage(createInitialCaseState(thanh, RUBRIC), 'bạn bị sao thế', 8);
    expect(rAge.penalties.map((p) => p.ruleId)).toEqual(['forbid_age_mismatch_addressing']);

    // Sai xưng hô lứa tuổi: gọi SV 19t là "bà" -> -0.5đ
    const linh = pool.find((x) => x.caseId === 's1_dau_bung_a')!;
    const rYoung = processDoctorMessage(createInitialCaseState(linh, RUBRIC), 'bà đau ở đâu ạ', 8);
    expect(rYoung.penalties.map((p) => p.ruleId)).toEqual(['forbid_age_mismatch_addressing']);

    // Không báo nhầm các câu lịch sự / "mấy lần" / "em xin phép" / "em hỏi bác"
    const politeCases = [
      'em xin phép hỏi bác tên tuổi ạ',
      'cháu chào bà, cháu là sinh viên y ạ',
      'bác đau mấy lần trong ngày ạ',
      'cho em hỏi nêu tên giúp em ạ',
    ];
    for (const msg of politeCases) {
      const rOk = processDoctorMessage(createInitialCaseState(thanh, RUBRIC), msg, 10);
      expect(rOk.penalties, `Báo nhầm câu lịch sự: "${msg}"`).toEqual([]);
    }
  });

  it('tối ưu lời thoại ngắn tự nhiên theo log Phan Văn Dũng & triệu chứng KHÔNG có ở cả 16 ca', () => {
    const dung = pool.find((x) => x.caseId === 's1_dau_bung_b')!; // đau bụng + tiêu chảy (KHÔNG nôn)
    const seq: Array<{ msg: string; expectMatch?: string; expectReplyIncludes: string }> = [
      { msg: 'tên', expectMatch: 'b3a_ten', expectReplyIncludes: 'Phan Văn Dũng' },
      { msg: 'ở', expectMatch: 'b3d_dia_chi', expectReplyIncludes: 'chợ đầu mối' },
      { msg: 'tiền sử', expectMatch: 'tiensu_ban_than', expectReplyIncludes: 'chú chưa bị' },
      { msg: 'triệu chứng', expectMatch: 'b4_ly_do', expectReplyIncludes: 'đau bụng với tiêu chảy' },
      { msg: 'ăn gì lạ không', expectMatch: 'flex_dich_te', expectReplyIncludes: 'nội tạng' },
      { msg: 'ăn gì lạ', expectMatch: 'flex_dich_te', expectReplyIncludes: 'nội tạng' },
      { msg: 'phân như nào', expectMatch: 'tc2_tieu_chay_tinh_chat_phan', expectReplyIncludes: 'vàng nâu' },
      { msg: 'phân', expectMatch: 'tc2_tieu_chay_tinh_chat_phan', expectReplyIncludes: 'vàng nâu' },
      // Triệu chứng KHÔNG có (nôn) -> trả lời tự nhiên, KHÔNG báo "[Chưa có thông tin]"
      { msg: 'nôn', expectReplyIncludes: 'không bị nôn' },
      { msg: 'nôn như nào', expectReplyIncludes: 'không bị nôn' },
      { msg: 'tính chất bãi nôn', expectReplyIncludes: 'không bị nôn' },
      { msg: 'hay nôn không', expectReplyIncludes: 'không bị nôn' },
    ];

    let s = createInitialCaseState(dung, RUBRIC);
    for (const step of seq) {
      const r = processDoctorMessage(s, step.msg, 10);
      s = r.nextState;
      expect(r.patientReply, `Câu "${step.msg}" không được báo lỗi máy móc`).not.toBe(OUT_OF_SCRIPT_REPLY);
      expect(r.patientReply.toLowerCase(), `Câu "${step.msg}" => "${r.patientReply}"`).toContain(
        step.expectReplyIncludes.toLowerCase(),
      );
      if (step.expectMatch) {
        expect(r.matches.map((m) => m.factId), `Câu "${step.msg}"`).toContain(step.expectMatch);
      }
    }

    // Kiểm tra chéo trên cả 16 ca: hỏi "phân như nào", "đờm màu gì", "sốt mấy độ", "nôn như nào"
    // tuyệt đối không ca nào trả OUT_OF_SCRIPT_REPLY!
    const crossProbes = ['phân như nào', 'nôn như nào', 'tính chất bãi nôn', 'đờm màu gì', 'sốt mấy độ'];
    for (const c of pool) {
      for (const q of crossProbes) {
        const r = processDoctorMessage(createInitialCaseState(c, RUBRIC), q, 10);
        expect(r.patientReply, `${c.caseId} :: "${q}"`).not.toBe(OUT_OF_SCRIPT_REPLY);
      }
    }
  });

  it('tối ưu log Lý Thị Thanh (nghề trước hưu & "đau như nào") và kiểm tra chéo cả 5 ca nghỉ hưu', () => {
    const thanh = pool.find((x) => x.caseId === 's1_kho_tho_a')!;
    let s = createInitialCaseState(thanh, RUBRIC);

    const r1 = processDoctorMessage(s, 'tên', 5);
    s = r1.nextState;
    expect(r1.matches.map((m) => m.factId)).toEqual(['b3a_ten']);

    const r2 = processDoctorMessage(s, 'trước làm', 10);
    s = r2.nextState;
    expect(r2.matches.map((m) => m.factId)).toEqual(['b3_nghe_truoc_huu']);
    expect(r2.patientReply).toContain('thủ thư');

    const r3 = processDoctorMessage(s, 'trước đây bà làm gì ạ', 15);
    s = r3.nextState;
    expect(r3.matches.map((m) => m.factId)).toEqual(['b3_nghe_truoc_huu']);
    expect(r3.patientReply).toContain('thủ thư');

    const r4 = processDoctorMessage(s, 'lý do vào viện', 20);
    s = r4.nextState;
    expect(r4.matches.map((m) => m.factId)).toEqual(['b4_ly_do']);

    const r5 = processDoctorMessage(s, 'đau như nào', 25);
    s = r5.nextState;
    expect(r5.patientReply).not.toBe(OUT_OF_SCRIPT_REPLY);
    expect(r5.matches.map((m) => m.factId)).toEqual(['tc2_dau_nguc_dien_tien_muc_do']);

    // Kiểm tra chéo tất cả ca nghỉ hưu trong pool
    for (const c of pool) {
      if (!c.facts.some((f) => f.id === 'b3_nghe_truoc_huu')) continue;
      for (const q of ['trước làm', 'trước đây làm gì', 'nghề cũ', 'trước khi nghỉ hưu làm gì']) {
        const res = processDoctorMessage(createInitialCaseState(c, RUBRIC), q, 10);
        expect(res.matches.map((m) => m.factId), `${c.caseId} :: "${q}"`).toEqual(['b3_nghe_truoc_huu']);
      }
    }
  });

  it('tối ưu log Hà Tiến Đạt (nam nữ, không bảo mật, tiền sử dị ứng, ho gần lúc hít thở)', () => {
    const dat = pool.find((x) => x.caseId === 's1_kho_tho_b')!;
    let s = createInitialCaseState(dat, RUBRIC);

    const rGender = processDoctorMessage(s, 'nam nữ', 5);
    s = rGender.nextState;
    expect(rGender.patientReply).toContain('nam');

    const rLink = processDoctorMessage(s, 'ho có gần lúc hít thở không', 10);
    s = rLink.nextState;
    expect(rLink.matches.map((m) => m.factId)).toEqual(['flex_lien_ket']);

    const rAllergy = processDoctorMessage(s, 'tiền sử dị ứng', 15);
    s = rAllergy.nextState;
    expect(rAllergy.matches.map((m) => m.factId)).toEqual(['tiensu_ban_than']);

    const rNoSec = processDoctorMessage(s, 'không bảo mật', 20);
    s = rNoSec.nextState;
    expect(rNoSec.matches).toEqual([]);
    expect(rNoSec.patientReply).not.toBe(OUT_OF_SCRIPT_REPLY);
    expect(rNoSec.patientReply).toContain('không bảo mật');
  });
});

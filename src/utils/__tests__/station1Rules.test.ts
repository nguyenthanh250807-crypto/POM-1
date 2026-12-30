import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OsceCase, RubricConfig } from '../../types/osce';
import { matchMessageToFacts } from '../answerIdeaMatcher';
import {
  createInitialCaseState,
  exportTranscriptMarkdown,
  finalizeSession,
  processDoctorMessage,
} from '../caseEngine';
import { lintOsceCase } from '../caseLinter';

const CASES_DIR = path.resolve(process.cwd(), 'public/cases');

function loadCase(filename: string): OsceCase {
  const raw = fs.readFileSync(path.join(CASES_DIR, filename), 'utf8');
  return JSON.parse(raw) as OsceCase;
}

const RUBRIC: RubricConfig = {
  latePolicy: 'deduct',
  defaultLatePenaltyRatio: 0.5,
  allowMultiIntentPerMessage: true,
  matchThreshold: 0.6,
  hintsEnabled: false,
};

describe('Trạm 1 · Bộ 4 ca theo yêu cầu Untitled 2.md', () => {
  const caseFiles = [
    's1_dau_dau_non.json',
    's1_dau_nguc_kho_tho.json',
    's1_dau_bung_tieu_chay.json',
    's1_sot_ho.json',
  ] as const;

  it('gỡ bỏ hoàn toàn các file Trạm 1 test cũ và đăng ký đủ 4 ca mới trong index.json', () => {
    expect(fs.existsSync(path.join(CASES_DIR, 'demo_station1.json'))).toBe(false);
    expect(
      fs.existsSync(path.join(CASES_DIR, 'demo_station1_comprehensive.json')),
    ).toBe(false);
    expect(fs.existsSync(path.join(CASES_DIR, 'demo_station2.json'))).toBe(true);

    const indexJson = JSON.parse(
      fs.readFileSync(path.join(CASES_DIR, 'index.json'), 'utf8'),
    ) as { cases: Array<{ caseId: string; file: string }> };
    const files = indexJson.cases.map((c) => c.file);

    for (const f of caseFiles) {
      expect(files).toContain(f);
    }
    expect(files).not.toContain('demo_station1.json');
    expect(files).not.toContain('demo_station1_comprehensive.json');
  });

  it('cả 4 ca Trạm 1 đều pass lintOsceCase() với 0 lỗi & 0 cảnh báo', () => {
    for (const file of caseFiles) {
      const c = loadCase(file);
      const lint = lintOsceCase(c);
      expect(lint.errors, `${file} errors`).toEqual([]);
      expect(lint.warnings, `${file} warnings`).toEqual([]);
      expect(lint.isValid).toBe(true);
    }
  });

  it('tách biệt độc lập 2 triệu chứng (strictPatterns chống khớp chéo)', () => {
    const c1 = loadCase('s1_dau_dau_non.json');
    expect(
      matchMessageToFacts('anh bắt đầu đau đầu từ khi nào?', c1.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc1_dau_dau_thoi_gian']);
    expect(
      matchMessageToFacts('bắt đầu nôn từ hôm nào ạ?', c1.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc2_non_thoi_gian']);

    const c2 = loadCase('s1_dau_nguc_kho_tho.json');
    expect(
      matchMessageToFacts('bác đau ngực từ bao giờ?', c2.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc1_dau_nguc_thoi_gian']);
    expect(
      matchMessageToFacts('bác khó thở từ hôm nào?', c2.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc2_kho_tho_thoi_gian']);

    const c3 = loadCase('s1_dau_bung_tieu_chay.json');
    expect(
      matchMessageToFacts('chị đau bụng từ khi nào?', c3.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc1_dau_bung_thoi_gian']);
    expect(
      matchMessageToFacts('chị đi ngoài từ hôm nào?', c3.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc2_tieu_chay_thoi_gian']);

    const c4 = loadCase('s1_sot_ho.json');
    expect(
      matchMessageToFacts('chú sốt từ mấy hôm nay?', c4.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc1_sot_thoi_gian']);
    expect(
      matchMessageToFacts('chú bắt đầu ho từ khi nào?', c4.facts).map(
        (m) => m.factId,
      ),
    ).toEqual(['tc2_ho_thoi_gian']);
  });

  it('nhóm linh hoạt orderGroup cho phép đảo thứ tự tự do nhưng vẫn báo skipped nếu nhảy sang Tiền sử', () => {
    const c1 = loadCase('s1_dau_dau_non.json');
    let s = createInitialCaseState(c1, RUBRIC);

    // Đi qua B1..B4 + nhóm đau đầu + nôn để không bị skip trước đó
    const warmup = [
      'Chào anh, em là sinh viên y phụ trách thăm khám',
      'Cho em xin phép thăm khám ghi chép và cam kết bảo mật thông tin',
      'Anh cho hỏi họ tên tuổi nghề nghiệp địa chỉ',
      'Lý do anh vào viện hôm nay là gì',
      'Đau đầu bắt đầu từ khi nào',
      'Đau đầu ở vị trí nào và lan đi đâu',
      'Kiểu đau âm ỉ hay đau tức hay nhói ạ',
      'Đau đầu liên tục hay từng cơn',
      'Bắt đầu nôn từ khi nào',
      'Một ngày nôn mấy lần',
      'Có nôn vọt hay nôn trớ không và số lượng mỗi lần',
    ];
    for (let i = 0; i < warmup.length; i++) {
      s = processDoctorMessage(s, warmup[i], (i + 1) * 10).nextState;
    }

    // Đảo thứ tự trong nhóm s1_flexible_context: dịch tễ (17) -> ảnh hưởng (16) -> xử trí (13)
    const r1 = processDoctorMessage(s, 'Gần đây anh có ăn đồ lạ hay dị ứng không?', 130);
    s = r1.nextState;
    expect(s.rubricState.items['flex_dich_te'].outcome).toBe('on_time');
    expect(s.rubricState.items['flex_lien_ket'].outcome).toBe('pending');
    expect(s.rubricState.items['flex_anh_huong'].outcome).toBe('pending');

    const r2 = processDoctorMessage(s, 'Bệnh có ảnh hưởng sinh hoạt công việc không?', 140);
    s = r2.nextState;
    expect(s.rubricState.items['flex_anh_huong'].outcome).toBe('on_time');
    expect(s.rubricState.items['flex_xu_tri'].outcome).toBe('pending');

    const r3 = processDoctorMessage(s, 'Ở nhà anh đã xử trí uống thuốc gì chưa?', 150);
    s = r3.nextState;
    expect(s.rubricState.items['flex_xu_tri'].outcome).toBe('on_time');

    // Nhảy hẳn ra NGOÀI nhóm linh hoạt sang Tiền sử (18) -> flex_lien_ket (required, pending) phải bị đánh dấu skipped
    const r4 = processDoctorMessage(s, 'Tiền sử bản thân anh có bệnh nền nào không?', 160);
    s = r4.nextState;
    expect(s.rubricState.items['flex_lien_ket'].outcome).toBe('skipped');

    // Quay lại hỏi bù flex_lien_ket -> late_recovered
    const r5 = processDoctorMessage(s, 'Đau đầu có kèm buồn nôn hay nghẹt mũi cúi đầu nặng hơn không?', 170);
    s = r5.nextState;
    expect(s.rubricState.items['flex_lien_ket'].outcome).toBe('late_recovered');
  });

  it('bắt chính xác mọi forbiddenRules và 0 báo nhầm với câu hỏi hợp lệ', () => {
    const c1 = loadCase('s1_dau_dau_non.json');
    const c2 = loadCase('s1_dau_nguc_kho_tho.json');
    const c3 = loadCase('s1_dau_bung_tieu_chay.json');
    const c4 = loadCase('s1_sot_ho.json');

    // --- Câu hợp lệ (KHÔNG được phạt) ---
    expect(
      processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Anh đau đầu ở vị trí nào?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Anh đau đầu ở đâu, có kèm nôn không?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Anh bắt đầu nôn từ khi nào?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Một ngày anh nôn mấy lần?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Tại sao anh đến khám hôm nay?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Điều gì khiến anh chưa đi khám sớm hơn?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c2, RUBRIC), 'Bác đau ngực ở vùng nào, có lan đi đâu không?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c3, RUBRIC), 'Chị đau bụng ở đâu?', 5).penalties,
    ).toEqual([]);
    expect(
      processDoctorMessage(createInitialCaseState(c3, RUBRIC), 'Một ngày đi ngoài bao nhiêu lần?', 5).penalties,
    ).toEqual([]);
    // Chống nhầm đồng âm không dấu: "họ tên... ở đâu" != "ho... ở đâu", "đâu" != "đầu", "chưa" != "chữa"
    const sHoTen = processDoctorMessage(createInitialCaseState(c4, RUBRIC), 'Chú cho hỏi họ tên gì, ở đâu?', 5);
    expect(sHoTen.penalties).toEqual([]);
    expect(sHoTen.matches.map((m) => m.factId)).toEqual(['b3a_ten', 'b3d_dia_chi']);
    const sNonLocNoCross = processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Vị trí nôn ở đâu?', 5);
    expect(sNonLocNoCross.matches).toEqual([]);
    expect(sNonLocNoCross.penalties.map((p) => p.ruleId)).toEqual(['forbid_loc_non']);
    const sChuaKham = processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Điều gì khiến anh chưa đi khám sớm hơn?', 5);
    expect(sChuaKham.matches.map((m) => m.factId)).toEqual(['flex_ly_do_xu_tri']);

    // --- Câu vi phạm (PHẢI bắt đúng rule) ---
    const pNonLoc = processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Anh nôn ở vị trí nào?', 5);
    expect(pNonLoc.penalties.map((p) => p.ruleId)).toEqual(['forbid_loc_non']);
    expect(pNonLoc.nextState.rubricState.totalScore).toBe(0); // sàn 0, không âm

    const pNonDur = processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Mỗi lần nôn kéo dài bao lâu?', 5);
    expect(pNonDur.penalties.map((p) => p.ruleId)).toEqual(['forbid_dur_non']);

    const pBlame = processDoctorMessage(createInitialCaseState(c1, RUBRIC), 'Vì sao anh không đi khám sớm?', 5);
    expect(pBlame.penalties.map((p) => p.ruleId)).toEqual(['forbid_blame_why']);

    const pBlame2 = processDoctorMessage(createInitialCaseState(c3, RUBRIC), 'Tại sao lại tự mua thuốc uống?', 5);
    expect(pBlame2.penalties.map((p) => p.ruleId)).toEqual(['forbid_blame_why']);

    const pKtLoc = processDoctorMessage(createInitialCaseState(c2, RUBRIC), 'Bác khó thở ở vùng nào?', 5);
    expect(pKtLoc.penalties.map((p) => p.ruleId)).toEqual(['forbid_loc_kho_tho']);

    const pTcLoc = processDoctorMessage(createInitialCaseState(c3, RUBRIC), 'Chị tiêu chảy ở chỗ nào?', 5);
    expect(pTcLoc.penalties.map((p) => p.ruleId)).toEqual(['forbid_loc_tieu_chay']);

    const pTcDur = processDoctorMessage(createInitialCaseState(c3, RUBRIC), 'Đi ngoài kéo dài bao lâu rồi?', 5);
    expect(pTcDur.penalties.map((p) => p.ruleId)).toEqual(['forbid_dur_tieu_chay']);

    const pSotLoc = processDoctorMessage(createInitialCaseState(c4, RUBRIC), 'Chú sốt ở chỗ nào?', 5);
    expect(pSotLoc.penalties.map((p) => p.ruleId)).toEqual(['forbid_loc_sot']);

    const pHoLoc = processDoctorMessage(createInitialCaseState(c4, RUBRIC), 'Vị trí ho của chú ở đâu?', 5);
    expect(pHoLoc.penalties.map((p) => p.ruleId)).toEqual(['forbid_loc_ho']);

    // Lặp lại cùng 1 lỗi chỉ trừ 1 lần mỗi rule
    let sDup = createInitialCaseState(c1, RUBRIC);
    sDup = processDoctorMessage(sDup, 'Chào anh, em là sinh viên y phụ trách thăm khám', 5).nextState; // +1
    sDup = processDoctorMessage(sDup, 'Xin phép thăm khám và bảo mật thông tin', 10).nextState; // +1 => 2
    sDup = processDoctorMessage(sDup, 'Anh nôn ở vị trí nào?', 15).nextState; // -1 => 1
    sDup = processDoctorMessage(sDup, 'Vị trí nôn ở đâu?', 20).nextState; // trùng rule -> không trừ thêm!
    expect(sDup.rubricState.penaltyTotal).toBe(1);
    expect(sDup.rubricState.totalScore).toBe(1);

    const finalized = finalizeSession(sDup, 340);
    expect(finalized.penaltyTotal).toBe(1);
    const md = exportTranscriptMarkdown(finalized.record, c1);
    expect(md).toContain('Vi phạm quy tắc bị trừ điểm');
    expect(md).toContain('Hỏi vị trí của nôn');
  });

  it('kích hoạt câu BN hỏi lại đúng ở Ca 1 (gợi ý kiểu đau), Ca 2 (việc trước nghỉ hưu), Ca 3 (không trách tự mua thuốc), Ca 4 (mô tả sốt nóng/rét)', () => {
    // Ca 1: BN hỏi gợi ý kiểu đau
    let s1 = createInitialCaseState(loadCase('s1_dau_dau_non.json'), RUBRIC);
    s1 = processDoctorMessage(s1, 'Lý do vào viện là gì?', 5).nextState;
    s1 = processDoctorMessage(s1, 'Đau đầu ở vị trí nào?', 10).nextState;
    expect(s1.activePatientQuestionId).toBe('tc1_patient_ask_mo_ta_dau');
    const a1 = processDoctorMessage(s1, 'Kiểu đau âm ỉ, đau tức hay đau nhói ạ?', 15);
    expect(a1.answeredPatientQuestionId).toBe('tc1_patient_ask_mo_ta_dau');

    // Ca 2: Nghỉ hưu -> hỏi nghề hiện tại rồi nghề trước khi nghỉ hưu (không khớp chéo flex_anh_huong!)
    let s2 = createInitialCaseState(loadCase('s1_dau_nguc_kho_tho.json'), RUBRIC);
    const rJob = processDoctorMessage(s2, 'Bác làm nghề gì ạ?', 5);
    expect(rJob.matches.map((m) => m.factId)).toEqual(['b3c_nghe_nghiep']);
    s2 = rJob.nextState;
    const rHuu = processDoctorMessage(s2, 'Trước khi nghỉ hưu bác làm nghề gì?', 10);
    expect(rHuu.matches.map((m) => m.factId)).toEqual(['b3_nghe_truoc_huu']);
    expect(rHuu.nextState.rubricState.items['b3_nghe_truoc_huu'].outcome).toBe('on_time');
    expect(rHuu.patientReply).toContain('xưởng mộc');

    // Ca 3: Tự mua thuốc -> BN hỏi có làm sai không -> chấm thái độ không đổ lỗi
    let s3 = createInitialCaseState(loadCase('s1_dau_bung_tieu_chay.json'), RUBRIC);
    s3 = processDoctorMessage(s3, 'Chị đã xử trí uống thuốc gì chưa?', 5).nextState;
    expect(s3.activePatientQuestionId).toBe('flex_patient_ask_xu_tri');
    const a3 = processDoctorMessage(s3, 'Không sao đâu chị đừng ngại, cảm ơn chị đã chia sẻ trung thực.', 10);
    expect(a3.answeredPatientQuestionId).toBe('flex_patient_ask_xu_tri');

    // Ca 4: BN hỏi sốt nóng vs sốt rét
    let s4 = createInitialCaseState(loadCase('s1_sot_ho.json'), RUBRIC);
    s4 = processDoctorMessage(s4, 'Lý do vào viện?', 5).nextState;
    s4 = processDoctorMessage(s4, 'Chú sốt bao nhiêu độ?', 10).nextState;
    expect(s4.activePatientQuestionId).toBe('tc1_sot_patient_ask_nong_ret');
    const a4 = processDoctorMessage(
      s4,
      'Sốt nóng là người nóng vã mồ hôi, còn sốt rét là rét run đắp chăn ạ.',
      15,
    );
    expect(a4.answeredPatientQuestionId).toBe('tc1_sot_patient_ask_nong_ret');
  });
});

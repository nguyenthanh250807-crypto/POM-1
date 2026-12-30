import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RUBRIC_CONFIG,
  SYMPTOM_META,
  type OsceCase,
} from '../../types/osce';
import {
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

const RETIRED_JOB_LEAKS: Record<string, RegExp> = {
  s1_dau_nguc_a: /giáo viên/i,
  s1_ho_a: /dệt may|công nhân dệt/i,
  s1_kho_tho_a: /thủ thư|thư viện/i,
  s1_non_b: /sửa ô tô|thợ sửa/i,
};

describe('Trả lời đa biến thể từ ngân hàng 1.000 câu nói (tránh lặp / khó đoán)', () => {
  const pool = loadPool16();

  it('cùng 1 câu hỏi qua nhiều phiên khác nhau trả về nhiều cách diễn đạt khác nhau nhưng giữ đúng sự thật', () => {
    const khang = pool.find((x) => x.caseId === 's1_dau_dau_b')!; // 58t, 38,2 độ C
    const greetings = new Set<string>();
    const fevers = new Set<string>();
    const openings = new Set<string>();

    for (let i = 0; i < 20; i += 1) {
      const s0 = createInitialCaseState(khang, DEFAULT_RUBRIC_CONFIG, {
        sessionId: `sess_var_${i}_alpha`,
      });
      openings.add(s0.turns[0].text);

      const rHi = processDoctorMessage(s0, 'chào chú', 5);
      greetings.add(rHi.patientReply);

      const rFever = processDoctorMessage(rHi.nextState, 'sốt bao nhiêu độ', 15);
      fevers.add(rFever.patientReply);
      expect(rFever.patientReply).toContain('38,2');
    }

    expect(openings.size).toBeGreaterThanOrEqual(4);
    expect(greetings.size).toBeGreaterThanOrEqual(4);
    expect(fevers.size).toBeGreaterThanOrEqual(4);
  });

  it('hỏi lặp lại cùng 1 câu trong cùng 1 phiên trả lời khác câu chữ nhưng giữ nguyên dữ kiện thật', () => {
    const dung = pool.find((x) => x.caseId === 's1_dau_bung_b')!;
    let s = createInitialCaseState(dung, DEFAULT_RUBRIC_CONFIG, {
      sessionId: 'sess_repeat_test',
    });

    const r1 = processDoctorMessage(s, 'tên chú là gì', 5);
    s = r1.nextState;
    const r2 = processDoctorMessage(s, 'tên chú là gì', 10);
    s = r2.nextState;
    const r3 = processDoctorMessage(s, 'chú tên gì ạ', 15);

    expect(r1.patientReply).toContain('Phan Văn Dũng');
    expect(r2.patientReply).toContain('Phan Văn Dũng');
    expect(r3.patientReply).toContain('Phan Văn Dũng');
    expect(new Set([r1.patientReply, r2.patientReply, r3.patientReply]).size).toBeGreaterThanOrEqual(2);
  });

  it('câu mở đầu đa biến thể không làm lộ tên/tuổi/triệu chứng chính & 4 ca nghỉ hưu không lộ nghề cũ', () => {
    for (const c of pool) {
      const namePart = c.patientProfile.displayName.split('(')[0].trim().toLowerCase();
      const ageVal = c.patientProfile.displayName.match(/(\d+)\s*tuổi/)?.[1] ?? '';
      const pLabel = c.primarySymptom ? SYMPTOM_META[c.primarySymptom].label.toLowerCase() : '';
      const sLabel = c.secondarySymptom ? SYMPTOM_META[c.secondarySymptom].label.toLowerCase() : '';
      const leakRe = RETIRED_JOB_LEAKS[c.caseId];

      for (let i = 0; i < 8; i += 1) {
        const s0 = createInitialCaseState(c, DEFAULT_RUBRIC_CONFIG, {
          sessionId: `safety_${c.caseId}_${i}`,
        });
        const open = s0.turns[0].text.toLowerCase();
        const hasWord = (w: string) =>
          new RegExp(`(?:^|[\\s,.;:?!])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[\\s,.;:?!])`, 'i').test(open);
        expect(open).not.toContain(namePart);
        if (ageVal) expect(open).not.toContain(`${ageVal} tuổi`);
        if (pLabel) expect(hasWord(pLabel), `"${open}" leaked "${pLabel}"`).toBe(false);
        if (sLabel) expect(hasWord(sLabel), `"${open}" leaked "${sLabel}"`).toBe(false);

        const jobRes = processDoctorMessage(s0, 'hiện tại làm nghề gì', 10);
        if (leakRe) {
          expect(leakRe.test(jobRes.patientReply), `${c.caseId} leaked retired job`).toBe(false);
        }
      }
    }
  });
});

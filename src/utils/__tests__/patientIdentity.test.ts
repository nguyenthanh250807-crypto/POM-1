import { describe, expect, it } from 'vitest';
import { DEFAULT_RUBRIC_CONFIG, type OsceCase } from '../../types/osce';
import { createInitialCaseState, processDoctorMessage } from '../caseEngine';
import {
  extractAutoScratchpadItems,
  getProgressivePatientLabel,
  parsePatientDisplayName,
} from '../patientIdentity';
import s1KhoThoA from '../../../public/cases/s1_kho_tho_a.json';

const thanhCase = s1KhoThoA as unknown as OsceCase;

describe('patientIdentity — hiển thị dần & tự điền Bản nháp', () => {
  it('tách đúng Họ tên / Tuổi / Nghề nghiệp từ displayName', () => {
    expect(parsePatientDisplayName('Lý Thị Thanh (71 tuổi, đã nghỉ hưu)')).toEqual({
      fullName: 'Lý Thị Thanh',
      ageText: '71 tuổi',
      occupationText: 'đã nghỉ hưu',
    });
  });

  it('ẩn hoàn toàn trước khi hỏi; hỏi tên CHỈ hiện tên, hỏi tuổi mới thêm tuổi, hỏi nghề mới thêm nghề', () => {
    let state = createInitialCaseState(thanhCase, DEFAULT_RUBRIC_CONFIG);
    expect(getProgressivePatientLabel(thanhCase, state.rubricState, false, false)).toBe(
      'Bệnh nhân (chưa khai thác)',
    );
    expect(getProgressivePatientLabel(thanhCase, state.rubricState, true, false)).toBe(
      'Bệnh nhân (ẩn danh — tự khai thác)',
    );

    state = processDoctorMessage(state, 'tên', 5).nextState;
    expect(getProgressivePatientLabel(thanhCase, state.rubricState, false, false)).toBe(
      'Lý Thị Thanh',
    );
    expect(getProgressivePatientLabel(thanhCase, state.rubricState, true, false)).toBe(
      'Lý Thị Thanh',
    );

    state = processDoctorMessage(state, 'tuổi', 10).nextState;
    expect(getProgressivePatientLabel(thanhCase, state.rubricState, false, false)).toBe(
      'Lý Thị Thanh (71 tuổi)',
    );

    state = processDoctorMessage(state, 'nghề nghiệp', 15).nextState;
    expect(getProgressivePatientLabel(thanhCase, state.rubricState, false, false)).toBe(
      'Lý Thị Thanh (71 tuổi, đã nghỉ hưu)',
    );
  });

  it('tự trích các thông tin đã hỏi vào Bản nháp (không gồm chào hỏi, bỏ tag luyện tập)', () => {
    let state = createInitialCaseState(thanhCase, DEFAULT_RUBRIC_CONFIG);
    state = processDoctorMessage(state, 'chào bà ạ', 2).nextState;
    state = processDoctorMessage(state, 'tên', 5).nextState;
    state = processDoctorMessage(state, 'trước làm', 10).nextState;
    state = processDoctorMessage(state, 'lý do vào viện', 15).nextState;

    const items = extractAutoScratchpadItems(thanhCase, state.rubricState);
    expect(items.map((i) => i.factId)).toEqual(['b3a_ten', 'b3_nghe_truoc_huu', 'b4_ly_do']);
    expect(items[0].value).toBe('Lý Thị Thanh');
    expect(items[1].value).toContain('thủ thư');
    expect(items[1].value).not.toContain('[dữ kiện luyện tập]');
    expect(items[2].value).toContain('khó thở với đau ngực');
  });
});

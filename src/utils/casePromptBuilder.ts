import type { OsceCase, OsceSessionRecord, PatientFact } from '../types/osce';
import {
  OUT_OF_SCRIPT_REPLY,
  computeChecklistFromRecord,
  extractOutOfScriptQuestions,
  extractPenaltyEventsFromRecord,
  formatClockSec,
} from './caseEngine';

function formatFactRules(fact: PatientFact): string {
  const parts: string[] = [];
  const isPatientAsk = (fact.direction ?? 'doctor_asks') === 'patient_asks';
  parts.push(
    `### Bước ${fact.order} | ${isPatientAsk ? '[Bệnh nhân chủ động hỏi lại] ' : ''}${fact.stage} | Mã: \`${fact.id}\``,
  );
  if (isPatientAsk) {
    if (fact.patientPrompt) {
      parts.push(`- **Câu BN chủ động hỏi lại BS:** "${fact.patientPrompt}"`);
    }
    if (fact.triggerAfterFactIds && fact.triggerAfterFactIds.length > 0) {
      parts.push(`- **Kích hoạt sau khi BS hoàn thành:** ${fact.triggerAfterFactIds.join(', ')}`);
    } else if (typeof fact.triggerAtOrder === 'number') {
      parts.push(`- **Kích hoạt khi BS đạt bước:** ≥ ${fact.triggerAtOrder}`);
    }
  }
  if (fact.orderGroup) {
    parts.push(`- **Nhóm thứ tự linh hoạt:** \`${fact.orderGroup}\` (được phép đảo thứ tự trong cùng nhóm)`);
  }
  if (fact.dependsOn && fact.dependsOn.length > 0) {
    parts.push(`- **Tiên quyết (dependsOn):** ${fact.dependsOn.join(', ')}`);
  }
  if (fact.questionPatterns.length > 0) {
    parts.push(
      `- **${isPatientAsk ? 'Tiêu chí ý chấm câu trả lời của BS' : 'Mẫu ý hỏi'}:** ${fact.questionPatterns.map((p) => `"${p}"`).join('; ')}`,
    );
  }
  if (fact.intentGroups && fact.intentGroups.length > 0) {
    const groupsText = fact.intentGroups
      .map((group) => `(${group.anyOf.join(' OR ')})`)
      .join(' AND ');
    parts.push(`- **Nhóm ý định (intentGroups):** ${groupsText}`);
  }
  parts.push(
    `- **${isPatientAsk ? 'Phản hồi BN khi BS trả lời đạt' : 'Phản hồi chuẩn (patientReply)'}:** ${fact.patientReply}`,
  );
  if (isPatientAsk && fact.patientReplyOnMiss) {
    parts.push(`- **Phản hồi BN nếu BS trả lời chưa đạt:** ${fact.patientReplyOnMiss}`);
  }
  if (fact.sourceRef) {
    parts.push(`- **Nguồn tài liệu:** ${fact.sourceRef}`);
  }
  if (fact.note) {
    parts.push(`- **Ghi chú:** ${fact.note}`);
  }
  return parts.join('\n');
}

/**
 * Tạo prompt dán sang Gemini Web để đóng vai Bệnh nhân linh hoạt,
 * khóa cứng quy tắc trung thực y khoa (cấm bịa dữ kiện ngoài `osceCase.facts`).
 */
export function buildRoleplayPrompt(osceCase: OsceCase): string {
  const sortedFacts = [...osceCase.facts].sort((a, b) => {
    if (a.order !== b.order) {
      return a.order - b.order;
    }
    return a.id.localeCompare(b.id);
  });

  const personaLine = osceCase.patientProfile.personaNote
    ? `- **Ghi chú vai diễn:** ${osceCase.patientProfile.personaNote}`
    : null;

  const lines: string[] = [
    `Bạn sẽ đóng vai **Bệnh nhân** trong buổi luyện thi OSCE (Trạm ${osceCase.station}).`,
    '',
    '## Thông tin ca bệnh',
    `- **Tên ca bệnh:** ${osceCase.title}`,
    `- **Mã ca bệnh:** \`${osceCase.caseId}\``,
    `- **Thời lượng trạm:** ${formatClockSec(osceCase.durationSec)}`,
    `- **Tên hiển thị của bệnh nhân:** ${osceCase.patientProfile.displayName}`,
    `- **Câu mở đầu:** ${osceCase.patientProfile.openingLine}`,
    ...(personaLine ? [personaLine] : []),
    '',
    '## QUY TẮC KHÓA CỨNG (BẮT BUỘC TUÂN THỦ)',
    '1. **CHỈ** sử dụng thông tin nằm trong danh sách `facts` dưới đây để trả lời. Tuyệt đối **KHÔNG** bịa thêm triệu chứng, tiền sử, thuốc, dị ứng, xét nghiệm, dấu hiệu khám, bối cảnh hay bất kỳ nội dung Trạm 3 / dữ kiện nào không có trong kịch bản.',
    `2. Nếu Bác sĩ hỏi bất kỳ ý nào **không có** trong \`facts\`, bắt buộc trả lời nguyên văn thông điệp trung lập: \`${OUT_OF_SCRIPT_REPLY}\``,
    '3. Nếu 1 tin nhắn của Bác sĩ hỏi gộp nhiều ý: trả lời lần lượt các ý có trong `facts` (đúng nội dung `patientReply`, giữ thứ tự `order`); với ý nào không có trong `facts`, ghi kèm đúng thông điệp trung lập ở quy tắc 2.',
    '4. Không tự tiết lộ trước những dữ kiện chưa được hỏi.',
    '5. Với các mục `[Bệnh nhân chủ động hỏi lại]`, CHỈ đặt câu hỏi đúng nguyên văn khi Bác sĩ đã đạt điều kiện kích hoạt tương ứng, sau đó chờ Bác sĩ trả lời và phản hồi đúng theo kịch bản.',
    '6. Không chấm điểm, không nhắc bài, không đưa gợi ý câu hỏi tiếp theo và không chuyển sang dạng câu hỏi trắc nghiệm khi đang đóng vai.',
    '',
    '## Danh sách dữ kiện được phép tiết lộ (`facts`)',
    '',
  ];

  if (sortedFacts.length === 0) {
    lines.push('_Chưa có dữ kiện nào trong tài liệu ca bệnh._');
  } else {
    for (const fact of sortedFacts) {
      lines.push(formatFactRules(fact));
      lines.push('');
    }
  }

  lines.push(
    '## Bắt đầu',
    `Hãy mở lời đúng bằng câu mở đầu sau và chờ Bác sĩ hỏi:\n"${osceCase.patientProfile.openingLine}"`,
  );

  return lines.join('\n');
}

/**
 * Tạo prompt gửi transcript + kết quả chấm bảng kiểm sang Gemini Web
 * để nhận góp ý giao tiếp dựa strictly trên dữ liệu phiên thực tế.
 */
export function buildReviewPrompt(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): string {
  const checklist = computeChecklistFromRecord(record, osceCase);
  const outOfScriptQuestions = extractOutOfScriptQuestions(record);
  const penaltyEvents = extractPenaltyEventsFromRecord(record);
  const penaltyTotal =
    record.penaltyTotal ?? penaltyEvents.reduce((sum, p) => sum + p.penalty, 0);

  const lines: string[] = [
    'Bạn là người góp ý kỹ năng giao tiếp lâm sàng cho buổi luyện tập OSCE (đóng vai cố vấn đọc lại transcript).',
    '',
    '## Thông tin phiên luyện tập',
    `- **Ca bệnh:** ${record.caseTitle} (\`${record.caseId}\`, Trạm ${record.station})`,
    `- **Phiên:** \`${record.sessionId}\``,
    `- **Thời lượng:** ${formatClockSec(record.durationSec)} | **Thời gian còn lại:** ${formatClockSec(record.timeRemainingSec)}`,
    `- **Điểm máy chấm:** ${record.totalScore} / ${record.maxScore}`,
    `- **Cấu hình chấm:** \`latePolicy=${record.rubricConfig.latePolicy}\`, \`defaultLatePenaltyRatio=${record.rubricConfig.defaultLatePenaltyRatio}\`, \`allowMultiIntentPerMessage=${record.rubricConfig.allowMultiIntentPerMessage}\`, \`matchThreshold=${record.rubricConfig.matchThreshold}\`, \`hintsEnabled=${record.rubricConfig.hintsEnabled}\``,
    '',
    '## Kết quả bảng kiểm từng mục',
    '',
  ];

  if (checklist.length === 0) {
    lines.push('_Ca bệnh chưa có mục bảng kiểm nào._');
  } else {
    for (const item of checklist) {
      const reasonText = item.reason ? ` | Lý do: ${item.reason}` : '';
      const sourceText = item.sourceRef ? ` | Nguồn: ${item.sourceRef}` : '';
      const dupText =
        item.duplicateCount > 0 ? ` | Hỏi lặp: ${item.duplicateCount} lần` : '';
      lines.push(
        `- Bước ${item.order} [${item.stage}] \`${item.factId}\`: **${item.outcome}** (${item.awardedPoints}/${item.maxPoints})${dupText}${reasonText}${sourceText}`,
      );
    }
  }

  lines.push('', '## Transcript đầy đủ', '');
  if (record.turns.length === 0) {
    lines.push('_Chưa có lượt hội thoại nào._');
  } else {
    for (const turn of record.turns) {
      const roleLabel =
        turn.role === 'doctor'
          ? 'Bác sĩ'
          : turn.role === 'patient'
            ? `Bệnh nhân (${osceCase.patientProfile.displayName})`
            : 'Hệ thống';
      const flag = turn.role === 'doctor' && turn.outOfScript ? ' [Ngoài kịch bản]' : '';
      lines.push(`[${formatClockSec(turn.elapsedSec)}] ${roleLabel}${flag}: ${turn.text}`);
    }
  }

  lines.push('', '## Câu hỏi ngoài kịch bản');
  if (outOfScriptQuestions.length === 0) {
    lines.push('- Không có.');
  } else {
    for (const question of outOfScriptQuestions) {
      lines.push(`- ${question}`);
    }
  }

  if (penaltyEvents.length > 0) {
    lines.push('', `## Vi phạm quy tắc bị trừ điểm (-${penaltyTotal}đ)`);
    for (const p of penaltyEvents) {
      lines.push(`- **${p.label}** (\`-${p.penalty}đ\`): "${p.matchedClause}" — ${p.reason}`);
    }
  }

  lines.push(
    '',
    '## Yêu cầu góp ý (KHÓA TRUNG THỰC)',
    '1. Chỉ nhận xét dựa trên transcript và bảng kiểm ở trên. Tuyệt đối **KHÔNG** bịa thêm dữ kiện y khoa, không tự suy diễn đáp án cho các câu hỏi ngoài kịch bản, và không tự thêm tiêu chí/điểm trừ cho Trạm 3 ngoài tài liệu đã cung cấp.',
    '2. Tóm tắt điểm làm tốt về mạch hỏi, rõ ý và cách giao tiếp tự nhiên.',
    '3. Chỉ ra các mục bị `skipped`, `pending`, `late_recovered`, `out_of_order` và số lượt `duplicate` (nếu có), kèm gợi ý sắp xếp thứ tự hỏi hợp lý hơn.',
    '4. Đề xuất cách diễn đạt lại ngắn gọn, tự nhiên cho 1–3 lượt hỏi còn dài hoặc thiếu trọng tâm trong transcript (không dùng định dạng trắc nghiệm/MCQ).',
    '5. Với các câu hỏi ngoài kịch bản (nếu có), nhắc người học đối chiếu lại tài liệu gốc thay vì tự đoán đáp án.',
  );

  return lines.join('\n');
}

import type { ItemOutcome, OsceCase, OsceSessionRecord } from '../types/osce';
import {
  computeChecklistFromRecord,
  extractOutOfScriptQuestions,
  formatClockSec,
} from './caseEngine';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] ?? char);
}

type CanonicalOutcome =
  | 'on_time'
  | 'late_recovered'
  | 'out_of_order'
  | 'skipped'
  | 'pending'
  | 'duplicate';

interface OutcomeCounts {
  on_time: number;
  skipped: number;
  late_recovered: number;
  out_of_order: number;
  pending: number;
  duplicate: number;
}

interface NormalizedChecklistRow {
  id: string;
  order: number;
  title: string;
  directionLabel: string;
  stageLabel: string;
  outcome: CanonicalOutcome;
  outcomeLabel: string;
  earnedPoints: number | null;
  maxPoints: number | null;
  reasonAndSource: string;
}

interface NormalizedTurn {
  speakerLabel: string;
  isPatient: boolean;
  isSystem: boolean;
  text: string;
  clockLabel: string;
  tags: string[];
}

interface SessionSummaryData {
  caseId: string;
  caseTitle: string;
  stationLabel: string;
  isStation3: boolean;
  earnedScore: number | null;
  maxScore: number | null;
  scorePercent: number | null;
  sequenceAccuracyPct: number | null;
  remainingClock: string;
  latePolicyLabel: string | null;
  hintsLabel: string | null;
  timestampLabel: string | null;
  checklistRows: NormalizedChecklistRow[];
  counts: OutcomeCounts;
  skippedTitles: string[];
  turns: NormalizedTurn[];
  outOfScriptQuestions: string[];
}

function asRecord(value: unknown): Record<string, unknown> {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function readString(
  obj: Record<string, unknown>,
  keys: readonly string[],
): string | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }
  return null;
}

function readNumber(
  obj: Record<string, unknown>,
  keys: readonly string[],
): number | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function readBoolean(
  obj: Record<string, unknown>,
  keys: readonly string[],
): boolean | null {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'boolean') {
      return val;
    }
  }
  return null;
}

function readArray(
  obj: Record<string, unknown>,
  keys: readonly string[],
): unknown[] {
  for (const key of keys) {
    const val = obj[key];
    if (Array.isArray(val)) {
      return val;
    }
  }
  return [];
}

function formatPoints(value: number): string {
  if (Number.isInteger(value)) {
    return String(value);
  }
  return String(Number(value.toFixed(2)));
}

function normalizeOutcome(raw: unknown): CanonicalOutcome {
  if (typeof raw !== 'string') {
    return 'pending';
  }
  const normalized = raw.trim().toLowerCase();
  switch (normalized) {
    case 'on_time':
      return 'on_time';
    case 'late_recovered':
      return 'late_recovered';
    case 'out_of_order':
      return 'out_of_order';
    case 'skipped':
      return 'skipped';
    case 'duplicate':
      return 'duplicate';
    case 'pending':
    default:
      return 'pending';
  }
}

export function formatOutcomeLabel(outcome: ItemOutcome | string): string {
  switch (outcome) {
    case 'on_time':
      return 'Đúng lúc';
    case 'late_recovered':
      return 'Bổ sung muộn';
    case 'out_of_order':
      return 'Sai thứ tự';
    case 'skipped':
      return 'Bỏ sót';
    case 'duplicate':
      return 'Trùng lặp';
    case 'pending':
      return 'Chưa thực hiện';
    default:
      return outcome ? String(outcome) : 'Chưa thực hiện';
  }
}

function formatDirectionLabel(raw: unknown): string {
  if (typeof raw !== 'string') {
    return '—';
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'doctor_asks') {
    return 'BS → BN';
  }
  if (normalized === 'patient_asks') {
    return 'BN → BS';
  }
  return raw.trim() || '—';
}

function formatLatePolicyLabel(raw: string | null): string | null {
  if (!raw) {
    return null;
  }
  switch (raw.toLowerCase()) {
    case 'deduct':
      return 'Trừ điểm (deduct)';
    case 'ignore':
      return 'Không tính điểm (ignore)';
    case 'full':
      return 'Tính đủ điểm (full)';
    default:
      return raw;
  }
}

function parseStationInfo(
  caseObj: Record<string, unknown>,
  recordObj: Record<string, unknown>,
): { label: string; isStation3: boolean } {
  const stationNum =
    readNumber(caseObj, ['station', 'stationNumber', 'stationIndex']) ??
    readNumber(recordObj, ['station', 'stationNumber']);

  const stationTitle = readString(caseObj, ['stationTitle', 'stationName']);

  if (stationNum !== null) {
    const base = `Trạm ${stationNum}`;
    const label =
      stationTitle && !stationTitle.toLowerCase().includes(base.toLowerCase())
        ? `${base} — ${stationTitle}`
        : stationTitle ?? base;
    return { label, isStation3: stationNum === 3 };
  }

  const rawStationStr =
    readString(caseObj, ['station', 'stationId', 'stationCode']) ??
    readString(recordObj, ['station', 'stationId']);

  if (rawStationStr) {
    const match = rawStationStr.match(/(?:station[\s_-]*|trạm\s*)?([1-3])$/i);
    if (match) {
      const num = Number(match[1]);
      const base = `Trạm ${num}`;
      const label =
        stationTitle && !stationTitle.toLowerCase().includes(base.toLowerCase())
          ? `${base} — ${stationTitle}`
          : stationTitle ?? base;
      return { label, isStation3: num === 3 };
    }
    return {
      label: rawStationStr,
      isStation3: /trạm\s*3|station[\s_-]*3/i.test(rawStationStr),
    };
  }

  if (stationTitle) {
    return {
      label: stationTitle,
      isStation3: /trạm\s*3|station[\s_-]*3/i.test(stationTitle),
    };
  }

  return { label: 'Chưa xác định trạm', isStation3: false };
}

function formatTimestamp(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const date = new Date(raw);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleString('vi-VN');
    }
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    const trimmed = raw.trim();
    const date = new Date(trimmed);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleString('vi-VN');
    }
    return trimmed;
  }
  return null;
}

function buildCaseItemLookup(
  caseObj: Record<string, unknown>,
): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  const rawItems = readArray(caseObj, [
    'checklist',
    'checklistItems',
    'items',
    'steps',
    'rubricItems',
  ]);
  for (const entry of rawItems) {
    const rec = asRecord(entry);
    const id = readString(rec, ['id', 'itemId', 'stepId', 'checklistItemId']);
    if (id) {
      map.set(id, rec);
    }
  }
  return map;
}

function normalizeChecklistRows(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): NormalizedChecklistRow[] {
  const snapshotItems = computeChecklistFromRecord(record, osceCase);
  const caseObj = asRecord(osceCase);
  const caseItemMap = buildCaseItemLookup(caseObj);

  return snapshotItems.map((snapshot, index) => {
    const snapObj = asRecord(snapshot);
    const nestedItem = asRecord(
      snapObj.item ?? snapObj.step ?? snapObj.checklistItem,
    );

    const id =
      readString(snapObj, ['itemId', 'id', 'stepId', 'checklistItemId']) ??
      readString(nestedItem, ['id', 'itemId', 'stepId']) ??
      `step-${index + 1}`;

    const caseItem = caseItemMap.get(id) ?? {};

    const order =
      readNumber(snapObj, ['order', 'stepNumber', 'step', 'sequence']) ??
      readNumber(nestedItem, ['order', 'stepNumber', 'step', 'sequence']) ??
      readNumber(caseItem, ['order', 'stepNumber', 'step', 'sequence']) ??
      index + 1;

    const title =
      readString(snapObj, ['title', 'label', 'name', 'prompt', 'text']) ??
      readString(nestedItem, ['title', 'label', 'name', 'prompt', 'text']) ??
      readString(caseItem, ['title', 'label', 'name', 'prompt', 'text']) ??
      `Bước ${order}`;

    const rawDirection =
      snapObj.direction ?? nestedItem.direction ?? caseItem.direction;

    const stageLabel =
      readString(snapObj, ['stage', 'phase', 'section', 'group', 'category']) ??
      readString(nestedItem, ['stage', 'phase', 'section', 'group', 'category']) ??
      readString(caseItem, ['stage', 'phase', 'section', 'group', 'category']) ??
      '—';

    const rawOutcome = snapObj.outcome ?? snapObj.status ?? snapObj.state;
    const outcome = normalizeOutcome(rawOutcome);
    const outcomeLabel = formatOutcomeLabel(outcome);

    const earnedPoints = readNumber(snapObj, [
      'earnedPoints',
      'awardedPoints',
      'earnedScore',
      'pointsEarned',
      'pointsAwarded',
      'score',
    ]);

    const maxPoints =
      readNumber(snapObj, ['maxPoints', 'maxScore', 'points', 'weight']) ??
      readNumber(nestedItem, ['maxPoints', 'maxScore', 'points', 'weight']) ??
      readNumber(caseItem, ['maxPoints', 'maxScore', 'points', 'weight']);

    const reason = readString(snapObj, [
      'reason',
      'scoringReason',
      'feedback',
      'note',
      'detail',
      'explanation',
    ]);

    const source =
      readString(snapObj, ['source', 'rubricSource', 'reference', 'sourceRef', 'citation']) ??
      readString(nestedItem, ['source', 'rubricSource', 'reference', 'sourceRef', 'citation']) ??
      readString(caseItem, ['source', 'rubricSource', 'reference', 'sourceRef', 'citation']);

    const reasonParts: string[] = [];
    if (reason) {
      reasonParts.push(reason);
    }
    if (source) {
      reasonParts.push(`Nguồn: ${source}`);
    }

    return {
      id,
      order,
      title,
      directionLabel: formatDirectionLabel(rawDirection),
      stageLabel,
      outcome,
      outcomeLabel,
      earnedPoints,
      maxPoints,
      reasonAndSource: reasonParts.length > 0 ? reasonParts.join(' · ') : '—',
    };
  });
}

function normalizeTurns(recordObj: Record<string, unknown>): NormalizedTurn[] {
  const rawTurns = readArray(recordObj, [
    'turns',
    'transcript',
    'messages',
    'history',
    'conversation',
  ]);

  return rawTurns
    .map((entry): NormalizedTurn | null => {
      const turn = asRecord(entry);
      const text = readString(turn, ['text', 'content', 'message', 'utterance']);
      if (!text) {
        return null;
      }

      const rawSpeaker = (
        readString(turn, ['speaker', 'role', 'sender', 'author']) ?? ''
      ).toLowerCase();

      const isPatient =
        rawSpeaker === 'patient' ||
        rawSpeaker === 'sp' ||
        rawSpeaker === 'standardized_patient' ||
        rawSpeaker === 'bn';
      const isSystem =
        rawSpeaker === 'system' ||
        rawSpeaker === 'examiner' ||
        rawSpeaker === 'coach';

      let speakerLabel = 'Bác sĩ';
      if (isPatient) {
        speakerLabel = 'Bệnh nhân';
      } else if (isSystem) {
        speakerLabel = 'Hệ thống';
      } else if (
        rawSpeaker &&
        rawSpeaker !== 'doctor' &&
        rawSpeaker !== 'student' &&
        rawSpeaker !== 'user' &&
        rawSpeaker !== 'candidate' &&
        rawSpeaker !== 'bs'
      ) {
        speakerLabel = rawSpeaker;
      }

      const numericClock = readNumber(turn, [
        'remainingSec',
        'clockSec',
        'elapsedSec',
        'timestampSec',
        'atSec',
      ]);
      const clockLabel =
        numericClock !== null
          ? formatClockSec(Math.max(0, Math.round(numericClock)))
          : formatTimestamp(turn.timestamp ?? turn.createdAt) ?? '';

      const tags: string[] = [];
      const direction = readString(turn, ['direction']);
      const isPatientAsk =
        direction?.toLowerCase() === 'patient_asks' ||
        readBoolean(turn, ['isPatientPrompt', 'isPatientAsk', 'triggeredPatientAsk']) ===
          true;
      if (isPatientAsk) {
        tags.push('BN hỏi lại');
      }
      if (readBoolean(turn, ['outOfScript', 'isOutOfScript']) === true) {
        tags.push('Ngoài kịch bản');
      }

      return {
        speakerLabel,
        isPatient,
        isSystem,
        text,
        clockLabel,
        tags,
      };
    })
    .filter((item): item is NormalizedTurn => item !== null);
}

function collectSessionSummaryData(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): SessionSummaryData {
  const recordObj = asRecord(record);
  const caseObj = asRecord(osceCase);
  const summaryObj = asRecord(
    recordObj.summary ?? recordObj.result ?? recordObj.scoreSummary,
  );
  const configObj = asRecord(
    recordObj.rubricConfig ?? recordObj.config ?? caseObj.rubricConfig,
  );

  const checklistRows = normalizeChecklistRows(record, osceCase);

  const counts: OutcomeCounts = {
    on_time: 0,
    skipped: 0,
    late_recovered: 0,
    out_of_order: 0,
    pending: 0,
    duplicate: 0,
  };

  const skippedTitles: string[] = [];
  let sumEarned = 0;
  let hasRowEarned = false;
  let sumMax = 0;
  let hasRowMax = false;

  for (const row of checklistRows) {
    counts[row.outcome] += 1;
    if (row.outcome === 'skipped') {
      skippedTitles.push(row.title);
    }
    if (row.earnedPoints !== null) {
      sumEarned += row.earnedPoints;
      hasRowEarned = true;
    }
    if (row.maxPoints !== null) {
      sumMax += row.maxPoints;
      hasRowMax = true;
    }
  }

  const recordEarned =
    readNumber(recordObj, [
      'earnedScore',
      'totalScore',
      'score',
      'pointsEarned',
    ]) ??
    readNumber(summaryObj, ['earnedScore', 'totalScore', 'score', 'pointsEarned']);

  const recordMax =
    readNumber(recordObj, [
      'maxScore',
      'possibleScore',
      'totalPossibleScore',
      'maxPoints',
    ]) ??
    readNumber(summaryObj, [
      'maxScore',
      'possibleScore',
      'totalPossibleScore',
      'maxPoints',
    ]);

  const earnedScore = recordEarned ?? (hasRowEarned ? sumEarned : null);
  const maxScore = recordMax ?? (hasRowMax ? sumMax : null);
  const scorePercent =
    earnedScore !== null && maxScore !== null && maxScore > 0
      ? Math.round((earnedScore / maxScore) * 100)
      : null;

  const rawSeqAccuracy =
    readNumber(recordObj, [
      'sequenceAccuracy',
      'sequenceAccuracyPct',
      'orderAccuracy',
    ]) ??
    readNumber(summaryObj, [
      'sequenceAccuracy',
      'sequenceAccuracyPct',
      'orderAccuracy',
    ]);

  let sequenceAccuracyPct: number | null = null;
  if (rawSeqAccuracy !== null) {
    if (rawSeqAccuracy > 0 && rawSeqAccuracy < 1) {
      sequenceAccuracyPct = Math.round(rawSeqAccuracy * 100);
    } else if (rawSeqAccuracy === 1 && checklistRows.length < 50) {
      sequenceAccuracyPct = 100;
    } else {
      sequenceAccuracyPct = Math.round(rawSeqAccuracy);
    }
  }

  const remainingSec = readNumber(recordObj, [
    'remainingSec',
    'timeRemainingSec',
    'secondsRemaining',
    'timeLeftSec',
    'clockRemainingSec',
  ]);
  const elapsedSec = readNumber(recordObj, [
    'elapsedSec',
    'timeSpentSec',
    'usedSec',
  ]);
  const totalDurationSec =
    readNumber(recordObj, ['durationSec', 'stationDurationSec']) ??
    readNumber(caseObj, ['durationSec', 'timeLimitSec', 'stationDurationSec']);

  let remainingClock = '—';
  if (remainingSec !== null) {
    remainingClock = formatClockSec(Math.max(0, Math.round(remainingSec)));
  } else if (elapsedSec !== null && totalDurationSec !== null) {
    remainingClock = formatClockSec(
      Math.max(0, Math.round(totalDurationSec - elapsedSec)),
    );
  }

  const rawLatePolicy =
    readString(recordObj, ['latePolicy']) ??
    readString(configObj, ['latePolicy']);
  const hintsEnabled =
    readBoolean(recordObj, ['hintsEnabled']) ??
    readBoolean(configObj, ['hintsEnabled']);

  const caseId =
    readString(caseObj, ['caseId', 'id']) ??
    readString(recordObj, ['caseId']) ??
    '—';
  const caseTitle =
    readString(caseObj, ['title', 'name', 'caseTitle']) ?? caseId;

  const station = parseStationInfo(caseObj, recordObj);
  const timestampLabel = formatTimestamp(
    recordObj.finishedAt ??
      recordObj.endedAt ??
      recordObj.completedAt ??
      recordObj.updatedAt ??
      recordObj.startedAt ??
      recordObj.createdAt,
  );

  const turns = normalizeTurns(recordObj);
  const outOfScriptQuestions = extractOutOfScriptQuestions(record);

  return {
    caseId,
    caseTitle,
    stationLabel: station.label,
    isStation3: station.isStation3,
    earnedScore,
    maxScore,
    scorePercent,
    sequenceAccuracyPct,
    remainingClock,
    latePolicyLabel: formatLatePolicyLabel(rawLatePolicy),
    hintsLabel:
      hintsEnabled === null ? null : hintsEnabled ? 'Bật' : 'Tắt',
    timestampLabel,
    checklistRows,
    counts,
    skippedTitles,
    turns,
    outOfScriptQuestions,
  };
}

function getOutcomeBadgeClass(outcome: CanonicalOutcome): string {
  switch (outcome) {
    case 'on_time':
      return 'badge badge-on-time';
    case 'late_recovered':
      return 'badge badge-late';
    case 'out_of_order':
      return 'badge badge-order';
    case 'skipped':
      return 'badge badge-skipped';
    case 'duplicate':
      return 'badge badge-duplicate';
    case 'pending':
    default:
      return 'badge badge-pending';
  }
}

export function buildPrintableReportHtml(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): string {
  const data = collectSessionSummaryData(record, osceCase);

  const scoreDisplay =
    data.earnedScore !== null && data.maxScore !== null
      ? `${formatPoints(data.earnedScore)} / ${formatPoints(data.maxScore)}${
          data.scorePercent !== null ? ` (${data.scorePercent}%)` : ''
        }`
      : data.earnedScore !== null
        ? formatPoints(data.earnedScore)
        : '—';

  const seqDisplay =
    data.sequenceAccuracyPct !== null ? `${data.sequenceAccuracyPct}%` : '—';

  const metaItems: string[] = [
    `<span><strong>Mã ca:</strong> ${escapeHtml(data.caseId)}</span>`,
    `<span><strong>Trạm:</strong> ${escapeHtml(data.stationLabel)}</span>`,
  ];
  if (data.timestampLabel) {
    metaItems.push(
      `<span><strong>Thời điểm:</strong> ${escapeHtml(data.timestampLabel)}</span>`,
    );
  }
  if (data.latePolicyLabel) {
    metaItems.push(
      `<span><strong>Chính sách trả lời bù:</strong> ${escapeHtml(data.latePolicyLabel)}</span>`,
    );
  }
  if (data.hintsLabel) {
    metaItems.push(
      `<span><strong>Gợi ý:</strong> ${escapeHtml(data.hintsLabel)}</span>`,
    );
  }

  const checklistBodyHtml =
    data.checklistRows.length > 0
      ? data.checklistRows
          .map((row) => {
            const pointsText =
              row.earnedPoints !== null && row.maxPoints !== null
                ? `${formatPoints(row.earnedPoints)} / ${formatPoints(row.maxPoints)}`
                : row.earnedPoints !== null
                  ? formatPoints(row.earnedPoints)
                  : row.maxPoints !== null
                    ? `— / ${formatPoints(row.maxPoints)}`
                    : '—';

            return `<tr>
              <td class="col-step"><span class="step-num">${escapeHtml(String(row.order))}.</span> ${escapeHtml(row.title)}</td>
              <td class="col-dir">${escapeHtml(row.directionLabel)}</td>
              <td class="col-stage">${escapeHtml(row.stageLabel)}</td>
              <td class="col-status"><span class="${getOutcomeBadgeClass(row.outcome)}">${escapeHtml(row.outcomeLabel)}</span></td>
              <td class="col-score">${escapeHtml(pointsText)}</td>
              <td class="col-reason">${escapeHtml(row.reasonAndSource)}</td>
            </tr>`;
          })
          .join('\n')
      : `<tr>
          <td colspan="6" class="empty-cell">${escapeHtml(
            data.isStation3
              ? 'Trạm 3 chưa có bảng kiểm gốc được nạp trong ca này. Phiếu không tự tạo hoặc suy diễn tiêu chí chấm điểm.'
              : 'Chưa có mục bảng kiểm nào được nạp cho ca này.',
          )}</td>
        </tr>`;

  const transcriptHtml =
    data.turns.length > 0
      ? data.turns
          .map((turn, idx) => {
            const turnClass = turn.isPatient
              ? 'turn turn-patient'
              : turn.isSystem
                ? 'turn turn-system'
                : 'turn turn-doctor';
            const tagsHtml =
              turn.tags.length > 0
                ? turn.tags
                    .map(
                      (tag) =>
                        `<span class="turn-tag">${escapeHtml(tag)}</span>`,
                    )
                    .join(' ')
                : '';
            const clockHtml = turn.clockLabel
              ? `<span class="turn-clock">${escapeHtml(turn.clockLabel)}</span>`
              : '';
            return `<div class="${turnClass}">
              <div class="turn-head">
                <span class="turn-speaker">#${idx + 1} · ${escapeHtml(turn.speakerLabel)}</span>
                <span class="turn-meta">${tagsHtml}${clockHtml}</span>
              </div>
              <div class="turn-body">${escapeHtml(turn.text)}</div>
            </div>`;
          })
          .join('\n')
      : `<p class="empty-note">Chưa ghi nhận lượt hội thoại nào trong phiên này.</p>`;

  const outOfScriptHtml =
    data.outOfScriptQuestions.length > 0
      ? `<ol class="oos-list">
          ${data.outOfScriptQuestions
            .map((q) => `<li>${escapeHtml(q)}</li>`)
            .join('\n')}
        </ol>`
      : `<p class="empty-note">Không có câu hỏi ngoài kịch bản được ghi nhận.</p>`;

  const countSummaryParts = [
    `Đúng lúc: ${data.counts.on_time}`,
    `Bổ sung muộn: ${data.counts.late_recovered}`,
    `Sai thứ tự: ${data.counts.out_of_order}`,
    `Bỏ sót: ${data.counts.skipped}`,
    `Chưa thực hiện: ${data.counts.pending}`,
  ];
  if (data.counts.duplicate > 0) {
    countSummaryParts.push(`Trùng lặp: ${data.counts.duplicate}`);
  }

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Phiếu tự chấm OSCE — ${escapeHtml(data.caseTitle)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 14mm;
    }

    * {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #111827;
      font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      font-size: 10.5pt;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .sheet {
      max-width: 210mm;
      margin: 0 auto;
      padding: 16px 20px 24px;
      background: #ffffff;
    }

    .report-header {
      border-bottom: 2px solid #111827;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }

    .report-kicker {
      font-size: 8.5pt;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #374151;
      margin: 0 0 4px;
    }

    .report-title {
      font-size: 15pt;
      font-weight: 700;
      margin: 0 0 6px;
      color: #000000;
    }

    .meta-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 16px;
      font-size: 9pt;
      color: #1f2937;
    }

    .summary-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 10px;
    }

    .summary-card {
      border: 1px solid #9ca3af;
      border-radius: 4px;
      padding: 7px 10px;
      background: #f9fafb;
    }

    .summary-label {
      font-size: 8pt;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #4b5563;
      margin-bottom: 2px;
    }

    .summary-value {
      font-size: 12pt;
      font-weight: 700;
      color: #111827;
    }

    .outcome-strip {
      border: 1px solid #d1d5db;
      border-radius: 4px;
      padding: 6px 10px;
      font-size: 9pt;
      color: #1f2937;
      margin-bottom: 16px;
      background: #ffffff;
    }

    .section {
      margin-bottom: 16px;
    }

    .section-title {
      font-size: 11pt;
      font-weight: 700;
      color: #000000;
      border-left: 3px solid #111827;
      padding-left: 8px;
      margin: 0 0 8px;
    }

    table.checklist-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 9pt;
    }

    table.checklist-table thead {
      display: table-header-group;
    }

    table.checklist-table tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    table.checklist-table th,
    table.checklist-table td {
      border: 1px solid #9ca3af;
      padding: 5px 6px;
      vertical-align: top;
      text-align: left;
    }

    table.checklist-table th {
      background: #f3f4f6;
      font-weight: 700;
      color: #111827;
      white-space: nowrap;
    }

    .col-step { width: 29%; }
    .col-dir { width: 10%; text-align: center !important; white-space: nowrap; }
    .col-stage { width: 13%; }
    .col-status { width: 14%; white-space: nowrap; }
    .col-score { width: 9%; text-align: right !important; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .col-reason { width: 25%; color: #374151; }

    .step-num {
      font-weight: 700;
    }

    .badge {
      display: inline-block;
      border: 1px solid #374151;
      border-radius: 3px;
      padding: 1px 5px;
      font-size: 8pt;
      font-weight: 600;
      line-height: 1.3;
    }

    .badge-on-time {
      background: #ecfdf5;
      border-color: #065f46;
      color: #065f46;
    }

    .badge-late {
      background: #fffbeb;
      border-color: #92400e;
      color: #92400e;
    }

    .badge-order {
      background: #eff6ff;
      border-color: #1e40af;
      color: #1e40af;
    }

    .badge-skipped {
      background: #fef2f2;
      border-color: #991b1b;
      color: #991b1b;
    }

    .badge-pending,
    .badge-duplicate {
      background: #f3f4f6;
      border-color: #4b5563;
      color: #374151;
    }

    .empty-cell,
    .empty-note {
      color: #4b5563;
      font-style: italic;
      margin: 4px 0;
    }

    .transcript-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .turn {
      border: 1px solid #d1d5db;
      border-left-width: 3px;
      border-radius: 3px;
      padding: 6px 8px;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .turn-doctor {
      border-left-color: #111827;
      background: #ffffff;
    }

    .turn-patient {
      border-left-color: #6b7280;
      border-left-style: dashed;
      background: #f9fafb;
    }

    .turn-system {
      border-left-color: #9ca3af;
      background: #f3f4f6;
    }

    .turn-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 3px;
      font-size: 8.5pt;
    }

    .turn-speaker {
      font-weight: 700;
      color: #111827;
    }

    .turn-meta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: #4b5563;
    }

    .turn-tag {
      border: 1px solid #6b7280;
      border-radius: 3px;
      padding: 0 4px;
      font-size: 7.5pt;
      font-weight: 600;
      color: #1f2937;
    }

    .turn-clock {
      font-variant-numeric: tabular-nums;
    }

    .turn-body {
      white-space: pre-wrap;
      word-break: break-word;
      font-size: 9.5pt;
      color: #111827;
    }

    .oos-list {
      margin: 4px 0 0;
      padding-left: 20px;
      font-size: 9.5pt;
    }

    .oos-list li {
      margin-bottom: 3px;
    }

    .feedback-box {
      border: 1px solid #374151;
      border-radius: 4px;
      padding: 10px 12px 12px;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .feedback-line {
      height: 26px;
      border-bottom: 1px dotted #6b7280;
    }

    .signature-row {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      margin-top: 14px;
      font-size: 9pt;
      color: #374151;
    }

    .report-footer {
      margin-top: 12px;
      padding-top: 6px;
      border-top: 1px solid #d1d5db;
      font-size: 8pt;
      color: #6b7280;
      display: flex;
      justify-content: space-between;
      gap: 12px;
    }

    @media screen {
      body {
        background: #e5e7eb;
        padding: 16px 0;
      }

      .sheet {
        box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
      }
    }

    @media print {
      body {
        background: #ffffff;
        padding: 0;
      }

      .sheet {
        max-width: none;
        padding: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <main class="sheet">
    <header class="report-header">
      <p class="report-kicker">POM 1 OSCE — Phiếu tự chấm &amp; Phản hồi sau trạm</p>
      <h1 class="report-title">${escapeHtml(data.caseTitle)}</h1>
      <div class="meta-bar">
        ${metaItems.join('\n        ')}
      </div>
    </header>

    <section class="summary-grid" aria-label="Tóm tắt kết quả">
      <div class="summary-card">
        <div class="summary-label">Điểm số</div>
        <div class="summary-value">${escapeHtml(scoreDisplay)}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">Độ chính xác thứ tự</div>
        <div class="summary-value">${escapeHtml(seqDisplay)}</div>
      </div>
      <div class="summary-card">
        <div class="summary-label">Thời gian còn lại</div>
        <div class="summary-value">${escapeHtml(data.remainingClock)}</div>
      </div>
    </section>

    <div class="outcome-strip">
      <strong>Thống kê bảng kiểm:</strong> ${escapeHtml(countSummaryParts.join(' | '))}
    </div>

    <section class="section">
      <h2 class="section-title">1. Bảng kiểm chi tiết</h2>
      <table class="checklist-table">
        <thead>
          <tr>
            <th class="col-step">Bước</th>
            <th class="col-dir">Hướng</th>
            <th class="col-stage">Giai đoạn</th>
            <th class="col-status">Trạng thái</th>
            <th class="col-score">Điểm</th>
            <th class="col-reason">Lý do/Nguồn</th>
          </tr>
        </thead>
        <tbody>
          ${checklistBodyHtml}
        </tbody>
      </table>
    </section>

    <section class="section">
      <h2 class="section-title">2. Diễn biến hội thoại</h2>
      <div class="transcript-list">
        ${transcriptHtml}
      </div>
    </section>

    <section class="section">
      <h2 class="section-title">3. Câu hỏi ngoài kịch bản</h2>
      ${outOfScriptHtml}
    </section>

    <section class="section">
      <h2 class="section-title">4. Nhận xét giảng viên / bạn cặp</h2>
      <div class="feedback-box">
        <div class="feedback-line"></div>
        <div class="feedback-line"></div>
        <div class="feedback-line"></div>
        <div class="feedback-line"></div>
        <div class="feedback-line"></div>
        <div class="feedback-line"></div>
        <div class="signature-row">
          <span>Người nhận xét (Giảng viên / Bạn cặp): ................................................</span>
          <span>Ngày: .... / .... / 20....</span>
        </div>
      </div>
    </section>

    <footer class="report-footer">
      <span>Nguồn dữ liệu: Ghi nhận phiên luyện tập cục bộ (pom1-osce).</span>
      <span>Chỉ hiển thị dữ liệu thực tế từ ca &amp; phiên, không tự bổ sung tiêu chí ngoài kịch bản.</span>
    </footer>
  </main>
</body>
</html>`;
}

export function buildShortCoachSummary(
  record: OsceSessionRecord,
  osceCase: OsceCase,
): string {
  const data = collectSessionSummaryData(record, osceCase);

  const scoreText =
    data.earnedScore !== null && data.maxScore !== null
      ? `${formatPoints(data.earnedScore)}/${formatPoints(data.maxScore)}${
          data.scorePercent !== null ? ` (${data.scorePercent}%)` : ''
        }`
      : data.earnedScore !== null
        ? formatPoints(data.earnedScore)
        : '—';

  const lines: string[] = [
    `[POM 1 OSCE] ${data.caseTitle} (${data.stationLabel})`,
    `• Điểm: ${scoreText} | Còn lại: ${data.remainingClock}`,
  ];

  if (data.sequenceAccuracyPct !== null) {
    lines.push(`• Độ chính xác thứ tự: ${data.sequenceAccuracyPct}%`);
  }

  lines.push(
    `• Bảng kiểm: Đúng lúc ${data.counts.on_time} | Bỏ sót ${data.counts.skipped} | Bổ sung muộn ${data.counts.late_recovered} | Sai thứ tự ${data.counts.out_of_order} | Chưa làm ${data.counts.pending}`,
  );

  if (data.checklistRows.length === 0) {
    lines.push(
      data.isStation3
        ? '• Bỏ sót: Chưa nạp bảng kiểm gốc Trạm 3.'
        : '• Bỏ sót: Chưa có dữ liệu bảng kiểm.',
    );
  } else if (data.skippedTitles.length > 0) {
    lines.push(`• Bước bị bỏ sót (${data.skippedTitles.length}):`);
    for (const title of data.skippedTitles) {
      lines.push(`  - ${title}`);
    }
  } else {
    lines.push('• Bước bị bỏ sót: Không có');
  }

  if (data.outOfScriptQuestions.length > 0) {
    lines.push(`• Câu hỏi ngoài kịch bản: ${data.outOfScriptQuestions.length}`);
  }

  return lines.join('\n');
}

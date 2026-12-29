import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Download,
  Filter,
  Info,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_STATION_DURATION_SEC,
  type FactDirection,
  type IntentGroup,
  type OsceCase,
  type PatientFact,
  type StationNumber,
} from '../types/osce';
import {
  DEFAULT_MERGE_JACCARD_THRESHOLD,
  filterAndMergeIdeas,
} from '../utils/answerIdeaMatcher';
import { downloadJson } from '../utils/osceStorage';

export interface CaseBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCase?: OsceCase | null;
  defaultStation?: StationNumber;
  onSaveCase: (osceCase: OsceCase) => void;
}

interface DraftClusterItem {
  key: string;
  selected: boolean;
  canonical: string;
  variants: string[];
  mergedCount: number;
  coreKeywords: string[];
  patternsText: string;
  intentGroupsText: string;
  stage: string;
  order: number;
  points: number;
  required: boolean;
  patientReply: string;
  promptHint: string;
  sourceRef: string;
}

interface DraftFactItem {
  key: string;
  id: string;
  stage: string;
  order: number;
  direction: FactDirection;
  patientPrompt: string;
  triggerAfterText: string;
  triggerAtOrder: string;
  patientReplyOnMiss: string;
  required: boolean;
  points: string;
  latePenalty: string;
  dependsOnText: string;
  promptHint: string;
  patternsText: string;
  intentGroupsText: string;
  patientReply: string;
  sourceRef: string;
  note: string;
}

function formatIntentGroupsToText(groups?: IntentGroup[]): string {
  if (!groups || groups.length === 0) {
    return '';
  }
  return groups.map((group) => group.anyOf.join(' | ')).join('\n');
}

function parseIntentGroupsText(text: string): IntentGroup[] {
  const lines = text.split(/\r?\n/);
  const groups: IntentGroup[] = [];
  for (const line of lines) {
    const terms = line
      .split('|')
      .map((term) => term.trim())
      .filter(Boolean);
    if (terms.length > 0) {
      groups.push({ anyOf: Array.from(new Set(terms)) });
    }
  }
  return groups;
}

function parseLinesToArray(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseCsvIds(text: string): string[] {
  return Array.from(
    new Set(
      text
        .split(/[,;\n]+/)
        .map((part) => part.trim())
        .filter(Boolean),
    ),
  );
}

function slugifyId(input: string, fallback: string): string {
  const ascii = input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ascii.length > 0 ? ascii.slice(0, 40) : fallback;
}

function factToDraft(fact: PatientFact, idx: number): DraftFactItem {
  return {
    key: `fact_${idx}_${fact.id}`,
    id: fact.id,
    stage: fact.stage,
    order: fact.order,
    direction: fact.direction ?? 'doctor_asks',
    patientPrompt: fact.patientPrompt ?? '',
    triggerAfterText: (fact.triggerAfterFactIds ?? []).join(', '),
    triggerAtOrder: fact.triggerAtOrder !== undefined ? String(fact.triggerAtOrder) : '',
    patientReplyOnMiss: fact.patientReplyOnMiss ?? '',
    required: fact.required,
    points: fact.points !== undefined ? String(fact.points) : '',
    latePenalty: fact.latePenalty !== undefined ? String(fact.latePenalty) : '',
    dependsOnText: (fact.dependsOn ?? []).join(', '),
    promptHint: fact.promptHint ?? '',
    patternsText: fact.questionPatterns.join('\n'),
    intentGroupsText: formatIntentGroupsToText(fact.intentGroups),
    patientReply: fact.patientReply,
    sourceRef: fact.sourceRef ?? '',
    note: fact.note ?? '',
  };
}

function draftToFact(item: DraftFactItem): PatientFact {
  const pointsNum =
    item.points.trim() === '' ? undefined : Number(item.points.trim());
  const latePenaltyNum =
    item.latePenalty.trim() === '' ? undefined : Number(item.latePenalty.trim());
  const triggerAtOrderNum =
    item.triggerAtOrder.trim() === '' ? undefined : Number(item.triggerAtOrder.trim());
  const dependsOn = parseCsvIds(item.dependsOnText);
  const triggerAfterFactIds = parseCsvIds(item.triggerAfterText);
  const intentGroups = parseIntentGroupsText(item.intentGroupsText);
  const promptHint = item.promptHint.trim();
  const patientPrompt = item.patientPrompt.trim();
  const patientReplyOnMiss = item.patientReplyOnMiss.trim();
  const sourceRef = item.sourceRef.trim();
  const note = item.note.trim();

  return {
    id: item.id.trim(),
    stage: item.stage.trim(),
    order: Number(item.order),
    ...(item.direction === 'patient_asks' ? { direction: 'patient_asks' as const } : {}),
    ...(item.direction === 'patient_asks' && patientPrompt.length > 0 ? { patientPrompt } : {}),
    ...(item.direction === 'patient_asks' && triggerAfterFactIds.length > 0
      ? { triggerAfterFactIds }
      : {}),
    ...(item.direction === 'patient_asks' &&
    triggerAtOrderNum !== undefined &&
    !Number.isNaN(triggerAtOrderNum)
      ? { triggerAtOrder: triggerAtOrderNum }
      : {}),
    ...(item.direction === 'patient_asks' && patientReplyOnMiss.length > 0
      ? { patientReplyOnMiss }
      : {}),
    required: item.required,
    questionPatterns: parseLinesToArray(item.patternsText),
    patientReply: item.patientReply.trim(),
    ...(pointsNum !== undefined && !Number.isNaN(pointsNum)
      ? { points: pointsNum }
      : {}),
    ...(latePenaltyNum !== undefined && !Number.isNaN(latePenaltyNum)
      ? { latePenalty: latePenaltyNum }
      : {}),
    ...(dependsOn.length > 0 ? { dependsOn } : {}),
    ...(intentGroups.length > 0 ? { intentGroups } : {}),
    ...(promptHint.length > 0 ? { promptHint } : {}),
    ...(sourceRef.length > 0 ? { sourceRef } : {}),
    ...(note.length > 0 ? { note } : {}),
  };
}

function validateOsceCaseDraft(
  osceCase: OsceCase,
  rawFacts: DraftFactItem[],
): string[] {
  const errors: string[] = [];

  if (!osceCase.caseId.trim()) {
    errors.push('Mã ca bệnh (caseId) không được để trống.');
  }
  if (
    osceCase.station !== 1 &&
    osceCase.station !== 2 &&
    osceCase.station !== 3
  ) {
    errors.push('Số trạm phải là 1, 2 hoặc 3.');
  }
  if (!osceCase.title.trim()) {
    errors.push('Tên ca bệnh (title) không được để trống.');
  }
  if (
    !Number.isFinite(osceCase.durationSec) ||
    osceCase.durationSec <= 0
  ) {
    errors.push('Thời lượng trạm (durationSec) phải lớn hơn 0 giây.');
  }
  if (!osceCase.patientProfile.displayName.trim()) {
    errors.push('Tên hiển thị của bệnh nhân không được để trống.');
  }
  if (!osceCase.patientProfile.openingLine.trim()) {
    errors.push('Câu mở đầu của bệnh nhân (openingLine) không được để trống.');
  }

  const seenIds = new Set<string>();
  const allIds = new Set(osceCase.facts.map((f) => f.id).filter(Boolean));

  osceCase.facts.forEach((fact, index) => {
    const label = `Mục #${index + 1}`;
    const raw = rawFacts[index];

    if (!fact.id) {
      errors.push(`${label}: thiếu mã dữ kiện (id).`);
    } else if (seenIds.has(fact.id)) {
      errors.push(`${label}: mã dữ kiện "${fact.id}" bị trùng.`);
    } else {
      seenIds.add(fact.id);
    }

    if (!fact.stage) {
      errors.push(`${label}: thiếu giai đoạn (stage).`);
    }
    if (!Number.isFinite(fact.order)) {
      errors.push(`${label}: thứ tự (order) phải là số hợp lệ.`);
    }
    if (fact.questionPatterns.length === 0) {
      errors.push(`${label}: cần ít nhất 1 mẫu ý hỏi (questionPatterns).`);
    }
    if (!fact.patientReply) {
      errors.push(`${label}: thiếu lời đáp nguyên văn (patientReply).`);
    }
    if (raw && raw.points.trim() !== '') {
      const p = Number(raw.points.trim());
      if (!Number.isFinite(p) || p < 0) {
        errors.push(`${label}: điểm (points) phải là số >= 0.`);
      }
    }
    if (raw && raw.latePenalty.trim() !== '') {
      const pen = Number(raw.latePenalty.trim());
      if (!Number.isFinite(pen) || pen < 0) {
        errors.push(`${label}: điểm trừ muộn (latePenalty) phải là số >= 0.`);
      }
    }
    if (fact.dependsOn) {
      for (const dep of fact.dependsOn) {
        if (dep === fact.id) {
          errors.push(`${label}: dependsOn không được tự trỏ về chính nó.`);
        } else if (!allIds.has(dep)) {
          errors.push(
            `${label}: dependsOn tham chiếu mã "${dep}" không tồn tại trong facts[].`,
          );
        }
      }
    }
  });

  return errors;
}

export function CaseBuilderModal({
  isOpen,
  onClose,
  initialCase = null,
  defaultStation = 1,
  onSaveCase,
}: CaseBuilderModalProps) {
  const [station, setStation] = useState<StationNumber>(defaultStation);
  const [caseId, setCaseId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [durationSec, setDurationSec] = useState<string>(
    String(DEFAULT_STATION_DURATION_SEC),
  );
  const [sourceFile, setSourceFile] = useState<string>('');
  const [displayName, setDisplayName] = useState<string>('');
  const [openingLine, setOpeningLine] = useState<string>('');
  const [personaNote, setPersonaNote] = useState<string>('');
  const [draftFacts, setDraftFacts] = useState<DraftFactItem[]>([]);

  // Bộ lọc gom trùng ý thô
  const [rawLinesInput, setRawLinesInput] = useState<string>('');
  const [mergeThreshold, setMergeThreshold] = useState<number>(
    DEFAULT_MERGE_JACCARD_THRESHOLD,
  );
  const [draftClusters, setDraftClusters] = useState<DraftClusterItem[]>([]);
  const [filterNotice, setFilterNotice] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    if (initialCase) {
      setStation(initialCase.station);
      setCaseId(initialCase.caseId);
      setTitle(initialCase.title);
      setDurationSec(String(initialCase.durationSec));
      setSourceFile(initialCase.sourceFile ?? '');
      setDisplayName(initialCase.patientProfile.displayName);
      setOpeningLine(initialCase.patientProfile.openingLine);
      setPersonaNote(initialCase.patientProfile.personaNote ?? '');
      setDraftFacts(initialCase.facts.map((fact, idx) => factToDraft(fact, idx)));
    } else {
      setStation(defaultStation);
      setCaseId('');
      setTitle('');
      setDurationSec(String(DEFAULT_STATION_DURATION_SEC));
      setSourceFile('');
      setDisplayName('');
      setOpeningLine('');
      setPersonaNote('');
      setDraftFacts([]);
    }
    setRawLinesInput('');
    setMergeThreshold(DEFAULT_MERGE_JACCARD_THRESHOLD);
    setDraftClusters([]);
    setFilterNotice('');
    setValidationErrors([]);
  }, [isOpen, initialCase, defaultStation]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  const builtCase = useMemo<OsceCase>(() => {
    const parsedDuration = Math.floor(Number(durationSec));
    const trimmedSource = sourceFile.trim();
    const trimmedPersona = personaNote.trim();
    return {
      caseId: caseId.trim(),
      station,
      title: title.trim(),
      durationSec: Number.isFinite(parsedDuration) ? parsedDuration : 0,
      patientProfile: {
        displayName: displayName.trim(),
        openingLine: openingLine.trim(),
        ...(trimmedPersona.length > 0 ? { personaNote: trimmedPersona } : {}),
      },
      facts: draftFacts.map((item) => draftToFact(item)),
      ...(trimmedSource.length > 0 ? { sourceFile: trimmedSource } : {}),
    };
  }, [
    caseId,
    station,
    title,
    durationSec,
    sourceFile,
    displayName,
    openingLine,
    personaNote,
    draftFacts,
  ]);

  if (!isOpen) {
    return null;
  }

  const handleRunFilter = () => {
    const lines = rawLinesInput
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setDraftClusters([]);
      setFilterNotice('Vui lòng dán ít nhất 1 dòng câu hỏi/đáp án thô để lọc.');
      return;
    }

    const clusters = filterAndMergeIdeas(lines, mergeThreshold);
    const nextBaseOrder =
      draftFacts.reduce((max, f) => Math.max(max, f.order), 0) + 1;

    setDraftClusters(
      clusters.map((cluster, idx) => ({
        key: `cluster_${Date.now()}_${idx}`,
        selected: true,
        canonical: cluster.canonical,
        variants: cluster.variants,
        mergedCount: cluster.mergedCount,
        coreKeywords: cluster.coreKeywords,
        patternsText: cluster.questionPatterns.join('\n'),
        intentGroupsText: formatIntentGroupsToText(cluster.intentGroups),
        stage: '',
        order: nextBaseOrder + idx,
        points: 1,
        required: true,
        patientReply: '',
        promptHint: '',
        sourceRef: '',
      })),
    );
    setFilterNotice(
      `Đã gom ${lines.length} dòng thô thành ${clusters.length} cụm ý để duyệt.`,
    );
  };

  const handleUpdateCluster = (
    key: string,
    patch: Partial<DraftClusterItem>,
  ) => {
    setDraftClusters((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  };

  const handleToggleAllClusters = (selected: boolean) => {
    setDraftClusters((prev) => prev.map((item) => ({ ...item, selected })));
  };

  const handleAddSelectedClusters = () => {
    const chosen = draftClusters.filter((item) => item.selected);
    if (chosen.length === 0) {
      setFilterNotice('Chưa chọn cụm nào để thêm vào facts[].');
      return;
    }

    const existingIds = new Set(draftFacts.map((f) => f.id.trim()));
    const appended: DraftFactItem[] = chosen.map((cluster, idx) => {
      const baseSlug = slugifyId(
        cluster.canonical,
        `fact_${draftFacts.length + idx + 1}`,
      );
      let uniqueId = baseSlug;
      let suffix = 2;
      while (existingIds.has(uniqueId)) {
        uniqueId = `${baseSlug}_${suffix}`;
        suffix += 1;
      }
      existingIds.add(uniqueId);

      return {
        key: `fact_from_cluster_${Date.now()}_${idx}`,
        id: uniqueId,
        stage: cluster.stage,
        order: cluster.order,
        direction: 'doctor_asks',
        patientPrompt: '',
        triggerAfterText: '',
        triggerAtOrder: '',
        patientReplyOnMiss: '',
        required: cluster.required,
        points: String(cluster.points),
        latePenalty: '',
        dependsOnText: '',
        promptHint: cluster.promptHint,
        patternsText: cluster.patternsText,
        intentGroupsText: cluster.intentGroupsText,
        patientReply: cluster.patientReply,
        sourceRef: cluster.sourceRef,
        note: '',
      };
    });

    setDraftFacts((prev) => [...prev, ...appended]);
    setDraftClusters((prev) => prev.filter((item) => !item.selected));
    setFilterNotice(
      `Đã thêm ${appended.length} mục vào facts[]. Hãy rà soát trường stage và lời đáp nguyên văn (patientReply).`,
    );
  };

  const handleAddBlankFact = () => {
    const nextOrder =
      draftFacts.reduce((max, f) => Math.max(max, f.order), 0) + 1;
    const newIndex = draftFacts.length + 1;
    setDraftFacts((prev) => [
      ...prev,
      {
        key: `fact_manual_${Date.now()}_${newIndex}`,
        id: `fact_${nextOrder}`,
        stage: '',
        order: nextOrder,
        direction: 'doctor_asks',
        patientPrompt: '',
        triggerAfterText: '',
        triggerAtOrder: '',
        patientReplyOnMiss: '',
        required: true,
        points: '1',
        latePenalty: '',
        dependsOnText: '',
        promptHint: '',
        patternsText: '',
        intentGroupsText: '',
        patientReply: '',
        sourceRef: '',
        note: '',
      },
    ]);
  };

  const handleUpdateFact = (key: string, patch: Partial<DraftFactItem>) => {
    setDraftFacts((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  };

  const handleRemoveFact = (key: string) => {
    setDraftFacts((prev) => prev.filter((item) => item.key !== key));
  };

  const handleMoveFact = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draftFacts.length) {
      return;
    }
    setDraftFacts((prev) => {
      const copy = [...prev];
      const currentItem = copy[index];
      const targetItem = copy[target];
      if (!currentItem || !targetItem) {
        return prev;
      }
      copy[index] = targetItem;
      copy[target] = currentItem;
      return copy.map((item, idx) => ({ ...item, order: idx + 1 }));
    });
  };

  const handleSave = () => {
    const errors = validateOsceCaseDraft(builtCase, draftFacts);
    setValidationErrors(errors);
    if (errors.length > 0) {
      return;
    }
    onSaveCase(builtCase);
  };

  const handleDownloadJson = () => {
    const errors = validateOsceCaseDraft(builtCase, draftFacts);
    setValidationErrors(errors);
    if (errors.length > 0) {
      return;
    }
    const safeName = slugifyId(builtCase.caseId, `osce_station${builtCase.station}`);
    downloadJson(`${safeName}.json`, builtCase);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="case-builder-modal-title"
    >
      <div className="flex h-[94dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-slate-800 bg-[#0b0f17] text-slate-100 shadow-2xl sm:h-[90vh] sm:rounded-2xl">
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-4 py-3">
          <div className="min-w-0">
            <h2
              id="case-builder-modal-title"
              className="truncate text-base font-semibold text-slate-100"
            >
              {initialCase ? 'Sửa ca bệnh OSCE' : 'Tạo ca bệnh OSCE mới'}
            </h2>
            <p className="text-xs text-slate-400">
              Nhập dữ kiện gốc và lọc gom trùng câu hỏi thô trước khi lưu JSON
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng modal tạo ca"
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-300 transition hover:border-slate-500 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
          {/* Ghi chú trung thực y khoa */}
          <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-[#0f1623] px-3 py-2.5 text-xs text-slate-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD1FF]" aria-hidden="true" />
            <span>
              [Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực] — Chỉ
              nhập dữ kiện thật từ tài liệu ca bệnh; tuyệt đối không tự bịa triệu
              chứng, tiền sử, điểm trừ hay nội dung <strong>Trạm 3</strong>.
            </span>
          </div>

          {validationErrors.length > 0 ? (
            <div className="rounded-xl border border-rose-400/45 bg-rose-500/10 p-3 text-xs text-rose-100">
              <div className="flex items-center gap-1.5 font-semibold text-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                Chưa đạt chuẩn schema OsceCase ({validationErrors.length} lỗi)
              </div>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                {validationErrors.map((err, idx) => (
                  <li key={`${idx}-${err}`}>{err}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Thông tin ca bệnh */}
          <section className="rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5 sm:p-4">
            <h3 className="mb-3 text-sm font-semibold text-[#7DD1FF]">
              1. Thông tin chung ca bệnh
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-300">
                  Trạm OSCE *
                </span>
                <select
                  value={station}
                  onChange={(event) =>
                    setStation(Number(event.target.value) as StationNumber)
                  }
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                >
                  <option value={1}>Trạm 1</option>
                  <option value={2}>Trạm 2</option>
                  <option value={3}>Trạm 3</option>
                </select>
              </label>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-300">
                  Thời lượng (giây, mặc định 360 = 06:00) *
                </span>
                <input
                  type="number"
                  min={30}
                  step={30}
                  value={durationSec}
                  onChange={(event) => setDurationSec(event.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-300">
                  Mã ca bệnh (<code>caseId</code>) *
                </span>
                <input
                  type="text"
                  value={caseId}
                  onChange={(event) => setCaseId(event.target.value)}
                  placeholder="VD: station1_case01"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>

              <label className="block text-xs">
                <span className="mb-1 block font-medium text-slate-300">
                  Tên tệp nguồn (tùy chọn)
                </span>
                <input
                  type="text"
                  value={sourceFile}
                  onChange={(event) => setSourceFile(event.target.value)}
                  placeholder="VD: tai_lieu_ca_benh.pdf"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>

              <label className="block text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-300">
                  Tên ca bệnh (<code>title</code>) *
                </span>
                <input
                  type="text"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Nhập tiêu đề theo đúng tài liệu gốc"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>

              <label className="block text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-300">
                  Tên hiển thị của Bệnh nhân *
                </span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="VD: Bệnh nhân A (hoặc ghi theo tài liệu)"
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>

              <label className="block text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-300">
                  Câu mở đầu (<code>openingLine</code>) *
                </span>
                <textarea
                  rows={2}
                  value={openingLine}
                  onChange={(event) => setOpeningLine(event.target.value)}
                  placeholder="Nhập lời mở đầu nguyên văn từ tài liệu ca bệnh"
                  className="w-full resize-y rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>

              <label className="block text-xs sm:col-span-2">
                <span className="mb-1 block font-medium text-slate-300">
                  Ghi chú vai diễn (<code>personaNote</code>, tùy chọn)
                </span>
                <textarea
                  rows={2}
                  value={personaNote}
                  onChange={(event) => setPersonaNote(event.target.value)}
                  placeholder="Ví dụ giọng điệu hoặc bối cảnh giao tiếp nếu tài liệu có ghi"
                  className="w-full resize-y rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                />
              </label>
            </div>
          </section>

          {/* Bộ lọc nhiều đáp án / ý thô */}
          <section className="rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5 sm:p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#7DD1FF]">
                <Filter className="h-4 w-4" aria-hidden="true" />
                2. Bộ lọc gom trùng nhiều đáp án / ý thô
              </h3>
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">Ngưỡng Jaccard:</span>
                <input
                  type="range"
                  min={0.2}
                  max={0.95}
                  step={0.05}
                  value={mergeThreshold}
                  onChange={(event) =>
                    setMergeThreshold(Number(event.target.value))
                  }
                  className="w-24 accent-[#7DD1FF]"
                />
                <span className="w-9 font-mono text-[#7DD1FF] tabular-nums">
                  {mergeThreshold.toFixed(2)}
                </span>
              </div>
            </div>

            <textarea
              rows={4}
              value={rawLinesInput}
              onChange={(event) => setRawLinesInput(event.target.value)}
              placeholder="Dán nhiều dòng câu hỏi / ý thô (mỗi dòng 1 câu, hỗ trợ đầu dòng -, *, 1.)…"
              className="w-full resize-y rounded-lg border border-slate-700 bg-[#0b0f17] px-3 py-2 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
            />

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRunFilter}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#7DD1FF] px-3 py-1.5 text-xs font-semibold text-[#0b0f17] transition hover:bg-[#99dcff]"
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                Lọc & gom trùng
              </button>
              {draftClusters.length > 0 ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleToggleAllClusters(true)}
                    className="rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                  >
                    Chọn tất cả
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAllClusters(false)}
                    className="rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-500"
                  >
                    Bỏ chọn
                  </button>
                  <button
                    type="button"
                    onClick={handleAddSelectedClusters}
                    className="ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-emerald-400/45 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Thêm cụm đã chọn vào facts[]
                  </button>
                </>
              ) : null}
            </div>

            {filterNotice ? (
              <p className="mt-2 text-xs text-slate-300">{filterNotice}</p>
            ) : null}

            {draftClusters.length > 0 ? (
              <div className="mt-3 space-y-3">
                {draftClusters.map((cluster) => (
                  <article
                    key={cluster.key}
                    className={`rounded-xl border p-3 text-xs transition ${
                      cluster.selected
                        ? 'border-[#7DD1FF]/45 bg-[#0b0f17]'
                        : 'border-slate-800 bg-[#0b0f17]/50 opacity-70'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-100">
                        <input
                          type="checkbox"
                          checked={cluster.selected}
                          onChange={(event) =>
                            handleUpdateCluster(cluster.key, {
                              selected: event.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-[#7DD1FF]"
                        />
                        <span>{cluster.canonical}</span>
                      </label>
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                        Gộp {cluster.mergedCount} dòng
                      </span>
                    </div>

                    {cluster.coreKeywords.length > 0 ? (
                      <div className="mt-2 flex flex-wrap items-center gap-1">
                        <span className="text-[10px] text-slate-400">
                          Từ khóa lõi:
                        </span>
                        {cluster.coreKeywords.map((kw) => (
                          <span
                            key={kw}
                            className="rounded border border-[#7DD1FF]/30 bg-[#7DD1FF]/10 px-1.5 py-0.5 text-[10px] text-[#7DD1FF]"
                          >
                            {kw}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Giai đoạn (<code>stage</code>) *
                        </span>
                        <input
                          type="text"
                          value={cluster.stage}
                          onChange={(event) =>
                            handleUpdateCluster(cluster.key, {
                              stage: event.target.value,
                            })
                          }
                          placeholder="Nhập giai đoạn theo tài liệu"
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Thứ tự (<code>order</code>)
                        </span>
                        <input
                          type="number"
                          value={cluster.order}
                          onChange={(event) =>
                            handleUpdateCluster(cluster.key, {
                              order: Number(event.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Điểm (<code>points</code>)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={cluster.points}
                          onChange={(event) =>
                            handleUpdateCluster(cluster.key, {
                              points: Number(event.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          <code>questionPatterns</code> (1 mẫu / dòng)
                        </span>
                        <textarea
                          rows={2}
                          value={cluster.patternsText}
                          onChange={(event) =>
                            handleUpdateCluster(cluster.key, {
                              patternsText: event.target.value,
                            })
                          }
                          className="w-full resize-y rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          <code>intentGroups</code> (mỗi dòng AND; dùng{' '}
                          <code>|</code> cho OR)
                        </span>
                        <textarea
                          rows={2}
                          value={cluster.intentGroupsText}
                          onChange={(event) =>
                            handleUpdateCluster(cluster.key, {
                              intentGroupsText: event.target.value,
                            })
                          }
                          className="w-full resize-y rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                    </div>

                    <label className="mt-2 block">
                      <span className="mb-0.5 block text-[11px] text-slate-400">
                        Lời đáp nguyên văn Bệnh nhân (<code>patientReply</code>) *
                      </span>
                      <textarea
                        rows={2}
                        value={cluster.patientReply}
                        onChange={(event) =>
                          handleUpdateCluster(cluster.key, {
                            patientReply: event.target.value,
                          })
                        }
                        placeholder="Nhập đúng nội dung từ tài liệu ca bệnh (không tự suy diễn)…"
                        className="w-full resize-y rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 placeholder:text-slate-500 focus:border-[#7DD1FF] focus:outline-none"
                      />
                    </label>
                  </article>
                ))}
              </div>
            ) : null}
          </section>

          {/* Danh sách facts[] */}
          <section className="rounded-2xl border border-slate-800 bg-[#0f1623] p-3.5 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#7DD1FF]">
                3. Danh sách dữ kiện <code>facts[]</code> ({draftFacts.length})
              </h3>
              <button
                type="button"
                onClick={handleAddBlankFact}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#7DD1FF]/40 bg-[#7DD1FF]/15 px-2.5 py-1 text-xs font-medium text-[#7DD1FF] hover:bg-[#7DD1FF]/25"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Thêm mục thủ công
              </button>
            </div>

            {draftFacts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-700 bg-[#0b0f17] px-3 py-4 text-center text-xs text-slate-400">
                Chưa có mục <code>facts</code> nào. Bạn có thể lọc từ mục 2 hoặc
                thêm mục thủ công.
              </div>
            ) : (
              <div className="space-y-3">
                {draftFacts.map((fact, index) => (
                  <article
                    key={fact.key}
                    className="rounded-xl border border-slate-800 bg-[#0b0f17] p-3 text-xs"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-200">
                          Mục #{index + 1} · Thứ tự {fact.order}
                        </span>
                        <div className="inline-flex rounded-lg border border-slate-700 bg-[#0f1623] p-0.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateFact(fact.key, { direction: 'doctor_asks' })
                            }
                            className={`rounded-md px-2 py-0.5 font-medium transition ${
                              fact.direction === 'doctor_asks'
                                ? 'bg-[#7DD1FF]/20 text-[#7DD1FF]'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            BS → BN
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateFact(fact.key, { direction: 'patient_asks' })
                            }
                            className={`rounded-md px-2 py-0.5 font-medium transition ${
                              fact.direction === 'patient_asks'
                                ? 'bg-violet-500/25 text-violet-200'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            BN hỏi lại → BS
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveFact(index, -1)}
                          disabled={index === 0}
                          aria-label="Di chuyển lên"
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:border-slate-500 disabled:opacity-35"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveFact(index, 1)}
                          disabled={index === draftFacts.length - 1}
                          aria-label="Di chuyển xuống"
                          className="rounded border border-slate-700 p-1 text-slate-300 hover:border-slate-500 disabled:opacity-35"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveFact(fact.key)}
                          aria-label="Xóa mục"
                          className="rounded border border-rose-400/40 bg-rose-500/10 p-1 text-rose-200 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Mã (<code>id</code>) *
                        </span>
                        <input
                          type="text"
                          value={fact.id}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, { id: event.target.value })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block sm:col-span-2">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Giai đoạn (<code>stage</code>) *
                        </span>
                        <input
                          type="text"
                          value={fact.stage}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              stage: event.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Thứ tự (<code>order</code>) *
                        </span>
                        <input
                          type="number"
                          value={fact.order}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              order: Number(event.target.value),
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-4">
                      <label className="flex items-center gap-2 self-end rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-2 text-xs">
                        <input
                          type="checkbox"
                          checked={fact.required}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              required: event.target.checked,
                            })
                          }
                          className="h-4 w-4 accent-[#7DD1FF]"
                        />
                        <span>Bắt buộc</span>
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Điểm (<code>points</code>)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={fact.points}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              points: event.target.value,
                            })
                          }
                          placeholder="Mặc định 1/0"
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Trừ muộn (<code>latePenalty</code>)
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={fact.latePenalty}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              latePenalty: event.target.value,
                            })
                          }
                          placeholder="Theo tỉ lệ chung"
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          <code>dependsOn</code> (phân cách dấu phẩy)
                        </span>
                        <input
                          type="text"
                          value={fact.dependsOnText}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              dependsOnText: event.target.value,
                            })
                          }
                          placeholder="id_1, id_2"
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                    </div>

                    {fact.direction === 'patient_asks' ? (
                      <div className="mt-2 space-y-2 rounded-lg border border-violet-400/35 bg-violet-500/10 p-2.5">
                        <label className="block">
                          <span className="mb-0.5 block text-[11px] font-medium text-violet-200">
                            Câu Bệnh nhân chủ động hỏi lại Bác sĩ (<code>patientPrompt</code>) *
                          </span>
                          <textarea
                            rows={2}
                            value={fact.patientPrompt}
                            onChange={(event) =>
                              handleUpdateFact(fact.key, {
                                patientPrompt: event.target.value,
                              })
                            }
                            placeholder="Nhập nguyên văn câu hỏi bệnh nhân sẽ hỏi lại bác sĩ theo kịch bản..."
                            className="w-full resize-y rounded-lg border border-violet-400/40 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-violet-300 focus:outline-none"
                          />
                        </label>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <label className="block sm:col-span-2">
                            <span className="mb-0.5 block text-[11px] text-violet-200/80">
                              Kích hoạt sau các <code>factId</code> (phân cách dấu phẩy)
                            </span>
                            <input
                              type="text"
                              value={fact.triggerAfterText}
                              onChange={(event) =>
                                handleUpdateFact(fact.key, {
                                  triggerAfterText: event.target.value,
                                })
                              }
                              placeholder="Để trống = sau khi xong các bước trước đó"
                              className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-violet-300 focus:outline-none"
                            />
                          </label>
                          <label className="block">
                            <span className="mb-0.5 block text-[11px] text-violet-200/80">
                              Hoặc khi đạt bước <code>triggerAtOrder</code>
                            </span>
                            <input
                              type="number"
                              min={0}
                              value={fact.triggerAtOrder}
                              onChange={(event) =>
                                handleUpdateFact(fact.key, {
                                  triggerAtOrder: event.target.value,
                                })
                              }
                              placeholder="VD: 2"
                              className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-violet-300 focus:outline-none"
                            />
                          </label>
                        </div>
                        <label className="block">
                          <span className="mb-0.5 block text-[11px] text-violet-200/80">
                            Phản hồi BN nếu BS trả lời chưa đúng ý (<code>patientReplyOnMiss</code>)
                          </span>
                          <input
                            type="text"
                            value={fact.patientReplyOnMiss}
                            onChange={(event) =>
                              handleUpdateFact(fact.key, {
                                patientReplyOnMiss: event.target.value,
                              })
                            }
                            placeholder="Để trống sẽ dùng câu nhắc trung lập mặc định"
                            className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-violet-300 focus:outline-none"
                          />
                        </label>
                      </div>
                    ) : null}

                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          {fact.direction === 'patient_asks'
                            ? 'Tiêu chí ý chấm câu trả lời BS'
                            : 'questionPatterns'}{' '}
                          (1 mẫu / dòng) *
                        </span>
                        <textarea
                          rows={2}
                          value={fact.patternsText}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              patternsText: event.target.value,
                            })
                          }
                          className="w-full resize-y rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          <code>intentGroups</code> (mỗi dòng AND; <code>|</code>{' '}
                          OR)
                        </span>
                        <textarea
                          rows={2}
                          value={fact.intentGroupsText}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              intentGroupsText: event.target.value,
                            })
                          }
                          className="w-full resize-y rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                    </div>

                    <label className="mt-2 block">
                      <span className="mb-0.5 block text-[11px] text-slate-400">
                        Lời đáp nguyên văn Bệnh nhân (<code>patientReply</code>) *
                      </span>
                      <textarea
                        rows={2}
                        value={fact.patientReply}
                        onChange={(event) =>
                          handleUpdateFact(fact.key, {
                            patientReply: event.target.value,
                          })
                        }
                        className="w-full resize-y rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                      />
                    </label>

                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Gợi ý (<code>promptHint</code>, ẩn khi tắt gợi ý)
                        </span>
                        <input
                          type="text"
                          value={fact.promptHint}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              promptHint: event.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Nguồn (<code>sourceRef</code>)
                        </span>
                        <input
                          type="text"
                          value={fact.sourceRef}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              sourceRef: event.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block text-[11px] text-slate-400">
                          Ghi chú (<code>note</code>)
                        </span>
                        <input
                          type="text"
                          value={fact.note}
                          onChange={(event) =>
                            handleUpdateFact(fact.key, {
                              note: event.target.value,
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#0f1623] px-2.5 py-1.5 text-[16px] text-slate-100 focus:border-[#7DD1FF] focus:outline-none"
                        />
                      </label>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0f1623] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Tải JSON
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="min-h-[40px] rounded-xl bg-[#7DD1FF] px-4 py-2 text-xs font-semibold text-[#0b0f17] transition hover:bg-[#99dcff]"
            >
              Lưu ca bệnh
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

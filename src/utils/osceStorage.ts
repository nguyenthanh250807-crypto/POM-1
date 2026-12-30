import {
  DEFAULT_RUBRIC_CONFIG,
  type LateOrderPolicy,
  type OsceCase,
  type OsceSessionRecord,
  type RubricConfig,
  type StationNumber,
} from '../types/osce';

export const OSCE_STORAGE_KEY = 'pom1_osce_store_v1';
const MAX_SESSIONS = 40;

export interface OsceStore {
  version: 1;
  updatedAt: string;
  rubricConfig: RubricConfig;
  customCases: OsceCase[];
  sessions: OsceSessionRecord[];
}

export function createEmptyOsceStore(): OsceStore {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    rubricConfig: { ...DEFAULT_RUBRIC_CONFIG },
    customCases: [],
    sessions: [],
  };
}

function isValidStation(v: unknown): v is StationNumber {
  return v === 1 || v === 2 || v === 3;
}

function isValidLatePolicy(v: unknown): v is LateOrderPolicy {
  return v === 'deduct' || v === 'ignore' || v === 'full';
}

export function isValidOsceCase(raw: unknown): raw is OsceCase {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.caseId !== 'string' || !obj.caseId.trim()) return false;
  if (!isValidStation(obj.station)) return false;
  if (typeof obj.title !== 'string' || !obj.title.trim()) return false;
  if (typeof obj.durationSec !== 'number' || !Number.isFinite(obj.durationSec) || obj.durationSec <= 0) {
    return false;
  }
  if (!obj.patientProfile || typeof obj.patientProfile !== 'object') return false;
  const profile = obj.patientProfile as Record<string, unknown>;
  if (typeof profile.displayName !== 'string' || typeof profile.openingLine !== 'string') {
    return false;
  }
  if (!Array.isArray(obj.facts)) return false;
  for (const fact of obj.facts) {
    if (!fact || typeof fact !== 'object' || Array.isArray(fact)) return false;
    const f = fact as Record<string, unknown>;
    if (typeof f.id !== 'string' || !f.id.trim()) return false;
    if (typeof f.stage !== 'string') return false;
    if (typeof f.order !== 'number' || !Number.isFinite(f.order)) return false;
    if (typeof f.required !== 'boolean') return false;
    if (!Array.isArray(f.questionPatterns)) return false;
    if (typeof f.patientReply !== 'string') return false;
  }
  return true;
}

export function sanitizeRubricConfig(raw: unknown): RubricConfig {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_RUBRIC_CONFIG };
  const obj = raw as Partial<RubricConfig>;
  return {
    latePolicy: isValidLatePolicy(obj.latePolicy) ? obj.latePolicy : DEFAULT_RUBRIC_CONFIG.latePolicy,
    defaultLatePenaltyRatio:
      typeof obj.defaultLatePenaltyRatio === 'number' &&
      Number.isFinite(obj.defaultLatePenaltyRatio) &&
      obj.defaultLatePenaltyRatio >= 0 &&
      obj.defaultLatePenaltyRatio <= 1
        ? obj.defaultLatePenaltyRatio
        : DEFAULT_RUBRIC_CONFIG.defaultLatePenaltyRatio,
    allowMultiIntentPerMessage:
      typeof obj.allowMultiIntentPerMessage === 'boolean'
        ? obj.allowMultiIntentPerMessage
        : DEFAULT_RUBRIC_CONFIG.allowMultiIntentPerMessage,
    matchThreshold:
      typeof obj.matchThreshold === 'number' &&
      Number.isFinite(obj.matchThreshold) &&
      obj.matchThreshold > 0 &&
      obj.matchThreshold <= 1
        ? obj.matchThreshold
        : DEFAULT_RUBRIC_CONFIG.matchThreshold,
    hintsEnabled:
      typeof obj.hintsEnabled === 'boolean' ? obj.hintsEnabled : DEFAULT_RUBRIC_CONFIG.hintsEnabled,
    showTimer:
      typeof obj.showTimer === 'boolean' ? obj.showTimer : DEFAULT_RUBRIC_CONFIG.showTimer,
    deductTimeOnPatientReply:
      typeof obj.deductTimeOnPatientReply === 'boolean'
        ? obj.deductTimeOnPatientReply
        : DEFAULT_RUBRIC_CONFIG.deductTimeOnPatientReply,
  };
}

export function loadOsceStore(): OsceStore {
  const fallback = createEmptyOsceStore();
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(OSCE_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<OsceStore>;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) return fallback;
    return {
      version: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : fallback.updatedAt,
      rubricConfig: sanitizeRubricConfig(parsed.rubricConfig),
      customCases: Array.isArray(parsed.customCases)
        ? parsed.customCases.filter(isValidOsceCase)
        : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions.slice(0, MAX_SESSIONS) : [],
    };
  } catch {
    return fallback;
  }
}

export function saveOsceStore(store: OsceStore): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      OSCE_STORAGE_KEY,
      JSON.stringify({ ...store, updatedAt: new Date().toISOString() }),
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function upsertCustomCase(store: OsceStore, nextCase: OsceCase): OsceStore {
  const rest = store.customCases.filter((c) => c.caseId !== nextCase.caseId);
  const updated: OsceStore = {
    ...store,
    updatedAt: new Date().toISOString(),
    customCases: [nextCase, ...rest],
  };
  saveOsceStore(updated);
  return updated;
}

export function deleteCustomCase(store: OsceStore, caseId: string): OsceStore {
  const updated: OsceStore = {
    ...store,
    updatedAt: new Date().toISOString(),
    customCases: store.customCases.filter((c) => c.caseId !== caseId),
  };
  saveOsceStore(updated);
  return updated;
}

export function saveSessionRecord(store: OsceStore, session: OsceSessionRecord): OsceStore {
  const updated: OsceStore = {
    ...store,
    updatedAt: new Date().toISOString(),
    sessions: [session, ...store.sessions].slice(0, MAX_SESSIONS),
  };
  saveOsceStore(updated);
  return updated;
}

export function deleteSessionRecord(store: OsceStore, sessionId: string): OsceStore {
  const updated: OsceStore = {
    ...store,
    updatedAt: new Date().toISOString(),
    sessions: store.sessions.filter((s) => s.sessionId !== sessionId),
  };
  saveOsceStore(updated);
  return updated;
}

export function clearSessionRecords(store: OsceStore): OsceStore {
  const updated: OsceStore = {
    ...store,
    updatedAt: new Date().toISOString(),
    sessions: [],
  };
  saveOsceStore(updated);
  return updated;
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

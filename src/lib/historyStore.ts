import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  deriveRecordTitle,
  extractIssuesSummary,
  formatBrief,
  formatChecklist,
  formatQuestions,
} from '../../shared/engine';
import type { AnalysisResult, OverrideItem, SavedAnalysisRecord } from '../../shared/types';
import { db, handleFirestoreError, OperationType } from './firebase';

const LOCAL_STORAGE_KEY = 'briefready_history_v1';
const MAX_LOCAL_RECORDS = 100;

export function generateRecordId(): string {
  const ts = Date.now().toString(36);
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `br_${ts}_${rand}`;
}

export function buildRecordDraft(params: {
  id?: string;
  ownerId: string;
  originalInput: string;
  analysis: AnalysisResult;
  generatedBrief?: string;
  checklistText?: string;
  questionsText?: string;
  overrides: OverrideItem[];
  changeHistory: string[];
  createdAtIso?: string;
  storage: 'cloud' | 'local';
}): SavedAnalysisRecord {
  const nowIso = new Date().toISOString();
  const safeInput = params.originalInput.slice(0, 6000);
  const brief = (params.generatedBrief ?? formatBrief(safeInput, params.analysis)).slice(0, 20000);
  const checklistText = (params.checklistText ?? formatChecklist(params.analysis)).slice(0, 10000);
  const questionsText = (params.questionsText ?? formatQuestions(params.analysis)).slice(0, 10000);

  const confirmedCount = params.analysis.findings.filter((f) => f.label === 'confirmed').length;
  const unclearCount = params.analysis.findings.filter((f) => f.label === 'unclear').length;
  const missingCount = params.analysis.missing.length;

  return {
    id: params.id || generateRecordId(),
    ownerId: params.ownerId,
    title: deriveRecordTitle(safeInput).slice(0, 160),
    originalInput: safeInput,
    projectType: params.analysis.project_type,
    gateState: params.analysis.gate.state,
    openBlocking: params.analysis.gate.open_blocking.slice(0, 10),
    generatedBrief: brief,
    checklistText,
    questionsText,
    aiUsed: Boolean(params.analysis.ai_used),
    analysisMode: params.analysis.analysis_mode || (params.analysis.ai_used ? 'ai_verified' : 'rule_engine'),
    findingsCount: params.analysis.findings.length,
    confirmedCount,
    unclearCount,
    missingCount,
    issuesSummary: extractIssuesSummary(params.analysis),
    resultSnapshot: params.analysis,
    overrides: params.overrides.slice(0, 40),
    changeHistory: params.changeHistory.slice(0, 100),
    createdAtIso: params.createdAtIso || nowIso,
    updatedAtIso: nowIso,
    storage: params.storage,
  };
}

function sanitizeSnapshotForFirestore(result: AnalysisResult): Record<string, unknown> {
  const snap: Record<string, unknown> = {
    project_type: result.project_type,
    gate: {
      state: result.gate.state,
      open_blocking: result.gate.open_blocking.slice(0, 10),
    },
    keys: result.keys.slice(0, 20),
    findings: result.findings.slice(0, 120),
    missing: result.missing.slice(0, 25),
    checklist: result.checklist.slice(0, 40),
    questions: result.questions.slice(0, 20),
    vague_terms: result.vague_terms.slice(0, 60),
    ai_used: Boolean(result.ai_used),
    analysis_mode: result.analysis_mode || (result.ai_used ? 'ai_verified' : 'rule_engine'),
  };
  if (result.ai_warning) {
    snap.ai_warning = result.ai_warning.slice(0, 500);
  }
  return snap;
}

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function loadLocalHistory(): SavedAnalysisRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r) => r && typeof r.id === 'string' && typeof r.originalInput === 'string' && r.resultSnapshot)
      .map((r) => ({ ...r, storage: 'local' as const }))
      .sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
  } catch {
    return [];
  }
}

export function saveLocalHistory(records: SavedAnalysisRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const bounded = records.slice(0, MAX_LOCAL_RECORDS);
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(bounded));
  } catch (error) {
    throw new Error(
      `Could not save analysis history in browser storage: ${error instanceof Error ? error.message : 'Storage quota exceeded.'}`,
    );
  }
}

export function upsertLocalRecord(record: SavedAnalysisRecord): SavedAnalysisRecord[] {
  const existing = loadLocalHistory().filter((r) => r.id !== record.id);
  const next = [{ ...record, storage: 'local' as const }, ...existing].sort((a, b) =>
    b.updatedAtIso.localeCompare(a.updatedAtIso),
  );
  saveLocalHistory(next);
  return next;
}

export function deleteLocalRecord(id: string): SavedAnalysisRecord[] {
  const next = loadLocalHistory().filter((r) => r.id !== id);
  saveLocalHistory(next);
  return next;
}

export function clearLocalHistory(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(LOCAL_STORAGE_KEY);
}

export async function listCloudHistory(uid: string): Promise<SavedAnalysisRecord[]> {
  const path = `users/${uid}/analyses`;
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(100),
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: String(d.id || docSnap.id),
        ownerId: String(d.ownerId || uid),
        title: String(d.title || 'Untitled request'),
        originalInput: String(d.originalInput || ''),
        projectType: d.projectType,
        gateState: d.gateState,
        openBlocking: Array.isArray(d.openBlocking) ? d.openBlocking : [],
        generatedBrief: String(d.generatedBrief || ''),
        checklistText: String(d.checklistText || ''),
        questionsText: String(d.questionsText || ''),
        aiUsed: Boolean(d.aiUsed),
        analysisMode: d.analysisMode === 'ai_verified' ? 'ai_verified' : 'rule_engine',
        findingsCount: Number(d.findingsCount || 0),
        confirmedCount: Number(d.confirmedCount || 0),
        unclearCount: Number(d.unclearCount || 0),
        missingCount: Number(d.missingCount || 0),
        issuesSummary: Array.isArray(d.issuesSummary) ? d.issuesSummary : [],
        resultSnapshot: d.resultSnapshot as AnalysisResult,
        overrides: Array.isArray(d.overrides) ? d.overrides : [],
        changeHistory: Array.isArray(d.changeHistory) ? d.changeHistory : [],
        createdAtIso: timestampToIso(d.createdAt),
        updatedAtIso: timestampToIso(d.updatedAt),
        storage: 'cloud' as const,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudRecord(uid: string, record: SavedAnalysisRecord): Promise<void> {
  const path = `users/${uid}/analyses/${record.id}`;
  try {
    await setDoc(doc(db, `users/${uid}/analyses`, record.id), {
      id: record.id,
      ownerId: uid,
      title: record.title,
      originalInput: record.originalInput,
      projectType: record.projectType,
      gateState: record.gateState,
      openBlocking: record.openBlocking.slice(0, 10),
      generatedBrief: record.generatedBrief.slice(0, 20000),
      checklistText: record.checklistText.slice(0, 10000),
      questionsText: record.questionsText.slice(0, 10000),
      aiUsed: Boolean(record.aiUsed),
      analysisMode: record.analysisMode,
      findingsCount: Math.max(0, Math.min(200, Math.round(record.findingsCount))),
      confirmedCount: Math.max(0, Math.min(200, Math.round(record.confirmedCount))),
      unclearCount: Math.max(0, Math.min(200, Math.round(record.unclearCount))),
      missingCount: Math.max(0, Math.min(200, Math.round(record.missingCount))),
      issuesSummary: record.issuesSummary.slice(0, 40),
      resultSnapshot: sanitizeSnapshotForFirestore(record.resultSnapshot),
      overrides: record.overrides.slice(0, 40),
      changeHistory: record.changeHistory.slice(0, 100),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCloudRecord(uid: string, record: SavedAnalysisRecord): Promise<void> {
  const path = `users/${uid}/analyses/${record.id}`;
  try {
    await updateDoc(doc(db, `users/${uid}/analyses`, record.id), {
      title: record.title,
      projectType: record.projectType,
      gateState: record.gateState,
      openBlocking: record.openBlocking.slice(0, 10),
      generatedBrief: record.generatedBrief.slice(0, 20000),
      checklistText: record.checklistText.slice(0, 10000),
      questionsText: record.questionsText.slice(0, 10000),
      aiUsed: Boolean(record.aiUsed),
      analysisMode: record.analysisMode,
      findingsCount: Math.max(0, Math.min(200, Math.round(record.findingsCount))),
      confirmedCount: Math.max(0, Math.min(200, Math.round(record.confirmedCount))),
      unclearCount: Math.max(0, Math.min(200, Math.round(record.unclearCount))),
      missingCount: Math.max(0, Math.min(200, Math.round(record.missingCount))),
      issuesSummary: record.issuesSummary.slice(0, 40),
      resultSnapshot: sanitizeSnapshotForFirestore(record.resultSnapshot),
      overrides: record.overrides.slice(0, 40),
      changeHistory: record.changeHistory.slice(0, 100),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudRecord(uid: string, recordId: string): Promise<void> {
  const path = `users/${uid}/analyses/${recordId}`;
  try {
    await deleteDoc(doc(db, `users/${uid}/analyses`, recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function filterHistoryRecords(records: SavedAnalysisRecord[], searchTerm: string): SavedAnalysisRecord[] {
  const q = searchTerm.trim().toLowerCase();
  if (!q) return records;
  return records.filter((rec) => {
    const haystack = [
      rec.title,
      rec.originalInput,
      rec.projectType,
      rec.gateState.replace('_', ' '),
      rec.generatedBrief,
      rec.checklistText,
      rec.questionsText,
      ...rec.openBlocking,
      ...rec.issuesSummary,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

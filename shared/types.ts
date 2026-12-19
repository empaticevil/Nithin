export type FindingLabel = 'confirmed' | 'unclear';
export type GateState = 'not_ready' | 'partly_ready' | 'ready';
export type KeyStatus = 'confirmed' | 'unclear' | 'missing';
export type ProjectType = 'website' | 'app' | 'branding' | 'content' | 'other' | 'unknown';
export type QuestionPriority = 'blocking' | 'important' | 'nice';
export type AnalysisMode = 'ai_verified' | 'rule_engine';

export type DecisionKey =
  | 'deliverable'
  | 'size'
  | 'deadline'
  | 'content'
  | 'done'
  | 'features'
  | 'hosting'
  | 'design'
  | 'revisions'
  | 'platform'
  | 'formats'
  | 'topic';

export interface OverrideItem {
  key: DecisionKey | string;
  quote: string;
  item?: string;
  source?: string;
}

export interface Finding {
  id: string;
  label: FindingLabel;
  key: DecisionKey;
  quote: string;
  start: number | null;
  end: number | null;
  locked: boolean;
  source: string;
  hides: string;
  item: string;
  long?: boolean;
}

export interface MissingItem {
  key: DecisionKey;
  topic: string;
  blocking: boolean;
  why: string;
}

export interface DecisionKeyInfo {
  key: DecisionKey;
  label: string;
  status: KeyStatus;
  blocking: boolean;
  gate: boolean;
  quote: string;
  source: string;
}

export interface GateInfo {
  state: GateState;
  open_blocking: string[];
}

export interface ChecklistItem {
  text: string;
  source: string;
  tbc: boolean;
}

export interface ClientQuestion {
  priority: QuestionPriority;
  key: DecisionKey;
  text: string;
}

export interface VagueTerm {
  term: string;
  hides: string;
  start: number | null;
  end: number | null;
}

export interface AnalysisResult {
  project_type: ProjectType;
  findings: Finding[];
  missing: MissingItem[];
  keys: DecisionKeyInfo[];
  gate: GateInfo;
  checklist: ChecklistItem[];
  questions: ClientQuestion[];
  vague_terms: VagueTerm[];
  ai_used: boolean;
  analysis_mode: AnalysisMode;
  ai_warning?: string;
}

export interface MergeProposal {
  key: DecisionKey;
  label: string;
  quote: string;
  type: 'confirm' | 'still_vague';
  item: string;
}

export interface MergeConflict {
  key: DecisionKey;
  label: string;
  original: string;
  original_source: string;
  reply: string;
  vague: boolean;
}

export interface MergeResult {
  proposals: MergeProposal[];
  conflicts: MergeConflict[];
  unassigned: string[];
}

export interface CandidateTuple {
  label: FindingLabel;
  key: DecisionKey;
  quote: string;
  hides: string;
}

export interface SavedAnalysisRecord {
  id: string;
  ownerId: string;
  title: string;
  originalInput: string;
  projectType: ProjectType;
  gateState: GateState;
  openBlocking: string[];
  generatedBrief: string;
  checklistText: string;
  questionsText: string;
  aiUsed: boolean;
  analysisMode: AnalysisMode;
  findingsCount: number;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  issuesSummary: string[];
  resultSnapshot: AnalysisResult;
  overrides: OverrideItem[];
  changeHistory: string[];
  createdAtIso: string;
  updatedAtIso: string;
  storage: 'cloud' | 'local';
}

import type {
  AnalysisMode,
  AnalysisResult,
  CandidateTuple,
  ChecklistItem,
  ClientQuestion,
  DecisionKey,
  DecisionKeyInfo,
  Finding,
  GateInfo,
  GateState,
  KeyStatus,
  MergeConflict,
  MergeProposal,
  MergeResult,
  MissingItem,
  OverrideItem,
  ProjectType,
  VagueTerm,
} from './types.ts';

export const MAX_CHARS = 6000;
export const MAX_OVERRIDES = 40;

const M = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const N = '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten)';
const DAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day';

export const GATE: DecisionKey[] = ['deliverable', 'size', 'deadline', 'content', 'done'];

export const LABEL: Record<DecisionKey, string> = {
  deliverable: 'Deliverable',
  size: 'Size / scope',
  deadline: 'Deadline',
  content: 'Content & materials',
  done: 'Definition of done',
  features: 'Main features',
  hosting: 'Hosting & domain',
  design: 'Design direction',
  revisions: 'Revisions',
  platform: 'Platform',
  formats: 'File formats',
  topic: 'Topic',
};

export const VALID_KEYS = new Set<DecisionKey>(Object.keys(LABEL) as DecisionKey[]);

export const GATE_LABEL: Record<GateState, string> = {
  not_ready: 'Not ready',
  partly_ready: 'Partly ready',
  ready: 'Ready to start',
};

const EXTRA: Record<ProjectType, Array<[DecisionKey, number]>> = {
  website: [
    ['features', 1],
    ['hosting', 0],
    ['design', 0],
    ['revisions', 0],
  ],
  app: [
    ['platform', 1],
    ['features', 1],
    ['design', 0],
    ['revisions', 0],
  ],
  branding: [
    ['formats', 1],
    ['design', 0],
    ['revisions', 0],
  ],
  content: [
    ['topic', 1],
    ['design', 0],
    ['revisions', 0],
  ],
  other: [],
  unknown: [],
};

const Q: Record<DecisionKey, string> = {
  deliverable: 'What exactly would you like me to build?',
  size: 'How many pages, screens or items do you need?',
  deadline: 'What is the date you need it by?',
  content: 'Who will supply the text, images, logos and accounts?',
  done: 'How will we both know the work is finished?',
  features: 'Which three things must a visitor or user be able to do?',
  hosting: 'Do you already have hosting and a domain?',
  design: 'Could you share two examples of designs you like?',
  revisions: 'How many rounds of changes should be included?',
  platform: 'Which platforms should it run on: Android, iOS or both?',
  formats: 'Which file formats do you need?',
  topic: 'What topic and audience should it cover?',
};

const DET: Record<Exclude<DecisionKey, 'deliverable'>, RegExp> = {
  size: new RegExp(
    `\\b(?:${N})[- ]?(?:(?:blog|landing|web|product|home|main|core)\\s+)?(?:pages?|screens?|posts?|articles?|options?|concepts?|sections?|slides?)\\b`,
    'gi',
  ),
  deadline: new RegExp(
    `\\b(?:by|before|due(?:\\s+on)?|until)\\s+(?:the\\s+)?(?:\\d{1,2}(?:st|nd|rd|th)?(?:\\s+(?:of\\s+)?(?:${M})\\w*)?(?:\\s+\\d{4})?|(?:${M})\\w*\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{4}-\\d{2}-\\d{2}|${DAY}|tomorrow|tonight)\\b`,
    'gi',
  ),
  content:
    /\b(?:I|we)(?:'ll|\s+will|\s+can)?\s+(?:send|provide|write|supply|give|pick|share|prepare|upload|deliver)\b[^.,;]*|\b[A-Za-z]+\s+from me\b|\byou\s+(?:design|write|create the copy|handle the copy)\b/gi,
  done: /\b(?:done|finished|complete|completed)\s+(?:when|once|after)\b[^.]*|\bwhen\s+(?:I|we)\s+approve\b[^.]*|\bapproval\b[^.]*/gi,
  features:
    /\b(?:login|log in|sign-?up|auth(?:entication)?|cart|checkout|payments?|search|dashboard|notes list|add note|admin|contact form|booking|chat|gallery|blog|notifications?|filters?)\b/gi,
  hosting: /\b(?:hosting|domain|vercel|netlify|aws)\b/gi,
  revisions: /\b(?:revisions?|rounds? of changes)\b/gi,
  platform: /\b(?:android|ios|iphone|ipad|cross-platform|web\s+and\s+mobile)\b/gi,
  formats: /\b(?:png|svg|jpe?g|pdf|eps|webp|figma)\b/gi,
  design:
    /\bmeans\b[^.]*|\b(?:white|dark|black|light|warm|neutral)\s+background\b|\b(?:one|two|\d+)\s+fonts?\b|\bfont\b|\bpalette\b/gi,
  topic: /\b(?:on|about)\s+[a-z][a-z-]*(?:\s+[a-z][a-z-]*)?/gi,
};

const REL = new RegExp(`\\b(?:(?:in|within)\\s+)?(?:${N}|a few|several)\\s+(?:days?|weeks?|months?)\\b`, 'gi');

const DELIV =
  /\b(?:portfolio\s+(?:web ?)?site|web ?site|web ?app|mobile app|landing page|online store|e-?commerce store|blog posts?|articles?|brochure|poster|video|newsletter|flyer|presentation|deck|site|app|logo|store|shop|portfolio)\b/i;

const VAGUE_RULES: Array<[RegExp, DecisionKey, string]> = [
  [/\b(?:modern|clean|sleek|minimal|minimalist|professional|trendy|fresh)\b/gi, 'design', 'visual style'],
  [/\b(?:simple|easy|user-friendly|basic|intuitive)\b/gi, 'features', 'level of features and effort'],
  [/\b(?:quickly|quick|soon|asap|urgent(?:ly)?|fast turnaround)\b/gi, 'deadline', 'deadline'],
  [/\b(?:some|a few|several|many|multiple)\b/gi, 'size', 'quantity'],
  [/\betc\.?|\band so on\b|\bthings like\b/gi, 'features', 'open-ended scope'],
  [/\b(?:look(?:s)? better|good|nice|attractive|great|awesome|cool)\b/gi, 'done', 'quality standard'],
  [
    /\blike\s+(?:amazon|instagram|facebook|uber|airbnb|netflix|whatsapp|youtube|tiktok|shopify|apple|stripe)\b/gi,
    'features',
    'which features of the example',
  ],
  [/\b(?:integrate|connect|sync)\b/gi, 'features', 'which service or system'],
  [/\b(?:secure|fast loading|scalable|high[- ]converting)\b/gi, 'features', 'measurable requirement'],
  [/\bpayment option\b/gi, 'features', 'payment method, provider, currency'],
  [/\b(?:maintenance|support)\b/gi, 'revisions', 'duration and scope'],
];

const SKIP_PREFIX = new Set([
  'a',
  'an',
  'the',
  'our',
  'my',
  'your',
  'their',
  'this',
  'that',
  'build',
  'make',
  'need',
  'want',
  'create',
  'design',
  'fix',
  'write',
  'for',
  'of',
  'to',
  'with',
  'and',
  'or',
  'i',
  'we',
  'you',
  'please',
  'can',
  'me',
  'new',
  'simple',
  'page',
  'pages',
  'screen',
  'screens',
  'post',
  'posts',
  'article',
  'articles',
  'option',
  'options',
  'concept',
  'concepts',
  'section',
  'sections',
  'slide',
  'slides',
]);

// Words that indicate a regex match for `on/about ...` is NOT a content topic
const NON_TOPIC_WORDS = new Set([
  'my',
  'our',
  'your',
  'their',
  'his',
  'her',
  'its',
  'the',
  'this',
  'that',
  'a',
  'an',
  'site',
  'website',
  'app',
  'phone',
  'mobile',
  'android',
  'ios',
  'page',
  'pages',
  'screen',
  'screens',
  'friday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'saturday',
  'sunday',
  'time',
  'board',
  'track',
  'top',
  'demand',
  'budget',
  'schedule',
  'desktop',
]);

const HEDGE_PREFIX_RE = /\b(about|around|roughly|approx(?:imately)?|maybe|at\s+least|up\s+to)\s+$/i;

/** Length-preserving normalization so character indices stay exact in original text. */
export function norm(t: string): string {
  return t
    .replace(/\u2019/g, "'")
    .replace(/\u2018/g, "'")
    .replace(/\u201c/g, '"')
    .replace(/\u201d/g, '"');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Evidence Lock: locate exact quote in src (case/whitespace/smart-quote insensitive). */
export function lock(src: string, quote: string): [number, number] | null {
  const words = norm(quote || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const pattern = words.map(escapeRegExp).join('\\s+');
  const rx = new RegExp(pattern, 'i');
  const match = rx.exec(norm(src));
  if (!match || match.index === undefined) return null;
  return [match.index, match.index + match[0].length];
}

function getHedgePrefix(s: string, matchStart: number): string | null {
  const before = s.slice(0, matchStart);
  const hm = HEDGE_PREFIX_RE.exec(before);
  return hm ? hm[1] : null;
}

function isHedged(s: string, matchStart: number): boolean {
  return Boolean(getHedgePrefix(s, matchStart));
}

function isValidTopicMatch(rawMatch: string, ptype: ProjectType): boolean {
  if (ptype !== 'content') return false;
  const cleaned = rawMatch.trim().toLowerCase();
  const parts = cleaned.split(/\s+/).slice(1); // drop leading on/about
  if (parts.length === 0) return false;
  if (NON_TOPIC_WORDS.has(parts[0])) return false;
  if (/^\d/.test(parts[0])) return false;
  return true;
}

function isWordVague(word: string): boolean {
  return VAGUE_RULES.some(([rx]) => {
    rx.lastIndex = 0;
    return rx.test(word);
  });
}

export function classifyProjectType(text: string): ProjectType {
  const rules: Array<[ProjectType, RegExp]> = [
    ['branding', /\b(?:logo|brand(?:ing| identity)?|wordmark|icon set)\b/i],
    ['content', /\b(?:blog(?:\s+posts?)?|articles?|copywrit\w*|newsletter)\b/i],
    ['app', /\b(?:mobile\s+app|web\s+app|app|android|ios)\b/i],
    ['website', /\b(?:site|web ?site|web ?page|landing page|online store|e-?commerce|portfolio|shop)\b/i],
  ];
  for (const [typ, rx] of rules) {
    if (rx.test(text)) return typ;
  }
  return text.trim() ? 'other' : 'unknown';
}

export function ruleCandidates(text: string): CandidateTuple[] {
  const t = norm(text);
  const ptype = classifyProjectType(t);
  const out: CandidateTuple[] = [];

  const dm = DELIV.exec(t);
  if (dm && dm.index !== undefined) {
    let start = dm.index;
    const before = t.slice(0, dm.index);
    const prefixMatch = /([A-Za-z]+)\s+$/.exec(before);
    if (prefixMatch && prefixMatch[1]) {
      const prefixStart = dm.index - prefixMatch[0].length;
      const precededByHyphen = prefixStart > 0 && t[prefixStart - 1] === '-';
      const candidateWord = prefixMatch[1];
      if (
        !precededByHyphen &&
        !SKIP_PREFIX.has(candidateWord.toLowerCase()) &&
        !isWordVague(candidateWord)
      ) {
        start = prefixStart;
      }
    }
    out.push({
      label: 'confirmed',
      key: 'deliverable',
      quote: t.slice(start, dm.index + dm[0].length),
      hides: '',
    });
  }

  (Object.entries(DET) as Array<[Exclude<DecisionKey, 'deliverable'>, RegExp]>).forEach(([key, rx]) => {
    const matcher = new RegExp(rx.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = matcher.exec(t)) !== null) {
      const matchText = m[0].trim();
      if (!matchText) continue;

      if (key === 'topic' && !isValidTopicMatch(matchText, ptype)) {
        continue;
      }

      if (key === 'size') {
        const hedge = getHedgePrefix(t, m.index);
        if (hedge) {
          const hedgeStart = m.index - (t.slice(0, m.index).length - t.slice(0, m.index).search(HEDGE_PREFIX_RE));
          const quote = t.slice(Math.max(0, hedgeStart), m.index + m[0].length).trim();
          out.push({
            label: 'unclear',
            key,
            quote: quote || matchText,
            hides: 'approximate',
          });
          continue;
        }
      }

      out.push({
        label: 'confirmed',
        key,
        quote: matchText,
        hides: '',
      });
    }
  });

  const hasExactDeadline = new RegExp(DET.deadline.source, 'i').test(t);
  if (!hasExactDeadline) {
    const relMatcher = new RegExp(REL.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = relMatcher.exec(t)) !== null) {
      out.push({
        label: 'unclear',
        key: 'deadline',
        quote: m[0].trim(),
        hides: 'no start or end date',
      });
    }
  }

  for (const [rx, key, hides] of VAGUE_RULES) {
    const vMatcher = new RegExp(rx.source, 'gi');
    let m: RegExpExecArray | null;
    while ((m = vMatcher.exec(t)) !== null) {
      out.push({
        label: 'unclear',
        key,
        quote: m[0].trim(),
        hides,
      });
    }
  }

  return out;
}

export function sanitizeOverrides(overrides?: OverrideItem[]): OverrideItem[] {
  if (!Array.isArray(overrides)) return [];
  const valid: OverrideItem[] = [];
  for (const raw of overrides.slice(0, MAX_OVERRIDES)) {
    if (!raw || typeof raw !== 'object') continue;
    const key = String(raw.key || '').trim() as DecisionKey;
    const quote = String(raw.quote || '').trim();
    if (!VALID_KEYS.has(key) || !quote) continue;
    const safeSource = String(raw.source || 'Client reply').trim().slice(0, 80) || 'Client reply';
    const safeItem = String(raw.item || `${LABEL[key]}: "${quote}"`).trim().slice(0, 300);
    valid.push({
      key,
      quote: quote.slice(0, 500),
      item: safeItem,
      source: safeSource,
    });
  }
  return valid;
}

export function analyse(
  text: string,
  overrides: OverrideItem[] = [],
  aiCandidates: CandidateTuple[] = [],
  options?: { aiUsed?: boolean; aiWarning?: string },
): AnalysisResult {
  const cleanOverrides = sanitizeOverrides(overrides);
  const verifiedAiCandidates = aiCandidates.filter(
    (c) =>
      c &&
      (c.label === 'confirmed' || c.label === 'unclear') &&
      VALID_KEYS.has(c.key) &&
      typeof c.quote === 'string' &&
      c.quote.trim().length > 0 &&
      lock(text, c.quote) !== null,
  );

  // Rule candidates run first; AI candidates only add verified non-duplicate findings
  const allCandidates: Array<CandidateTuple & { origin: 'rule' | 'ai' }> = [
    ...ruleCandidates(text).map((c) => ({ ...c, origin: 'rule' as const })),
    ...verifiedAiCandidates.map((c) => ({
      ...c,
      hides: c.hides || (c.label === 'unclear' ? 'needs clarification' : ''),
      origin: 'ai' as const,
    })),
  ];

  const rawFindings: Array<Omit<Finding, 'id' | 'item'>> = [];
  const seen = new Set<string>();
  let aiAddedCount = 0;

  for (const cand of allCandidates) {
    const span = lock(text, cand.quote);
    if (!span) continue;
    const exactQuote = text.slice(span[0], span[1]);
    const normalizedQuote = exactQuote
      .toLowerCase()
      .replace(/[.,;!?]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    const dedupeKey = `${cand.key}|${cand.label}|${normalizedQuote}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    if (cand.origin === 'ai') aiAddedCount += 1;

    rawFindings.push({
      label: cand.label,
      key: cand.key,
      quote: exactQuote,
      start: span[0],
      end: span[1],
      locked: true,
      source: 'request',
      hides: cand.hides,
      long: exactQuote.split(/\s+/).length > 25,
    });
  }

  // Drop confirmed findings that overlap an unclear finding (preserve ambiguity over false confidence)
  const unclearSpans: Array<[number, number]> = rawFindings
    .filter((f) => f.label === 'unclear' && f.start !== null && f.end !== null)
    .map((f) => [f.start as number, f.end as number]);

  const noUnclearOverlap = rawFindings.filter((f) => {
    if (f.label === 'unclear' || f.start === null || f.end === null) return true;
    return !unclearSpans.some(([s, e]) => s < (f.end as number) && (f.start as number) < e);
  });

  // Deduplicate overlapping findings with the same key & label (prefer the fuller/longer quote)
  const deduped: Array<Omit<Finding, 'id' | 'item'>> = [];
  const byLengthDesc = [...noUnclearOverlap].sort((a, b) => {
    const aLen = (a.end ?? 0) - (a.start ?? 0);
    const bLen = (b.end ?? 0) - (b.start ?? 0);
    return bLen - aLen;
  });
  for (const cand of byLengthDesc) {
    if (cand.start === null || cand.end === null) {
      deduped.push(cand);
      continue;
    }
    const overlapsSame = deduped.some(
      (kept) =>
        kept.key === cand.key &&
        kept.label === cand.label &&
        kept.start !== null &&
        kept.end !== null &&
        kept.start < (cand.end as number) &&
        (cand.start as number) < kept.end,
    );
    if (!overlapsSame) {
      deduped.push(cand);
    }
  }

  // Sort deterministically by position in request
  deduped.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));

  const findings: Finding[] = deduped.map((f, idx) => ({
    ...f,
    id: `F${idx + 1}`,
    item:
      f.label === 'unclear'
        ? `${LABEL[f.key]}: unclear, ${f.hides || 'needs clarification'}`
        : `${LABEL[f.key]}: "${f.quote}"`,
  }));

  const ptype = classifyProjectType(text);
  const overrideMap = new Map<DecisionKey, OverrideItem>();
  for (const ov of cleanOverrides) {
    overrideMap.set(ov.key as DecisionKey, ov);
  }

  const keys: DecisionKeyInfo[] = [];
  const statusMap = new Map<DecisionKey, KeyStatus>();
  const extraList = EXTRA[ptype] || [];
  const extraBlocking = new Map<DecisionKey, boolean>(extraList.map(([k, b]) => [k, b === 1]));
  const orderedKeys: DecisionKey[] = [...GATE, ...extraList.map(([k]) => k)];

  for (const k of orderedKeys) {
    const confirmedForKey = findings.filter((f) => f.key === k && f.label === 'confirmed');
    const unclearForKey = findings.filter((f) => f.key === k && f.label === 'unclear');
    const ov = overrideMap.get(k);

    let status: KeyStatus;
    if (ov && ov.quote.trim()) {
      status = 'confirmed';
    } else if (confirmedForKey.length > 0 && unclearForKey.length === 0) {
      status = 'confirmed';
    } else if (unclearForKey.length > 0 || confirmedForKey.length > 0) {
      status = 'unclear';
    } else {
      status = 'missing';
    }

    const blocking = GATE.includes(k) || Boolean(extraBlocking.get(k));
    const quote = ov ? ov.quote : confirmedForKey[0]?.quote || '';
    const source = ov ? ov.source || 'Client reply' : 'request';
    statusMap.set(k, status);

    keys.push({
      key: k,
      label: LABEL[k],
      status,
      blocking,
      gate: GATE.includes(k),
      quote,
      source,
    });
  }

  const openGateKeys = GATE.filter((k) => statusMap.get(k) !== 'confirmed');
  const gateState: GateState =
    statusMap.get('deliverable') !== 'confirmed' || openGateKeys.length >= 3
      ? 'not_ready'
      : openGateKeys.length > 0
        ? 'partly_ready'
        : 'ready';

  const gate: GateInfo = {
    state: gateState,
    open_blocking: openGateKeys.map((k) => LABEL[k]),
  };

  const checklist: ChecklistItem[] = [
    ...keys
      .filter((x) => x.status === 'confirmed' && Boolean(x.quote))
      .map((x) => ({
        text: `${x.label}: "${x.quote}"`,
        source: x.source,
        tbc: false,
      })),
    ...keys
      .filter((x) => x.gate && x.status !== 'confirmed')
      .map((x) => ({
        text: `${x.label}: To be confirmed`,
        source: '',
        tbc: true,
      })),
  ];

  const openForQuestions = [...keys]
    .filter((x) => x.status !== 'confirmed')
    .sort((a, b) => {
      if (a.gate !== b.gate) return a.gate ? -1 : 1;
      if (a.blocking !== b.blocking) return a.blocking ? -1 : 1;
      return 0;
    });

  const questions: ClientQuestion[] = openForQuestions.slice(0, 7).map((x) => ({
    priority: x.blocking ? 'blocking' : x.status === 'unclear' ? 'important' : 'nice',
    key: x.key,
    text: Q[x.key],
  }));

  const missing: MissingItem[] = keys
    .filter((x) => x.status === 'missing')
    .map((x) => ({
      key: x.key,
      topic: x.label,
      blocking: x.blocking,
      why: `${x.label} is not stated.`,
    }));

  const overrideFindings: Finding[] = cleanOverrides.map((o, idx) => ({
    id: `R${idx + 1}`,
    label: 'confirmed',
    key: o.key as DecisionKey,
    quote: o.quote,
    start: null,
    end: null,
    locked: true,
    source: o.source || 'Client reply',
    item: o.item || `${LABEL[o.key as DecisionKey]}: "${o.quote}"`,
    hides: '',
  }));

  const vague_terms: VagueTerm[] = findings
    .filter((f) => f.label === 'unclear')
    .map((f) => ({
      term: f.quote,
      hides: f.hides,
      start: f.start,
      end: f.end,
    }));

  const aiUsed = Boolean(options?.aiUsed) || aiAddedCount > 0;
  const analysisMode: AnalysisMode = aiUsed ? 'ai_verified' : 'rule_engine';

  const result: AnalysisResult = {
    project_type: ptype,
    findings: [...findings, ...overrideFindings],
    missing,
    keys,
    gate,
    checklist,
    questions,
    vague_terms,
    ai_used: aiUsed,
    analysis_mode: analysisMode,
  };

  if (options?.aiWarning) {
    result.ai_warning = options.aiWarning.slice(0, 500);
  }

  return result;
}

function tokenizeCompare(x: string): string[] {
  const rx = new RegExp(`\\d+|(?:${M})[a-z]*|[a-z]+day`, 'gi');
  return (x.toLowerCase().match(rx) || []);
}

/** Propose updates from a client reply. Nothing is applied until the user accepts it. */
export function mergeReply(text: string, reply: string, overrides: OverrideItem[] = []): MergeResult {
  const analysis = analyse(text, overrides);
  const stateMap = new Map<DecisionKey, DecisionKeyInfo>(analysis.keys.map((k) => [k.key, k]));
  const proposals: MergeProposal[] = [];
  const conflicts: MergeConflict[] = [];
  const unassigned: string[] = [];
  const seenProposals = new Set<string>();
  const seenConflicts = new Set<string>();

  const normalizedReply = norm(reply);
  const sentenceRe = /[^.!?\n]+[.!?]?/g;
  let sm: RegExpExecArray | null;

  while ((sm = sentenceRe.exec(normalizedReply)) !== null) {
    const s = sm[0].trim();
    if (!s) continue;
    let hit = false;

    const hasContentMatch = new RegExp(DET.content.source, 'i').test(s);

    for (const [key, rx] of Object.entries(DET) as Array<[Exclude<DecisionKey, 'deliverable'>, RegExp]>) {
      if (key === 'topic' && analysis.project_type !== 'content') continue;
      const matcher = new RegExp(rx.source, 'i');
      const m = matcher.exec(s);
      if (!m || !stateMap.has(key)) continue;
      if (key === 'topic' && !isValidTopicMatch(m[0], analysis.project_type)) continue;
      if (key === 'deadline' && hasContentMatch) continue;

      hit = true;
      const rawQuote = s.split(/\s+/).length <= 25 ? s : m[0];
      const span = lock(reply, rawQuote);
      if (!span) continue;
      const exactQuote = reply.slice(span[0], span[1]);

      const definesDesignTerm =
        key === 'design' &&
        /\bmeans\b\s+\S+(?:\s+\S+){1,}/i.test(s);

      const vague =
        isHedged(s, m.index) ||
        (!definesDesignTerm &&
          VAGUE_RULES.some(([vRx, vKey]) => {
            if (vKey !== key) return false;
            const testRx = new RegExp(vRx.source, 'i');
            return testRx.test(s);
          }));

      const current = stateMap.get(key)!;
      if (current.status === 'confirmed') {
        if (key === 'size' || key === 'deadline') {
          const origTokens = tokenizeCompare(current.quote);
          const replyTokens = tokenizeCompare(m[0]);
          if (
            current.quote &&
            origTokens.length > 0 &&
            replyTokens.length > 0 &&
            origTokens.join('|') !== replyTokens.join('|')
          ) {
            const cKey = `${key}|${exactQuote.toLowerCase()}`;
            if (!seenConflicts.has(cKey)) {
              seenConflicts.add(cKey);
              conflicts.push({
                key,
                label: LABEL[key],
                original: current.quote,
                original_source: current.source,
                reply: exactQuote,
                vague,
              });
            }
          }
        }
        continue;
      }

      const pKey = `${key}|${exactQuote.toLowerCase()}`;
      if (!seenProposals.has(pKey)) {
        seenProposals.add(pKey);
        proposals.push({
          key,
          label: LABEL[key],
          quote: exactQuote,
          type: vague ? 'still_vague' : 'confirm',
          item: `${LABEL[key]}: "${exactQuote}"`,
        });
      }
    }

    if (!hit) {
      unassigned.push(s);
    }
  }

  return { proposals, conflicts, unassigned };
}

export function formatChecklist(analysis: AnalysisResult): string {
  return analysis.checklist
    .map((c) => `${c.tbc ? '[ ] ' : '[x] '}${c.text}${c.source && c.source !== 'request' ? ` (${c.source})` : ''}`)
    .join('\n');
}

export function formatQuestions(analysis: AnalysisResult): string {
  return analysis.questions.map((q, i) => `${i + 1}. ${q.text}`).join('\n');
}

export function formatBrief(originalText: string, analysis: AnalysisResult): string {
  const confirmed = analysis.checklist
    .filter((c) => !c.tbc)
    .map((c) => `- ${c.text}`)
    .join('\n');
  const tbc = analysis.checklist
    .filter((c) => c.tbc)
    .map((c) => `- ${c.text}`)
    .join('\n');
  const questions = formatQuestions(analysis);

  return [
    'PROJECT BRIEF (draft)',
    `Type: ${analysis.project_type}`,
    `Status: ${GATE_LABEL[analysis.gate.state]}`,
    '',
    'Original request:',
    `"${originalText}"`,
    '',
    'Confirmed:',
    confirmed || '- nothing yet',
    '',
    'To be confirmed:',
    tbc || '- nothing',
    '',
    'Questions for the client:',
    questions || 'None right now.',
  ].join('\n');
}

export function deriveRecordTitle(originalInput: string): string {
  const cleaned = originalInput.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Untitled request';
  if (cleaned.length <= 110) return cleaned;
  return `${cleaned.slice(0, 107).trimEnd()}...`;
}

export function extractIssuesSummary(analysis: AnalysisResult): string[] {
  const issues: string[] = [];
  for (const f of analysis.findings) {
    if (f.label === 'unclear') {
      issues.push(`Unclear ${LABEL[f.key]}: "${f.quote}" (${f.hides || 'needs clarification'})`);
    }
  }
  for (const m of analysis.missing) {
    issues.push(`Missing${m.blocking ? ' (blocking)' : ''}: ${m.why}`);
  }
  return issues.slice(0, 40);
}

import { analyse } from '../shared/engine.ts';
import { extractAiCandidates } from '../shared/gemini.ts';
import { validateAnalyseBody } from '../shared/validation.ts';

type ApiReq = { method?: string; body?: unknown };
type ApiRes = {
  setHeader: (name: string, value: string) => void;
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
  end: () => void;
};

export default async function handler(req: ApiReq, res: ApiRes) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ detail: 'Method not allowed.' });
    return;
  }

  const body = typeof req.body === 'string' ? safeParse(req.body) : req.body;
  const validation = validateAnalyseBody(body);
  if (!validation.ok) {
    res.status(400).json({ detail: validation.error });
    return;
  }

  try {
    const { text, overrides, useAi } = validation.data;
    const aiOutcome = useAi ? await extractAiCandidates(text) : { candidates: [], aiUsed: false };
    const result = analyse(text, overrides, aiOutcome.candidates, {
      aiUsed: aiOutcome.aiUsed,
      aiWarning: aiOutcome.aiWarning,
    });
    res.status(200).json(result);
  } catch (error) {
    console.error('Error in Vercel /api/analyse:', error);
    res.status(500).json({ detail: 'Could not complete request analysis. Please try again.' });
  }
}

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

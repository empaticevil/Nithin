import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyse, mergeReply } from './shared/engine';
import { extractAiCandidates } from './shared/gemini';
import { validateAnalyseBody, validateMergeBody } from './shared/validation';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Lightweight CORS headers for optional cross-origin preview usage
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const aiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY');
    res.status(200).json({
      ok: true,
      service: 'BriefReady API',
      version: '2.0.0',
      ai_configured: aiConfigured,
    });
  });

  app.post('/api/analyse', async (req: Request, res: Response) => {
    const validation = validateAnalyseBody(req.body);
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
      console.error('Error in POST /api/analyse:', error);
      res.status(500).json({ detail: 'Could not complete request analysis. Please try again.' });
    }
  });

  app.post('/api/merge-reply', (req: Request, res: Response) => {
    const validation = validateMergeBody(req.body);
    if (!validation.ok) {
      res.status(400).json({ detail: validation.error });
      return;
    }

    try {
      const { text, reply, overrides } = validation.data;
      const result = mergeReply(text, reply, overrides);
      res.status(200).json(result);
    } catch (error) {
      console.error('Error in POST /api/merge-reply:', error);
      res.status(500).json({ detail: 'Could not check the client reply. Please try again.' });
    }
  });

  app.get('/downloads/briefready-vercel-ready.zip', (_req: Request, res: Response) => {
    const zipPath = path.resolve(__dirname, 'public', 'downloads', 'briefready-vercel-ready.zip');
    if (fs.existsSync(zipPath)) {
      res.download(zipPath, 'briefready-vercel-ready.zip');
    } else {
      res.status(404).json({ detail: 'ZIP archive not found.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output missing. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BriefReady server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start BriefReady server:', err);
  process.exit(1);
});

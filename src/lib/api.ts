import { analyse } from '../../shared/engine';
import type { AnalysisResult, MergeResult, OverrideItem } from '../../shared/types';

function resolveApiBase(): string {
  if (typeof window === 'undefined') return '';
  const searchApi = new URLSearchParams(window.location.search).get('api');
  const winApi = (window as unknown as { BRIEFREADY_API_BASE?: string }).BRIEFREADY_API_BASE;
  const base = searchApi || winApi || '';
  return String(base).replace(/\/$/, '');
}

async function requestJson<T>(endpoint: string, options: RequestInit): Promise<T> {
  const base = resolveApiBase();
  const url = `${base}${endpoint}`;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch (err) {
    window.clearTimeout(timeout);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`BriefReady API request timed out at ${url}. Please try again.`);
    }
    const detail = err instanceof Error ? err.message : 'Network request failed.';
    throw new Error(`Could not connect to the BriefReady API at ${url}. ${detail}`);
  } finally {
    window.clearTimeout(timeout);
  }

  const raw = await response.text();
  let parsed: Record<string, unknown> = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new Error(`The BriefReady server returned a non-JSON response (HTTP ${response.status}).`);
    }
  }

  if (!response.ok) {
    const detail =
      typeof parsed.detail === 'string'
        ? parsed.detail
        : parsed.detail
          ? JSON.stringify(parsed.detail)
          : `BriefReady API request failed (HTTP ${response.status}).`;
    throw new Error(detail);
  }

  return parsed as T;
}

export async function apiHealth(): Promise<{ ok: boolean; service: string; version: string; ai_configured?: boolean }> {
  return requestJson('/api/health', { method: 'GET' });
}

export async function apiAnalyse(
  text: string,
  overrides: OverrideItem[] = [],
  useAi = true,
): Promise<AnalysisResult> {
  return requestJson<AnalysisResult>('/api/analyse', {
    method: 'POST',
    body: JSON.stringify({ text, overrides, use_ai: useAi }),
  });
}

/**
 * Zero-lag progressive analysis:
 * 1) Synchronously delivers the deterministic rule-engine result in <2ms via `onBaseline`
 *    so the UI, 3D Gate Sculpture, and draft brief render immediately with zero lag.
 * 2) Streams / fetches AI-assisted Evidence-Locked refinement in the background and invokes `onComplete`.
 */
export async function apiAnalyseFast(
  text: string,
  overrides: OverrideItem[] = [],
  options: {
    useAi?: boolean;
    onBaseline?: (baseline: AnalysisResult) => void;
    signal?: AbortSignal;
  } = {},
): Promise<AnalysisResult> {
  const useAi = options.useAi !== false;

  // Immediate client-side deterministic pass (0ms network wait)
  const instantBaseline = analyse(text, overrides);
  options.onBaseline?.(instantBaseline);

  if (!useAi) {
    return instantBaseline;
  }

  const base = resolveApiBase();
  const streamUrl = `${base}/api/analyse-stream`;

  try {
    const response = await fetch(streamUrl, {
      method: 'POST',
      cache: 'no-store',
      signal: options.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify({ text, overrides, use_ai: true }),
    });

    if (response.status === 404 || response.status === 405) {
      // Vercel fallback to standard /api/analyse JSON endpoint
      return await apiAnalyse(text, overrides, true);
    }

    if (!response.ok) {
      const raw = await response.text();
      let detail = `BriefReady API request failed (HTTP ${response.status}).`;
      try {
        const parsed = JSON.parse(raw) as { detail?: string };
        if (parsed?.detail) detail = parsed.detail;
      } catch {
        // keep default detail
      }
      throw new Error(detail);
    }

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream') || !response.body) {
      return (await response.json()) as AnalysisResult;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let latest: AnalysisResult = instantBaseline;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const lines = chunk.split('\n');
        let eventName = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        const parsed = JSON.parse(dataLine) as AnalysisResult & { detail?: string };
        if (eventName === 'error') {
          throw new Error(parsed.detail || 'Streamed analysis error');
        }
        if (eventName === 'baseline') {
          latest = parsed;
          options.onBaseline?.(parsed);
        } else if (eventName === 'complete') {
          latest = parsed;
        }
      }
    }

    return latest;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // Keep instant verified baseline with transparent warning instead of failing UX
    return {
      ...instantBaseline,
      ai_warning:
        err instanceof Error
          ? `${err.message} Showing instant verified rule-engine brief.`
          : 'Live AI refinement unavailable; showing instant verified rule-engine brief.',
    };
  }
}

export async function apiMergeReply(
  text: string,
  reply: string,
  overrides: OverrideItem[] = [],
): Promise<MergeResult> {
  return requestJson<MergeResult>('/api/merge-reply', {
    method: 'POST',
    body: JSON.stringify({ text, reply, overrides }),
  });
}

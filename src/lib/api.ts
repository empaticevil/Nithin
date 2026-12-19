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
  const timeout = window.setTimeout(() => controller.abort(), 30000);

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

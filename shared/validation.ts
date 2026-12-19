import { MAX_CHARS, sanitizeOverrides } from './engine.ts';
import type { OverrideItem } from './types.ts';

export interface ValidatedAnalyseInput {
  text: string;
  overrides: OverrideItem[];
  useAi: boolean;
}

export interface ValidatedMergeInput {
  text: string;
  reply: string;
  overrides: OverrideItem[];
}

export function validateTextField(value: unknown, fieldName: string): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== 'string') {
    return { ok: false, error: `The ${fieldName} must be text.` };
  }
  if (!value.trim()) {
    return { ok: false, error: `The ${fieldName} is empty. Paste some text first.` };
  }
  if (value.length > MAX_CHARS) {
    return { ok: false, error: `The ${fieldName} is over ${MAX_CHARS} characters. Shorten it and try again.` };
  }
  return { ok: true, value };
}

export function validateAnalyseBody(body: unknown): { ok: true; data: ValidatedAnalyseInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = body as Record<string, unknown>;
  const textCheck = validateTextField(obj.text, 'request');
  if (!textCheck.ok) return textCheck;

  const overrides = sanitizeOverrides(Array.isArray(obj.overrides) ? (obj.overrides as OverrideItem[]) : []);
  const useAi = obj.use_ai !== false;

  return {
    ok: true,
    data: {
      text: textCheck.value,
      overrides,
      useAi,
    },
  };
}

export function validateMergeBody(body: unknown): { ok: true; data: ValidatedMergeInput } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const obj = body as Record<string, unknown>;
  const textCheck = validateTextField(obj.text, 'request');
  if (!textCheck.ok) return textCheck;
  const replyCheck = validateTextField(obj.reply, 'reply');
  if (!replyCheck.ok) return replyCheck;

  const overrides = sanitizeOverrides(Array.isArray(obj.overrides) ? (obj.overrides as OverrideItem[]) : []);

  return {
    ok: true,
    data: {
      text: textCheck.value,
      reply: replyCheck.value,
      overrides,
    },
  };
}

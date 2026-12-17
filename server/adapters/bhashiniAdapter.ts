import type { SupportedLang } from '../config';

const BHASHINI_TIMEOUT_MS = 4000;

export function hasBhashiniCredentials(): boolean {
  return Boolean(process.env.BHASHINI_USER_ID?.trim() && process.env.BHASHINI_API_KEY?.trim());
}

function getPipelineEndpoint(): string {
  return process.env.BHASHINI_PIPELINE_URL?.trim() || 'https://dhruva-api.bhashini.gov.in/services/inference/pipeline';
}

export async function transcribeWithBhashini(params: {
  audioBase64: string;
  lang: SupportedLang;
}): Promise<{ transcript: string; provider: 'bhashini' } | null> {
  if (!hasBhashiniCredentials() || !params.audioBase64) return null;
  try {
    const res = await fetch(getPipelineEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        userID: process.env.BHASHINI_USER_ID!.trim(),
        ulcaApiKey: process.env.BHASHINI_API_KEY!.trim(),
        ...(process.env.BHASHINI_AUTH_TOKEN ? { Authorization: process.env.BHASHINI_AUTH_TOKEN.trim() } : {}),
      },
      body: JSON.stringify({
        pipelineTasks: [
          {
            taskType: 'asr',
            config: { language: { sourceLanguage: params.lang }, audioFormat: 'webm', samplingRate: 16000 },
          },
        ],
        inputData: { audio: [{ audioContent: params.audioBase64 }] },
      }),
      signal: AbortSignal.timeout(BHASHINI_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      pipelineResponse?: Array<{ output?: Array<{ source?: string }> }>;
    };
    const transcript = json.pipelineResponse?.[0]?.output?.[0]?.source?.trim();
    return transcript ? { transcript, provider: 'bhashini' } : null;
  } catch {
    return null;
  }
}

export async function synthesizeWithBhashini(params: {
  text: string;
  lang: SupportedLang;
}): Promise<{ audioBase64: string; mimeType: string; provider: 'bhashini' } | null> {
  if (!hasBhashiniCredentials() || !params.text.trim()) return null;
  try {
    const res = await fetch(getPipelineEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        userID: process.env.BHASHINI_USER_ID!.trim(),
        ulcaApiKey: process.env.BHASHINI_API_KEY!.trim(),
        ...(process.env.BHASHINI_AUTH_TOKEN ? { Authorization: process.env.BHASHINI_AUTH_TOKEN.trim() } : {}),
      },
      body: JSON.stringify({
        pipelineTasks: [
          {
            taskType: 'tts',
            config: { language: { sourceLanguage: params.lang }, gender: 'female' },
          },
        ],
        inputData: { input: [{ source: params.text.slice(0, 400) }] },
      }),
      signal: AbortSignal.timeout(BHASHINI_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      pipelineResponse?: Array<{ audio?: Array<{ audioContent?: string }> }>;
    };
    const audioBase64 = json.pipelineResponse?.[0]?.audio?.[0]?.audioContent;
    return audioBase64 ? { audioBase64, mimeType: 'audio/wav', provider: 'bhashini' } : null;
  } catch {
    return null;
  }
}

export async function translateWithBhashini(params: {
  text: string;
  sourceLang: SupportedLang;
  targetLang: SupportedLang;
}): Promise<{ translatedText: string; provider: 'bhashini' } | null> {
  if (!hasBhashiniCredentials() || !params.text.trim()) return null;
  try {
    const res = await fetch(getPipelineEndpoint(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        userID: process.env.BHASHINI_USER_ID!.trim(),
        ulcaApiKey: process.env.BHASHINI_API_KEY!.trim(),
        ...(process.env.BHASHINI_AUTH_TOKEN ? { Authorization: process.env.BHASHINI_AUTH_TOKEN.trim() } : {}),
      },
      body: JSON.stringify({
        pipelineTasks: [
          {
            taskType: 'translation',
            config: { language: { sourceLanguage: params.sourceLang, targetLanguage: params.targetLang } },
          },
        ],
        inputData: { input: [{ source: params.text.slice(0, 800) }] },
      }),
      signal: AbortSignal.timeout(BHASHINI_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      pipelineResponse?: Array<{ output?: Array<{ target?: string }> }>;
    };
    const translatedText = json.pipelineResponse?.[0]?.output?.[0]?.target?.trim();
    return translatedText ? { translatedText, provider: 'bhashini' } : null;
  } catch {
    return null;
  }
}

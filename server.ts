import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GenerateContentResponse, GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_MODELS: Record<
  string,
  {
    modelId: string;
    label: string;
    thinkingLevel: ThinkingLevel;
  }
> = {
  'gemini-4-hydrogen-low': {
    modelId: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Fast)',
    thinkingLevel: ThinkingLevel.LOW,
  },
  'gemini-4-hydrogen-high': {
    modelId: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (High Reasoning)',
    thinkingLevel: ThinkingLevel.HIGH,
  },
  'gemini-3.1-flash-lite': {
    modelId: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite',
    thinkingLevel: ThinkingLevel.LOW,
  },
};

const PER_ATTEMPT_TIMEOUT_MS = 35_000;

class EmptyModelResponseError extends Error {
  status = 503;
  upstreamStatus: string;
  constructor(reasonDetail: string) {
    super(
      `Model returned an empty response (${reasonDetail}). Classified as RETRYABLE UNAVAILABLE — no score was recorded.`
    );
    this.name = 'EmptyModelResponseError';
    this.upstreamStatus = reasonDetail;
  }
}

class RequestTimeoutError extends Error {
  status = 504;
  upstreamStatus = 'DEADLINE_EXCEEDED';
  constructor(timeoutMs: number) {
    super(`Gemini API request timed out after ${Math.round(timeoutMs / 1000)}s.`);
    this.name = 'RequestTimeoutError';
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please verify your API key in the Settings > Secrets panel.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type CauseCategory =
  | 'rate_limit'
  | 'model_availability'
  | 'timeout'
  | 'response_parsing'
  | 'auth_error'
  | 'api_error';

interface ClassifiedError {
  httpStatus: number;
  code:
    | 'MODEL_UNAVAILABLE'
    | 'EMPTY_RESPONSE'
    | 'RATE_LIMITED'
    | 'TIMEOUT'
    | 'AUTH_ERROR'
    | 'API_ERROR';
  causeCategory: CauseCategory;
  causeLabel: string;
  upstreamStatus: string;
  rawError: string;
  classification: 'RETRYABLE UNAVAILABLE';
  retryable: true;
  shouldBackoff: boolean;
  retryAfterMs: number;
  message: string;
}

function sanitizeErrorText(text: string): string {
  // Never leak any API key or overly long payload
  const stripped = text.replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_KEY]').trim();
  return stripped.length > 420 ? `${stripped.slice(0, 420)}...` : stripped;
}

function parseRetryDelayMs(rawText: string): number | null {
  const match = rawText.match(/retryDelay["']?\s*:\s*["']?(\d+(?:\.\d+)?)s/i);
  if (match && match[1]) {
    const secs = Number(match[1]);
    if (Number.isFinite(secs) && secs > 0) {
      return Math.min(Math.ceil(secs * 1000), 30_000);
    }
  }
  return null;
}

function parseUpstreamDetails(rawMessage: string): {
  extractedMessage: string;
  upstreamStatus: string;
  embeddedCode?: number;
} {
  try {
    const jsonStart = rawMessage.indexOf('{');
    if (jsonStart !== -1) {
      const parsed = JSON.parse(rawMessage.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (parsed?.error) {
        return {
          extractedMessage: parsed.error.message || rawMessage,
          upstreamStatus: parsed.error.status || 'UNKNOWN',
          embeddedCode: parsed.error.code,
        };
      }
    }
  } catch {
    // Raw message is plain text
  }
  return {
    extractedMessage: rawMessage,
    upstreamStatus: 'UNKNOWN',
  };
}

function classifyGeminiError(err: unknown): ClassifiedError {
  if (err instanceof EmptyModelResponseError) {
    return {
      httpStatus: 503,
      code: 'EMPTY_RESPONSE',
      causeCategory: 'response_parsing',
      causeLabel: 'Empty / Unparsed Model Response',
      upstreamStatus: err.upstreamStatus,
      rawError: sanitizeErrorText(err.message),
      classification: 'RETRYABLE UNAVAILABLE',
      retryable: true,
      shouldBackoff: true,
      retryAfterMs: 2000,
      message: err.message,
    };
  }

  if (err instanceof RequestTimeoutError) {
    return {
      httpStatus: 504,
      code: 'TIMEOUT',
      causeCategory: 'timeout',
      causeLabel: 'Request Timeout (HTTP 504)',
      upstreamStatus: 'DEADLINE_EXCEEDED',
      rawError: sanitizeErrorText(err.message),
      classification: 'RETRYABLE UNAVAILABLE',
      retryable: true,
      shouldBackoff: false,
      retryAfterMs: 3000,
      message:
        'Model request timed out before returning a response (HTTP 504). Classified as RETRYABLE UNAVAILABLE — completed evaluations are preserved.',
    };
  }

  const rawMessage = err instanceof Error ? err.message : String(err ?? 'Unknown API error');
  const parsed = parseUpstreamDetails(rawMessage);
  const lower = `${rawMessage} ${parsed.upstreamStatus}`.toLowerCase();
  const errObj = err as { status?: number; code?: number; statusCode?: number } | null;
  const numericStatus =
    errObj?.status ?? errObj?.code ?? errObj?.statusCode ?? parsed.embeddedCode;
  const parsedRetryMs = parseRetryDelayMs(rawMessage);

  // 1. Rate Limit / Quota (HTTP 429 / RESOURCE_EXHAUSTED)
  if (
    numericStatus === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('quota')
  ) {
    const waitMs = parsedRetryMs ?? 5000;
    return {
      httpStatus: 429,
      code: 'RATE_LIMITED',
      causeCategory: 'rate_limit',
      causeLabel: 'Rate Limit (HTTP 429)',
      upstreamStatus: parsed.upstreamStatus !== 'UNKNOWN' ? parsed.upstreamStatus : 'RESOURCE_EXHAUSTED',
      rawError: sanitizeErrorText(parsed.extractedMessage),
      classification: 'RETRYABLE UNAVAILABLE',
      retryable: true,
      shouldBackoff: true,
      retryAfterMs: waitMs,
      message: `Gemini API rate limit reached (HTTP 429 ${parsed.upstreamStatus !== 'UNKNOWN' ? parsed.upstreamStatus : 'RESOURCE_EXHAUSTED'}). Wait a few seconds and retry, switch to Gemini 3.1 Flash Lite, or continue testing other tasks.`,
    };
  }

  // 2. Model Availability / High Demand (HTTP 503 / UNAVAILABLE)
  if (
    numericStatus === 503 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      httpStatus: 503,
      code: 'MODEL_UNAVAILABLE',
      causeCategory: 'model_availability',
      causeLabel: 'Model Availability (HTTP 503)',
      upstreamStatus: parsed.upstreamStatus !== 'UNKNOWN' ? parsed.upstreamStatus : 'UNAVAILABLE',
      rawError: sanitizeErrorText(parsed.extractedMessage),
      classification: 'RETRYABLE UNAVAILABLE',
      retryable: true,
      shouldBackoff: true,
      retryAfterMs: parsedRetryMs ?? 3500,
      message:
        'Gemini model endpoint is temporarily overloaded or unavailable (HTTP 503 UNAVAILABLE). Completed evaluations are preserved; retry shortly, switch models, or continue to another task.',
    };
  }

  // 3. Timeout / Connection drop (HTTP 504 / DEADLINE_EXCEEDED)
  if (
    numericStatus === 504 ||
    lower.includes('deadline_exceeded') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  ) {
    return {
      httpStatus: 504,
      code: 'TIMEOUT',
      causeCategory: 'timeout',
      causeLabel: 'Request Timeout (HTTP 504)',
      upstreamStatus: parsed.upstreamStatus !== 'UNKNOWN' ? parsed.upstreamStatus : 'DEADLINE_EXCEEDED',
      rawError: sanitizeErrorText(parsed.extractedMessage),
      classification: 'RETRYABLE UNAVAILABLE',
      retryable: true,
      shouldBackoff: true,
      retryAfterMs: 3000,
      message:
        'Upstream Gemini API connection timed out or dropped. Classified as RETRYABLE UNAVAILABLE — retry safely when ready.',
    };
  }

  // 4. Authentication / Key Errors (HTTP 401/403)
  if (
    numericStatus === 401 ||
    numericStatus === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('gemini_api_key')
  ) {
    return {
      httpStatus: numericStatus === 403 || lower.includes('permission_denied') ? 403 : 400,
      code: 'AUTH_ERROR',
      causeCategory: 'auth_error',
      causeLabel: `Authentication Error (HTTP ${numericStatus ?? 403})`,
      upstreamStatus: parsed.upstreamStatus !== 'UNKNOWN' ? parsed.upstreamStatus : 'PERMISSION_DENIED',
      rawError: sanitizeErrorText(parsed.extractedMessage),
      classification: 'RETRYABLE UNAVAILABLE',
      retryable: true,
      shouldBackoff: false,
      retryAfterMs: 0,
      message:
        'API authentication failed. Check your Gemini API key in Settings > Secrets, then retry. This question was not marked incorrect.',
    };
  }

  // 5. Any other upstream API failure (still RETRYABLE UNAVAILABLE, never Verified Incorrect)
  const fallbackStatus = typeof numericStatus === 'number' && numericStatus >= 400 ? numericStatus : 503;
  return {
    httpStatus: fallbackStatus,
    code: 'API_ERROR',
    causeCategory: 'api_error',
    causeLabel: `API Error (HTTP ${fallbackStatus})`,
    upstreamStatus: parsed.upstreamStatus,
    rawError: sanitizeErrorText(parsed.extractedMessage),
    classification: 'RETRYABLE UNAVAILABLE',
    retryable: true,
    shouldBackoff: fallbackStatus >= 500,
    retryAfterMs: 3000,
    message: `Gemini API returned HTTP ${fallbackStatus}. Classified as RETRYABLE UNAVAILABLE — not graded as Verified Incorrect.`,
  };
}

/**
 * Safely extracts text from a Gemini GenerateContentResponse, falling back to non-thought candidate
 * parts if the top-level .text getter returns empty.
 */
function extractTextFromGeminiResponse(response: GenerateContentResponse): {
  text: string;
  emptyReason: string | null;
} {
  const directText = (response.text ?? '').trim();
  if (directText.length > 0) {
    return { text: directText, emptyReason: null };
  }

  const candidate = response.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];
  const extractedParts = parts
    .filter((p) => {
      const partObj = p as { text?: string; thought?: boolean };
      return typeof partObj.text === 'string' && partObj.text.trim().length > 0 && !partObj.thought;
    })
    .map((p) => ((p as { text?: string }).text ?? '').trim());

  if (extractedParts.length > 0) {
    return { text: extractedParts.join('\n').trim(), emptyReason: null };
  }

  const finishReason = candidate?.finishReason ? `finishReason=${candidate.finishReason}` : null;
  const blockReason = response.promptFeedback?.blockReason
    ? `blockReason=${response.promptFeedback.blockReason}`
    : null;
  const emptyReason = [finishReason, blockReason].filter(Boolean).join(', ') || 'EMPTY_CANDIDATES';

  return { text: '', emptyReason };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new RequestTimeoutError(timeoutMs)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      models: Object.entries(ALLOWED_MODELS).map(([key, cfg]) => ({
        key,
        modelId: cfg.modelId,
        label: cfg.label,
      })),
    });
  });

  app.post('/api/evaluate', async (req, res) => {
    const startTime = Date.now();
    const { imageDataUrl, question, answerFormatHint, modelKey } = req.body as {
      imageDataUrl?: string;
      question?: string;
      answerFormatHint?: string;
      modelKey?: string;
    };

    const selectedKey = modelKey && ALLOWED_MODELS[modelKey] ? modelKey : 'gemini-4-hydrogen-low';
    const modelConfig = ALLOWED_MODELS[selectedKey];
    let attemptsMade = 0;

    try {
      if (!imageDataUrl || typeof imageDataUrl !== 'string' || !imageDataUrl.startsWith('data:image/')) {
        res.status(400).json({
          error: 'Valid base64 imageDataUrl is required.',
          rawError: 'Missing or invalid base64 imageDataUrl in request body.',
          code: 'API_ERROR',
          causeCategory: 'api_error',
          causeLabel: 'Invalid Request (HTTP 400)',
          upstreamStatus: 'INVALID_ARGUMENT',
          classification: 'RETRYABLE UNAVAILABLE',
          retryable: true,
          httpStatus: 400,
          modelId: modelConfig.modelId,
          attemptsMade: 0,
        });
        return;
      }

      if (!question || typeof question !== 'string' || question.trim().length === 0) {
        res.status(400).json({
          error: 'A non-empty question string is required.',
          rawError: 'Missing question text in request body.',
          code: 'API_ERROR',
          causeCategory: 'api_error',
          causeLabel: 'Invalid Request (HTTP 400)',
          upstreamStatus: 'INVALID_ARGUMENT',
          classification: 'RETRYABLE UNAVAILABLE',
          retryable: true,
          httpStatus: 400,
          modelId: modelConfig.modelId,
          attemptsMade: 0,
        });
        return;
      }

      const commaIdx = imageDataUrl.indexOf(',');
      if (commaIdx === -1) {
        res.status(400).json({
          error: 'Malformed image data URL.',
          rawError: 'Image data URL did not contain a base64 comma separator.',
          code: 'API_ERROR',
          causeCategory: 'api_error',
          causeLabel: 'Invalid Request (HTTP 400)',
          upstreamStatus: 'INVALID_ARGUMENT',
          classification: 'RETRYABLE UNAVAILABLE',
          retryable: true,
          httpStatus: 400,
          modelId: modelConfig.modelId,
          attemptsMade: 0,
        });
        return;
      }

      const header = imageDataUrl.slice(0, commaIdx);
      const base64Data = imageDataUrl.slice(commaIdx + 1);
      const mimeMatch = header.match(/data:(image\/[a-zA-Z0-9+.-]+);base64/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';

      const ai = getGeminiClient();

      const prompt = [
        'You are participating in an automated visual reasoning benchmark.',
        'Inspect the attached synthetic chart or geometric diagram carefully and answer the question accurately.',
        answerFormatHint ? `Formatting instruction: ${answerFormatHint}` : '',
        'Provide a brief explanation (1-2 sentences) if helpful, and ALWAYS end your response with a final line formatted strictly as:',
        'FINAL ANSWER: <your concise answer>',
        '',
        `Question: ${question.trim()}`,
      ]
        .filter(Boolean)
        .join('\n');

      // Quota-respectful bounded server retry: at most 1 retry so we don't burn 3x quota on 429s
      const maxServerRetries = 1;
      let lastError: unknown = null;
      let responseText: string | null = null;

      for (let attempt = 0; attempt <= maxServerRetries; attempt++) {
        attemptsMade = attempt + 1;
        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: modelConfig.modelId,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: base64Data,
                    },
                  },
                  {
                    text: prompt,
                  },
                ],
              },
              config: {
                thinkingConfig: {
                  thinkingLevel: modelConfig.thinkingLevel,
                },
              },
            }),
            PER_ATTEMPT_TIMEOUT_MS
          );

          const extracted = extractTextFromGeminiResponse(response);
          if (!extracted.text) {
            throw new EmptyModelResponseError(extracted.emptyReason ?? 'EMPTY_RESPONSE');
          }

          responseText = extracted.text;
          break;
        } catch (err: unknown) {
          lastError = err;
          const classified = classifyGeminiError(err);
          console.warn(
            `[/api/evaluate] model=${modelConfig.modelId} attempt=${attemptsMade} status=${classified.httpStatus} cause=${classified.causeCategory} upstream=${classified.upstreamStatus} err=${classified.rawError}`
          );

          if (classified.shouldBackoff && attempt < maxServerRetries) {
            // Respect rate-limit backoff window (capped at 4s server-side to avoid proxy timeout)
            const delayMs =
              classified.causeCategory === 'rate_limit'
                ? Math.min(Math.max(classified.retryAfterMs, 2500), 4000)
                : 1500;
            await sleep(delayMs);
            continue;
          }
          throw err;
        }
      }

      if (!responseText) {
        throw lastError ?? new EmptyModelResponseError('EMPTY_RESPONSE');
      }

      const latencyMs = Date.now() - startTime;

      res.json({
        modelKey: selectedKey,
        modelId: modelConfig.modelId,
        modelLabel: modelConfig.label,
        rawResponse: responseText,
        latencyMs,
        attemptsMade,
      });
    } catch (err: unknown) {
      const latencyMs = Date.now() - startTime;
      const classified = classifyGeminiError(err);
      res.status(classified.httpStatus).json({
        error: classified.message,
        rawError: classified.rawError,
        code: classified.code,
        causeCategory: classified.causeCategory,
        causeLabel: classified.causeLabel,
        upstreamStatus: classified.upstreamStatus,
        classification: classified.classification,
        retryable: classified.retryable,
        retryAfterMs: classified.retryAfterMs,
        httpStatus: classified.httpStatus,
        modelId: modelConfig.modelId,
        attemptsMade,
        latencyMs,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Visual Task Factory server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

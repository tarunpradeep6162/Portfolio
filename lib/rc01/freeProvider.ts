import type { ChatTurn } from "./protocol";

/**
 * Optional free-tier AI for RC-01, via the OpenAI-compatible chat API that
 * both Google Gemini and Groq expose. Set ONE of these in Vercel:
 *
 *   GEMINI_API_KEY  - free key from https://aistudio.google.com/apikey
 *   GROQ_API_KEY    - free key from https://console.groq.com/keys
 *
 * RC01_FREE_MODEL overrides the model chain (comma-separated, tried in
 * order when a model is overloaded, rate-limited or retired).
 * Free tiers are rate-limited and may use prompts to improve the provider's
 * models, which is why this path never sends anything but the visitor's
 * question, the conversation, and public portfolio content.
 */
export interface FreeProviderConfig {
  name: "gemini" | "groq";
  baseUrl: string;
  apiKey: string;
  /** Tried in order; the first that starts answering wins. */
  models: string[];
}

const parseModels = (value: string | undefined, fallback: string[]) =>
  value ? value.split(",").map((m) => m.trim()).filter(Boolean) : fallback;

export function freeProviderConfig(env: NodeJS.ProcessEnv = process.env): FreeProviderConfig | null {
  if (env.GEMINI_API_KEY) {
    return {
      name: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: env.GEMINI_API_KEY,
      // Lite first: quick, and far less often overloaded or out of free quota,
      // which matters more in a chat widget than the last bit of polish.
      models: parseModels(env.RC01_FREE_MODEL, [
        "gemini-3.5-flash-lite",
        "gemini-flash-lite-latest",
        "gemini-3.8-flash",
        "gemini-flash-latest",
      ]),
    };
  }
  if (env.GROQ_API_KEY) {
    return {
      name: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: env.GROQ_API_KEY,
      models: parseModels(env.RC01_FREE_MODEL, ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"]),
    };
  }
  return null;
}

/** Strongest models first, for questions where care beats speed; the quick ones still back them up. */
export function forLongQuestion(config: FreeProviderConfig): FreeProviderConfig {
  const isQuick = (model: string) => /lite|instant/.test(model);
  return { ...config, models: [...config.models.filter((m) => !isQuick(m)), ...config.models.filter(isQuick)] };
}

export class FreeProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type StreamOptions = {
  system: string;
  turns: ChatTurn[];
  maxTokens: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
};

/** Overloaded, rate-limited, erroring, or retired: worth trying the next model. */
const RETRYABLE = new Set([404, 408, 429, 500, 502, 503, 504]);

/** Give a model this long to start answering before the next one joins the race. */
const HEDGE_MS = 2500;
/** No model has produced a word by now: give up, so the caller can fall back. */
const START_DEADLINE_MS = 10_000;
/** An answer that goes silent for this long mid-stream is treated as lost. */
const STALL_MS = 12_000;

interface Timing {
  hedgeMs?: number;
  startDeadlineMs?: number;
  stallMs?: number;
}

/**
 * Streams from whichever model starts answering first. The chain is tried in
 * order, but a model that fails *or is merely slow* brings the next one in,
 * and an overall deadline guarantees the caller hears back: free tiers are
 * often overloaded and can otherwise hang for minutes. Failover only ever
 * happens before any text has been yielded - never mid-answer.
 */
export async function* streamFreeChat(
  config: FreeProviderConfig,
  options: StreamOptions,
  onFailover?: (model: string, error: FreeProviderError) => void,
  { hedgeMs = HEDGE_MS, startDeadlineMs = START_DEADLINE_MS, stallMs = STALL_MS }: Timing = {},
): AsyncGenerator<string> {
  type Runner = { stream: AsyncGenerator<string>; abort: AbortController };
  const runners: Runner[] = [];
  const abortAll = () => runners.forEach((runner) => runner.abort.abort());
  options.signal?.addEventListener("abort", abortAll, { once: true });

  try {
    const winner = await new Promise<Runner & { first: string | null }>((resolve, reject) => {
      let next = 0;
      let running = 0;
      let settled = false;
      let hedge: ReturnType<typeof setTimeout> | undefined;
      let lastError = new FreeProviderError(`${config.name}: no models configured`, 500);
      const settle = (finish: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(hedge);
        clearTimeout(deadline);
        finish();
      };
      const deadline = setTimeout(
        () => settle(() => reject(new FreeProviderError(`${config.name}: no answer in ${startDeadlineMs}ms`, 504))),
        startDeadlineMs,
      );
      const startNext = () => {
        clearTimeout(hedge);
        if (settled) return;
        const model = config.models[next++];
        if (!model) {
          if (running === 0) settle(() => reject(lastError));
          return;
        }
        const abort = new AbortController();
        if (options.signal?.aborted) abort.abort();
        const runner = { stream: streamModel(config, model, { ...options, signal: abort.signal }), abort };
        runners.push(runner);
        running++;
        hedge = setTimeout(startNext, hedgeMs);
        runner.stream.next().then(
          ({ value, done }) => settle(() => resolve({ ...runner, first: done ? null : value })),
          (error: unknown) => {
            running--;
            if (settled) return;
            if (!(error instanceof FreeProviderError) || !RETRYABLE.has(error.status)) {
              settle(() => reject(error));
              return;
            }
            lastError = error;
            onFailover?.(model, error);
            startNext();
          },
        );
      };
      startNext();
    });

    for (const runner of runners) if (runner.abort !== winner.abort) runner.abort.abort();
    if (winner.first === null) return;
    yield winner.first;
    for (;;) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const stalled = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new FreeProviderError(`${config.name}: answer stalled`, 504)), stallMs);
      });
      try {
        const { value, done } = await Promise.race([winner.stream.next(), stalled]);
        if (done) return;
        yield value;
      } finally {
        clearTimeout(timer);
      }
    }
  } finally {
    options.signal?.removeEventListener("abort", abortAll);
    abortAll();
  }
}

/** Streams text deltas from an OpenAI-compatible /chat/completions endpoint. */
async function* streamModel(
  config: FreeProviderConfig,
  model: string,
  { system, turns, maxTokens, signal, fetchImpl = fetch }: StreamOptions,
): AsyncGenerator<string> {
  const res = await fetchImpl(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
    body: JSON.stringify({
      model,
      stream: true,
      max_tokens: maxTokens,
      // Gemini "thinks" before its first word; a chat widget needs it brief.
      ...(config.name === "gemini" ? { reasoning_effort: "low" } : {}),
      messages: [{ role: "system", content: system }, ...turns],
    }),
    signal,
  });
  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => "");
    throw new FreeProviderError(`${config.name}/${model} ${res.status}: ${detail.slice(0, 200)}`, res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += done ? "" : decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const raw of lines) {
      const line = raw.trim();
      if (!line.startsWith("data:")) continue;
      const data = line.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const json = JSON.parse(data) as { choices?: Array<{ delta?: { content?: string } }> };
        const text = json.choices?.[0]?.delta?.content;
        if (text) yield text;
      } catch {
        // Keep-alive or partial frame - ignore.
      }
    }
    if (done) return;
  }
}

import type { z } from 'zod';

export type AiProviderKind = 'mock' | 'ollama' | 'hosted';

export interface AiUsage {
  provider: AiProviderKind;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
  latencyMs?: number;
  fallbackUsed?: boolean;
}

export interface AiProviderStatus {
  active: AiProviderKind;
  activeModel: string;
  displayLabel: string;
  ollamaReachable: boolean;
  ollamaUrl: string;
  ollamaModel: string;
  hostedEnabled: boolean;
}

export interface AiTextResponse {
  text: string;
  usage: AiUsage;
}

export interface AiProvider {
  readonly kind: AiProviderKind;
  readonly model: string;
  isAvailable(): Promise<boolean>;
  generateText(systemPrompt: string, userInput: string): Promise<AiTextResponse>;
  generateStructured<T>(
    systemPrompt: string,
    userInput: string,
    schema: z.ZodType<T>,
    fallback: () => T,
  ): Promise<{ data: T; usage: AiUsage }>;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function formatProviderLabel(kind: AiProviderKind, model: string): string {
  if (kind === 'ollama') return `Local AI: ${model.replace(/:latest$/, '')}`;
  if (kind === 'hosted') return `Hosted AI: ${model}`;
  return 'Demo AI (mock)';
}

export class MockAiProvider implements AiProvider {
  readonly kind = 'mock' as const;
  readonly model = 'signalfolio-mock-v1';

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async generateText(systemPrompt: string, userInput: string): Promise<AiTextResponse> {
    const started = Date.now();
    const inputTokens = estimateTokens(systemPrompt + userInput);
    const trimmed = userInput.trim().slice(0, 220);
    const text = trimmed
      ? `Refined from supplied evidence: ${trimmed}`
      : 'No supplied input text.';
    return {
      text,
      usage: {
        provider: 'mock',
        model: this.model,
        inputTokens,
        outputTokens: estimateTokens(text),
        costMicros: 0,
        latencyMs: Date.now() - started,
        fallbackUsed: false,
      },
    };
  }

  async generateStructured<T>(
    systemPrompt: string,
    userInput: string,
    schema: z.ZodType<T>,
    fallback: () => T,
  ): Promise<{ data: T; usage: AiUsage }> {
    const started = Date.now();
    const data = schema.parse(fallback());
    const inputTokens = estimateTokens(systemPrompt + userInput);
    const outputTokens = estimateTokens(JSON.stringify(data));
    return {
      data,
      usage: {
        provider: 'mock',
        model: this.model,
        inputTokens,
        outputTokens,
        costMicros: 0,
        latencyMs: Date.now() - started,
        fallbackUsed: false,
      },
    };
  }
}

export class OllamaAiProvider implements AiProvider {
  readonly kind = 'ollama' as const;

  constructor(
    readonly baseUrl = process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434',
    readonly model = process.env.OLLAMA_MODEL ?? 'llama3.2',
    private readonly timeoutMs = 22000,
  ) {}

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const targetBase = this.model.split(':')[0];
      return (
        Array.isArray(data.models) &&
        data.models.some(
          (m) => m.name === this.model || m.name?.split(':')[0] === targetBase,
        )
      );
    } catch {
      return false;
    }
  }

  async generateText(systemPrompt: string, userInput: string): Promise<AiTextResponse> {
    const started = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
        body: JSON.stringify({
          model: this.model,
          stream: false,
          options: { temperature: 0.1 },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userInput },
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`Ollama returned ${res.status}`);
      }
      const json = (await res.json()) as {
        message?: { content?: string };
        prompt_eval_count?: number;
        eval_count?: number;
      };
      const text = json.message?.content?.trim() ?? '';
      if (!text) throw new Error('Empty Ollama response');
      return {
        text,
        usage: {
          provider: 'ollama',
          model: this.model,
          inputTokens: json.prompt_eval_count ?? estimateTokens(systemPrompt + userInput),
          outputTokens: json.eval_count ?? estimateTokens(text),
          costMicros: 0,
          latencyMs: Date.now() - started,
          fallbackUsed: false,
        },
      };
    } catch {
      const fb = await new MockAiProvider().generateText(systemPrompt, userInput);
      return {
        ...fb,
        usage: { ...fb.usage, fallbackUsed: true, latencyMs: Date.now() - started },
      };
    }
  }

  async generateStructured<T>(
    systemPrompt: string,
    userInput: string,
    schema: z.ZodType<T>,
    fallback: () => T,
  ): Promise<{ data: T; usage: AiUsage }> {
    const started = Date.now();
    const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userInput },
    ];

    let totalIn = 0;
    let totalOut = 0;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await fetch(`${this.baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          signal: AbortSignal.timeout(this.timeoutMs),
          body: JSON.stringify({
            model: this.model,
            format: 'json',
            stream: false,
            options: { temperature: 0.1 },
            messages,
          }),
        });
        if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
        const json = (await res.json()) as {
          message?: { content?: string };
          prompt_eval_count?: number;
          eval_count?: number;
        };
        const rawContent = json.message?.content ?? '';
        totalIn += json.prompt_eval_count ?? estimateTokens(systemPrompt + userInput);
        totalOut += json.eval_count ?? estimateTokens(rawContent);

        const cleaned = stripJsonFences(rawContent);
        const rawParsed: unknown = JSON.parse(cleaned || '{}');
        const validated = schema.safeParse(rawParsed);

        if (validated.success) {
          return {
            data: validated.data,
            usage: {
              provider: 'ollama',
              model: this.model,
              inputTokens: totalIn,
              outputTokens: totalOut,
              costMicros: 0,
              latencyMs: Date.now() - started,
              fallbackUsed: false,
            },
          };
        }

        // Feed validation errors back on first failure so small model self-repairs
        if (attempt === 0) {
          messages.push({ role: 'assistant', content: rawContent });
          messages.push({
            role: 'user',
            content: `Your JSON failed schema validation: ${validated.error.issues
              .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
              .join('; ')}. Return ONLY a valid JSON object matching the exact keys and types required.`,
          });
        }
      } catch {
        if (attempt === 1) break;
      }
    }

    const fb = await new MockAiProvider().generateStructured(
      systemPrompt,
      userInput,
      schema,
      fallback,
    );
    return {
      data: fb.data,
      usage: {
        ...fb.usage,
        fallbackUsed: true,
        latencyMs: Date.now() - started,
      },
    };
  }
}

export class HostedAiProvider implements AiProvider {
  readonly kind = 'hosted' as const;
  readonly model = 'hosted-disabled-without-key';

  constructor(private readonly apiKey = process.env.HOSTED_AI_API_KEY ?? '') {}

  async isAvailable(): Promise<boolean> {
    return this.apiKey.trim().length > 0;
  }

  async generateText(): Promise<AiTextResponse> {
    throw new Error('Hosted AI adapter is disabled when HOSTED_AI_API_KEY is unset.');
  }

  async generateStructured<T>(
    _systemPrompt: string,
    _userInput: string,
    _schema: z.ZodType<T>,
    fallback: () => T,
  ): Promise<{ data: T; usage: AiUsage }> {
    if (!(await this.isAvailable())) {
      throw new Error('Hosted AI adapter is disabled without HOSTED_AI_API_KEY.');
    }
    const data = fallback();
    return {
      data,
      usage: {
        provider: 'hosted',
        model: this.model,
        inputTokens: 0,
        outputTokens: 0,
        costMicros: 150,
      },
    };
  }
}

let cachedAvailability: { checkedAt: number; ollamaReachable: boolean } | null = null;

export async function getActiveProviderStatus(
  options: { refresh?: boolean } = {},
): Promise<{
  provider: AiProvider;
  status: AiProviderStatus;
}> {
  const modeEnv = process.env.SIGNALFOLIO_AI_MODE;
  const inVitest = process.env.VITEST === 'true' && process.env.SIGNALFOLIO_LIVE_OLLAMA !== '1';
  const ollama = new OllamaAiProvider();
  const hosted = new HostedAiProvider();
  const hostedEnabled = await hosted.isAvailable();

  let ollamaReachable = false;
  if (modeEnv !== 'mock' && !inVitest) {
    const now = Date.now();
    if (!options.refresh && cachedAvailability && now - cachedAvailability.checkedAt < 5000) {
      ollamaReachable = cachedAvailability.ollamaReachable;
    } else {
      ollamaReachable = await ollama.isAvailable();
      cachedAvailability = { checkedAt: now, ollamaReachable };
    }
  }

  const provider: AiProvider = ollamaReachable ? ollama : new MockAiProvider();
  return {
    provider,
    status: {
      active: provider.kind,
      activeModel: provider.model,
      displayLabel: formatProviderLabel(provider.kind, provider.model),
      ollamaReachable,
      ollamaUrl: ollama.baseUrl,
      ollamaModel: ollama.model,
      hostedEnabled,
    },
  };
}

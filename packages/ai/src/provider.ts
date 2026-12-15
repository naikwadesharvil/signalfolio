import type { z } from 'zod';

export type AiProviderKind = 'mock' | 'ollama' | 'hosted';

export interface AiUsage {
  provider: AiProviderKind;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costMicros: number;
}

export interface AiProviderStatus {
  active: AiProviderKind;
  ollamaReachable: boolean;
  ollamaUrl: string;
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

export class MockAiProvider implements AiProvider {
  readonly kind = 'mock' as const;
  readonly model = 'signalfolio-mock-v1';

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async generateText(systemPrompt: string, userInput: string): Promise<AiTextResponse> {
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
      },
    };
  }

  async generateStructured<T>(
    systemPrompt: string,
    userInput: string,
    schema: z.ZodType<T>,
    fallback: () => T,
  ): Promise<{ data: T; usage: AiUsage }> {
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
      },
    };
  }
}

export class OllamaAiProvider implements AiProvider {
  readonly kind = 'ollama' as const;

  constructor(
    readonly baseUrl = process.env.OLLAMA_BASE_URL ?? 'http://127.0.0.1:11434',
    readonly model = process.env.OLLAMA_MODEL ?? 'llama3.2',
  ) {}

  async isAvailable(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(800),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      return Array.isArray(data.models) && data.models.some((m) => m.name?.startsWith(this.model));
    } catch {
      return false;
    }
  }

  async generateText(systemPrompt: string, userInput: string): Promise<AiTextResponse> {
    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          model: this.model,
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userInput },
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`Ollama returned ${res.status}`);
      }
      const json = (await res.json()) as { message?: { content?: string } };
      const text = json.message?.content?.trim() ?? '';
      return {
        text,
        usage: {
          provider: 'ollama',
          model: this.model,
          inputTokens: estimateTokens(systemPrompt + userInput),
          outputTokens: estimateTokens(text),
          costMicros: 0,
        },
      };
    } catch {
      return new MockAiProvider().generateText(systemPrompt, userInput);
    }
  }

  async generateStructured<T>(
    systemPrompt: string,
    userInput: string,
    schema: z.ZodType<T>,
    fallback: () => T,
  ): Promise<{ data: T; usage: AiUsage }> {
    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          model: this.model,
          format: 'json',
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userInput },
          ],
        }),
      });
      if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
      const json = (await res.json()) as { message?: { content?: string } };
      const parsed = schema.safeParse(JSON.parse(json.message?.content ?? '{}'));
      if (parsed.success) {
        return {
          data: parsed.data,
          usage: {
            provider: 'ollama',
            model: this.model,
            inputTokens: estimateTokens(systemPrompt + userInput),
            outputTokens: estimateTokens(json.message?.content ?? ''),
            costMicros: 0,
          },
        };
      }
    } catch {
      // Fall back gracefully to deterministic local output
    }
    return new MockAiProvider().generateStructured(systemPrompt, userInput, schema, fallback);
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

export async function getActiveProviderStatus(): Promise<{
  provider: AiProvider;
  status: AiProviderStatus;
}> {
  const ollama = new OllamaAiProvider();
  const ollamaReachable = await ollama.isAvailable();
  const hosted = new HostedAiProvider();
  const hostedEnabled = await hosted.isAvailable();

  const provider: AiProvider = ollamaReachable ? ollama : new MockAiProvider();
  return {
    provider,
    status: {
      active: provider.kind,
      ollamaReachable,
      ollamaUrl: ollama.baseUrl,
      hostedEnabled,
    },
  };
}

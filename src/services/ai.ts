// ─── Visus Scribe — AI Generation Service (OpenRouter) ────────────────────
// Uses OpenRouter for cloud-based AI generation. OpenAI SDK-compatible format.

import { BASE_SYSTEM_PROMPT } from "@/lib/prompts";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AIGenerationConfig {
  model: string;
  endpoint: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GenerationRequest {
  config: AIGenerationConfig;
  messages: ChatMessage[];
  stream?: boolean;
}

// ─── Default Configuration ───────────────────────────────────────────────────

export const DEFAULT_CONFIG: AIGenerationConfig = {
  model: "openai/gpt-oss-20b:free",
  endpoint: "https://openrouter.ai/api/v1",
  temperature: 0.8,
  maxTokens: 4096,
  topP: 0.95,
};

// ─── Core Generation Functions ───────────────────────────────────────────────

/**
 * Build the full messages array with the uncensored system prompt prepended.
 * If the caller already includes a system message, it is replaced.
 */
function buildMessages(userMessages: ChatMessage[]): ChatMessage[] {
  const hasSystem = userMessages.some((m) => m.role === "system");
  if (hasSystem) {
    return userMessages;
  }
  return [
    { role: "system", content: BASE_SYSTEM_PROMPT },
    ...userMessages,
  ];
}

/**
 * Build the headers for OpenRouter.
 */
function buildHeaders(apiKey?: string): Record<string, string> {
  const key = apiKey || process.env.OPENROUTER_API_KEY || "";
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${key}`,
    "HTTP-Referer": "http://localhost:3000",
    "X-Title": "Visus Scribe",
  };
}

/**
 * Generate a completion (non-streaming).
 * Returns the full text response from the model.
 */
export async function generateCompletion(
  request: GenerationRequest,
  apiKey?: string
): Promise<string> {
  const { config, messages } = request;
  const fullMessages = buildMessages(messages);

  const body: Record<string, unknown> = {
    model: config.model,
    messages: fullMessages,
    temperature: config.temperature ?? 0.8,
    max_tokens: config.maxTokens ?? 4096,
    top_p: config.topP ?? 0.95,
  };

  const response = await fetch(`${config.endpoint}/chat/completions`, {
    method: "POST",
    headers: buildHeaders(apiKey),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `AI generation failed: ${response.status} ${errorText}`
    );
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

/**
 * Generate a streaming completion.
 * Returns an AsyncGenerator that yields text chunks as they arrive.
 */
export async function* generateStream(
  request: GenerationRequest,
  apiKey?: string
): AsyncGenerator<string, void, unknown> {
  const { config, messages } = request;
  const fullMessages = buildMessages(messages);

  const body: Record<string, unknown> = {
    model: config.model,
    messages: fullMessages,
    temperature: config.temperature ?? 0.8,
    max_tokens: config.maxTokens ?? 4096,
    top_p: config.topP ?? 0.95,
    stream: true,
  };

  const response = await fetch(`${config.endpoint}/chat/completions`, {
    method: "POST",
    headers: buildHeaders(apiKey),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `AI streaming failed: ${response.status} ${errorText}`
    );
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error("No response body available for streaming");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed === "data: [DONE]") continue;

      try {
        const jsonStr = trimmed.startsWith("data: ")
          ? trimmed.slice(6)
          : trimmed;
        const parsed = JSON.parse(jsonStr);
        const content = parsed.choices?.[0]?.delta?.content;
        if (content) {
          yield content;
        }
      } catch {
        // Skip malformed lines in stream
        continue;
      }
    }
  }
}

// ─── Convenience Functions ───────────────────────────────────────────────────

/**
 * Quick generation with just a user prompt. Uses default config.
 */
export async function quickGenerate(
  prompt: string,
  config?: Partial<AIGenerationConfig>
): Promise<string> {
  const finalConfig: AIGenerationConfig = {
    ...DEFAULT_CONFIG,
    ...config,
  };

  return generateCompletion({
    config: finalConfig,
    messages: [{ role: "user", content: prompt }],
  });
}

/**
 * Quick streaming generation with just a user prompt.
 */
export async function* quickGenerateStream(
  prompt: string,
  config?: Partial<AIGenerationConfig>
): AsyncGenerator<string, void, unknown> {
  const finalConfig: AIGenerationConfig = {
    ...DEFAULT_CONFIG,
    ...config,
  };

  yield* generateStream({
    config: finalConfig,
    messages: [{ role: "user", content: prompt }],
  });
}

// ─── Health Check ────────────────────────────────────────────────────────────

/**
 * Test connectivity to OpenRouter.
 * Returns true if the provider is reachable.
 */
export async function checkProviderHealth(
  config: AIGenerationConfig,
  apiKey?: string
): Promise<boolean> {
  try {
    const response = await fetch(`${config.endpoint}/models`, {
      headers: buildHeaders(apiKey),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * List available models from OpenRouter.
 */
export async function listModels(
  config: AIGenerationConfig,
  apiKey?: string
): Promise<string[]> {
  try {
    const response = await fetch(`${config.endpoint}/models`, {
      headers: buildHeaders(apiKey),
    });
    if (!response.ok) return [];
    const data = await response.json();
    if (Array.isArray(data.data)) {
      return data.data.map((m: { id: string }) => m.id);
    }
    return [];
  } catch {
    return [];
  }
}

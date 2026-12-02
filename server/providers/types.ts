export type ProviderId = 'nvidia' | 'openrouter' | 'mock';

export interface ModelInfo {
  provider: ProviderId;
  id: string;
  /** Short name shown on the avatars, e.g. "nemotron-3-ultra-550b". */
  label: string;
  context?: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  /** What the call is for: plan, teach, grade, student... Used by logs and the mock provider. */
  purpose?: string;
}

/** One piece of a streamed reply. */
export type ChatChunk =
  | { type: 'text'; text: string }
  | { type: 'usage'; prompt: number; completion: number };

/**
 * A failure from a provider. `kind` decides what the router does:
 * the model is skipped, cooled down for a while, or the whole provider is paused.
 */
export type FailureKind =
  | 'rate_limit'    // 429: too many requests or a daily quota
  | 'no_credit'     // 402: free credits or a usage limit used up
  | 'auth'          // 401/403: the key is wrong or lacks access
  | 'not_found'     // 404, or 400 that names the model: the model is gone
  | 'overloaded'    // 5xx: the provider or model is down
  | 'timeout'       // no answer in time
  | 'empty'         // the reply had no text
  | 'invalid_json'  // a JSON task came back as something else
  | 'bad_request'   // 400 for another reason, e.g. the prompt is too long for this model
  | 'network';      // the request never reached the provider

export class ProviderError extends Error {
  constructor(
    public kind: FailureKind,
    message: string,
    public status?: number,
    /** Seconds the provider asked us to wait, from a Retry-After header. */
    public retryAfter?: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

export interface Provider {
  id: ProviderId;
  name: string;
  configured(): boolean;
  listModels(signal?: AbortSignal): Promise<ModelInfo[]>;
  chat(model: string, req: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatChunk>;
}

import type { ChatMessage, LLMModel, StreamCallbacks } from '../types';

export abstract class LLMProvider {
  protected baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  abstract listModels(): Promise<LLMModel[]>;
  abstract checkConnection(): Promise<boolean>;

  abstract chat(
    messages: ChatMessage[],
    model: string,
    tools: object[],
    callbacks: StreamCallbacks,
    signal: AbortSignal,
    temperature: number,
    maxTokens: number,
    thinkingBudget?: number,
  ): Promise<void>;

  abstract embed(texts: string[], model: string): Promise<number[][]>;

  protected parseSSEChunk(chunk: string): string[] {
    return chunk
      .split('\n')
      .filter(line => line.startsWith('data: '))
      .map(line => line.slice(6).trim())
      .filter(data => data && data !== '[DONE]');
  }

  protected messagesToOpenAI(messages: ChatMessage[]): object[] {
    return messages.map(m => {
      const base: Record<string, unknown> = { role: m.role };

      if (m.role === 'tool') {
        // Tool result message
        base.tool_call_id = m.toolCallId;
        base.content = typeof m.content === 'string' ? m.content : '';
        return base;
      }

      if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
        // Assistant message that requested tool calls — strip any leaked <think>
        base.tool_calls = m.toolCalls;
        const c = typeof m.content === 'string' ? this.stripThinkBlocks(m.content) : '';
        base.content = c || null;
        return base;
      }

      // Regular user/assistant/system message — strip stray <think>...</think>
      // blocks so earlier reasoning is never re-fed and never primes the model
      // to think longer on subsequent turns.
      if (m.role === 'assistant' && typeof m.content === 'string') {
        base.content = this.stripThinkBlocks(m.content);
      } else {
        base.content = m.content;
      }
      return base;
    });
  }

  private stripThinkBlocks(text: string): string {
    return text.replace(/<think>[\s\S]*?<\/think>\s*/g, '').trim();
  }
}

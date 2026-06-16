import type { ChatMessage, LLMModel, StreamCallbacks } from '../types';
import { LLMProvider } from './base';

const VISION_KEYWORDS = ['vision', 'llava', 'gemma', 'minicpm', 'moondream', 'cogvlm', 'qwen-vl'];

export class LMStudioProvider extends LLMProvider {
  async checkConnection(): Promise<boolean> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(`${this.baseUrl}/v1/models`, { signal: ctrl.signal });
      return r.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(t);
    }
  }

  async listModels(): Promise<LLMModel[]> {
    const r = await fetch(`${this.baseUrl}/v1/models`);
    if (!r.ok) throw new Error('Failed to list LM Studio models');
    const data = await r.json() as { data: Array<{ id: string }> };
    return (data.data ?? []).map(m => {
      const lower = m.id.toLowerCase();
      const supportsVision = VISION_KEYWORDS.some(kw => lower.includes(kw));
      return {
        id: m.id,
        name: m.id,
        supportsVision,
        supportsTools: true,
      };
    });
  }

  async chat(
    messages: ChatMessage[],
    model: string,
    tools: object[],
    callbacks: StreamCallbacks,
    signal: AbortSignal,
    temperature: number,
    maxTokens: number,
    thinkingBudget?: number,
  ): Promise<void> {
    const body: Record<string, unknown> = {
      model,
      messages: this.messagesToOpenAI(messages),
      stream: true,
      temperature,
      max_tokens: maxTokens,
    };
    if (tools.length > 0) body.tools = tools;

    // Thinking control — LM Studio honors chat_template_kwargs.enable_thinking
    // for Qwen3-family models. Other models (DeepSeek-R1, QwQ) ignore the field
    // entirely; only the system-prompt directive injected in context-builder
    // provides any soft signal there.
    if (thinkingBudget === -1) {
      body.chat_template_kwargs = { enable_thinking: false };
    } else if (thinkingBudget && thinkingBudget > 0) {
      // Soft signal: keep template thinking on; hard cap is impossible on LM Studio,
      // so we rely on max_tokens + system prompt to bound the model's reasoning.
      body.chat_template_kwargs = { enable_thinking: true };
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') callbacks.onError(String(e));
      return;
    }

    if (!response.ok) {
      callbacks.onError(`HTTP ${response.status}`);
      return;
    }

    // Reuse same streaming logic as Ollama (same format)
    const reader = response.body?.getReader();
    if (!reader) { callbacks.onDone(); return; }

    const decoder = new TextDecoder();
    let buffer = '';
    const pendingToolCalls: Map<number, { id: string; name: string; args: string }> = new Map();

    // Track reasoning_content state for <think> tag synthesis
    let thinkOpen = false;
    let thinkClosed = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (!raw || raw === '[DONE]') continue;

          let parsed: Record<string, unknown>;
          try { parsed = JSON.parse(raw); } catch { continue; }

          const choice = (parsed.choices as Array<Record<string, unknown>>)?.[0];
          if (!choice) continue;
          const delta = choice.delta as Record<string, unknown> | undefined;
          if (!delta) continue;

          // Handle reasoning_content (LM Studio thinking tokens)
          const reasoningContent = (delta as Record<string, unknown>).reasoning_content as string | null;
          const content = delta.content as string | null;

          if (reasoningContent) {
            if (!thinkOpen) { callbacks.onChunk('<think>'); thinkOpen = true; }
            callbacks.onChunk(reasoningContent);
          } else if (content) {
            if (thinkOpen && !thinkClosed) { callbacks.onChunk('</think>'); thinkClosed = true; }
            callbacks.onChunk(content);
          }
          const toolCalls = delta.tool_calls as Array<Record<string, unknown>> | undefined;
          if (toolCalls) {
            for (const tc of toolCalls) {
              const idx = tc.index as number;
              if (!pendingToolCalls.has(idx)) {
                const fn = tc.function as Record<string, string>;
                pendingToolCalls.set(idx, { id: tc.id as string, name: fn.name ?? '', args: '' });
              }
              const fn = tc.function as Record<string, string> | undefined;
              if (fn?.arguments) pendingToolCalls.get(idx)!.args += fn.arguments;
            }
          }

          if (choice.finish_reason === 'tool_calls') {
            for (const tc of pendingToolCalls.values()) callbacks.onToolCall?.(tc);
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') callbacks.onError(String(e));
      return;
    } finally {
      reader.releaseLock();
    }

    callbacks.onDone();
  }

  async embed(texts: string[], model: string): Promise<number[][]> {
    const r = await fetch(`${this.baseUrl}/v1/embeddings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, input: texts }),
    });
    if (!r.ok) throw new Error('Embed failed');
    const data = await r.json() as { data: Array<{ embedding: number[] }> };
    return data.data.map(d => d.embedding);
  }
}

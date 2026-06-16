import type { ChatMessage, LLMModel, StreamCallbacks } from '../types';
import { LLMProvider } from './base';

export class OllamaProvider extends LLMProvider {
  async checkConnection(): Promise<boolean> {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 5000);
    try {
      const r = await fetch(`${this.baseUrl}/api/tags`, { signal: ctrl.signal });
      return r.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(t);
    }
  }

  async listModels(): Promise<LLMModel[]> {
    const r = await fetch(`${this.baseUrl}/api/tags`);
    if (!r.ok) throw new Error('Failed to list Ollama models');
    const data = await r.json() as { models: Array<{ name: string; details?: { families?: string[] } }> };
    return (data.models ?? []).map(m => {
      const families = m.details?.families ?? [];
      const supportsVision = families.some(f => ['clip', 'vision', 'llava'].includes(f.toLowerCase()));
      return {
        id: m.name,
        name: m.name,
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

    // Ollama: chat_template_kwargs.enable_thinking works for Qwen3-family models
    // (also accepts native "think": false in some recent versions).
    if (thinkingBudget === -1) {
      body.chat_template_kwargs = { enable_thinking: false };
      body.think = false;
    } else if (thinkingBudget && thinkingBudget > 0) {
      body.chat_template_kwargs = { enable_thinking: true };
      body.think = true;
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

    await this.streamResponse(response, callbacks);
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

  private async streamResponse(response: Response, callbacks: StreamCallbacks): Promise<void> {
    const reader = response.body?.getReader();
    if (!reader) { callbacks.onDone(); return; }

    const decoder = new TextDecoder();
    let buffer = '';
    const pendingToolCalls: Map<number, { id: string; name: string; args: string }> = new Map();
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
              if (fn?.arguments) {
                const existing = pendingToolCalls.get(idx)!;
                existing.args += fn.arguments;
              }
            }
          }

          if (choice.finish_reason === 'tool_calls') {
            for (const tc of pendingToolCalls.values()) {
              callbacks.onToolCall?.(tc);
            }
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
}

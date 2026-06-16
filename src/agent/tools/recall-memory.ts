import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class RecallMemoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'recall_memory',
    description: 'Kaydedilmiş hafıza girişlerini sorgular veya tümünü listeler.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Arama sorgusu (boş = tümü)' },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { query } = args as { query?: string };
    const entries = context.userMemory.search(query);
    if (entries.length === 0) return 'Hafızada kayıt bulunamadı.';
    return entries.map(e => `[${e.id.slice(0, 8)}] (${e.importance}) ${e.content}`).join('\n');
  }
}

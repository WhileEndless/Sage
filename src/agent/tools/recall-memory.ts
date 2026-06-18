import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class RecallMemoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'recall_memory',
    description: 'Queries saved memory entries or lists all of them.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query (empty = all)' },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { query } = args as { query?: string };
    const entries = context.userMemory.search(query);
    if (entries.length === 0) return 'No records found in memory.';
    return entries.map(e => `[${e.id.slice(0, 8)}] (${e.importance}) ${e.content}`).join('\n');
  }
}

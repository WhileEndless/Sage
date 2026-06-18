import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListFetchesTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_fetches',
    description:
      'Returns the list of responses fetched with fetch_url in this session (id, url, date). ' +
      'Use it to find which one to reprocess with query_fetch.',
    parameters: { type: 'object', properties: {} },
  };

  async execute(_args: unknown, context: ToolContext): Promise<string> {
    const entries = context.fetchCache.list();
    if (entries.length === 0) return 'No fetch_url calls have been made yet.';

    const lines = entries.map(e => {
      const ago = Math.round((Date.now() - e.fetchedAt) / 1000);
      const agoStr = ago < 60 ? `${ago}s` : ago < 3600 ? `${Math.round(ago / 60)}m` : `${Math.round(ago / 3600)}h`;
      const sizeKB = (e.raw.length / 1024).toFixed(1);
      return `- ${e.id}  (${agoStr} ago, ${sizeKB} KB, HTTP ${e.status})  ${e.url}`;
    });
    return `Previous fetch responses (newest first):\n${lines.join('\n')}\n\nTo query again: query_fetch(id, mode)`;
  }
}

import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { FetchUrlTool } from './fetch-url';

type Mode = 'text' | 'html' | 'markdown' | 'links' | 'metadata' | 'json';

export class QueryFetchTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'query_fetch',
    description:
      'Reprocesses a response previously obtained with fetch_url in a different mode ' +
      '(does not make a new network request). Example: if you first called fetch_url(url, mode="text") ' +
      'and read the content, then when asked to "also get the links" use query_fetch(id, mode="links") ' +
      'to extract the links from the same response. id is the ' +
      '"[id=fXXXXXX]" value at the start of the fetch_url output.',
    parameters: {
      type: 'object',
      properties: {
        id:   { type: 'string', description: 'The id of the previous fetch_url response (e.g. "fa1b2c3")' },
        mode: { type: 'string', description: 'Reprocessing mode', enum: ['text', 'html', 'markdown', 'links', 'metadata', 'json'] },
        maxLength: { type: 'number', description: 'Response character limit (default 12000)' },
      },
      required: ['id', 'mode'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { id, mode, maxLength = 12000 } = args as { id: string; mode: Mode; maxLength?: number };
    if (!id) return 'Error: id is required. Use the id at the start of the fetch_url output.';

    const entry = context.fetchCache.get(id);
    if (!entry) return `Error: id="${id}" not found (the cache may be full). Call fetch_url again.`;

    const url = new URL(entry.url);
    const fetchTool = new FetchUrlTool();
    return fetchTool.renderFromRaw(
      entry.raw,
      entry.contentType,
      entry.status,
      url,
      mode,
      maxLength,
      entry.id,
    );
  }
}

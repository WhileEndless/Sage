import { BaseTool, type ToolDefinition, type ToolContext } from '../agent/tools/base-tool';
import type { McpToolInfo } from './types';
import { sanitizeForLLM } from './schema-sanitize';

/**
 * Wraps an MCP server tool as a BaseTool so it can be registered with
 * the existing ToolExecutor and exposed to the LLM exactly like a
 * built-in tool. Names are namespaced as mcp__<server>__<tool>.
 */
export class McpToolAdapter extends BaseTool {
  readonly definition: ToolDefinition;

  constructor(private info: McpToolInfo) {
    super();
    const params = sanitizeForLLM(info.inputSchema) as ToolDefinition['parameters'];
    // Ensure shape conforms to the tool-call contract
    const safeParams: ToolDefinition['parameters'] = {
      type: 'object',
      properties: (params.properties as Record<string, unknown>) ?? {},
      required: Array.isArray(params.required) ? params.required as string[] : undefined,
    };

    const desc = info.description?.trim() || '(açıklama yok)';
    const truncDesc = desc.length > 200 ? desc.slice(0, 197) + '…' : desc;

    this.definition = {
      name: info.qualifiedName,
      description: `[${info.serverName}] ${truncDesc}`,
      parameters: safeParams,
    };
  }

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const result = await context.mcpManager.callTool(this.info.serverName, this.info.name, args);
    return result.text;
  }
}

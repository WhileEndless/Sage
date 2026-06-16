import type { BaseTool, ToolContext } from './tools/base-tool';
import type { VaultCheckpoint } from './vault-checkpoint';

export class ToolExecutor {
  private tools = new Map<string, BaseTool>();
  private checkpoint: VaultCheckpoint | null;

  constructor(checkpoint: VaultCheckpoint | null = null) {
    this.checkpoint = checkpoint;
  }

  register(tool: BaseTool): void {
    this.tools.set(tool.definition.name, tool);
  }

  unregister(name: string): void {
    this.tools.delete(name);
  }

  /** Replace all tools matching a name prefix with the new list. Used by
   *  MCP integration to refresh tools when servers come/go or change. */
  replaceByPrefix(prefix: string, newTools: BaseTool[]): void {
    for (const name of [...this.tools.keys()]) {
      if (name.startsWith(prefix)) this.tools.delete(name);
    }
    for (const t of newTools) this.tools.set(t.definition.name, t);
  }

  hasTool(name: string): boolean {
    return this.tools.has(name);
  }

  getDefinitions(): object[] {
    return [...this.tools.values()].map(tool => ({
      type: 'function',
      function: {
        name: tool.definition.name,
        description: tool.definition.description,
        parameters: tool.definition.parameters,
      },
    }));
  }

  async execute(name: string, argsJson: string, context: ToolContext): Promise<string> {
    const tool = this.tools.get(name);
    if (!tool) return `Hata: "${name}" aracı bulunamadı.`;

    let args: unknown;
    try {
      args = JSON.parse(argsJson);
    } catch {
      return `Hata: Geçersiz araç argümanları: ${argsJson}`;
    }

    // Create a vault checkpoint before any mutating operation
    if (this.checkpoint?.isMutating(name)) {
      await this.checkpoint.createCheckpoint(name);
    }

    try {
      return await tool.execute(args, context);
    } catch (e) {
      return `Hata: ${String(e)}`;
    }
  }
}

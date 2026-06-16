import type { BaseTool, ToolContext } from './tools/base-tool';

export class ToolExecutor {
  private tools = new Map<string, BaseTool>();

  register(tool: BaseTool): void {
    this.tools.set(tool.definition.name, tool);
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

    try {
      return await tool.execute(args, context);
    } catch (e) {
      return `Hata: ${String(e)}`;
    }
  }
}

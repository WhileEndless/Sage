import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ForgetMemoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'forget_memory',
    description: 'Belirtilen ID\'li hafıza girişini siler.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Silinecek hafıza giriş ID\'si (recall_memory\'den alınan)' },
      },
      required: ['id'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { id } = args as { id: string };
    const entries = context.userMemory.getAll();
    const entry = entries.find(e => e.id.startsWith(id));
    if (!entry) return `Hata: "${id}" ID\'li hafıza girişi bulunamadı.`;

    const result = await context.approvalQueue.enqueue({
      toolName: 'forget_memory',
      targetPath: id,
      description: `Hafıza siliniyor: "${entry.content}"`,
    });
    if (!result.approved) return 'Reddedildi.';

    await context.userMemory.remove(entry.id);
    return `Hafıza silindi: "${entry.content}"`;
  }
}

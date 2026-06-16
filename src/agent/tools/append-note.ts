import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class AppendNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'append_note',
    description: 'Bir notun sonuna metin ekler.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Not yolu' },
        content: { type: 'string', description: 'Eklenecek metin' },
      },
      required: ['path', 'content'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, content } = args as { path: string; content: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    const file = context.app.vault.getAbstractFileByPath(path) as TFile | null;
    if (!file) return `Hata: "${path}" bulunamadı.`;

    const existing = await context.app.vault.cachedRead(file);
    const newContent = existing + '\n' + content;

    if (this.needsApproval(path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'append_note',
        targetPath: path,
        description: 'Notun sonuna ekleme yapılıyor',
        oldContent: existing,
        newContent,
      });
      if (!result.approved) return 'Reddedildi.';
      await context.app.vault.modify(file, result.editedContent ?? newContent);
    } else {
      await context.app.vault.modify(file, newContent);
    }
    return `"${path}" dosyasına eklendi.`;
  }
}

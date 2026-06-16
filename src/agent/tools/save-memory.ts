import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import type { MemoryImportance } from '../../types';

export class SaveMemoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'save_memory',
    description: 'Kullanıcı hakkında önemli bir bilgiyi kalıcı hafızaya kaydeder.',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'Kaydedilecek bilgi' },
        importance: { type: 'string', description: 'Önem seviyesi', enum: ['high', 'medium', 'low'] },
        tags: { type: 'string', description: 'Virgülle ayrılmış etiketler' },
      },
      required: ['content'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { content, importance = 'medium', tags = '' } = args as {
      content: string; importance?: string; tags?: string;
    };
    const tagList = tags ? tags.split(',').map(t => t.trim()).filter(Boolean) : [];
    const entry = await context.userMemory.add(content, 'user-explicit', importance as MemoryImportance, tagList);
    return `Hatırlandı (ID: ${entry.id}): ${content}`;
  }
}

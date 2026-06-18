import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import type { MemoryImportance } from '../../types';

export class SaveMemoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'save_memory',
    description: 'Saves an important piece of information about the user to persistent memory.',
    parameters: {
      type: 'object',
      properties: {
        content: { type: 'string', description: 'Information to save' },
        importance: { type: 'string', description: 'Importance level', enum: ['high', 'medium', 'low'] },
        tags: { type: 'string', description: 'Comma-separated tags' },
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
    return `Remembered (ID: ${entry.id}): ${content}`;
  }
}

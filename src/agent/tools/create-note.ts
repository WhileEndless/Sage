import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class CreateNoteTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'create_note',
    description: 'Creates a new Obsidian note in the vault.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path of the note to create, relative to the vault (e.g. "Projects/new.md")' },
        content: { type: 'string', description: 'Initial content of the note' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, content = '' } = args as { path: string; content?: string };
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    if (context.app.vault.getAbstractFileByPath(path)) return `Error: "${path}" already exists.`;

    if (this.needsApproval(path, 'write', context)) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'create_note',
        targetPath: path,
        description: 'Creating new note',
        newContent: content,
      });
      if (!result.approved) return 'Operation rejected.';
    }

    await context.app.vault.create(path, content);
    return `"${path}" created.`;
  }
}

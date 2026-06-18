import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ForgetMemoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'forget_memory',
    description: 'Deletes the memory entry with the given ID.',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'ID of the memory entry to delete (obtained from recall_memory)' },
      },
      required: ['id'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { id } = args as { id: string };
    const entries = context.userMemory.getAll();
    const entry = entries.find(e => e.id.startsWith(id));
    if (!entry) return `Error: No memory entry found with ID "${id}".`;

    const result = await context.approvalQueue.enqueue({
      toolName: 'forget_memory',
      targetPath: id,
      description: `Deleting memory: "${entry.content}"`,
    });
    if (!result.approved) return 'Rejected.';

    await context.userMemory.remove(entry.id);
    return `Memory deleted: "${entry.content}"`;
  }
}

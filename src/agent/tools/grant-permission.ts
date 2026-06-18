import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import type { PermMode, OperationType } from '../../types';

export class GrantPermissionTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'grant_permission',
    description: 'Updates the permission mode for a folder or file pattern. Requires user approval.',
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Folder path or glob pattern (e.g. "Projects/**")' },
        readMode: { type: 'string', description: 'Read permission', enum: ['auto', 'ask-all', 'blocked'] },
        writeMode: { type: 'string', description: 'Write permission', enum: ['auto', 'ask-write', 'ask-all', 'read-only', 'blocked'] },
        deleteMode: { type: 'string', description: 'Delete permission', enum: ['auto', 'ask-all', 'blocked'] },
        persistent: { type: 'string', description: 'Save permanently (true/false)', enum: ['true', 'false'] },
      },
      required: ['pattern'],
    },
  };

  constructor(private savePermCallback: (pattern: string, readMode: PermMode, writeMode: PermMode, deleteMode: PermMode) => Promise<void>) {
    super();
  }

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { pattern, readMode = 'auto', writeMode = 'ask-write', deleteMode = 'ask-all', persistent = 'false' } = args as {
      pattern: string; readMode?: string; writeMode?: string; deleteMode?: string; persistent?: string;
    };

    const result = await context.approvalQueue.enqueue({
      toolName: 'grant_permission',
      targetPath: pattern,
      description: `Updating permissions: ${pattern} (read: ${readMode}, write: ${writeMode}, delete: ${deleteMode})`,
    });
    if (!result.approved) return 'Permission change rejected.';

    if (persistent === 'true') {
      await this.savePermCallback(pattern, readMode as PermMode, writeMode as PermMode, deleteMode as PermMode);
      return `Permanent permissions updated for "${pattern}".`;
    } else {
      context.permissionManager.grantSession(pattern, 'read', readMode as PermMode);
      context.permissionManager.grantSession(pattern, 'write', writeMode as PermMode);
      context.permissionManager.grantSession(pattern, 'delete', deleteMode as PermMode);
      return `Session permissions updated for "${pattern}".`;
    }
  }
}

import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class RestoreFileVersionTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'restore_file_version',
    description:
      'Restores a note to a previous version. First find the commit hash with list_file_history. ' +
      'BEFORE restoring, the current state is automatically saved as a new checkpoint, ' +
      'so the user can also go "forward" again.',
    parameters: {
      type: 'object',
      properties: {
        path:   { type: 'string', description: 'Note path' },
        commit: { type: 'string', description: 'Commit hash to revert to (from list_file_history)' },
      },
      required: ['path', 'commit'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, commit } = args as { path: string; commit: string };
    if (!path || !commit) return 'Error: path and commit are required.';
    if (!context.vaultCheckpoint.isAvailable()) {
      return 'The vault git repository is not ready.';
    }

    // Permission check — restore is a write
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    // Approval — show what's happening
    const result = await context.approvalQueue.enqueue({
      toolName: 'restore_file_version',
      targetPath: path,
      description: `"${path}" → will be reverted to version ${commit.slice(0, 7)} (current state is backed up)`,
    });
    if (!result.approved) return 'Restore rejected.';

    const out = await context.vaultCheckpoint.restoreFileVersion(path, commit);
    return out.message;
  }
}

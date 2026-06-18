import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListFileHistoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_file_history',
    description:
      'Lists the past versions (git commits) of a note. For requests like "undo", "revert to previous", ' +
      '"restore this note to an earlier state", "undo the change", call this first, then ' +
      'ask the user which version to revert to and apply it with restore_file_version.',
    parameters: {
      type: 'object',
      properties: {
        path:  { type: 'string', description: 'Note path (e.g. "Notes/journal.md")' },
        limit: { type: 'number', description: 'Max. number of versions to show (default 10)' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, limit = 10 } = args as { path: string; limit?: number };
    if (!path) return 'Error: path parameter is required.';
    if (!context.vaultCheckpoint.isAvailable()) {
      return 'Vault git repository is not ready. The version history system is currently unavailable.';
    }
    const history = await context.vaultCheckpoint.listFileHistory(path, Math.min(Math.max(1, limit), 30));
    if (history.length === 0) {
      return `No past versions for "${path}" (no changes recorded yet, or the file was not found).`;
    }
    const lines = history.map((h, i) => {
      const marker = h.isCurrentVersion ? '● current' : '○';
      return `${i + 1}. ${marker}  ${h.commit}  —  ${h.relativeDate}  —  ${h.message}`;
    });
    return (
      `"${path}" — ${history.length} versions (newest first):\n\n${lines.join('\n')}\n\n` +
      `To restore: restore_file_version(path="${path}", commit="<hash>")`
    );
  }
}

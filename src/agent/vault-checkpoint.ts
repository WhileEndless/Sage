import { exec } from 'child_process';
import type { App } from 'obsidian';

const MUTATING_TOOLS = new Set([
  'write_note',
  'create_note',
  'append_note',
  'delete_note',
  'move_note',
  'create_folder',
  'rename_folder',
  'delete_folder',
  'insert_at_cursor',
  'replace_selection',
]);

export class VaultCheckpoint {
  private vaultPath: string | null = null;

  constructor(app: App) {
    this.vaultPath = (app.vault.adapter as { basePath?: string }).basePath ?? null;
  }

  isMutating(toolName: string): boolean {
    return MUTATING_TOOLS.has(toolName);
  }

  async createCheckpoint(toolName: string): Promise<void> {
    if (!this.vaultPath) return;

    const run = (cmd: string): Promise<string> =>
      new Promise(resolve => {
        exec(cmd, { cwd: this.vaultPath!, timeout: 15_000 }, (err, stdout) => {
          resolve(err ? '' : (stdout ?? ''));
        });
      });

    try {
      // Check if this is already a git repo
      const gitDir = await run('git rev-parse --git-dir 2>/dev/null');
      if (!gitDir.trim()) {
        // First time — init the repo with current state
        await run('git init');
        await run('git config user.email "vault@local"');
        await run('git config user.name "Vault"');
        const hasFiles = await run('git status --porcelain');
        if (hasFiles.trim()) {
          await run('git add -A && git commit -m "vault: ilk checkpoint"');
        }
        return;
      }

      // Check for unstaged changes
      const status = await run('git status --porcelain');
      if (!status.trim()) return;

      const now = new Date().toLocaleString('tr-TR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
      const msg = `checkpoint: ${toolName} öncesi [${now}]`;
      await run(`git add -A && git commit -m "${msg.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
    } catch {
      // Checkpoint failures are always non-fatal
    }
  }
}

import { exec } from 'child_process';
import type { App } from 'obsidian';

export interface FileHistoryEntry {
  commit: string;       // short hash (7 chars)
  fullCommit: string;   // full hash
  date: string;         // localized "2026-06-16 14:32"
  relativeDate: string; // "2 saat önce"
  message: string;      // commit message
  isCurrentVersion?: boolean;
}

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

  isAvailable(): boolean {
    return !!this.vaultPath;
  }

  getVaultPath(): string | null {
    return this.vaultPath;
  }

  isMutating(toolName: string): boolean {
    return MUTATING_TOOLS.has(toolName);
  }

  private run(cmd: string): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    return new Promise(resolve => {
      if (!this.vaultPath) return resolve({ ok: false, stdout: '', stderr: 'no vault path' });
      exec(cmd, { cwd: this.vaultPath, timeout: 15_000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout, stderr) => {
        resolve({ ok: !err, stdout: stdout ?? '', stderr: stderr ?? '' });
      });
    });
  }

  private async ensureRepo(): Promise<boolean> {
    if (!this.vaultPath) return false;
    const { stdout } = await this.run('git rev-parse --git-dir');
    if (stdout.trim()) return true;
    await this.run('git init');
    await this.run('git config user.email "vault@local"');
    await this.run('git config user.name "Vault"');
    const status = await this.run('git status --porcelain');
    if (status.stdout.trim()) {
      await this.run('git add -A');
      await this.run('git commit -m "vault: ilk checkpoint"');
    }
    return true;
  }

  async createCheckpoint(toolName: string, hint?: string): Promise<void> {
    if (!this.vaultPath) return;
    try {
      await this.ensureRepo();
      const { stdout: status } = await this.run('git status --porcelain');
      if (!status.trim()) return;
      const now = new Date().toLocaleString('tr-TR', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      });
      const label = hint ? `${toolName} • ${hint}` : toolName;
      const msg = `checkpoint: ${label} öncesi [${now}]`;
      await this.run('git add -A');
      await this.run(`git commit -m "${msg.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`);
    } catch { /* non-fatal */ }
  }

  /** List commits affecting one file (newest first), up to `limit`. */
  async listFileHistory(filePath: string, limit = 20): Promise<FileHistoryEntry[]> {
    if (!this.vaultPath) return [];
    try {
      await this.ensureRepo();
      const SEP = '\x1f';
      const fmt = `%H${SEP}%h${SEP}%ai${SEP}%ar${SEP}%s`;
      const safePath = filePath.replace(/"/g, '\\"');
      const cmd = `git log -n ${limit} --pretty=format:"${fmt}" -- "${safePath}"`;
      const { stdout } = await this.run(cmd);
      const lines = stdout.trim().split('\n').filter(Boolean);
      return lines.map((line, idx) => {
        const [fullCommit, commit, dateRaw, relativeDate, ...rest] = line.split(SEP);
        return {
          fullCommit,
          commit,
          date: dateRaw?.slice(0, 16).replace('T', ' ') ?? '',
          relativeDate: relativeDate ?? '',
          message: rest.join(SEP),
          isCurrentVersion: idx === 0,
        };
      });
    } catch {
      return [];
    }
  }

  /** Read a file's content at a specific commit (for diff preview). */
  async readFileAtCommit(filePath: string, commit: string): Promise<string | null> {
    if (!this.vaultPath) return null;
    const safePath = filePath.replace(/"/g, '\\"');
    const safeCommit = commit.replace(/[^a-fA-F0-9]/g, '');
    if (!safeCommit) return null;
    const { ok, stdout } = await this.run(`git show ${safeCommit}:"${safePath}"`);
    return ok ? stdout : null;
  }

  /**
   * Restore a single file to its state at `commit`. Before doing so, takes a
   * fresh checkpoint of the current state so the user can go forward again.
   * Returns ok=true on success, with a description for the result message.
   */
  async restoreFileVersion(filePath: string, commit: string): Promise<{ ok: boolean; message: string }> {
    if (!this.vaultPath) return { ok: false, message: 'Vault yolu okunamadı.' };
    try {
      await this.ensureRepo();

      // First: snapshot current state so this is reversible (forward)
      const status = await this.run('git status --porcelain');
      if (status.stdout.trim()) {
        const now = new Date().toLocaleString('tr-TR');
        await this.run('git add -A');
        await this.run(`git commit -m "checkpoint: restore_file_version öncesi [${now}]"`);
      }

      // Verify file existed at that commit
      const safePath = filePath.replace(/"/g, '\\"');
      const safeCommit = commit.replace(/[^a-fA-F0-9]/g, '');
      if (!safeCommit) return { ok: false, message: 'Geçersiz commit hash.' };

      const showCheck = await this.run(`git cat-file -e ${safeCommit}:"${safePath}"`);
      if (!showCheck.ok) {
        return { ok: false, message: `"${filePath}" o commit'te yok veya farklı yolda.` };
      }

      // Restore the file from that commit into the working tree
      const restore = await this.run(`git checkout ${safeCommit} -- "${safePath}"`);
      if (!restore.ok) return { ok: false, message: `Geri yükleme hatası: ${restore.stderr.trim()}` };

      // Commit the restored state as a new checkpoint (forward history preserved)
      const now2 = new Date().toLocaleString('tr-TR');
      await this.run('git add -A');
      await this.run(`git commit -m "restore: ${filePath} → ${safeCommit.slice(0, 7)} [${now2}]"`);

      return { ok: true, message: `"${filePath}" ${safeCommit.slice(0, 7)} sürümüne döndürüldü. Geri-ileri için yeni checkpoint kaydedildi.` };
    } catch (e) {
      return { ok: false, message: 'İstek başarısız: ' + String(e) };
    }
  }
}

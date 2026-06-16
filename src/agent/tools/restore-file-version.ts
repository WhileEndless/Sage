import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class RestoreFileVersionTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'restore_file_version',
    description:
      'Bir notu önceki bir sürümüne döndürür. Önce list_file_history ile commit hash\'i bul. ' +
      'Geri yüklemeden ÖNCE mevcut durum otomatik olarak yeni bir checkpoint olarak kaydedilir, ' +
      'böylece kullanıcı "ileri" yönde de geri dönebilir.',
    parameters: {
      type: 'object',
      properties: {
        path:   { type: 'string', description: 'Not yolu' },
        commit: { type: 'string', description: 'Geri dönülecek commit hash (list_file_history\'den)' },
      },
      required: ['path', 'commit'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, commit } = args as { path: string; commit: string };
    if (!path || !commit) return 'Hata: path ve commit zorunlu.';
    if (!context.vaultCheckpoint.isAvailable()) {
      return 'Vault git deposu hazır değil.';
    }

    // Permission check — restore is a write
    const perm = await this.checkPermission(path, 'write', context);
    if (!perm.allowed) return perm.reason!;

    // Approval — show what's happening
    const result = await context.approvalQueue.enqueue({
      toolName: 'restore_file_version',
      targetPath: path,
      description: `"${path}" → ${commit.slice(0, 7)} sürümüne döndürülecek (mevcut durum yedeklenir)`,
    });
    if (!result.approved) return 'Geri yükleme reddedildi.';

    const out = await context.vaultCheckpoint.restoreFileVersion(path, commit);
    return out.message;
  }
}

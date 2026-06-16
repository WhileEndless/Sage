import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListFileHistoryTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_file_history',
    description:
      'Bir notun geçmiş sürümlerini (git commit\'leri) listeler. "Geri al", "önceki haline döndür", ' +
      '"şu notu eski haline getir", "değişikliği geri al" gibi isteklerde önce bunu çağır, sonra ' +
      'kullanıcıya hangi sürüme döneceğini sor ve restore_file_version ile uygula.',
    parameters: {
      type: 'object',
      properties: {
        path:  { type: 'string', description: 'Not yolu (örn. "Notlar/günlük.md")' },
        limit: { type: 'number', description: 'Maks. kaç sürüm gösterilecek (varsayılan 10)' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path, limit = 10 } = args as { path: string; limit?: number };
    if (!path) return 'Hata: path parametresi gerekli.';
    if (!context.vaultCheckpoint.isAvailable()) {
      return 'Vault git deposu hazır değil. Geçmiş sürüm sistemi şu anda kullanılamıyor.';
    }
    const history = await context.vaultCheckpoint.listFileHistory(path, Math.min(Math.max(1, limit), 30));
    if (history.length === 0) {
      return `"${path}" için geçmiş sürüm yok (henüz değişiklik kaydedilmemiş veya dosya bulunamadı).`;
    }
    const lines = history.map((h, i) => {
      const marker = h.isCurrentVersion ? '● şu anki' : '○';
      return `${i + 1}. ${marker}  ${h.commit}  —  ${h.relativeDate}  —  ${h.message}`;
    });
    return (
      `"${path}" — ${history.length} sürüm (en yeni önce):\n\n${lines.join('\n')}\n\n` +
      `Geri yüklemek için: restore_file_version(path="${path}", commit="<hash>")`
    );
  }
}

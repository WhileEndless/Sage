import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListSkillsTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_skills',
    description:
      'Kullanıcının yüklü becerilerinin (skills) listesini döndürür: ad, açıklama, etiketler. ' +
      'Bir görev için özel yönerge gerekirse önce bu listeyi gör, ardından read_skill ile detay yükle. ' +
      'Özellikle: özetleme, çeviri, görev çıkarma, format dönüştürme gibi tekrarlayan işler için.',
    parameters: { type: 'object', properties: {} },
  };

  async execute(_args: unknown, context: ToolContext): Promise<string> {
    const skills = await context.skillLoader.list();
    if (skills.length === 0) {
      return 'Yüklü beceri yok. Ayarlardan "Varsayılanları Yükle" ile başlayabilirsin.';
    }
    const lines = skills.map(s => {
      const tags = s.tags.length ? ` [${s.tags.join(', ')}]` : '';
      return `- ${s.name}${tags} — ${s.description}`;
    });
    return `Mevcut beceriler (${skills.length}):\n${lines.join('\n')}\n\nDetay için: read_skill(name="<ad>")`;
  }
}

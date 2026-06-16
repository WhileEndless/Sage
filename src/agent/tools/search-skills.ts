import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class SearchSkillsTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'search_skills',
    description:
      'Becerileri (skills) sorguya veya etikete göre filtreler. Çok sayıda beceri olduğunda ' +
      'list_skills yerine bunu kullan. query metni isim/açıklama/etiket içinde aranır.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Aranacak metin (boş bırakılırsa sadece tag filtresi uygulanır)' },
        tag:   { type: 'string', description: 'Sadece bu etikete sahip becerileri döndür' },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { query = '', tag = '' } = args as { query?: string; tag?: string };
    const results = await context.skillLoader.search(query, tag);
    if (results.length === 0) {
      return `Eşleşme yok${query ? ` (sorgu: "${query}")` : ''}${tag ? ` (etiket: "${tag}")` : ''}.`;
    }
    const lines = results.map(s => {
      const tags = s.tags.length ? ` [${s.tags.join(', ')}]` : '';
      return `- ${s.name}${tags} — ${s.description}`;
    });
    return `${results.length} sonuç:\n${lines.join('\n')}\n\nDetay için: read_skill(name="<ad>")`;
  }
}

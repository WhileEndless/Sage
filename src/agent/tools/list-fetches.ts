import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListFetchesTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_fetches',
    description:
      'Bu oturumda fetch_url ile alınmış yanıtların listesini döndürür (id, url, tarih). ' +
      'Hangisini query_fetch ile yeniden işleyeceğini bulmak için kullan.',
    parameters: { type: 'object', properties: {} },
  };

  async execute(_args: unknown, context: ToolContext): Promise<string> {
    const entries = context.fetchCache.list();
    if (entries.length === 0) return 'Henüz fetch_url çağrısı yapılmamış.';

    const lines = entries.map(e => {
      const ago = Math.round((Date.now() - e.fetchedAt) / 1000);
      const agoStr = ago < 60 ? `${ago}s` : ago < 3600 ? `${Math.round(ago / 60)}dk` : `${Math.round(ago / 3600)}sa`;
      const sizeKB = (e.raw.length / 1024).toFixed(1);
      return `- ${e.id}  (${agoStr} önce, ${sizeKB} KB, HTTP ${e.status})  ${e.url}`;
    });
    return `Önceki fetch yanıtları (en yeni önce):\n${lines.join('\n')}\n\nYeniden sorgulamak için: query_fetch(id, mode)`;
  }
}

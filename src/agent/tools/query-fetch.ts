import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { FetchUrlTool } from './fetch-url';

type Mode = 'text' | 'html' | 'markdown' | 'links' | 'metadata' | 'json';

export class QueryFetchTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'query_fetch',
    description:
      'Daha önce fetch_url ile alınmış bir yanıtı tekrar farklı modda işler ' +
      '(ağa yeniden istek atmaz). Örnek: önce fetch_url(url, mode="text") çağırıp ' +
      'içeriği okudun, sonra "linkleri de getir" denirse query_fetch(id, mode="links") ' +
      'ile aynı yanıtın linklerini çıkar. id, fetch_url çıktısının başındaki ' +
      '"[id=fXXXXXX]" değeridir.',
    parameters: {
      type: 'object',
      properties: {
        id:   { type: 'string', description: 'Önceki fetch_url yanıtının id\'si (örn. "fa1b2c3")' },
        mode: { type: 'string', description: 'Yeniden işleme modu', enum: ['text', 'html', 'markdown', 'links', 'metadata', 'json'] },
        maxLength: { type: 'number', description: 'Yanıt karakter limiti (varsayılan 12000)' },
      },
      required: ['id', 'mode'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { id, mode, maxLength = 12000 } = args as { id: string; mode: Mode; maxLength?: number };
    if (!id) return 'Hata: id zorunlu. fetch_url çıktısının başındaki id\'yi kullan.';

    const entry = context.fetchCache.get(id);
    if (!entry) return `Hata: id="${id}" bulunamadı (önbellek dolu olabilir). Yeniden fetch_url çağır.`;

    const url = new URL(entry.url);
    const fetchTool = new FetchUrlTool();
    return fetchTool.renderFromRaw(
      entry.raw,
      entry.contentType,
      entry.status,
      url,
      mode,
      maxLength,
      entry.id,
    );
  }
}

import { requestUrl } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

const SSRF_BLOCKED = ['localhost', '127.', '10.', '192.168.', '172.16.', '169.254.', '::1', 'file://'];

export class FetchUrlTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'fetch_url',
    description: 'Belirtilen URL\'e HTTP isteği atar ve yanıtı döndürür. Dahili ağ adresleri engellenir.',
    parameters: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'İstek atılacak URL (https:// ile başlamalı)' },
        method: { type: 'string', description: 'HTTP metodu', enum: ['GET', 'POST'] },
        body: { type: 'string', description: 'POST gövdesi (opsiyonel)' },
        extractText: { type: 'string', description: 'HTML\'den metin çıkar (true/false)', enum: ['true', 'false'] },
      },
      required: ['url'],
    },
  };

  private requestTimestamps: number[] = [];

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { url, method = 'GET', body, extractText = 'false' } = args as {
      url: string; method?: string; body?: string; extractText?: string;
    };

    // SSRF protection
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      if (SSRF_BLOCKED.some(blocked => host.includes(blocked) || url.toLowerCase().startsWith(blocked))) {
        return 'Hata: Dahili ağ adresleri engellendi.';
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return 'Hata: Sadece http/https protokolü destekleniyor.';
      }
    } catch {
      return 'Hata: Geçersiz URL.';
    }

    // Allowed/blocked pattern check
    const { allowedUrlPatterns, blockedUrlPatterns, fetchMode } = context.settings;
    if (blockedUrlPatterns.some(p => url.includes(p))) return 'Hata: Bu URL engellendi.';
    const isAllowed = allowedUrlPatterns.length === 0 || allowedUrlPatterns.some(p => this.matchPattern(url, p));

    if (fetchMode === 'blocked') return 'Hata: HTTP istekleri engellendi.';
    if (fetchMode !== 'auto' || !isAllowed) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'fetch_url',
        targetPath: url,
        description: `${method} ${url}`,
      });
      if (!result.approved) return 'İstek reddedildi.';
    }

    // Rate limiting
    const now = Date.now();
    this.requestTimestamps = this.requestTimestamps.filter(t => now - t < 60000);
    if (this.requestTimestamps.length >= context.settings.maxFetchPerMinute) {
      return 'Hata: Dakika başına maksimum istek sayısı aşıldı.';
    }
    this.requestTimestamps.push(now);

    try {
      const response = await requestUrl({
        url,
        method,
        body: body ?? undefined,
        headers: { 'User-Agent': 'Obsidian-LLM-Assistant/1.0' },
        throw: false,
      });

      if (response.status >= 400) return `Hata: HTTP ${response.status}`;

      const text = response.text;
      if (extractText === 'true') return this.extractTextFromHtml(text).slice(0, 8000);
      return text.slice(0, 8000);
    } catch (e) {
      return `Hata: ${String(e)}`;
    }
  }

  private extractTextFromHtml(html: string): string {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  private matchPattern(url: string, pattern: string): boolean {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(escaped).test(url);
  }
}

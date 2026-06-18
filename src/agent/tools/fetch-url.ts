import { requestUrl } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

const SSRF_BLOCKED = ['localhost', '127.', '10.', '192.168.', '172.16.', '169.254.', '::1', 'file://'];

type Mode = 'auto' | 'text' | 'html' | 'markdown' | 'links' | 'metadata' | 'json';

export class FetchUrlTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'fetch_url',
    description:
      'Sends an HTTP request to a URL and returns the response in a processable form. ' +
      'Choose the output type with the mode parameter: ' +
      '"text" (HTML stripped to plain text — default, for news/articles), ' +
      '"markdown" (converted to markdown, preserving headings/links/lists), ' +
      '"links" (only all links on the page — text + href), ' +
      '"metadata" (page metadata such as title, description, og:image), ' +
      '"json" (parses if Content-Type is application/json), ' +
      '"html" (raw HTML — for debugging only), ' +
      '"auto" (chooses based on Content-Type).',
    parameters: {
      type: 'object',
      properties: {
        url:     { type: 'string', description: 'URL to request (http/https)' },
        mode:    { type: 'string', description: 'Output mode', enum: ['auto', 'text', 'html', 'markdown', 'links', 'metadata', 'json'] },
        method:  { type: 'string', description: 'HTTP method (default GET)', enum: ['GET', 'POST', 'PUT', 'DELETE'] },
        body:    { type: 'string', description: 'Request body (for POST/PUT)' },
        headers: { type: 'object', description: 'Additional HTTP headers (Authorization, etc.)' },
        maxLength: { type: 'number', description: 'Response character limit (default 12000)' },
      },
      required: ['url'],
    },
  };

  private requestTimestamps: number[] = [];

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const {
      url,
      mode = 'auto' as Mode,
      method = 'GET',
      body,
      headers = {},
      maxLength = 12000,
    } = args as {
      url: string;
      mode?: Mode;
      method?: string;
      body?: string;
      headers?: Record<string, string>;
      maxLength?: number;
    };

    // ── Validation ──────────────────────────────────────────────
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url);
    } catch {
      return 'Error: Invalid URL.';
    }
    const host = parsedUrl.hostname.toLowerCase();
    if (SSRF_BLOCKED.some(b => host.includes(b) || url.toLowerCase().startsWith(b))) {
      return 'Error: Internal network addresses are blocked.';
    }
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return 'Error: Only http/https is supported.';
    }

    // ── Permissions ─────────────────────────────────────────────
    const { allowedUrlPatterns, blockedUrlPatterns, fetchMode } = context.settings;
    if (blockedUrlPatterns.some(p => url.includes(p))) return 'Error: This URL is blocked.';
    const isAllowed = allowedUrlPatterns.length === 0 || allowedUrlPatterns.some(p => this.matchPattern(url, p));
    if (fetchMode === 'blocked') return 'Error: HTTP requests are blocked.';
    if (fetchMode !== 'auto' || !isAllowed) {
      const result = await context.approvalQueue.enqueue({
        toolName: 'fetch_url',
        targetPath: url,
        description: `${method} ${url}`,
      });
      if (!result.approved) return 'Request rejected.';
    }

    // ── Rate limit ──────────────────────────────────────────────
    const now = Date.now();
    this.requestTimestamps = this.requestTimestamps.filter(t => now - t < 60_000);
    if (this.requestTimestamps.length >= context.settings.maxFetchPerMinute) {
      return 'Error: Maximum requests per minute exceeded.';
    }
    this.requestTimestamps.push(now);

    // ── Request ─────────────────────────────────────────────────
    let response: Awaited<ReturnType<typeof requestUrl>>;
    try {
      response = await requestUrl({
        url,
        method,
        body: body ?? undefined,
        headers: {
          'User-Agent': 'Sage/0.1.0',
          ...headers,
        },
        throw: false,
      });
    } catch (e) {
      return `Error: ${String(e)}`;
    }

    const status = response.status;
    const contentType = (response.headers?.['content-type'] ?? response.headers?.['Content-Type'] ?? '').toLowerCase();
    const text = response.text ?? '';

    // Cache raw response so the AI / user can re-query with query_fetch
    const cacheId = context.fetchCache.add(parsedUrl.href, text, contentType, status);

    if (status >= 400) {
      const preview = this.squeezeWhitespace(text.slice(0, 500));
      return `[id=${cacheId}] HTTP ${status} error\nContent-Type: ${contentType || '(unknown)'}\n\n${preview}`;
    }

    return this.renderFromRaw(text, contentType, status, parsedUrl, mode, maxLength, cacheId);
  }

  /** Render a cached or fresh raw response in the requested mode. */
  renderFromRaw(
    raw: string,
    contentType: string,
    status: number,
    parsedUrl: URL,
    mode: Mode,
    maxLength: number,
    cacheId: string,
  ): string {
    let actualMode: Mode = mode;
    if (mode === 'auto') {
      if (contentType.includes('application/json')) actualMode = 'json';
      else actualMode = 'text';
    }

    let payload = '';
    switch (actualMode) {
      case 'html':     payload = raw; break;
      case 'text':     payload = this.htmlToText(raw); break;
      case 'markdown': payload = this.htmlToMarkdown(raw, parsedUrl); break;
      case 'links':    payload = this.extractLinks(raw, parsedUrl); break;
      case 'metadata': payload = this.extractMetadata(raw, parsedUrl); break;
      case 'json':
        try { payload = JSON.stringify(JSON.parse(raw), null, 2); }
        catch { payload = raw; }
        break;
      default: payload = raw;
    }

    // Aggressive whitespace squeeze — small models waste tokens on padding
    payload = this.squeezeWhitespace(payload);

    const trimmed = payload.length > maxLength
      ? payload.slice(0, maxLength) + `\n\n… (${this.fmtBytes(payload.length - maxLength)} truncated — try a different mode with query_fetch)`
      : payload;

    const header =
      `[id=${cacheId}]  HTTP ${status} · ${contentType || 'unknown'} · ${this.fmtBytes(raw.length)} (${actualMode})\n` +
      `${parsedUrl.href}\n` +
      `To query the same response again: query_fetch(id="${cacheId}", mode="...")\n\n`;

    return header + trimmed;
  }

  /**
   * Collapse runs of whitespace that waste tokens but carry no info:
   * - multiple blank lines → one blank line
   * - lines with only whitespace → empty
   * - 3+ spaces → 1 space
   * - leading/trailing whitespace on lines stripped
   */
  private squeezeWhitespace(s: string): string {
    return s
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .split('\n')
      .map(line => line.trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  // ── HTML processing ───────────────────────────────────────────

  /** Pull just the readable text out of HTML — strips scripts/styles/comments/tags. */
  private htmlToText(html: string): string {
    let s = this.stripNoise(html);
    s = s.replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n');
    s = s.replace(/<br\s*\/?\s*>/gi, '\n');
    s = s.replace(/<li[^>]*>/gi, '\n- ');
    s = s.replace(/<[^>]+>/g, ' ');
    s = this.decodeEntities(s);
    s = s.replace(/[ \t]+/g, ' ');
    s = s.replace(/\n[ \t]+/g, '\n');
    s = s.replace(/\n{3,}/g, '\n\n');
    return s.trim();
  }

  /** Convert HTML to markdown — keeps headings, links, lists, code blocks. */
  private htmlToMarkdown(html: string, base: URL): string {
    let s = this.stripNoise(html);

    // Headings
    s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, body) => {
      const text = this.decodeEntities(body.replace(/<[^>]+>/g, '').trim());
      return `\n\n${'#'.repeat(Number(n))} ${text}\n\n`;
    });

    // Code blocks
    s = s.replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, body) => {
      const text = this.decodeEntities(body.replace(/<[^>]+>/g, ''));
      return `\n\n\`\`\`\n${text.trim()}\n\`\`\`\n\n`;
    });
    s = s.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, body) =>
      `\`${this.decodeEntities(body.replace(/<[^>]+>/g, ''))}\``,
    );

    // Inline emphasis
    s = s.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, body) => `**${this.decodeEntities(body)}**`);
    s = s.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, (_, _t, body) => `*${this.decodeEntities(body)}*`);

    // Links — resolve relative URLs
    s = s.replace(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, body) => {
      const text = this.decodeEntities(body.replace(/<[^>]+>/g, '').trim());
      const abs = this.resolveUrl(href, base);
      if (!text) return `<${abs}>`;
      return `[${text}](${abs})`;
    });

    // Images
    s = s.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*>/gi,
      (_, src, alt) => `![${alt}](${this.resolveUrl(src, base)})`);
    s = s.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi,
      (_, src) => `![](${this.resolveUrl(src, base)})`);

    // Lists
    s = s.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, body) => {
      const text = this.decodeEntities(body.replace(/<[^>]+>/g, '').trim());
      return `\n- ${text}`;
    });

    // Block tags → newlines
    s = s.replace(/<\/(p|div|section|article|tr|h[1-6])>/gi, '\n\n');
    s = s.replace(/<br\s*\/?\s*>/gi, '\n');

    // Strip remaining tags
    s = s.replace(/<[^>]+>/g, '');
    s = this.decodeEntities(s);

    // Clean whitespace
    s = s.replace(/[ \t]+/g, ' ');
    s = s.replace(/\n[ \t]+/g, '\n');
    s = s.replace(/\n{3,}/g, '\n\n');
    return s.trim();
  }

  /** All <a href> links with their visible text. */
  private extractLinks(html: string, base: URL): string {
    const lines: string[] = [];
    const seen = new Set<string>();
    const re = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      const href = m[1];
      if (href.startsWith('#') || href.startsWith('javascript:')) continue;
      const abs = this.resolveUrl(href, base);
      if (seen.has(abs)) continue;
      seen.add(abs);
      const text = this.decodeEntities(m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
      lines.push(text ? `${text} → ${abs}` : abs);
    }
    return lines.length === 0 ? '(no links found)' : lines.join('\n');
  }

  /** title, description, og:* and twitter:* tags. */
  private extractMetadata(html: string, base: URL): string {
    const head = html.match(/<head[\s\S]*?<\/head>/i)?.[0] ?? html;
    const out: Record<string, string> = {};

    const titleMatch = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (titleMatch) out.title = this.decodeEntities(titleMatch[1].trim());

    const metaRe = /<meta\s+([^>]+)>/gi;
    let m: RegExpExecArray | null;
    while ((m = metaRe.exec(head)) !== null) {
      const attrs = m[1];
      const name = attrs.match(/(?:name|property|itemprop)=["']([^"']+)["']/i)?.[1];
      const content = attrs.match(/content=["']([^"']+)["']/i)?.[1];
      if (!name || !content) continue;
      const k = name.toLowerCase();
      if (k.startsWith('og:') || k.startsWith('twitter:') || ['description', 'keywords', 'author', 'robots'].includes(k)) {
        out[k] = this.decodeEntities(content);
      }
    }

    const canonical = head.match(/<link\s+[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)?.[1];
    if (canonical) out.canonical = this.resolveUrl(canonical, base);

    if (Object.keys(out).length === 0) return '(no metadata found)';
    return Object.entries(out).map(([k, v]) => `${k}: ${v}`).join('\n');
  }

  // ── helpers ───────────────────────────────────────────────────

  private stripNoise(html: string): string {
    return html
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
      .replace(/<svg[\s\S]*?<\/svg>/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
  }

  private decodeEntities(s: string): string {
    return s
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));
  }

  private resolveUrl(href: string, base: URL): string {
    try { return new URL(href, base).toString(); } catch { return href; }
  }

  private fmtBytes(n: number): string {
    if (n < 1024) return `${n} char`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kchar`;
    return `${(n / 1024 / 1024).toFixed(1)} Mchar`;
  }

  private matchPattern(url: string, pattern: string): boolean {
    const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(escaped).test(url);
  }
}

import type { App, TFile } from 'obsidian';

const MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

export class VisionHelper {
  static getMimeType(ext: string): string {
    return MIME_MAP[ext.toLowerCase()] ?? 'image/jpeg';
  }

  static async noteImageToBase64(app: App, imagePath: string): Promise<string | null> {
    try {
      const buffer = await app.vault.adapter.readBinary(imagePath);
      const ext = imagePath.split('.').pop() ?? 'jpg';
      const mime = this.getMimeType(ext);
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
      const b64 = btoa(binary);
      return `data:${mime};base64,${b64}`;
    } catch {
      return null;
    }
  }

  static extractImagePaths(content: string, app: App, currentFile: TFile): string[] {
    const paths: string[] = [];
    const wikiRe = /!\[\[([^\]]+)\]\]/g;
    const mdRe = /!\[.*?\]\(([^)]+)\)/g;

    let m: RegExpExecArray | null;
    while ((m = wikiRe.exec(content)) !== null) {
      const target = m[1].split('|')[0].trim();
      const resolved = app.metadataCache.getFirstLinkpathDest(target, currentFile.path);
      if (resolved && MIME_MAP[resolved.extension.toLowerCase()]) {
        paths.push(resolved.path);
      }
    }
    while ((m = mdRe.exec(content)) !== null) {
      const src = m[1];
      if (!src.startsWith('http')) {
        const resolved = app.metadataCache.getFirstLinkpathDest(src, currentFile.path);
        if (resolved && MIME_MAP[resolved.extension.toLowerCase()]) {
          paths.push(resolved.path);
        }
      }
    }
    return [...new Set(paths)];
  }
}

import type { App } from 'obsidian';
import type { StyleProfile } from '../types';

export class StyleProfileAnalyzer {
  private profile: StyleProfile | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private save: () => Promise<void>) {}

  load(profile: StyleProfile | null): void {
    this.profile = profile;
  }

  getProfile(): StyleProfile | null {
    return this.profile;
  }

  async analyzeVault(app: App): Promise<StyleProfile> {
    const fourWeeksAgo = Date.now() - 28 * 24 * 60 * 60 * 1000;
    const files = app.vault.getMarkdownFiles().filter(f => f.stat.mtime > fourWeeksAgo);

    let totalSentences = 0;
    let totalSentenceLength = 0;
    let bulletCount = 0;
    let paragraphCount = 0;
    const headingDepths: number[] = [];
    const tagCounts = new Map<string, number>();
    const hours: number[] = new Array(24).fill(0);
    let totalChars = 0;
    let turkishChars = 0;

    for (const file of files) {
      try {
        const content = await app.vault.cachedRead(file);
        totalChars += content.length;

        const trChars = (content.match(/[çğıöşüÇĞİÖŞÜ]/g) ?? []).length;
        turkishChars += trChars;

        const lines = content.split('\n');
        for (const line of lines) {
          if (/^[-*+]\s/.test(line) || /^\d+\.\s/.test(line)) bulletCount++;
          else if (line.trim().length > 20) paragraphCount++;
        }

        const headings = content.match(/^#{1,6}\s/gm) ?? [];
        for (const h of headings) headingDepths.push(h.trim().length);

        const sentences = content.split(/[.!?]\s+/);
        for (const s of sentences) {
          const words = s.trim().split(/\s+/).filter(w => w.length > 0);
          if (words.length > 1) { totalSentences++; totalSentenceLength += words.length; }
        }

        const hour = new Date(file.stat.mtime).getHours();
        hours[hour]++;

        const cache = app.metadataCache.getFileCache(file);
        for (const tag of cache?.tags ?? []) {
          tagCounts.set(tag.tag, (tagCounts.get(tag.tag) ?? 0) + 1);
        }
      } catch { /* skip */ }
    }

    const avgSentenceLength = totalSentences > 0 ? totalSentenceLength / totalSentences : 15;
    const avgHeadingDepth = headingDepths.length > 0
      ? headingDepths.reduce((a, b) => a + b, 0) / headingDepths.length
      : 2;
    const commonTags = [...tagCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag]) => tag);

    this.profile = {
      avgSentenceLength,
      prefersBullets: bulletCount > paragraphCount,
      headingDepth: Math.round(avgHeadingDepth),
      commonTags,
      writingHours: hours,
      turkishRatio: totalChars > 0 ? turkishChars / totalChars : 0.5,
      avgNoteLength: files.length > 0 ? totalChars / files.length : 500,
      lastAnalyzed: Date.now(),
    };

    await this.save();
    return this.profile;
  }

  getHintsForSystemPrompt(): string {
    if (!this.profile) return '';
    const hints: string[] = [];
    if (this.profile.prefersBullets) hints.push('Kullanıcı madde listesi formatını tercih eder.');
    if (this.profile.avgSentenceLength < 12) hints.push('Kısa cümleler kullan.');
    else if (this.profile.avgSentenceLength > 20) hints.push('Detaylı, uzun açıklamalar tercih edilir.');
    if (this.profile.commonTags.length > 0) {
      hints.push(`Sık kullanılan etiketler: ${this.profile.commonTags.slice(0, 5).join(', ')}`);
    }
    return hints.join('\n');
  }

  recordModification(content: string): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      if (!this.profile) return;
      const bullets = (content.match(/^[-*+]\s/gm) ?? []).length;
      const paras = content.split('\n').filter(l => l.trim().length > 20 && !/^[-*+#]/.test(l)).length;
      this.profile.prefersBullets = bullets > paras;
    }, 3000);
  }
}

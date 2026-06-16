import type { ChatMessage, LLMAssistantSettings, MemoryEntry, VaultChunk } from '../types';
import type { TFile } from 'obsidian';
import type { SkillMeta } from '../skills/loader';

export class ContextBuilder {
  buildSystemPrompt(
    settings: LLMAssistantSettings,
    memory: MemoryEntry[],
    styleHints: string,
    activeFile: TFile | null,
    cursorInfo: string,
    skills: SkillMeta[] = [],
  ): string {
    const parts: string[] = [];

    const basePrompt = settings.systemPrompt.trim() ||
      'Sen bir Obsidian asistanısın. Kısa ve doğrudan Türkçe yanıt ver. Selamlama veya "size nasıl yardımcı olabilirim" kalıpları kullanma. Araçları verimli kullan, aynı notu iki kez okuma.';
    parts.push(basePrompt);

    const langInstruction = this.buildLangInstruction(settings.llmLanguage);
    if (langInstruction) parts.push(langInstruction);

    if (memory.length > 0) {
      const memLines = memory.slice(0, 20).map(e => `- ${e.content}`);
      parts.push(`\n[Kullanıcı hakkında]\n${memLines.join('\n')}`);
    }

    if (styleHints) parts.push(`[Yazım tercihleri]\n${styleHints}`);

    // Skills — show a condensed catalog so the model knows what's available
    // without an extra round-trip. Full body is fetched via read_skill.
    if (settings.skillsEnabled && skills.length > 0) {
      const lines = skills.slice(0, 30).map(s => {
        const triggerHint = s.triggers && s.triggers.length > 0
          ? ` (anahtar: ${s.triggers.slice(0, 4).join(', ')})`
          : '';
        return `- ${s.name} — ${s.description}${triggerHint}`;
      });
      parts.push(
        `\n[Skills — Tekrarlayan görevler için hazır yönergeler]\n` +
        lines.join('\n') +
        `\n\nKullanım: Kullanıcının isteği bir skill'in anahtar kelimelerine uyuyorsa ` +
        `(örn. "özetle" → summarize), önce read_skill(name="<ad>") ile yönergeyi yükle, ` +
        `sonra ona göre yanıtla. Çok sayıda skill varsa search_skills ile filtrele.`,
      );
    }

    if (activeFile) {
      const mtime = new Date(activeFile.stat.mtime).toLocaleString('tr-TR');
      const cursor = cursorInfo ? ` | İmleç: ${cursorInfo}` : '';

      // Derive parent folder from the file path
      const pathParts = activeFile.path.split('/');
      const parentFolder = pathParts.length > 1 ? pathParts.slice(0, -1).join('/') : '';
      const parentHint = parentFolder
        ? `Üst klasör: "${parentFolder}" — Bu klasörü listelemek: list_folder(path="${parentFolder}") veya get_folder_tree(path="${parentFolder}")`
        : `Üst klasör: Kök — list_folder(path="") veya get_folder_tree(path="")`;

      parts.push(
        `\n[Aktif Not — VARSAYILAN HEDEF]\n` +
        `Dosya: ${activeFile.path}\n` +
        `Son değişiklik: ${mtime}${cursor}\n` +
        parentHint + '\n' +
        `Belirtilmemiş dosya işlemlerinde BU dosyayı kullan; önce get_active_note ile içeriği oku.`,
      );
    }

    // Thinking budget is now sent as a separate trailing system reminder per turn —
    // see ChatView.runAssistantTurn. Keeping it out of the main prompt prevents
    // model from latching onto an outdated budget across turns.

    return parts.join('\n');
  }

  /** Build the per-turn trailing system reminder (budget + decisive action). */
  buildTrailingReminder(settings: LLMAssistantSettings, lastUserText = ''): string {
    const lines: string[] = [];

    const isActionRequest = this.detectActionVerb(lastUserText);

    if (isActionRequest) {
      // Action verb detected — push HARD for immediate tool call
      lines.push(
        '[KRİTİK] Kullanıcı mesajında EYLEM FİİLİ var. Düşünme yasaktır. ' +
        'Niyet analizi YAPMA. "Looking at...", "The user wants..." YAZMA. ' +
        'Doğrudan: 1) get_active_note çağır, 2) write_note ile değişikliği uygula, ' +
        '3) tek cümle yanıt ver. Başka hiçbir şey yapma.',
      );
    } else {
      lines.push(
        '[Hatırlatma] Kısa ve net yanıtla. Niyet açıklamasını uzatma.',
      );
    }

    if (settings.thinkingBudget === -1) {
      lines.push('Düşünme KAPALI: <think> açma. /no_think');
    } else if (settings.thinkingBudget > 0) {
      lines.push(
        `Düşünme bütçen ~${settings.thinkingBudget} token. ` +
        `Bütçeyi aşma; aşıyorsan kes.`,
      );
    }

    return lines.join('\n');
  }

  /** Detects whether the user's latest message clearly asks for a mutation. */
  private detectActionVerb(text: string): boolean {
    if (!text) return false;
    const lower = text.toLowerCase();
    // Action stems (Turkish + English). Word-boundary match to avoid noise.
    const stems = [
      'yap', 'et', 'güncelle', 'sil', 'kaldır', 'taşı', 'ekle', 'çıkar',
      'işaretle', 'tamamla', 'bitir', 'düzenle', 'yeniden adlandır',
      'değiştir', 'oluştur', 'yaz', 'kopyala', 'birleştir',
      'update', 'delete', 'remove', 'move', 'add', 'mark', 'complete',
      'rename', 'edit', 'write', 'create',
    ];
    for (const stem of stems) {
      const re = new RegExp(`\\b${stem}`, 'i');
      if (re.test(lower)) return true;
    }
    return false;
  }

  buildRAGContext(chunks: Array<VaultChunk & { score: number }>): string {
    if (chunks.length === 0) return '';
    const lines = ['İlgili notlardan bilgiler:'];
    for (const chunk of chunks) {
      const heading = chunk.headingPath.length > 0 ? ` > ${chunk.headingPath.join(' > ')}` : '';
      lines.push(`\n[${chunk.fileName}${heading}]\n${chunk.content}`);
    }
    return lines.join('\n');
  }

  estimateTokens(text: string): number {
    return Math.ceil(text.length / 3.5);
  }

  trimMessages(messages: ChatMessage[], maxTokens: number): ChatMessage[] {
    const systemMsgs = messages.filter(m => m.role === 'system');
    const nonSystem = messages.filter(m => m.role !== 'system');

    let total = systemMsgs.reduce((sum, m) => sum + this.estimateTokens(JSON.stringify(m.content)), 0);
    const kept: ChatMessage[] = [];

    for (let i = nonSystem.length - 1; i >= 0; i--) {
      const tokens = this.estimateTokens(JSON.stringify(nonSystem[i].content));
      if (total + tokens > maxTokens) break;
      kept.unshift(nonSystem[i]);
      total += tokens;
    }

    return [...systemMsgs, ...kept];
  }

  private buildLangInstruction(lang: 'auto' | 'tr' | 'en'): string {
    if (lang === 'tr') return 'Her zaman Türkçe yanıt ver. Kullanıcı başka dilde yazsa bile Türkçe yanıtla.';
    if (lang === 'en') return 'Always respond in English.';
    return '';
  }
}

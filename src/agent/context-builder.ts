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

    // Document capabilities — explicitly tell the model it CAN read binary docs, so it
    // doesn't refuse PDFs/DOCX. References the (English) tool names.
    parts.push(
      '[Dosya erişimi] read_note ile Markdown, düz metin, PDF ve DOCX dosyalarını okuyabilirsin ' +
      '(uzun dosyaları offset/limit ile sayfalayarak gez). Açık dosya için get_active_note, dosya ' +
      'içinde konum/metin bulmak için find_in_note kullan. Bir notun içine gömülü PDF/belge/görsel ' +
      'varsa read_note çıktısındaki çözülmüş yolu kullanarak doğrudan aç. ' +
      'Asla "PDF/belge okuyamam" deme — bu araçlarla eriş.',
    );

    if (memory.length > 0) {
      const memLines = memory.slice(0, 20).map(e => `- ${e.content}`);
      parts.push(`\n[Kullanıcı hakkında]\n${memLines.join('\n')}`);
    }

    if (styleHints) parts.push(`[Yazım tercihleri]\n${styleHints}`);

    // Skill catalog — tek satırda ad + ilk 3 trigger. Tam metin read_skill ile.
    if (settings.skillsEnabled && skills.length > 0) {
      const lines = skills.slice(0, 30).map(s => {
        const hint = s.triggers && s.triggers.length > 0
          ? ` [${s.triggers.slice(0, 3).join(', ')}]`
          : '';
        return `${s.name}${hint}`;
      });
      parts.push(`[Skills] ${lines.join(' · ')}`);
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

      const ext = activeFile.extension.toLowerCase();
      const docType = ext === 'pdf' ? 'PDF' : ext === 'docx' ? 'DOCX' : '';
      const readHint = docType
        ? `Bu bir ${docType} belgesi. İçeriğini get_active_note veya read_note(path="${activeFile.path}") ile ` +
          `(uzunsa offset/limit ile sayfalayarak) oku; içinde metin aramak için ` +
          `find_in_note(path="${activeFile.path}", query="...") kullan.`
        : `Belirtilmemiş dosya işlemlerinde BU dosyayı kullan; önce get_active_note ile içeriği oku.`;

      parts.push(
        `\n[Aktif Not — VARSAYILAN HEDEF]\n` +
        `Dosya: ${activeFile.path}${docType ? ` (${docType} belgesi)` : ''}\n` +
        `Son değişiklik: ${mtime}${cursor}\n` +
        parentHint + '\n' +
        readHint,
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
      lines.push(
        '[Hatırlatma] Eylem isteği. SADECE kullanıcının BAHSETTİĞİ kısmı değiştir — ' +
        'başka bölüme, başka dosyaya, ilgili gördüğün ek alanlara DOKUNMA. ' +
        'Talimat eksik veya birden fazla mantıklı yorumu varsa tool çağırma; ' +
        'tek cümleyle sor, bekle.',
      );
    } else {
      lines.push(
        '[Hatırlatma] Kısa ve net yanıtla. Düşünce dökümünü yazıya alma.',
      );
    }

    if (settings.thinkingBudget === -1) {
      lines.push('Düşünme KAPALI: <think> açma. Doğrudan yanıt ver.');
    } else if (settings.thinkingBudget > 0) {
      lines.push(
        `Düşünme bütçen ~${settings.thinkingBudget} token. Bütçeyi aşma.`,
      );
    }

    return lines.join('\n');
  }

  /**
   * Detects whether the latest user message is an action request.
   * Crucially we EXCLUDE negations/questions like "yapma", "yapıldı mı", "silinmiş mi"
   * so the action-reminder doesn't fire on status queries.
   */
  private detectActionVerb(text: string): boolean {
    if (!text) return false;
    const lower = text.toLowerCase();

    // Negation/question patterns first — if any of these match, we're NOT an action request.
    const negationRe = /\b(yapma|etme|silme|kaldırma|taşıma|ekleme|değiştirme|silinmiş|yapılmış|silindi mi|yapıldı mı|var mı|nedir|hangi|göster|listele|açıkla|ne kadar)\b/i;
    if (negationRe.test(lower)) return false;

    // Whole-word imperative or near-imperative verb stems (TR + EN).
    // Use word boundary + lookahead so "yap" matches "yap" / "yapın" / "yapar mısın" but not "yapma" / "yapıldı".
    const stems = [
      'yap', 'güncelle', 'sil', 'taşı', 'ekle', 'işaretle', 'tamamla',
      'bitir', 'düzenle', 'değiştir', 'oluştur', 'yaz', 'kopyala', 'birleştir',
      'çıkar', 'kaldır', 'çevir', 'özetle',
      'update', 'delete', 'remove', 'move', 'add', 'mark', 'complete',
      'rename', 'edit', 'write', 'create',
    ];
    for (const stem of stems) {
      // Match as a verb root, allowing common Turkish imperative/aorist suffixes
      // but rejecting the negative -ma/-me suffix (already filtered above).
      const re = new RegExp(`\\b${stem}(?:[ıiuü]?n|ar|er|sın|sin|ın|in)?\\b`, 'i');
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

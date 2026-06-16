import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class GetStyleProfileTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'get_style_profile',
    description: 'Kullanıcının yazış stili profilini döndürür.',
    parameters: { type: 'object', properties: {} },
  };

  async execute(_args: unknown, context: ToolContext): Promise<string> {
    const profile = context.styleProfile.getProfile();
    if (!profile) return 'Stil profili henüz oluşturulmadı.';

    const hours = profile.writingHours
      .map((count, h) => ({ h, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(({ h }) => `${h}:00`)
      .join(', ');

    return [
      `Ortalama cümle uzunluğu: ${profile.avgSentenceLength.toFixed(1)} kelime`,
      `Format tercihi: ${profile.prefersBullets ? 'Madde listesi' : 'Paragraf'}`,
      `Başlık derinliği: H${profile.headingDepth}`,
      `Sık kullanılan etiketler: ${profile.commonTags.slice(0, 5).join(', ') || 'yok'}`,
      `En çok yazılan saatler: ${hours}`,
      `Ortalama not uzunluğu: ${Math.round(profile.avgNoteLength)} karakter`,
      `Türkçe içerik oranı: %${(profile.turkishRatio * 100).toFixed(0)}`,
      `Son analiz: ${new Date(profile.lastAnalyzed).toLocaleString('tr-TR')}`,
    ].join('\n');
  }
}

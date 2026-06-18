import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class GetStyleProfileTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'get_style_profile',
    description: 'Returns the user\'s writing style profile.',
    parameters: { type: 'object', properties: {} },
  };

  async execute(_args: unknown, context: ToolContext): Promise<string> {
    const profile = context.styleProfile.getProfile();
    if (!profile) return 'Style profile has not been created yet.';

    const hours = profile.writingHours
      .map((count, h) => ({ h, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3)
      .map(({ h }) => `${h}:00`)
      .join(', ');

    return [
      `Average sentence length: ${profile.avgSentenceLength.toFixed(1)} words`,
      `Format preference: ${profile.prefersBullets ? 'Bullet list' : 'Paragraph'}`,
      `Heading depth: H${profile.headingDepth}`,
      `Frequently used tags: ${profile.commonTags.slice(0, 5).join(', ') || 'none'}`,
      `Most active writing hours: ${hours}`,
      `Average note length: ${Math.round(profile.avgNoteLength)} characters`,
      `Turkish content ratio: ${(profile.turkishRatio * 100).toFixed(0)}%`,
      `Last analyzed: ${new Date(profile.lastAnalyzed).toLocaleString('tr-TR')}`,
    ].join('\n');
  }
}

import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class SearchSkillsTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'search_skills',
    description:
      'Filters skills by query or tag. When there are many skills, ' +
      'use this instead of list_skills. The query text is searched within name/description/tags.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Text to search for (if left empty, only the tag filter is applied)' },
        tag:   { type: 'string', description: 'Return only skills that have this tag' },
      },
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { query = '', tag = '' } = args as { query?: string; tag?: string };
    const results = await context.skillLoader.search(query, tag);
    if (results.length === 0) {
      return `No matches${query ? ` (query: "${query}")` : ''}${tag ? ` (tag: "${tag}")` : ''}.`;
    }
    const lines = results.map(s => {
      const tags = s.tags.length ? ` [${s.tags.join(', ')}]` : '';
      return `- ${s.name}${tags} — ${s.description}`;
    });
    return `${results.length} results:\n${lines.join('\n')}\n\nFor details: read_skill(name="<name>")`;
  }
}

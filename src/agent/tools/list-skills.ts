import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ListSkillsTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_skills',
    description:
      "Returns the list of the user's installed skills: name, description, tags. " +
      'If a task needs a specific instruction, check this list first, then load details with read_skill. ' +
      'Especially for recurring jobs like summarization, translation, task extraction, and format conversion.',
    parameters: { type: 'object', properties: {} },
  };

  async execute(_args: unknown, context: ToolContext): Promise<string> {
    const skills = await context.skillLoader.list();
    if (skills.length === 0) {
      return 'No skills installed. You can start with "Load Defaults" in the settings.';
    }
    const lines = skills.map(s => {
      const tags = s.tags.length ? ` [${s.tags.join(', ')}]` : '';
      return `- ${s.name}${tags} — ${s.description}`;
    });
    return `Available skills (${skills.length}):\n${lines.join('\n')}\n\nFor details: read_skill(name="<name>")`;
  }
}

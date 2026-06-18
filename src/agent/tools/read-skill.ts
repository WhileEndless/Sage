import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ReadSkillTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'read_skill',
    description:
      'Returns the full instructions of a specific skill. ' +
      'After finding the right skill with list_skills, use this tool for the details. ' +
      'Follow the returned instructions to the letter and produce the response in that format.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Skill name (the "name" value in the frontmatter)' },
      },
      required: ['name'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { name } = args as { name: string };
    if (!name) return 'Error: the name parameter is required.';
    const skill = await context.skillLoader.read(name);
    if (!skill) return `No skill named "${name}" was found. Use list_skills to see valid names.`;

    return (
      `[Skill: ${skill.name}]\n` +
      `${skill.description}\n` +
      (skill.tags.length ? `Tags: ${skill.tags.join(', ')}\n` : '') +
      `\n---\n${skill.body}\n---\n\n` +
      `Follow these instructions.`
    );
  }
}

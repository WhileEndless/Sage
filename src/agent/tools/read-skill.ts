import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';

export class ReadSkillTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'read_skill',
    description:
      'Belirli bir becerinin (skill) tam yönergesini döndürür. ' +
      'list_skills ile uygun beceriyi bulduktan sonra detay için bu aracı kullan. ' +
      'Çıktıdaki yönergeye harfiyen uy ve yanıtı o formatta üret.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Beceri adı (frontmatter\'daki "name" değeri)' },
      },
      required: ['name'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { name } = args as { name: string };
    if (!name) return 'Hata: name parametresi gerekli.';
    const skill = await context.skillLoader.read(name);
    if (!skill) return `"${name}" adlı beceri bulunamadı. list_skills ile geçerli adları gör.`;

    return (
      `[Beceri: ${skill.name}]\n` +
      `${skill.description}\n` +
      (skill.tags.length ? `Etiketler: ${skill.tags.join(', ')}\n` : '') +
      `\n---\n${skill.body}\n---\n\n` +
      `Bu yönergeye uy.`
    );
  }
}

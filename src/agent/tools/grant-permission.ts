import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import type { PermMode, OperationType } from '../../types';

export class GrantPermissionTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'grant_permission',
    description: 'Bir klasör veya dosya kalıbı için izin modunu günceller. Kullanıcı onayı gerektirir.',
    parameters: {
      type: 'object',
      properties: {
        pattern: { type: 'string', description: 'Klasör yolu veya glob kalıbı (örn. "Projects/**")' },
        readMode: { type: 'string', description: 'Okuma izni', enum: ['auto', 'ask-all', 'blocked'] },
        writeMode: { type: 'string', description: 'Yazma izni', enum: ['auto', 'ask-write', 'ask-all', 'read-only', 'blocked'] },
        deleteMode: { type: 'string', description: 'Silme izni', enum: ['auto', 'ask-all', 'blocked'] },
        persistent: { type: 'string', description: 'Kalıcı olarak kaydet (true/false)', enum: ['true', 'false'] },
      },
      required: ['pattern'],
    },
  };

  constructor(private savePermCallback: (pattern: string, readMode: PermMode, writeMode: PermMode, deleteMode: PermMode) => Promise<void>) {
    super();
  }

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { pattern, readMode = 'auto', writeMode = 'ask-write', deleteMode = 'ask-all', persistent = 'false' } = args as {
      pattern: string; readMode?: string; writeMode?: string; deleteMode?: string; persistent?: string;
    };

    const result = await context.approvalQueue.enqueue({
      toolName: 'grant_permission',
      targetPath: pattern,
      description: `İzin güncelleniyor: ${pattern} (oku: ${readMode}, yaz: ${writeMode}, sil: ${deleteMode})`,
    });
    if (!result.approved) return 'İzin değişikliği reddedildi.';

    if (persistent === 'true') {
      await this.savePermCallback(pattern, readMode as PermMode, writeMode as PermMode, deleteMode as PermMode);
      return `"${pattern}" için kalıcı izinler güncellendi.`;
    } else {
      context.permissionManager.grantSession(pattern, 'read', readMode as PermMode);
      context.permissionManager.grantSession(pattern, 'write', writeMode as PermMode);
      context.permissionManager.grantSession(pattern, 'delete', deleteMode as PermMode);
      return `"${pattern}" için oturum izinleri güncellendi.`;
    }
  }
}

import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { VisionHelper } from '../../api/vision';

export class ReadImageTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'read_image',
    description: 'Vault\'daki bir görseli base64 formatında okur (vision modelleri için).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Görsel dosyasının yolu' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path } = args as { path: string };
    const perm = await this.checkPermission(path, 'read', context);
    if (!perm.allowed) return perm.reason!;

    const b64 = await VisionHelper.noteImageToBase64(context.app, path);
    if (!b64) return `Hata: "${path}" okunamadı veya desteklenmeyen format.`;
    return b64;
  }
}

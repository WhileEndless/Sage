import type { TFile } from 'obsidian';
import { BaseTool, type ToolDefinition, type ToolContext } from './base-tool';
import { VisionHelper } from '../../api/vision';

export class ReadImageTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'read_image',
    description: 'Reads an image in the vault as base64 (for vision models).',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Path of the image file' },
      },
      required: ['path'],
    },
  };

  async execute(args: unknown, context: ToolContext): Promise<string> {
    const { path } = args as { path: string };
    const perm = await this.checkPermission(path, 'read', context);
    if (!perm.allowed) return perm.reason!;

    const b64 = await VisionHelper.noteImageToBase64(context.app, path);
    if (!b64) return `Error: "${path}" could not be read or has an unsupported format.`;
    return b64;
  }
}

import type { App } from 'obsidian';
import type { LLMAssistantSettings, OperationType } from '../../types';
import type { PermissionManager } from '../../permissions/permission-manager';
import type { ApprovalQueue } from '../../permissions/approval-queue';
import type { UserMemory } from '../user-memory';
import type { StyleProfileAnalyzer } from '../style-profile';
import type { LLMProvider } from '../../api/base';
import type { SkillLoader } from '../../skills/loader';
import type { VaultCheckpoint } from '../vault-checkpoint';
import type { McpManager } from '../../mcp/manager';
import type { FetchCache } from '../fetch-cache';

export interface ToolDefinition {
  name: string;
  description: string;
  /** JSON Schema object. Built-in tools use the narrow shape; MCP tools pass
   *  through sanitized server schemas that may have richer property types. */
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface ToolContext {
  app: App;
  permissionManager: PermissionManager;
  approvalQueue: ApprovalQueue;
  userMemory: UserMemory;
  styleProfile: StyleProfileAnalyzer;
  provider?: LLMProvider;
  settings: LLMAssistantSettings;
  skillLoader: SkillLoader;
  vaultCheckpoint: VaultCheckpoint;
  mcpManager: McpManager;
  fetchCache: FetchCache;
}

export abstract class BaseTool {
  abstract readonly definition: ToolDefinition;
  abstract execute(args: unknown, context: ToolContext): Promise<string>;

  protected async checkPermission(
    path: string,
    operation: OperationType,
    context: ToolContext,
  ): Promise<{ allowed: boolean; reason?: string }> {
    const mode = await context.permissionManager.check(path, operation);
    if (mode === 'blocked') return { allowed: false, reason: `Error: ${operation} is blocked for "${path}".` };
    if (mode === 'read-only' && operation !== 'read') return { allowed: false, reason: `Error: "${path}" is read-only.` };
    return { allowed: true };
  }

  protected needsApproval(path: string, operation: OperationType, context: ToolContext): boolean {
    const mode = context.permissionManager.resolveMode(path, operation);
    if (mode === 'auto') return false;
    if (mode === 'ask-write' && operation === 'read') return false;
    return true;
  }
}

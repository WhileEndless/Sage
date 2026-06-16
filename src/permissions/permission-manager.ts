import type { PermMode, OperationType, SessionGrant } from '../types';
import type { PermissionStore } from './permission-store';

export class PermissionManager {
  private sessionGrants: SessionGrant[] = [];

  constructor(private store: PermissionStore) {}

  resolveMode(path: string, operation: OperationType): PermMode {
    const session = this.sessionGrants.find(
      g => g.operation === operation && this.matchesPattern(path, g.pattern)
    );
    if (session) return session.mode;

    return this.store.getModeForPath(path, operation);
  }

  grantSession(pattern: string, operation: OperationType, mode: PermMode): void {
    const existing = this.sessionGrants.findIndex(
      g => g.pattern === pattern && g.operation === operation
    );
    if (existing >= 0) {
      this.sessionGrants[existing].mode = mode;
    } else {
      this.sessionGrants.push({ pattern, operation, mode });
    }
  }

  revokeSession(pattern: string): void {
    this.sessionGrants = this.sessionGrants.filter(g => g.pattern !== pattern);
  }

  clearSession(): void {
    this.sessionGrants = [];
  }

  async check(path: string, operation: OperationType): Promise<PermMode> {
    return this.resolveMode(path, operation);
  }

  private matchesPattern(path: string, pattern: string): boolean {
    if (pattern === '**') return true;
    const escaped = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '.*')
      .replace(/\*/g, '[^/]*');
    return new RegExp(`^${escaped}`).test(path);
  }
}

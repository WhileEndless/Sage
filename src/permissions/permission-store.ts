import type { FolderPermission, PermMode, OperationType } from '../types';

export class PermissionStore {
  private permissions: FolderPermission[] = [];

  constructor(private saveCallback: (perms: FolderPermission[]) => Promise<void>) {}

  load(permissions: FolderPermission[]): void {
    this.permissions = [...permissions];
  }

  async add(perm: Omit<FolderPermission, 'id' | 'createdAt'>): Promise<FolderPermission> {
    const entry: FolderPermission = {
      ...perm,
      id: crypto.randomUUID(),
      createdAt: Date.now(),
    };
    this.permissions.push(entry);
    await this.saveCallback(this.permissions);
    return entry;
  }

  async update(id: string, updates: Partial<Omit<FolderPermission, 'id' | 'createdAt'>>): Promise<void> {
    const idx = this.permissions.findIndex(p => p.id === id);
    if (idx === -1) return;
    this.permissions[idx] = { ...this.permissions[idx], ...updates };
    await this.saveCallback(this.permissions);
  }

  async remove(id: string): Promise<void> {
    this.permissions = this.permissions.filter(p => p.id !== id);
    await this.saveCallback(this.permissions);
  }

  getAll(): FolderPermission[] {
    return [...this.permissions];
  }

  findByPattern(pattern: string): FolderPermission | undefined {
    return this.permissions.find(p => p.pattern === pattern);
  }

  getModeForPath(path: string, operation: OperationType): PermMode {
    const sorted = [...this.permissions].sort((a, b) => b.pattern.length - a.pattern.length);
    for (const perm of sorted) {
      if (this.matches(path, perm.pattern)) {
        if (operation === 'read') return perm.readMode;
        if (operation === 'write') return perm.writeMode;
        return perm.deleteMode;
      }
    }
    return 'ask-write';
  }

  private matches(path: string, pattern: string): boolean {
    if (pattern === '**') return true;
    const escaped = pattern
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '.*')
      .replace(/\*/g, '[^/]*');
    return new RegExp(`^${escaped}`).test(path);
  }
}

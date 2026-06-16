import type { MemoryEntry, MemoryImportance, MemorySource } from '../types';

export class UserMemory {
  private entries: MemoryEntry[] = [];

  constructor(private save: () => Promise<void>) {}

  load(entries: MemoryEntry[]): void {
    this.entries = [...entries];
  }

  async add(
    content: string,
    source: MemorySource = 'user-explicit',
    importance: MemoryImportance = 'medium',
    tags: string[] = [],
  ): Promise<MemoryEntry> {
    const entry: MemoryEntry = {
      id: crypto.randomUUID(),
      content,
      source,
      createdAt: Date.now(),
      importance,
      tags,
    };
    this.entries.push(entry);
    await this.save();
    return entry;
  }

  search(query?: string): MemoryEntry[] {
    const importanceOrder = { high: 0, medium: 1, low: 2 };
    const sorted = [...this.entries].sort(
      (a, b) => importanceOrder[a.importance] - importanceOrder[b.importance]
    );
    if (!query) return sorted;
    const q = query.toLowerCase();
    return sorted.filter(
      e => e.content.toLowerCase().includes(q) || e.tags.some(t => t.toLowerCase().includes(q))
    );
  }

  async remove(id: string): Promise<void> {
    this.entries = this.entries.filter(e => e.id !== id);
    await this.save();
  }

  async clear(): Promise<void> {
    this.entries = [];
    await this.save();
  }

  getAll(): MemoryEntry[] {
    return [...this.entries];
  }

  getForSystemPrompt(maxEntries = 20): string {
    if (this.entries.length === 0) return '';
    const top = this.search().slice(0, maxEntries);
    const lines = top.map(e => `- ${e.content}`);
    return `Kullanıcı hakkında bilinen bilgiler:\n${lines.join('\n')}`;
  }
}

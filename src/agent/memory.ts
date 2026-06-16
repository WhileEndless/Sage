import type { ChatMessage, ChatThread } from '../types';

export class ConversationMemory {
  private threads = new Map<string, ChatThread>();
  private activeThreadId = '';

  constructor(private save: () => Promise<void>) {}

  load(threads: ChatThread[], activeId: string): void {
    this.threads.clear();
    for (const t of threads) this.threads.set(t.id, t);
    if (activeId && this.threads.has(activeId)) {
      this.activeThreadId = activeId;
    } else if (this.threads.size > 0) {
      this.activeThreadId = [...this.threads.keys()][0];
    } else {
      this.createThread();
    }
  }

  createThread(name?: string): ChatThread {
    const id = crypto.randomUUID();
    const thread: ChatThread = {
      id,
      name: name ?? `Sohbet ${this.threads.size + 1}`,
      messages: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.threads.set(id, thread);
    this.activeThreadId = id;
    return thread;
  }

  getActiveThread(): ChatThread {
    let thread = this.threads.get(this.activeThreadId);
    if (!thread) thread = this.createThread();
    return thread;
  }

  setActiveThread(id: string): void {
    if (this.threads.has(id)) this.activeThreadId = id;
  }

  getActiveThreadId(): string {
    return this.activeThreadId;
  }

  async addMessage(message: ChatMessage): Promise<void> {
    const thread = this.getActiveThread();
    thread.messages.push(message);
    thread.updatedAt = Date.now();
    await this.save();
  }

  async updateLastMessage(update: Partial<ChatMessage>): Promise<void> {
    const thread = this.getActiveThread();
    if (thread.messages.length === 0) return;
    const last = thread.messages[thread.messages.length - 1];
    Object.assign(last, update);
    await this.save();
  }

  getAllThreads(): ChatThread[] {
    return [...this.threads.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async deleteThread(id: string): Promise<void> {
    this.threads.delete(id);
    if (this.activeThreadId === id) {
      const remaining = [...this.threads.keys()];
      this.activeThreadId = remaining[0] ?? '';
      if (!this.activeThreadId) this.createThread();
    }
    await this.save();
  }

  async renameThread(id: string, name: string, opts: { byUser?: boolean; auto?: boolean } = {}): Promise<void> {
    const thread = this.threads.get(id);
    if (!thread) return;
    thread.name = name;
    if (opts.byUser) thread.customName = true;
    if (opts.auto)   thread.autoRenamed = true;
    await this.save();
  }

  trimThread(maxMessages: number): void {
    const thread = this.getActiveThread();
    if (thread.messages.length > maxMessages) {
      const system = thread.messages.filter(m => m.role === 'system');
      const rest = thread.messages.filter(m => m.role !== 'system');
      const trimmed = rest.slice(-maxMessages);
      thread.messages = [...system, ...trimmed];
    }
  }

  toJSON(): { threads: ChatThread[]; activeThreadId: string } {
    return {
      threads: [...this.threads.values()],
      activeThreadId: this.activeThreadId,
    };
  }
}

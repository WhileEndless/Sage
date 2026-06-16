import type { PendingOperation } from '../types';

type ModalFactory = (op: PendingOperation, resolve: (result: { approved: boolean; editedContent?: string }) => void) => void;

export class ApprovalQueue {
  private queue: Array<{
    op: PendingOperation;
    resolve: (result: { approved: boolean; editedContent?: string }) => void;
  }> = [];
  private processing = false;
  private modalFactory: ModalFactory | null = null;
  private rejectAll = false;

  setModalFactory(fn: ModalFactory): void {
    this.modalFactory = fn;
  }

  async enqueue(op: Omit<PendingOperation, 'id'>): Promise<{ approved: boolean; editedContent?: string }> {
    if (this.rejectAll) return { approved: false };

    return new Promise(resolve => {
      const full: PendingOperation = { ...op, id: crypto.randomUUID() };
      this.queue.push({ op: full, resolve });
      if (!this.processing) this.processNext();
    });
  }

  private async processNext(): Promise<void> {
    if (this.queue.length === 0) { this.processing = false; return; }
    this.processing = true;

    const item = this.queue[0];
    if (!this.modalFactory) {
      item.resolve({ approved: false });
      this.queue.shift();
      this.processNext();
      return;
    }

    this.modalFactory(item.op, result => {
      item.resolve(result);
      this.queue.shift();
      this.processNext();
    });
  }

  approveAll(): void {
    for (const item of this.queue.slice(1)) {
      item.resolve({ approved: true });
    }
    this.queue.splice(1);
  }

  rejectAllPending(): void {
    this.rejectAll = true;
    for (const item of this.queue.slice(1)) {
      item.resolve({ approved: false });
    }
    this.queue.splice(1);
    setTimeout(() => { this.rejectAll = false; }, 100);
  }
}

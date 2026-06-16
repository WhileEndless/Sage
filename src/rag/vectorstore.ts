import type { VaultChunk } from '../types';

const DB_NAME = 'llm-assistant-rag';
const DB_VERSION = 1;
const STORE_NAME = 'chunks';

export class VectorStore {
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('filePath', 'filePath', { unique: false });
          store.createIndex('mtime', 'mtime', { unique: false });
        }
      };
      req.onsuccess = () => { this.db = req.result; resolve(); };
      req.onerror = () => reject(req.error);
    });
  }

  private get store(): IDBObjectStore {
    if (!this.db) throw new Error('VectorStore not initialized');
    return this.db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME);
  }

  private readStore(): IDBObjectStore {
    if (!this.db) throw new Error('VectorStore not initialized');
    return this.db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME);
  }

  async upsertChunks(chunks: VaultChunk[]): Promise<void> {
    if (!this.db) return;
    const tx = this.db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const chunk of chunks) store.put(chunk);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteChunksByFile(filePath: string): Promise<void> {
    if (!this.db) return;
    const tx = this.db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('filePath');
    const req = index.getAllKeys(filePath);
    return new Promise((resolve, reject) => {
      req.onsuccess = () => {
        for (const key of req.result) store.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async getChunksByFile(filePath: string): Promise<VaultChunk[]> {
    if (!this.db) return [];
    const store = this.readStore();
    const index = store.index('filePath');
    return this.promisifyRequest<VaultChunk[]>(index.getAll(filePath));
  }

  async getAllChunks(): Promise<VaultChunk[]> {
    if (!this.db) return [];
    return this.promisifyRequest<VaultChunk[]>(this.readStore().getAll());
  }

  async getChunksWithEmbeddings(): Promise<VaultChunk[]> {
    const all = await this.getAllChunks();
    return all.filter(c => c.embedding && c.embedding.length > 0);
  }

  async getMtimeForFile(filePath: string): Promise<number | null> {
    const chunks = await this.getChunksByFile(filePath);
    return chunks.length > 0 ? chunks[0].mtime : null;
  }

  async clear(): Promise<void> {
    if (!this.db) return;
    return this.promisifyRequest<undefined>(this.store.clear());
  }

  private promisifyRequest<T>(req: IDBRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
    });
  }
}

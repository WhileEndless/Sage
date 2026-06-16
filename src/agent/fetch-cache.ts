/**
 * In-memory LRU cache for fetch_url responses.
 * Each entry stores the raw text + URL + content-type + status.
 * Other tools can query past fetches by id to extract links, metadata,
 * markdown etc. without re-hitting the network.
 */

export interface FetchEntry {
  id: string;
  url: string;
  contentType: string;
  status: number;
  raw: string;
  fetchedAt: number;
}

const MAX_ENTRIES = 10;

export class FetchCache {
  private entries: FetchEntry[] = [];

  /** Add a new entry, returning its short id. */
  add(url: string, raw: string, contentType: string, status: number): string {
    const id = this.makeId();
    const entry: FetchEntry = { id, url, contentType, status, raw, fetchedAt: Date.now() };
    this.entries.unshift(entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.length = MAX_ENTRIES;
    return id;
  }

  get(id: string): FetchEntry | undefined {
    return this.entries.find(e => e.id === id);
  }

  list(): FetchEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
  }

  private makeId(): string {
    // Short prefix + 6 hex chars; collision risk fine for cache size 10
    const rand = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0');
    return `f${rand}`;
  }
}

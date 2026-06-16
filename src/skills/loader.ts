import { promises as fs } from 'fs';
import * as path from 'path';
import * as os from 'os';
import { DEFAULT_SKILLS, SKILLS_README } from './defaults';

export interface SkillMeta {
  name: string;
  description: string;
  tags: string[];
  triggers: string[];
  filename: string;
}

export interface Skill extends SkillMeta {
  body: string;
}

export interface SkillTriggerMatch {
  skill: SkillMeta;
  matchedTriggers: string[];
}

export class SkillLoader {
  private cache: Skill[] | null = null;

  constructor(private dir: string) {}

  static defaultDir(): string {
    return path.join(os.homedir(), '.obsidian-llm-assistant', 'skills');
  }

  getDirectory(): string {
    return this.dir;
  }

  setDirectory(dir: string): void {
    this.dir = dir;
    this.cache = null;
  }

  /** Create directory and write default skills if not present. Safe to call repeatedly. */
  async bootstrap(): Promise<{ created: number; existing: number }> {
    await fs.mkdir(this.dir, { recursive: true });

    let created = 0;
    let existing = 0;

    const readmePath = path.join(this.dir, 'README.md');
    if (!(await this.exists(readmePath))) {
      await fs.writeFile(readmePath, SKILLS_README, 'utf-8');
    }

    for (const skill of DEFAULT_SKILLS) {
      const target = path.join(this.dir, skill.filename);
      if (await this.exists(target)) {
        existing++;
      } else {
        await fs.writeFile(target, skill.content, 'utf-8');
        created++;
      }
    }

    this.cache = null;
    return { created, existing };
  }

  /** Force re-write default skills (overwrites). */
  async resetDefaults(): Promise<number> {
    await fs.mkdir(this.dir, { recursive: true });
    await fs.writeFile(path.join(this.dir, 'README.md'), SKILLS_README, 'utf-8');
    for (const skill of DEFAULT_SKILLS) {
      await fs.writeFile(path.join(this.dir, skill.filename), skill.content, 'utf-8');
    }
    this.cache = null;
    return DEFAULT_SKILLS.length;
  }

  async list(): Promise<SkillMeta[]> {
    const all = await this.loadAll();
    return all.map(({ name, description, tags, triggers, filename }) => ({
      name, description, tags, triggers, filename,
    }));
  }

  async read(nameOrFilename: string): Promise<Skill | null> {
    const all = await this.loadAll();
    return all.find(s => s.name === nameOrFilename || s.filename === nameOrFilename) ?? null;
  }

  async search(query: string, tag?: string): Promise<SkillMeta[]> {
    const all = await this.loadAll();
    const q = query.toLowerCase().trim();
    const t = tag?.toLowerCase().trim();
    return all
      .filter(s => {
        if (t && !s.tags.some(x => x.toLowerCase() === t)) return false;
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.tags.some(x => x.toLowerCase().includes(q)) ||
          s.triggers.some(x => x.toLowerCase().includes(q))
        );
      })
      .map(({ name, description, tags, triggers, filename }) => ({
        name, description, tags, triggers, filename,
      }));
  }

  /**
   * Detect skills whose trigger phrases appear in the given text.
   * Returns the matched skill metadata + which trigger(s) hit — so the caller
   * can surface a "şu kelime → şu skill" suggestion to the LLM. Decision to
   * actually invoke the skill stays with the LLM (it calls read_skill).
   *
   * Triggers shorter than 3 characters are ignored to avoid noise.
   */
  async detectTriggers(text: string): Promise<SkillTriggerMatch[]> {
    if (!text) return [];
    const all = await this.loadAll();
    const results: SkillTriggerMatch[] = [];
    for (const skill of all) {
      const hits: string[] = [];
      for (const trigger of skill.triggers) {
        const t = trigger?.trim();
        if (!t || t.length < 3) continue;
        // Word-boundary match — case-insensitive, handles Turkish/English equally
        const re = new RegExp(`\\b${escapeRegex(t)}`, 'i');
        if (re.test(text)) hits.push(t);
      }
      if (hits.length > 0) {
        results.push({
          skill: {
            name: skill.name,
            description: skill.description,
            tags: skill.tags,
            triggers: skill.triggers,
            filename: skill.filename,
          },
          matchedTriggers: hits,
        });
      }
    }
    return results;
  }

  invalidate(): void {
    this.cache = null;
  }

  private async loadAll(): Promise<Skill[]> {
    if (this.cache) return this.cache;
    try {
      const entries = await fs.readdir(this.dir);
      const skills: Skill[] = [];
      for (const f of entries) {
        if (!f.endsWith('.md') || f.toLowerCase() === 'readme.md') continue;
        const full = path.join(this.dir, f);
        try {
          const raw = await fs.readFile(full, 'utf-8');
          const parsed = parseFrontmatter(raw, f);
          if (parsed) skills.push(parsed);
        } catch { /* skip unreadable */ }
      }
      this.cache = skills.sort((a, b) => a.name.localeCompare(b.name));
      return this.cache;
    } catch {
      this.cache = [];
      return [];
    }
  }

  private async exists(p: string): Promise<boolean> {
    try {
      await fs.access(p);
      return true;
    } catch {
      return false;
    }
  }
}

function parseFrontmatter(raw: string, filename: string): Skill | null {
  const match = raw.match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!match) return null;
  const [, fm, body] = match;

  const meta: Record<string, string | string[]> = {};
  for (const line of fm.split('\n')) {
    const m = line.match(/^(\w+)\s*:\s*(.*)$/);
    if (!m) continue;
    const [, key, value] = m;
    const trimmed = value.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      meta[key] = trimmed.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
    } else {
      meta[key] = trimmed.replace(/^["']|["']$/g, '');
    }
  }

  const name = typeof meta.name === 'string' ? meta.name : filename.replace(/\.md$/, '');
  const description = typeof meta.description === 'string' ? meta.description : '';
  const tags = Array.isArray(meta.tags) ? meta.tags : [];
  const triggers = Array.isArray(meta.triggers) ? meta.triggers : [];

  return { name, description, tags, triggers, body: body.trim(), filename };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

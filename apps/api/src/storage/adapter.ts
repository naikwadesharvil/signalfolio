import fs from 'node:fs/promises';
import path from 'node:path';

export interface PutObjectOptions {
  contentType?: string;
}

export interface StorageObject {
  key: string;
  body: Uint8Array;
  contentType?: string;
}

export interface StorageAdapter {
  put(key: string, body: Uint8Array | string, options?: PutObjectOptions): Promise<void>;
  get(key: string): Promise<StorageObject | null>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
  list(prefix: string): Promise<string[]>;
}

/**
 * Local filesystem implementation of a cloud-style object store (S3/R2 portable).
 */
export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly rootDir: string) {}

  private resolveSafePath(key: string): string {
    const normalized = key.replace(/^\/+/, '').replace(/\\/g, '/');
    if (normalized.includes('..') || path.isAbsolute(normalized)) {
      throw new Error(`Invalid storage key: ${key}`);
    }
    const target = path.resolve(this.rootDir, normalized);
    const rootResolved = path.resolve(this.rootDir);
    if (!target.startsWith(rootResolved + path.sep) && target !== rootResolved) {
      throw new Error(`Path traversal rejected for key: ${key}`);
    }
    return target;
  }

  async put(key: string, body: Uint8Array | string, options?: PutObjectOptions): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.mkdir(path.dirname(target), { recursive: true });
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    await fs.writeFile(target, bytes);
    if (options?.contentType) {
      await fs.writeFile(`${target}.meta.json`, JSON.stringify({ contentType: options.contentType }));
    }
  }

  async get(key: string): Promise<StorageObject | null> {
    const target = this.resolveSafePath(key);
    try {
      const data = await fs.readFile(target);
      let contentType: string | undefined;
      try {
        const meta = await fs.readFile(`${target}.meta.json`, 'utf-8');
        const parsed = JSON.parse(meta) as { contentType?: string };
        contentType = parsed.contentType;
      } catch {
        // Metadata file optional
      }
      return { key, body: new Uint8Array(data), contentType };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.resolveSafePath(key);
    await fs.rm(target, { force: true });
    await fs.rm(`${target}.meta.json`, { force: true });
  }

  async exists(key: string): Promise<boolean> {
    const target = this.resolveSafePath(key);
    try {
      await fs.access(target);
      return true;
    } catch {
      return false;
    }
  }

  async list(prefix: string): Promise<string[]> {
    const normalizedPrefix = prefix.replace(/^\/+/, '').replace(/\\/g, '/');
    const rootResolved = path.resolve(this.rootDir);
    const results: string[] = [];

    async function walk(dir: string): Promise<void> {
      let entries;
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full);
        } else if (!entry.name.endsWith('.meta.json')) {
          const rel = path.relative(rootResolved, full).replace(/\\/g, '/');
          if (rel.startsWith(normalizedPrefix)) {
            results.push(rel);
          }
        }
      }
    }

    await walk(rootResolved);
    return results.sort();
  }
}

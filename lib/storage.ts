import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type StoredImage = { storageKey: string; url: string };

export interface StorageAdapter {
  upload(key: string, bytes: Buffer): Promise<StoredImage>;
  delete(key: string): Promise<void>;
  getPublicUrl(key: string): string;
  /** Only needed by adapters whose public URL is served through an app route (e.g. Netlify Blobs). */
  get?(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  uploadPrivate(key: string, bytes: Buffer, contentType: string): Promise<void>;
  getPrivate(key: string): Promise<{ bytes: Buffer; contentType: string } | null>;
  deletePrivate(key: string): Promise<void>;
}

class LocalStorageAdapter implements StorageAdapter {
  private readonly root = path.join(process.cwd(), 'public', 'uploads');
  private readonly privateRoot = path.join(process.cwd(), 'private', 'project-files');

  private validatePrivateKey(key: string) {
    if (!/^[a-f0-9-]{36}\.[a-z0-9]{2,5}$/.test(key)) throw new Error('Invalid private storage key');
  }

  getPublicUrl(key: string) {
    return `/uploads/${encodeURIComponent(key)}`;
  }

  async upload(key: string, bytes: Buffer) {
    if (!/^[a-f0-9-]+\.webp$/.test(key)) throw new Error('Invalid storage key');
    await mkdir(this.root, { recursive: true });
    await writeFile(path.join(this.root, key), bytes, { flag: 'wx' });
    return { storageKey: key, url: this.getPublicUrl(key) };
  }

  async delete(key: string) {
    if (!/^[a-f0-9-]+\.webp$/.test(key)) throw new Error('Invalid storage key');
    await unlink(path.join(this.root, key)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }

  async get(key: string) {
    if (!/^[a-f0-9-]+\.webp$/.test(key)) return null;
    try {
      return { bytes: await readFile(path.join(this.root, key)), contentType: 'image/webp' };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async uploadPrivate(key: string, bytes: Buffer, _contentType: string) {
    void _contentType;
    this.validatePrivateKey(key);
    await mkdir(this.privateRoot, { recursive: true });
    await writeFile(path.join(this.privateRoot, key), bytes, { flag: 'wx', mode: 0o600 });
  }

  async getPrivate(key: string) {
    this.validatePrivateKey(key);
    try {
      return { bytes: await readFile(path.join(this.privateRoot, key)), contentType: 'application/octet-stream' };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async deletePrivate(key: string) {
    this.validatePrivateKey(key);
    await unlink(path.join(this.privateRoot, key)).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

const NETLIFY_BLOBS_STORE = 'product-media';

class NetlifyBlobStorageAdapter implements StorageAdapter {
  private async getStore() {
    const { getStore } = await import('@netlify/blobs');
    return getStore(NETLIFY_BLOBS_STORE);
  }

  getPublicUrl(key: string) {
    return `/api/media/${encodeURIComponent(key)}`;
  }

  async upload(key: string, bytes: Buffer) {
    if (!/^[a-f0-9-]+\.webp$/.test(key)) throw new Error('Invalid storage key');
    const store = await this.getStore();
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await store.set(key, arrayBuffer, { metadata: { contentType: 'image/webp' } });
    return { storageKey: key, url: this.getPublicUrl(key) };
  }

  async delete(key: string) {
    if (!/^[a-f0-9-]+\.webp$/.test(key)) throw new Error('Invalid storage key');
    const store = await this.getStore();
    await store.delete(key);
  }

  async get(key: string) {
    if (!/^[a-f0-9-]+\.webp$/.test(key)) return null;
    const store = await this.getStore();
    const result = await store.getWithMetadata(key, { type: 'arrayBuffer' });
    if (!result) return new LocalStorageAdapter().get(key);
    return { bytes: Buffer.from(result.data), contentType: String(result.metadata?.contentType ?? 'image/webp') };
  }

  private async getPrivateStore() {
    const { getStore } = await import('@netlify/blobs');
    return getStore('project-private-files');
  }

  private validatePrivateKey(key: string) {
    if (!/^[a-f0-9-]{36}\.[a-z0-9]{2,5}$/.test(key)) throw new Error('Invalid private storage key');
  }

  async uploadPrivate(key: string, bytes: Buffer, contentType: string) {
    this.validatePrivateKey(key);
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    await (await this.getPrivateStore()).set(key, arrayBuffer, { metadata: { contentType } });
  }

  async getPrivate(key: string) {
    this.validatePrivateKey(key);
    const result = await (await this.getPrivateStore()).getWithMetadata(key, { type: 'arrayBuffer' });
    return result ? { bytes: Buffer.from(result.data), contentType: String(result.metadata?.contentType ?? 'application/octet-stream') } : null;
  }

  async deletePrivate(key: string) {
    this.validatePrivateKey(key);
    await (await this.getPrivateStore()).delete(key);
  }
}

let adapter: StorageAdapter | undefined;
export function getStorage(): StorageAdapter {
  const driver = process.env.NETLIFY === 'true'
    ? 'netlify-blobs'
    : process.env.STORAGE_DRIVER ?? (process.env.NODE_ENV === 'production' ? '' : 'local');
  if (!driver) throw new Error('STORAGE_DRIVER must be configured in production.');
  if (driver === 'local') {
    adapter ??= new LocalStorageAdapter();
    return adapter;
  }
  if (driver === 'netlify-blobs') {
    adapter ??= new NetlifyBlobStorageAdapter();
    return adapter;
  }
  throw new Error(`Storage adapter '${driver}' is not configured.`);
}

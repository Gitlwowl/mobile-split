// IndexedDB の小さなラッパー（外部ライブラリなし）
// - meta: 取り込んだファイルの情報（一覧表示用・軽量）
// - data: ファイル本体（ArrayBuffer）。Safari での Blob 保存の不安定さを避けるため ArrayBuffer で保存
// - kv:   原稿など小さな値

export type FileKind = 'pdf' | 'image';

export interface FileMeta {
  id: string;
  kind: FileKind;
  name: string;
  type: string;
  size: number;
  addedAt: number;
}

const DB_NAME = 'mobile-split';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('この環境では IndexedDB が使えません'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('data')) db.createObjectStore('data');
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別タブでの更新などで閉じられた場合に再接続できるようにする
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      db.onclose = () => {
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('IndexedDB を開けませんでした'));
    };
    req.onblocked = () => {
      // 他のタブが古いバージョンを開いている
      console.warn('IndexedDB open blocked');
    };
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('保存に失敗しました'));
    tx.onabort = () => reject(tx.error ?? new Error('保存が中断されました'));
  });
}

export function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function listFiles(): Promise<FileMeta[]> {
  const db = await openDb();
  const tx = db.transaction('meta', 'readonly');
  const all = await reqToPromise(tx.objectStore('meta').getAll() as IDBRequest<FileMeta[]>);
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

export async function putFile(meta: FileMeta, data: ArrayBuffer): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['meta', 'data'], 'readwrite');
  tx.objectStore('data').put(data, meta.id);
  tx.objectStore('meta').put(meta);
  await txDone(tx);
}

export async function getFileData(id: string): Promise<ArrayBuffer | undefined> {
  const db = await openDb();
  const tx = db.transaction('data', 'readonly');
  return reqToPromise(tx.objectStore('data').get(id) as IDBRequest<ArrayBuffer | undefined>);
}

export async function deleteFile(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['meta', 'data'], 'readwrite');
  tx.objectStore('data').delete(id);
  tx.objectStore('meta').delete(id);
  await txDone(tx);
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction('kv', 'readonly');
  return reqToPromise(tx.objectStore('kv').get(key) as IDBRequest<T | undefined>);
}

export async function kvSet<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  const tx = db.transaction('kv', 'readwrite');
  tx.objectStore('kv').put(value, key);
  await txDone(tx);
}

/** 保存領域の永続化を要求（iOS ではホーム画面アプリで有効になりやすい） */
export async function requestPersist(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function isPersisted(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persisted) return null;
    return await navigator.storage.persisted();
  } catch {
    return null;
  }
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (!navigator.storage?.estimate) return null;
    const e = await navigator.storage.estimate();
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 };
  } catch {
    return null;
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function describeError(e: unknown): string {
  if (e instanceof DOMException && e.name === 'QuotaExceededError') {
    return '端末の保存容量が不足しています。不要な資料を削除してください。';
  }
  if (e instanceof Error) return e.message;
  return String(e);
}

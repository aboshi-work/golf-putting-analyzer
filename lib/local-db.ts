/**
 * 端末の中の置き場（控えの記録とカードの写真）。
 * Web は IndexedDB（localStorage は 5MB ほどで写真が入らない）、無い環境とネイティブは AsyncStorage。
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const DB = "putting-analyzer";
const STORE = "kv";
const PREFIX = "putting_analyzer_db:";

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      // iOS は裏に回ったアプリの接続を切ることがある。切れたら次に開き直す
      req.result.onclose = () => (opening = null);
      resolve(req.result);
    };
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const attempt = async () => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error ?? req.error);
    });
  };
  try {
    return await attempt();
  } catch (e) {
    if (!(e instanceof DOMException) || e.name !== "InvalidStateError") throw e;
    opening = null;
    return attempt();
  }
}

const hasIdb = () => typeof indexedDB !== "undefined";

export async function dbGet<T>(key: string): Promise<T | undefined> {
  if (hasIdb()) return (await run("readonly", (s) => s.get(key))) as T | undefined;
  const raw = await AsyncStorage.getItem(PREFIX + key);
  return raw ? (JSON.parse(raw) as T) : undefined;
}

export async function dbSet(key: string, value: unknown): Promise<void> {
  if (hasIdb()) await run("readwrite", (s) => s.put(value, key));
  else await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
}

export async function dbDelete(key: string): Promise<void> {
  if (hasIdb()) await run("readwrite", (s) => s.delete(key));
  else await AsyncStorage.removeItem(PREFIX + key);
}

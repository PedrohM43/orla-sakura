import { isPrivate } from "./context";

// chrome.storage.session is visible to both split extension processes.
// Off-the-record IndexedDB belongs to the private extension origin, and
// Chromium disposes it when the last private window closes. Never fall back
// to profile storage if opening this database fails.
type RecordSet = Record<string, unknown>;
type Changes = Record<string, chrome.storage.StorageChange>;
type Listener = (changes: Changes) => void;
const listeners = new Set<Listener>();
let opening: Promise<IDBDatabase> | undefined;
let events: BroadcastChannel | undefined;
function openStore() {
  return (opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("orla-private-workspace", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("data");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = undefined;
      reject(request.error);
    };
  }));
}
function emit(changes: Changes) {
  for (const fn of listeners) fn(changes);
}
function channel() {
  if (!events) {
    events = new BroadcastChannel("orla-private-workspace");
    events.onmessage = (e) => emit(e.data);
  }
  return events;
}
function request<T>(operation: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    operation.onsuccess = () => resolve(operation.result);
    operation.onerror = () => reject(operation.error);
  });
}

async function edit(values: RecordSet, remove: boolean) {
  const db = await openStore();
  const tx = db.transaction("data", "readwrite");
  const store = tx.objectStore("data");
  const changes: Changes = {};
  const complete = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  for (const [name, value] of Object.entries(values)) {
    const read = store.get(name);
    read.onsuccess = () => {
      const oldValue = read.result;
      if (remove) {
        if (oldValue === undefined) return;
        store.delete(name);
        changes[name] = { oldValue };
      } else {
        store.put(value, name);
        changes[name] = { oldValue, newValue: value };
      }
    };
  }
  await complete;
  if (!Object.keys(changes).length) return;
  channel().postMessage(changes);
  emit(changes);
}

const privateArea = {
  async get(keys?: string | string[] | null): Promise<RecordSet> {
    const db = await openStore();
    const store = db.transaction("data").objectStore("data");
    const list =
      keys == null
        ? await request(store.getAllKeys())
        : typeof keys === "string"
          ? [keys]
          : keys;
    const data = await Promise.all(
      list.map(async (key) => [key, await request(store.get(key))] as const),
    );
    return Object.fromEntries(data.filter(([, v]) => v !== undefined));
  },
  async getKeys() {
    const db = await openStore();
    return (
      await request(db.transaction("data").objectStore("data").getAllKeys())
    ).map(String);
  },
  set: (values: RecordSet) => edit(values, false),
  remove(keys: string | string[]) {
    return edit(
      Object.fromEntries(
        (typeof keys === "string" ? [keys] : keys).map((k) => [k, null]),
      ),
      true,
    );
  },
  onChanged: {
    addListener(fn: Listener) {
      channel();
      listeners.add(fn);
    },
    removeListener(fn: Listener) {
      listeners.delete(fn);
    },
  },
};
export function sessionStore(): typeof privateArea {
  return isPrivate ? privateArea : chrome.storage.session;
}
export function profileOrPrivate(): typeof privateArea {
  return isPrivate ? privateArea : chrome.storage.local;
}

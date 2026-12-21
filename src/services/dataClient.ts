import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { auth, db } from '../firebase';

export const LOCAL_UID = 'local_guest';
const STORAGE_KEY = 'bito_local_workspace_v1';

export type LocalRecord = Record<string, unknown> & { id?: string };
type LocalDatabase = Record<string, Record<string, LocalRecord>>;

const collectionListeners = new Map<string, Set<() => void>>();
const docListeners = new Map<string, Set<() => void>>();

let memoryDb: LocalDatabase | null = null;

export function isLocalMode(): boolean {
  return !auth.currentUser;
}

export function tsNow(): unknown {
  return isLocalMode() ? new Date().toISOString() : serverTimestamp();
}

function getDefaultLocalDb(): LocalDatabase {
  const now = new Date().toISOString();
  const whId = 'wh_baza_local';
  return {
    users: {
      [LOCAL_UID]: {
        uid: LOCAL_UID,
        displayName: 'Shavkatjon Safarov',
        email: '',
        phone: '',
        businessName: 'BITO SHAVKAT',
        role: 'owner',
        usdRate: 12850,
        taxRate: 0,
        receiptFooter: 'Xaridingiz uchun rahmat!',
        adminPin: '1234',
        v4ZeroMigrated: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    warehouses: {
      [whId]: {
        ownerId: LOCAL_UID,
        name: 'Asosiy Taxta Baza',
        location: 'Asosiy hudud',
        type: 'baza',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    cashboxes: {
      cb_naqd_local: {
        ownerId: LOCAL_UID,
        name: 'Asosiy Naqd Kassa (UZS)',
        type: 'naqd',
        currency: 'UZS',
        balance: 0,
        createdAt: now,
        updatedAt: now,
      },
      cb_term_local: {
        ownerId: LOCAL_UID,
        name: 'Terminal (Uzcard / Humo)',
        type: 'terminal',
        currency: 'UZS',
        balance: 0,
        createdAt: now,
        updatedAt: now,
      },
      cb_click_local: {
        ownerId: LOCAL_UID,
        name: 'Click / Payme / Uzum',
        type: 'online',
        currency: 'UZS',
        balance: 0,
        createdAt: now,
        updatedAt: now,
      },
      cb_bank_local: {
        ownerId: LOCAL_UID,
        name: 'Bank Hisob Raqami (MChJ)',
        type: 'bank',
        currency: 'UZS',
        balance: 0,
        createdAt: now,
        updatedAt: now,
      },
      cb_usd_local: {
        ownerId: LOCAL_UID,
        name: 'Valyuta Kassa (USD $)',
        type: 'naqd',
        currency: 'USD',
        balance: 0,
        createdAt: now,
        updatedAt: now,
      },
    },
  };
}

function loadLocalDb(): LocalDatabase {
  if (memoryDb) return memoryDb;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDatabase;
      if (parsed && typeof parsed === 'object') {
        memoryDb = parsed;
        if (!memoryDb.users?.[LOCAL_UID]) {
          const def = getDefaultLocalDb();
          memoryDb.users = { ...(memoryDb.users || {}), ...def.users };
        }
        if (!memoryDb.warehouses || Object.keys(memoryDb.warehouses).length === 0) {
          memoryDb.warehouses = getDefaultLocalDb().warehouses;
        }
        if (!memoryDb.cashboxes || Object.keys(memoryDb.cashboxes).length === 0) {
          memoryDb.cashboxes = getDefaultLocalDb().cashboxes;
        }
        return memoryDb;
      }
    }
  } catch {
    // ignore storage read issues
  }
  memoryDb = getDefaultLocalDb();
  saveLocalDb();
  return memoryDb;
}

function saveLocalDb(): void {
  if (!memoryDb) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryDb));
  } catch {
    // ignore quota issues
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      memoryDb = null;
      const allCols = new Set<string>(collectionListeners.keys());
      const allDocs = new Set<string>(docListeners.keys());
      notify(allCols, allDocs);
    }
  });
}

function notify(collections: Set<string>, docKeys: Set<string>): void {
  collections.forEach((col) => {
    const set = collectionListeners.get(col);
    if (set) set.forEach((fn) => fn());
  });
  docKeys.forEach((key) => {
    const set = docListeners.get(key);
    if (set) set.forEach((fn) => fn());
  });
}

function resolveLocalValue(v: unknown): unknown {
  if (v && typeof v === 'object' && '_methodName' in (v as Record<string, unknown>)) {
    const method = (v as Record<string, unknown>)._methodName;
    if (method === 'serverTimestamp') return new Date().toISOString();
  }
  return v;
}

function sanitizeLocalData(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(data)) {
    out[k] = resolveLocalValue(v);
  }
  return out;
}

export function getLocalCollection<T>(col: string): T[] {
  const store = loadLocalDb();
  const map = store[col] || {};
  return Object.entries(map).map(([id, data]) => ({ ...data, id } as unknown as T));
}

export function getLocalDoc<T>(col: string, id: string): T | null {
  const store = loadLocalDb();
  const rec = store[col]?.[id];
  return rec ? ({ ...rec, id } as unknown as T) : null;
}

export function subscribeLocalCollection<T>(
  col: string,
  cb: (items: T[]) => void
): () => void {
  const emit = () => cb(getLocalCollection<T>(col));
  let set = collectionListeners.get(col);
  if (!set) {
    set = new Set();
    collectionListeners.set(col, set);
  }
  set.add(emit);
  emit();
  return () => {
    set?.delete(emit);
  };
}

export function subscribeLocalDoc<T>(
  col: string,
  id: string,
  cb: (item: T | null) => void
): () => void {
  const key = `${col}/${id}`;
  const emit = () => cb(getLocalDoc<T>(col, id));
  let set = docListeners.get(key);
  if (!set) {
    set = new Set();
    docListeners.set(key, set);
  }
  set.add(emit);
  emit();
  return () => {
    set?.delete(emit);
  };
}

export async function dataSetDoc(
  col: string,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  if (!isLocalMode()) {
    await setDoc(doc(db, col, id), data);
    return;
  }
  const store = loadLocalDb();
  if (!store[col]) store[col] = {};
  store[col][id] = sanitizeLocalData(data);
  saveLocalDb();
  notify(new Set([col]), new Set([`${col}/${id}`]));
}

export async function dataUpdateDoc(
  col: string,
  id: string,
  data: Record<string, unknown>
): Promise<void> {
  if (!isLocalMode()) {
    await updateDoc(doc(db, col, id), data);
    return;
  }
  const store = loadLocalDb();
  if (!store[col]) store[col] = {};
  const existing = store[col][id] || {};
  store[col][id] = { ...existing, ...sanitizeLocalData(data) };
  saveLocalDb();
  notify(new Set([col]), new Set([`${col}/${id}`]));
}

export async function dataDeleteDoc(col: string, id: string): Promise<void> {
  if (!isLocalMode()) {
    await deleteDoc(doc(db, col, id));
    return;
  }
  const store = loadLocalDb();
  if (store[col] && store[col][id]) {
    delete store[col][id];
    saveLocalDb();
    notify(new Set([col]), new Set([`${col}/${id}`]));
  }
}

export interface DataBatch {
  set: (col: string, id: string, data: Record<string, unknown>) => void;
  update: (col: string, id: string, data: Record<string, unknown>) => void;
  delete: (col: string, id: string) => void;
  commit: () => Promise<void>;
}

export function dataWriteBatch(): DataBatch {
  if (!isLocalMode()) {
    const batch = writeBatch(db);
    return {
      set: (col, id, data) => {
        batch.set(doc(db, col, id), data);
      },
      update: (col, id, data) => {
        batch.update(doc(db, col, id), data);
      },
      delete: (col, id) => {
        batch.delete(doc(db, col, id));
      },
      commit: () => batch.commit(),
    };
  }

  const ops: Array<() => { col: string; id: string }> = [];
  return {
    set: (col, id, data) => {
      ops.push(() => {
        const store = loadLocalDb();
        if (!store[col]) store[col] = {};
        store[col][id] = sanitizeLocalData(data);
        return { col, id };
      });
    },
    update: (col, id, data) => {
      ops.push(() => {
        const store = loadLocalDb();
        if (!store[col]) store[col] = {};
        store[col][id] = { ...(store[col][id] || {}), ...sanitizeLocalData(data) };
        return { col, id };
      });
    },
    delete: (col, id) => {
      ops.push(() => {
        const store = loadLocalDb();
        if (store[col] && store[col][id]) {
          delete store[col][id];
        }
        return { col, id };
      });
    },
    commit: async () => {
      const cols = new Set<string>();
      const docKeys = new Set<string>();
      for (const op of ops) {
        const { col, id } = op();
        cols.add(col);
        docKeys.add(`${col}/${id}`);
      }
      saveLocalDb();
      notify(cols, docKeys);
    },
  };
}

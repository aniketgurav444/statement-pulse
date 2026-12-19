import type { NormalizedTransaction } from "../types/transaction";

const DB = "statement-pulse"; const STORE = "transactions";
function open() { return new Promise<IDBDatabase>((resolve, reject) => { const request = indexedDB.open(DB, 1); request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
export async function loadTransactions(): Promise<NormalizedTransaction[]> { const db = await open(); return new Promise((resolve, reject) => { const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll(); request.onsuccess = () => resolve(request.result as NormalizedTransaction[]); request.onerror = () => reject(request.error); }); }
export async function saveTransactions(items: NormalizedTransaction[]) { const db = await open(); await new Promise<void>((resolve, reject) => { const tx = db.transaction(STORE, "readwrite"); for (const item of items) tx.objectStore(STORE).put(item); tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); }

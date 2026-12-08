import type { GameState } from '../engine/types'

/** Прогресс хранится в IndexedDB браузера: в отличие от localStorage, туда помещается
 *  журнал на десятки тысяч операций. Сервер не нужен. */
const DB_NAME = 'stall-to-chain'
const STORE = 'saves'
const KEY = 'current'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = fn(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

export async function loadGame(): Promise<GameState | null> {
  try {
    const saved = await run<GameState | undefined>('readonly', (s) => s.get(KEY))
    return saved?.version === 1 ? saved : null
  } catch {
    return null
  }
}

export async function saveGame(state: GameState): Promise<void> {
  await run('readwrite', (s) => s.put(state, KEY))
}

export async function clearGame(): Promise<void> {
  await run('readwrite', (s) => s.delete(KEY))
}

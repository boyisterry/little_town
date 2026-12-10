const SAVE_KEY = 'songfeng-town:world:v2'
const STORE = 'world'
let database

function citySnapshot(value) {
  return value?.kind === 'songfeng.region' ? value.towns?.songfeng ?? null : value
}

function openStorage() {
  if (!globalThis.indexedDB) return Promise.resolve(null)
  if (!database) {
    database = new Promise((resolve) => {
      try {
        const request = indexedDB.open('songfeng-town', 1)
        request.onupgradeneeded = () => request.result.createObjectStore(STORE)
        request.onsuccess = () => resolve(request.result)
        request.onerror = request.onblocked = () => resolve(null)
      } catch {
        resolve(null)
      }
    })
  }
  return database
}

export async function loadTown() {
  const db = await openStorage()
  if (db) {
    const value = await new Promise((resolve) => {
      const request = db.transaction(STORE).objectStore(STORE).get(SAVE_KEY)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    })
    if (value) return citySnapshot(value)
  }
  try {
    return citySnapshot(JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'))
  } catch {
    return null
  }
}

export async function saveTown(snapshot) {
  const db = await openStorage()
  if (db) {
    const saved = await new Promise((resolve) => {
      try {
        const transaction = db.transaction(STORE, 'readwrite')
        transaction.objectStore(STORE).put(snapshot, SAVE_KEY)
        transaction.oncomplete = () => resolve(true)
        transaction.onerror = transaction.onabort = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
    if (saved) {
      try { localStorage.removeItem(SAVE_KEY) } catch {}
      return true
    }
  }
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot))
    return true
  } catch {
    return false
  }
}

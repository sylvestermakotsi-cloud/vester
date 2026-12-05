export type OfflineStoreRecord = {
  key: string
  value: unknown
  updatedAt: string
}

const DATABASE_NAME = 'vester-offline'
const DATABASE_VERSION = 1
const RECORD_STORE = 'records'

function openDatabase(): Promise<IDBDatabase> {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('IndexedDB is not available in this browser'))
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        database.createObjectStore(RECORD_STORE, { keyPath: 'key' })
      }
    }
    request.onerror = () => reject(request.error || new Error('Could not open the offline database'))
    request.onsuccess = () => resolve(request.result)
  })
}

export async function readOfflineRecord(key: string): Promise<unknown | null> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(RECORD_STORE, 'readonly')
      const request = transaction.objectStore(RECORD_STORE).get(key)
      request.onerror = () => reject(request.error || new Error('Could not read the offline record'))
      request.onsuccess = () => {
        const record = request.result as OfflineStoreRecord | undefined
        resolve(record?.value ?? null)
      }
    })
  } finally {
    database.close()
  }
}

export async function writeOfflineRecord(key: string, value: unknown): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(RECORD_STORE, 'readwrite')
      const record: OfflineStoreRecord = { key, value, updatedAt: new Date().toISOString() }
      const request = transaction.objectStore(RECORD_STORE).put(record)
      request.onerror = () => reject(request.error || new Error('Could not save the offline record'))
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error || new Error('Could not complete the offline save'))
    })
  } finally {
    database.close()
  }
}

export async function deleteOfflineRecord(key: string): Promise<void> {
  const database = await openDatabase()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(RECORD_STORE, 'readwrite')
      const request = transaction.objectStore(RECORD_STORE).delete(key)
      request.onerror = () => reject(request.error || new Error('Could not delete the offline record'))
      transaction.oncomplete = () => resolve()
      transaction.onabort = () => reject(transaction.error || new Error('Could not complete the offline delete'))
    })
  } finally {
    database.close()
  }
}

export async function listOfflineRecords(prefix: string): Promise<OfflineStoreRecord[]> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(RECORD_STORE, 'readonly')
      const request = transaction.objectStore(RECORD_STORE).getAll()
      request.onerror = () => reject(request.error || new Error('Could not list offline records'))
      request.onsuccess = () => {
        const records = (request.result as OfflineStoreRecord[]).filter(
          (record) => record.key.startsWith(prefix)
        )
        resolve(records)
      }
    })
  } finally {
    database.close()
  }
}

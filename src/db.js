const DB_NAME = 'scriptly-handwriting';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('samples')) db.createObjectStore('samples', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('documents')) db.createObjectStore('documents', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function request(storeName, mode, action) {
  return openDb().then((db) => new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, mode);
    const store = transaction.objectStore(storeName);
    const result = action(store);
    result.onsuccess = () => resolve(result.result);
    result.onerror = () => reject(result.error);
  }));
}

export const getSamples = () => request('samples', 'readonly', (store) => store.getAll());
export const putSample = (sample) => request('samples', 'readwrite', (store) => store.put(sample));
export const deleteSample = (id) => request('samples', 'readwrite', (store) => store.delete(id));
export const getDocuments = () => request('documents', 'readonly', (store) => store.getAll());
export const putDocument = (document) => request('documents', 'readwrite', (store) => store.put(document));

export function sampleMap(samples) {
  return samples.reduce((map, sample) => {
    if (!map[sample.character]) map[sample.character] = [];
    map[sample.character][sample.slot] = sample;
    return map;
  }, {});
}

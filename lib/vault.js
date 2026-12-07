/**
 * lib/vault.js
 *
 * 100% local IndexedDB Application Vault for LinkedIn Job Snapshot Pro v3.0.
 * Uses standard Web IndexedDB + Web Crypto SHA-256 (zero extra manifest permissions).
 * Tracks content hashes per canonical job URL to detect silent JD edits / reposts.
 */

const DB_NAME = 'LinkedInJobSnapshotVault';
const DB_VERSION = 1;
const STORE_NAME = 'snapshots';

function openVaultDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'url' });
        store.createIndex('timestamp', 'timestamp', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Computes a deterministic SHA-256 fingerprint of a job posting's core content.
 *
 * @param {{ company: string, role: string, description: string }} snapshot
 * @returns {Promise<string>}
 */
export async function hashSnapshotContent(snapshot) {
  const payload = `${snapshot.company || ''}|${snapshot.role || ''}|${snapshot.description || ''}`;
  const bytes = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Saves or updates a snapshot in IndexedDB and reports whether an existing
 * saved posting changed since the last capture (JD diff detection).
 *
 * @param {any} snapshot
 * @returns {Promise<{ status: 'created' | 'unchanged' | 'modified', record: any }>}
 */
export async function saveSnapshotToVault(snapshot) {
  const db = await openVaultDb();
  const contentHash = await hashSnapshotContent(snapshot);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(snapshot.url);

    getReq.onsuccess = () => {
      const existing = getReq.result;
      let status = 'created';
      if (existing) {
        status = existing.contentHash === contentHash ? 'unchanged' : 'modified';
      }

      const record = {
        ...snapshot,
        contentHash,
        firstCaptured: existing ? existing.firstCaptured : snapshot.timestamp,
        revisionCount: existing ? (status === 'modified' ? (existing.revisionCount || 1) + 1 : existing.revisionCount || 1) : 1,
      };

      const putReq = store.put(record);
      putReq.onsuccess = () => resolve({ status, record });
      putReq.onerror = () => reject(putReq.error);
    };

    getReq.onerror = () => reject(getReq.error);
  });
}

/**
 * Checks if a job URL already exists in the Vault and whether its live content changed.
 *
 * @param {any} snapshot
 * @returns {Promise<{ exists: boolean, modified: boolean, revisionCount: number }>}
 */
export async function checkVaultDiff(snapshot) {
  const db = await openVaultDb();
  const contentHash = await hashSnapshotContent(snapshot);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(snapshot.url);

    getReq.onsuccess = () => {
      const existing = getReq.result;
      if (!existing) {
        resolve({ exists: false, modified: false, revisionCount: 0 });
        return;
      }
      resolve({
        exists: true,
        modified: existing.contentHash !== contentHash,
        revisionCount: existing.revisionCount || 1,
      });
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function listVaultSnapshots() {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result || []).sort((a, b) =>
        String(b.timestamp || '').localeCompare(String(a.timestamp || ''))
      );
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteVaultSnapshot(url) {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).delete(url);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

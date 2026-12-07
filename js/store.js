// Local-first persistence. Matches live in IndexedDB; small settings in localStorage.
// Keys refCoachPreset / refCoachTotalMatches are kept from the original single-file app
// so existing data on a device carries over.

const DB_NAME = 'refcoach';
const DB_VERSION = 1;
const STORE = 'matches';

const LS_PRESET = 'refCoachPreset';
const LS_TOTAL = 'refCoachTotalMatches';
const LS_SETTINGS_TS = 'refCoachSettingsUpdatedAt';
const LS_THEME = 'refCoachTheme';

let dbPromise = null;

function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(STORE)) {
                const os = db.createObjectStore(STORE, { keyPath: 'id' });
                os.createIndex('status', 'status');
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
    return dbPromise;
}

function tx(mode, fn) {
    return openDB().then(db => new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const os = t.objectStore(STORE);
        let result;
        Promise.resolve(fn(os)).then(r => { result = r; });
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
    }));
}

const reqP = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export async function putMatch(match) {
    return tx('readwrite', os => { os.put(structuredClone(match)); });
}

export async function getMatch(id) {
    return tx('readonly', os => reqP(os.get(id)));
}

export async function deleteMatch(id) {
    return tx('readwrite', os => { os.delete(id); });
}

export async function getAllMatches() {
    const all = await tx('readonly', os => reqP(os.getAll()));
    return (all || []).filter(m => !m.deleted);
}

export async function getAllMatchesIncludingDeleted() {
    return (await tx('readonly', os => reqP(os.getAll()))) || [];
}

export async function getLiveMatch() {
    const all = await getAllMatches();
    return all.filter(m => m.status === 'live').sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
}

export async function getCompletedMatches() {
    const all = await getAllMatches();
    return all.filter(m => m.status === 'done').sort((a, b) => (b.endedAt || b.updatedAt) - (a.endedAt || a.updatedAt));
}

// ---------- settings (preset + lifetime counter) ----------
function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch { /* storage full or blocked */ } }

export function getSettings() {
    let preset = null;
    try { preset = JSON.parse(safeGet(LS_PRESET) || 'null'); } catch { preset = null; }
    return {
        preset,
        lifetimeMatches: parseInt(safeGet(LS_TOTAL), 10) || 0,
        updatedAt: parseInt(safeGet(LS_SETTINGS_TS), 10) || 0
    };
}

export function setSettings(partial, { touch = true } = {}) {
    if ('preset' in partial) safeSet(LS_PRESET, JSON.stringify(partial.preset));
    if ('lifetimeMatches' in partial) safeSet(LS_TOTAL, String(partial.lifetimeMatches));
    const ts = touch ? Date.now() : (partial.updatedAt || Date.now());
    safeSet(LS_SETTINGS_TS, String(ts));
    return getSettings();
}

export function getTheme() { return safeGet(LS_THEME) || 'dark'; }
export function setTheme(t) { safeSet(LS_THEME, t); }

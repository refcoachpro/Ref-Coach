// Optional cloud sync via Firebase Auth (Google) + Firestore.
// The app is fully usable without it; everything is saved locally first.
// Firestore's persistent cache queues writes while offline and sends them when signal returns.

import { firebaseConfig, appCheckSiteKey } from './firebase-config.js';

export const SDK = 'https://www.gstatic.com/firebasejs/13.4.0';

let fb = null;          // loaded SDK modules + instances
let user = null;
let listeners = { user: () => {}, status: () => {} };
const pending = new Map(); // matchId -> timeout handle

export const isConfigured = () => !!(firebaseConfig && firebaseConfig.apiKey);
export const currentUser = () => user;

function status(text, tone = 'muted') { listeners.status(text, tone); }

let appPromise = null;
// Shared Firebase app (+ App Check, which protects the Gemini voice feature)
export function getFirebaseApp() {
    if (!appPromise) appPromise = (async () => {
        const appMod = await import(`${SDK}/firebase-app.js`);
        const app = appMod.initializeApp(firebaseConfig);
        if (appCheckSiteKey) {
            try {
                const ac = await import(`${SDK}/firebase-app-check.js`);
                ac.initializeAppCheck(app, { provider: new ac.ReCaptchaEnterpriseProvider(appCheckSiteKey), isTokenAutoRefreshEnabled: true });
            } catch (e) { console.warn('App Check unavailable', e); }
        }
        return app;
    })().catch(e => { appPromise = null; throw e; });
    return appPromise;
}

async function load() {
    if (fb) return fb;
    const [app, authMod, fsMod] = await Promise.all([
        getFirebaseApp(),
        import(`${SDK}/firebase-auth.js`),
        import(`${SDK}/firebase-firestore.js`)
    ]);
    const auth = authMod.getAuth(app);
    let db;
    try {
        db = fsMod.initializeFirestore(app, {
            localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() })
        });
    } catch {
        db = fsMod.getFirestore(app);
    }
    fb = { app, auth, db, A: authMod, F: fsMod };
    return fb;
}

export async function initSync({ onUser, onStatus }) {
    listeners.user = onUser || listeners.user;
    listeners.status = onStatus || listeners.status;
    if (!isConfigured()) { status('Cloud sync not configured', 'muted'); return; }
    try {
        const { auth, A } = await load();
        try { await A.getRedirectResult(auth); } catch (e) { console.warn('redirect result', e); }
        A.onAuthStateChanged(auth, (u) => {
            user = u;
            listeners.user(u);
        });
    } catch (e) {
        console.warn('Firebase failed to load (offline?)', e);
        status('Offline: sync will start when online', 'warn');
    }
}

export async function signIn() {
    const { auth, A } = await load();
    const provider = new A.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
        await A.signInWithPopup(auth, provider);
    } catch (e) {
        if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/cancelled-popup-request'].includes(e.code)) {
            await A.signInWithRedirect(auth, provider);
        } else if (e.code !== 'auth/popup-closed-by-user') {
            throw e;
        }
    }
}

export async function signOutUser() {
    const { auth, A } = await load();
    await A.signOut(auth);
}

const clean = (o) => JSON.parse(JSON.stringify(o));
const matchesCol = () => fb.F.collection(fb.db, 'users', user.uid, 'matches');
const matchDoc = (id) => fb.F.doc(fb.db, 'users', user.uid, 'matches', id);
const settingsDoc = () => fb.F.doc(fb.db, 'users', user.uid, 'meta', 'settings');

// Debounced per match so rapid logging during a game doesn't spam writes.
async function writeMatch(match) {
    try {
        status(navigator.onLine ? 'Syncing…' : 'Saved offline, will sync', navigator.onLine ? 'muted' : 'warn');
        // setDoc resolves once the server acknowledges; offline it stays queued in the local cache.
        const p = fb.F.setDoc(matchDoc(match.id), clean(match));
        if (navigator.onLine) { await p; status('Synced', 'ok'); }
        else p.then(() => status('Synced', 'ok')).catch(() => {});
    } catch (e) {
        console.warn('pushMatch', e);
        status('Sync error: ' + (e.code || e.message), 'error');
    }
}

export function pushMatch(match, delay = 1500) {
    if (!user || !fb) return;
    const prev = pending.get(match.id);
    if (prev) clearTimeout(prev.handle);
    const snapshot = clean(match);
    const handle = setTimeout(() => { pending.delete(match.id); writeMatch(snapshot); }, delay);
    pending.set(match.id, { handle, match: snapshot });
}

export function flushPending() {
    // Fire any debounced writes immediately (used when the app is backgrounded).
    for (const [id, { handle, match }] of pending) {
        clearTimeout(handle);
        pending.delete(id);
        writeMatch(match);
    }
}

export async function pushSettings(settings) {
    if (!user || !fb) return;
    try { await fb.F.setDoc(settingsDoc(), clean(settings)); }
    catch (e) { console.warn('pushSettings', e); }
}

export async function pullAll() {
    if (!user || !fb) return null;
    const snap = await fb.F.getDocs(matchesCol());
    const matches = snap.docs.map(d => d.data());
    const s = await fb.F.getDoc(settingsDoc());
    return { matches, settings: s.exists() ? s.data() : null };
}

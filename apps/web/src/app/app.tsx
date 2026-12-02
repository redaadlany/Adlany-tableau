/* =====================================================================
   Adlany's Board — basé sur Drawnix (MIT, https://github.com/plait-board/drawnix)
   Ajouts : connexion (Google / email), synchro Firebase entre PC, phone
   et iPad, thème « Adlany's » (dark citron), langue française.
   ===================================================================== */
import { useState, useEffect, useRef, useCallback } from 'react';
import { Drawnix, DrawnixToolState } from '@drawnix/drawnix';
import { BoardTransforms, PlaitBoard, PlaitElement, PlaitTheme, ThemeColorMode, Viewport } from '@plait/core';
import localforage from 'localforage';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const firebase: any;

type AppValue = {
  children: PlaitElement[];
  viewport?: Viewport;
  theme?: PlaitTheme;
};

type Language = 'zh' | 'en' | 'ru' | 'ar' | 'vi' | 'fr';

type MainBoardPreference = {
  language: Language;
  copyTransparent: boolean;
  exportTransparent: boolean;
};

const MAIN_BOARD_CONTENT_KEY = 'main_board_content';
const MAIN_BOARD_TOOL_STATE_KEY = 'main_board_tool_state';
const MAIN_BOARD_PREFERENCE_KEY = 'main_board_preference';
const ADLANY_KEY = 'adlany_style';
const CHUNK = 700000;

localforage.config({
  name: 'AdlanysBoard',
  storeName: 'adlanys_board_store',
  driver: [localforage.INDEXEDDB, localforage.LOCALSTORAGE],
});

const DEVICE = (() => {
  try {
    let d = localStorage.getItem('adb_device');
    if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem('adb_device', d); }
    return d;
  } catch (e) { return Math.random().toString(36).slice(2, 10); }
})();

const CFG = (window as any).ADB_FIREBASE_CONFIG;
const HAS_FB = !!(CFG && typeof firebase !== 'undefined');
let fbReady = false;
function fb() {
  if (!fbReady) {
    firebase.initializeApp(CFG);
    try { firebase.firestore().enablePersistence({ synchronizeTabs: true }).catch(() => undefined); } catch (e) { /* ok */ }
    fbReady = true;
  }
  return firebase;
}

const authMsg = (e: any): string => ({
  'auth/invalid-credential': 'Email wla mot de passe ghalat.',
  'auth/wrong-password': 'Mot de passe ghalat.',
  'auth/user-not-found': 'Had l-email ma 3ndoch mot de passe. Sayebo men l-PC 9bel.',
  'auth/invalid-email': 'Email machi s7i7.',
  'auth/too-many-requests': 'Bzaf dyal les essais. Tsenna chwiya w 3awed.',
  'auth/network-request-failed': 'Ma kaynch internet.',
  'auth/operation-not-allowed': 'Khass t-activer « Adresse e-mail/Mot de passe » f Firebase.',
  'auth/popup-blocked': 'Navigateur bloka l-fenêtre dyal Google. Dkhel b email + mot de passe.',
  'auth/operation-not-supported-in-this-environment': 'Google ma kaykhdemch hna. Dkhel b email + mot de passe.',
  'auth/requires-recent-login': 'Khrej (Déconnexion) w dkhel 3awtani b Google, w 3awed.',
} as Record<string, string>)[e && e.code] || (e && e.message) || String(e);

/* ---------------- Stockage cloud (découpé en morceaux) ---------------- */
function cloudRefs(uid: string) {
  const col = fb().firestore().collection('users').doc(uid).collection('drawnix');
  return { col, meta: col.doc('meta') };
}
async function cloudLoad(uid: string): Promise<{ data: AppValue | null; v: number }> {
  const { col, meta } = cloudRefs(uid);
  const m = await meta.get();
  if (!m.exists) return { data: null, v: 0 };
  const md = m.data();
  const parts: string[] = [];
  for (let i = 0; i < (md.n || 0); i++) {
    const c = await col.doc('c' + i).get();
    parts.push(c.exists ? c.data().d : '');
  }
  try { return { data: JSON.parse(parts.join('')), v: md.v || 0 }; } catch (e) { return { data: null, v: md.v || 0 }; }
}
async function cloudSave(uid: string, value: AppValue, prevN: number): Promise<{ v: number; n: number }> {
  const { col, meta } = cloudRefs(uid);
  const s = JSON.stringify({ children: value.children, theme: value.theme });
  const n = Math.max(1, Math.ceil(s.length / CHUNK));
  const v = Date.now();
  const batch = fb().firestore().batch();
  for (let i = 0; i < n; i++) batch.set(col.doc('c' + i), { d: s.slice(i * CHUNK, (i + 1) * CHUNK) });
  for (let i = n; i < prevN; i++) batch.delete(col.doc('c' + i));
  batch.set(meta, { n, v, device: DEVICE, size: s.length });
  await batch.commit();
  return { v, n };
}

/* ---------------- Écran de connexion ---------------- */
function Login({ onLocal }: { onLocal?: () => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const google = () => {
    setErr('');
    const p = new firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    fb().auth().signInWithPopup(p).catch((e: any) => {
      if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') setErr(authMsg(e));
    });
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    fb().auth().signInWithEmailAndPassword(email.trim(), pw).catch((er: any) => setErr(authMsg(er)));
  };
  return (
    <div className="adb-login">
      <div className="adb-card">
        <div className="adb-logo-big">A</div>
        <h1>Adlany's Board</h1>
        <p>Tableau blanc dyalek, f PC, phone w iPad.</p>
        <button className="adb-btn-main" onClick={google}>Dkhol b Google</button>
        <div className="adb-or"><span>wla b email</span></div>
        <form onSubmit={submit} className="adb-form">
          <input type="email" placeholder="Email (gmail dyalek)" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <input type="password" placeholder="Mot de passe" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
          <button type="submit" className="adb-btn-sec">Dkhol</button>
        </form>
        <p className="adb-hint">F l-phone w l-iPad, dkhel b email + mot de passe.<br />Sayebo men l-PC : bouton dyal compte › « Mot de passe l phone/iPad ».</p>
        {err && <p className="adb-err">{err}</p>}
        {onLocal && <button className="adb-link" onClick={onLocal}>Khdem bla compte (local)</button>}
      </div>
    </div>
  );
}

/* ---------------- Barre compte + switch de style ---------------- */
function AccountBar({ user, adlany, onToggle, sync }: { user: any; adlany: boolean; onToggle: () => void; sync: string }) {
  const [open, setOpen] = useState(false);
  const [pwForm, setPwForm] = useState(false);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [msg, setMsg] = useState('');
  const savePw = () => {
    if (a.length < 6) { setMsg('Khass 6 7rouf 3la l-a9al'); return; }
    if (a !== b) { setMsg('Jouj mots de passe machi b7al b7al'); return; }
    const has = user.providerData.some((p: any) => p.providerId === 'password');
    const done = () => { setMsg('Mot de passe tsejel ✔ Daba dkhel bih f l-phone w l-iPad'); setA(''); setB(''); };
    const p = has ? user.updatePassword(a) : user.linkWithCredential(firebase.auth.EmailAuthProvider.credential(user.email, a));
    p.then(done).catch((e: any) => setMsg(authMsg(e)));
  };
  const label = ({ ok: 'Synchronisé', busy: 'Kaysynchroniser…', off: 'Hors ligne', local: 'Mode local', err: 'Mouchkil f synchro' } as Record<string, string>)[sync] || sync;
  return (
    <div className="adb-bar">
      <span className={'adb-sync adb-sync-' + sync} title={label}><i />{label}</span>
      <button className={'adb-switch' + (adlany ? ' on' : '')} onClick={onToggle} title="Bdel l-style : Drawnix / Adlany's">
        <span className="adb-switch-dot">A</span>{adlany ? "Adlany's" : 'Classique'}
      </button>
      {user && (
        <button className="adb-avatar" onClick={() => { setOpen(!open); setPwForm(false); setMsg(''); }} title={user.email || ''}>
          {user.photoURL ? <img src={user.photoURL} alt="" /> : (user.email || '?')[0].toUpperCase()}
        </button>
      )}
      {open && user && (
        <div className="adb-menu">
          <div className="adb-menu-head">{user.email}</div>
          {!pwForm ? (
            <>
              <button onClick={() => setPwForm(true)}>Mot de passe l phone/iPad</button>
              <a href="./classic/" target="_blank" rel="noopener">Ancienne version (classic)</a>
              <button onClick={() => fb().auth().signOut().then(() => location.reload())}>Déconnexion</button>
            </>
          ) : (
            <div className="adb-pw">
              <input type="password" placeholder="Mot de passe (6 7rouf+)" value={a} onChange={(e) => setA(e.target.value)} />
              <input type="password" placeholder="3awed nafs l-mot de passe" value={b} onChange={(e) => setB(e.target.value)} />
              <button className="adb-btn-main" onClick={savePw}>Enregistrer</button>
              {msg && <p>{msg}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- App ---------------- */
export function App() {
  const [user, setUser] = useState<any>(undefined);
  const [localOnly, setLocalOnly] = useState(!HAS_FB);
  const [value, setValue] = useState<AppValue>({ children: [] });
  const [initialToolState, setInitialToolState] = useState<Partial<DrawnixToolState>>();
  const [preference, setPreference] = useState<MainBoardPreference>({ language: 'fr', copyTransparent: false, exportTransparent: false });
  const [loaded, setLoaded] = useState(false);
  const [tutorial, setTutorial] = useState(false);
  const [rev, setRev] = useState(0);
  const [sync, setSync] = useState(HAS_FB ? 'busy' : 'local');
  const [adlany, setAdlany] = useState<boolean>(() => { try { return localStorage.getItem(ADLANY_KEY) !== '0'; } catch (e) { return true; } });
  const boardRef = useRef<PlaitBoard | null>(null);
  const cloud = useRef({ v: 0, n: 0, lastStr: '', timer: 0 as any, saving: false, pending: false, lastEdit: 0 });
  const valueRef = useRef<AppValue>(value);
  valueRef.current = value;

  /* Auth */
  useEffect(() => {
    if (!HAS_FB) return;
    const un = fb().auth().onAuthStateChanged((u: any) => setUser(u || null));
    return () => un();
  }, []);

  /* Style Adlany's */
  useEffect(() => {
    document.body.classList.toggle('adlany', adlany);
    try { localStorage.setItem(ADLANY_KEY, adlany ? '1' : '0'); } catch (e) { /* ok */ }
  }, [adlany]);
  const toggleStyle = () => {
    const next = !adlany;
    setAdlany(next);
    const b = boardRef.current;
    if (b) { try { BoardTransforms.updateThemeColor(b, (next ? 'dark' : 'default') as ThemeColorMode); } catch (e) { /* ok */ } }
  };

  const updatePreference = (partial: Partial<MainBoardPreference>) => {
    setPreference((cur) => { const n = { ...cur, ...partial }; localforage.setItem(MAIN_BOARD_PREFERENCE_KEY, n); return n; });
  };

  /* Chargement */
  const uid = user ? user.uid : null;
  useEffect(() => {
    if (HAS_FB && !localOnly && user === undefined) return;
    if (HAS_FB && !localOnly && !user) return;
    let cancelled = false;
    (async () => {
      const [storedData, storedToolState, storedPreference] = await Promise.all([
        localforage.getItem(MAIN_BOARD_CONTENT_KEY + (uid ? '_' + uid : '')),
        localforage.getItem(MAIN_BOARD_TOOL_STATE_KEY),
        localforage.getItem(MAIN_BOARD_PREFERENCE_KEY),
      ]);
      let data = storedData as AppValue | null;
      if (uid) {
        try {
          const r = await cloudLoad(uid);
          if (r.data) { data = { ...r.data, viewport: data ? data.viewport : undefined }; cloud.current.v = r.v; }
          const m = await cloudRefs(uid).meta.get();
          cloud.current.n = m.exists ? m.data().n || 0 : 0;
          setSync('ok');
        } catch (e) { console.error(e); setSync('off'); }
      }
      if (cancelled) return;
      if (data) {
        if (adlany && (!data.theme || !data.theme.themeColorMode || data.theme.themeColorMode === 'default')) data = { ...data, theme: { ...(data.theme || {}), themeColorMode: 'dark' } as PlaitTheme };
        setValue(data);
        cloud.current.lastStr = JSON.stringify({ children: data.children, theme: data.theme });
        if (!data.children || data.children.length === 0) setTutorial(true);
      } else {
        if (adlany) setValue({ children: [], theme: { themeColorMode: 'dark' } as PlaitTheme });
        setTutorial(true);
      }
      if (storedToolState) setInitialToolState(storedToolState as Partial<DrawnixToolState>);
      if (storedPreference) setPreference(storedPreference as MainBoardPreference);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, localOnly, user === undefined]);

  /* Écoute des changements des autres appareils */
  useEffect(() => {
    if (!uid || !loaded) return;
    const un = cloudRefs(uid).meta.onSnapshot({ includeMetadataChanges: true }, async (snap: any) => {
      const md = snap.metadata;
      if (md.hasPendingWrites) setSync('busy');
      else if (md.fromCache) setSync(navigator.onLine ? 'busy' : 'off');
      else if (!cloud.current.saving && !cloud.current.pending) setSync('ok');
      if (!snap.exists) return;
      const d = snap.data();
      if (d.device === DEVICE || d.v <= cloud.current.v) return;
      if (Date.now() - cloud.current.lastEdit < 2500) return;
      try {
        const r = await cloudLoad(uid);
        if (!r.data) return;
        cloud.current.v = r.v; cloud.current.n = d.n || 0;
        cloud.current.lastStr = JSON.stringify({ children: r.data.children, theme: r.data.theme });
        setValue({ ...r.data, viewport: valueRef.current.viewport });
        setRev((x) => x + 1);
      } catch (e) { console.error(e); }
    }, (e: any) => { console.error(e); setSync('err'); });
    return () => un();
  }, [uid, loaded]);

  const flush = useCallback(async () => {
    const c = cloud.current;
    if (!uid) return;
    if (c.saving) { c.pending = true; return; }
    const v = valueRef.current;
    const str = JSON.stringify({ children: v.children, theme: v.theme });
    if (str === c.lastStr) return;
    c.saving = true; setSync('busy');
    try {
      const r = await cloudSave(uid, v, c.n);
      c.v = r.v; c.n = r.n; c.lastStr = str; setSync('ok');
    } catch (e: any) { console.error(e); setSync('err'); }
    c.saving = false;
    if (c.pending) { c.pending = false; flush(); }
  }, [uid]);

  useEffect(() => {
    const h = () => { if (cloud.current.timer) { clearTimeout(cloud.current.timer); flush(); } };
    window.addEventListener('beforeunload', h);
    document.addEventListener('visibilitychange', h);
    return () => { window.removeEventListener('beforeunload', h); document.removeEventListener('visibilitychange', h); };
  }, [flush]);

  if (HAS_FB && !localOnly) {
    if (user === undefined) return <div className="adb-splash"><div className="adb-logo-big">A</div></div>;
    if (!user) return <Login onLocal={() => setLocalOnly(true)} />;
  }
  if (!loaded) return <div className="adb-splash"><div className="adb-logo-big">A</div></div>;

  return (
    <>
      <Drawnix
        key={rev}
        value={value.children}
        viewport={value.viewport}
        theme={value.theme}
        initialToolState={initialToolState}
        initialLanguage={preference.language}
        initialPreference={{ copyTransparent: preference.copyTransparent, exportTransparent: preference.exportTransparent }}
        onLanguageChange={(language) => updatePreference({ language: language as Language })}
        onPreferenceChange={({ copyTransparent, exportTransparent }) => updatePreference({ copyTransparent, exportTransparent })}
        onChange={(v) => {
          const newValue = v as AppValue;
          localforage.setItem(MAIN_BOARD_CONTENT_KEY + (uid ? '_' + uid : ''), newValue);
          setValue(newValue);
          valueRef.current = newValue;
          if (newValue.children && newValue.children.length > 0) setTutorial(false);
          if (uid) {
            const str = JSON.stringify({ children: newValue.children, theme: newValue.theme });
            if (str !== cloud.current.lastStr) {
              cloud.current.lastEdit = Date.now();
              clearTimeout(cloud.current.timer);
              cloud.current.timer = setTimeout(() => { cloud.current.timer = 0; flush(); }, 1200);
              setSync('busy');
            }
          }
        }}
        onToolStateChange={(toolState) => { localforage.setItem(MAIN_BOARD_TOOL_STATE_KEY, toolState); }}
        tutorial={tutorial}
        afterInit={(board) => { boardRef.current = board; }}
      ></Drawnix>
      <AccountBar user={user} adlany={adlany} onToggle={toggleStyle} sync={uid ? sync : 'local'} />
    </>
  );
}

export default App;

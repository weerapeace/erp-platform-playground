/**
 * ตัวเชื่อมหน้า 3D (public/doll3d ในกรอบ) กับบัญชี — ใช้ผ่าน Doll3dFrame เท่านั้น
 *   หน้า 3D ยังเก็บทุกอย่างในเบราว์เซอร์เหมือนเดิม (ใช้ได้ตอนไม่มีเน็ต) · ตัวนี้คอยเทียบกับบัญชี ส่งขึ้น/ดึงลง
 *   กติกา = planSync (lib/avatar3d) : ไม่ทับเงียบ ๆ · ลบเฉพาะที่ผู้ใช้กดลบ · แก้ชนกันเก็บไว้ทั้งสองตัว
 *   ของที่คุยกับหน้า 3D: window.DOLLA (รายการ/ตัวที่แต่ง/ถ่ายรูป) · window.DOLLI (ชิ้นที่นำเข้า) · IndexedDB "doll-import-db" (m = การ์ด · d = ก้อนหนัก)
 *   จำใน localStorage "doll-acct" = บัญชีไหน + รุ่นล่าสุดที่ตรงกัน · คนอื่นล็อกอินเครื่องเดียวกัน = เก็บของคนเดิมแยกไว้ (doll-stash-db) แล้วเอาของคนใหม่ขึ้น
 */
import { supabaseBrowser } from "@/lib/supabase-browser";
import { tr } from "@/lib/lang";
import {
  A3D_CHUNK, A3D_LOOK_ID, A3D_PIECE_MAX, decodePiece, encodePiece, itemHash, mergeFest, planSync,
  type A3dKind, type A3dPut, type A3dRow, type A3dShot, type Avatar3dPhoto, type LocalItem, type SyncStep,
} from "@/lib/avatar3d";

type Data = Record<string, unknown>;
type ListKind = "slot" | "hair" | "makeup" | "logo" | "hand" | "fest" | "face";
type Snapshot = { look: Data; isNew: boolean; lists: Record<ListKind, { id: string; data: Data }[]>; gone: string[] };
/** ของที่หน้า 3D เปิดให้ใช้ (public/doll3d — โมดูลบัญชี) */
export type DollPage = {
  v: number; ready: boolean; get: () => Snapshot; put: (k: ListKind, add: { id: string; data: Data }[], del?: string[]) => boolean; look: (o: Data) => boolean;
  gone: (ids: string[], on: 0 | 1) => void; listen: (f: ((key: string) => void) | null) => void; status: (t: string, bad?: boolean) => void;
  worn: () => string[]; thumb: () => string; pic: (o: Pick<A3dShot, "crop" | "yaw" | "zoom">, w: number, h: number) => HTMLCanvasElement; busy: () => boolean;
  /** ชิ้นที่นำเข้าที่ใส่อยู่ โหลดมาครบแล้ว */ dressed: () => boolean;
};
export type DollWindow = Window & { DOLLA?: DollPage; DOLLI?: { reload?: (ids: string[]) => Promise<void> } };
type Card = Data & { id: string; name?: string; del?: number; dv?: string };

export type DollSyncState = {
  /** start กำลังต่อ · off ยังไม่เปิดที่เก็บ/ไม่ได้ล็อกอิน (เก็บในเครื่องอย่างเดียว) · busy กำลังบันทึก · ok ตรงกับบัญชีแล้ว · offline ส่งไม่ได้ตอนนี้ */
  mode: "start" | "off" | "busy" | "ok" | "offline";
  used: number; max: number; trash: A3dRow[]; photo: Avatar3dPhoto | null; at: number | null;
  /** เก็บกับบัญชีไม่ได้ (อยู่ในเครื่องนี้เท่านั้น) */ kept: { id: string; name: string; why: "big" | "quota" | "full" | "bad" }[];
};
const ACCT = "doll-acct";
const LS = ["doll-look", "doll-slots", "doll-slots-gone", "doll-hair-sets", "doll-makeups", "doll-bag-logos", "doll-hands", "doll-hands-gone", "doll-fests", "doll-fests-gone", "doll-faces", "doll-gone"];
const LISTS: ListKind[] = ["slot", "hair", "makeup", "logo", "hand", "fest", "face"];
type Acct = { uid: string | null; base: Record<string, { rev: number; h: string; dv?: string }> };

class Off extends Error {}
class Net extends Error {}

/** ไม่ใช้ apiFetch: บันทึกเองทุกไม่กี่วินาที จะไปสั่งให้หน้าข้างหลังโหลดใหม่ (refresh-bus) */
async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabaseBrowser.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Off("signed out");
  const headers = new Headers(init.headers); headers.set("Authorization", `Bearer ${token}`);
  let r: Response;
  try { r = await fetch(path, { ...init, headers }); } catch { throw new Net("offline"); }
  if (r.status === 401) throw new Off("signed out");
  if (r.status >= 500 && r.status !== 503) throw new Net(String(r.status));
  return r;
}
const json = async (r: Response) => (await r.json().catch(() => ({}))) as { data?: Data | null; error?: string | null; code?: string };

// ── IndexedDB ของหน้านำเข้า (โครงเดียวกับ import.js) + ที่เก็บของคนก่อนหน้า ───────────────
//   เบราว์เซอร์บางตัว (หรือแท็บเก่าค้าง) เปิดแล้วไม่ตอบเลย → รอ 5 วิพอ ไม่งั้นหน้า 3D ค้างที่ "กำลังเปิดตัวละครของคุณ"
const openDb = (name: string, stores: [string, string][]) => new Promise<IDBDatabase>((ok, no) => {
  const q = indexedDB.open(name, 1); let late = false; const timer = setTimeout(() => { late = true; no(new Error("slow")); }, 5000);
  q.onupgradeneeded = () => { for (const [s, key] of stores) if (!q.result.objectStoreNames.contains(s)) q.result.createObjectStore(s, { keyPath: key }); };
  q.onsuccess = () => { clearTimeout(timer); if (late) { q.result.close(); return; } q.result.onversionchange = () => q.result.close(); ok(q.result); }; q.onerror = () => { clearTimeout(timer); no(q.error); }; q.onblocked = () => { clearTimeout(timer); late = true; no(new Error("blocked")); };
});
const tx = <T,>(d: IDBDatabase, st: string[], md: IDBTransactionMode, f: (t: IDBTransaction) => IDBRequest<T> | void) => new Promise<T | undefined>((ok, no) => {
  const t = d.transaction(st, md), q = f(t); t.oncomplete = () => ok(q ? q.result : undefined); t.onerror = t.onabort = () => no(t.error ?? new Error("db"));
});
const pieceDb = () => openDb("doll-import-db", [["m", "id"], ["d", "id"]]);
const stashDb = () => openDb("doll-stash-db", [["p", "uid"]]);

const readAcct = (): Acct => { try { const a = JSON.parse(localStorage.getItem(ACCT) ?? "null") as Acct | null; if (a && typeof a === "object" && a.base) return a; } catch { /* เสีย = เริ่มใหม่ */ } return { uid: null, base: {} }; };
const writeAcct = (a: Acct) => { try { localStorage.setItem(ACCT, JSON.stringify(a)); } catch { /* พื้นที่เต็ม: รอบหน้าเทียบใหม่จากค่าจริง */ } };
const rid = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const cardData = (c: Card): Data => { const { id: _i, del: _d, ...d } = c; void _i; void _d; return d; };
const nameOf = (kind: A3dKind, d: Data): string | null => { const n = kind === "look" ? d.nm : kind === "slot" ? (d.s as Data | undefined)?.nm : kind === "piece" ? d.name : kind === "hand" || kind === "fest" ? d.n : d.nm; return typeof n === "string" && n.trim() ? n.trim().slice(0, 60) : null; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** รอหน้า 3D พร้อม (null = เปิดไม่ขึ้น/หน้าเก่าที่ยังไม่มีโมดูลบัญชี) */
export async function dollReady(win: DollWindow, alive: () => boolean, ms = 60_000): Promise<DollPage | null> {
  for (const end = Date.now() + ms; alive() && Date.now() < end; await wait(250)) { try { if (win.DOLLA?.ready) return win.DOLLA; } catch { return null; } }
  return null;
}

export type DollSync = {
  /** เทียบกับบัญชีเดี๋ยวนี้ (ปุ่มลองใหม่) */ now: () => void;
  /** เอาของในถังขยะคืน */ restore: (row: A3dRow) => Promise<boolean>;
  setPhoto: (p: Avatar3dPhoto | null) => void;
  /** ปิดหน้า 3D: ส่งที่ค้างอยู่ให้จบ */ stop: () => void;
};

export function startDollSync(win: DollWindow, page: DollPage, onState: (s: DollSyncState) => void, onEdit?: () => void): DollSync {
  let st: DollSyncState = { mode: "start", used: 0, max: 0, trash: [], photo: null, at: null, kept: [] };
  let dead = false, off = false, running = false, again = false, full = 0, timer: ReturnType<typeof setTimeout> | null = null, back = 0, pdb: IDBDatabase | null | undefined, pdbAt = 0, who: string | null = null;
  const remote = new Map<string, A3dRow>(), skip = new Map<string, string>();
  const set = (p: Partial<DollSyncState>) => { if (dead) return; st = { ...st, ...p }; onState(st); try { page.status(st.mode === "ok" ? tr("บันทึกกับบัญชีแล้ว", "Saved to your account") : st.mode === "busy" ? tr("กำลังบันทึก…", "Saving…") : st.mode === "offline" ? tr("เก็บในเครื่องไว้ก่อน", "Kept on this device for now") : ""); } catch { /* กรอบถูกปิด */ } };
  const plan = (ms: number) => { if (dead || off) return; if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; void run(); }, ms); };
  const tidy = () => set({ trash: [...remote.values()].filter((r) => r.deleted).sort((a, b) => (b.deleted_at ?? "").localeCompare(a.deleted_at ?? "")), used: [...remote.values()].reduce((s, r) => s + (r.deleted ? 0 : r.bytes), 0) });

  /** null = ที่เก็บชิ้นในเบราว์เซอร์เปิดไม่ได้ตอนนี้ (ลองใหม่หลัง 1 นาที) → pass() ข้ามเฉพาะชิ้นที่นำเข้า ไม่นับว่าลบ */
  const db = async () => { if (pdb === undefined || (pdb === null && Date.now() - pdbAt > 60_000)) { pdb = await pieceDb().catch(() => null); pdbAt = Date.now(); } return pdb; };
  const cards = async (): Promise<Card[]> => { const d = await db(); if (!d) return []; return (((await tx(d, ["m"], "readonly", (t) => t.objectStore("m").getAll()).catch(() => [])) ?? []) as Card[]).filter((c) => c && /^\d{6,16}$/.test(String(c.id))); };
  const heavy = async (id: string) => { const d = await db(); return d ? ((await tx(d, ["d"], "readonly", (t) => t.objectStore("d").get(id)).catch(() => undefined)) as Data | undefined) : undefined; };
  const putPiece = async (c: Card, d?: Data) => { const o = await db(); if (!o) throw new Error("nodb"); await tx(o, ["m", "d"], "readwrite", (t) => { if (d) t.objectStore("d").put(d); t.objectStore("m").put(c); }); };
  const reload = async (ids: string[]) => { if (ids.length && !dead) await win.DOLLI?.reload?.(ids).catch(() => {}); };

  // ── ก้อนหนัก ขึ้น/ลง ──
  async function upload(id: string): Promise<{ up: string; parts: number; bytes: number } | "none" | "big" | "quota"> {
    const rec = await heavy(id); if (!rec) return "none";
    const buf = await encodePiece(rec); if (buf.byteLength > A3D_PIECE_MAX) return "big";
    const up = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("") + Date.now().toString(36), parts = Math.ceil(buf.byteLength / A3D_CHUNK);
    for (let n = 0; n < parts; n++) {
      const r = await call(`/api/avatar-3d/file?up=${up}&n=${n}`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: buf.slice(n * A3D_CHUNK, (n + 1) * A3D_CHUNK) });
      if (!r.ok) { const j = await json(r); if (j.code === "off") throw new Off("off"); if (j.code === "quota") return "quota"; if (j.code === "big") return "big"; throw new Net(j.error ?? "upload"); }
    }
    return { up, parts, bytes: buf.byteLength };
  }
  async function download(row: A3dRow): Promise<Data | null> {
    if (!row.file) return null;
    const got: Uint8Array[] = [];
    for (let n = 0; n < row.file.parts; n++) { const r = await call(`/api/avatar-3d/file?id=${encodeURIComponent(row.id)}&n=${n}`); if (!r.ok) return null; got.push(new Uint8Array(await r.arrayBuffer())); }
    const all = new Uint8Array(got.reduce((s, u) => s + u.byteLength, 0)); let q = 0; for (const u of got) { all.set(u, q); q += u.byteLength; }
    try { return decodePiece(all); } catch { return null; }
  }

  // ── ของในเครื่องตอนนี้ ──
  type Local = { snap: Snapshot; items: Map<string, LocalItem & { data: Data }>; gone: string[]; bin: Map<string, Card> };
  async function local(base: Acct["base"]): Promise<Local> {
    const cs = await cards(), snap = page.get(), items: Local["items"] = new Map(), bin = new Map<string, Card>();
    const add = (id: string, kind: A3dKind, data: Data) => items.set(id, { id, kind, data, hash: itemHash(kind, data) });
    const { tab: _t, ...look } = snap.look; void _t; add(A3D_LOOK_ID, "look", look);
    for (const k of LISTS) for (const o of snap.lists[k] ?? []) add(o.id, k, o.data);
    for (const c of cs) { if (c.del) bin.set(c.id, c); else add(c.id, "piece", cardData(c)); }
    // ชิ้นในถังขยะของเครื่อง = ลบ เฉพาะที่ยังไม่ได้บอกบัญชี (มี base) — เอาคืนจากเครื่องอื่นแล้วต้องไม่โดนลบซ้ำ
    return { snap, items, bin, gone: [...snap.gone, ...[...bin.keys()].filter((id) => base[id])] };
  }
  const changed = (id: string, hash: string | undefined): boolean => {   // ผู้ใช้แก้ระหว่างรอเน็ต = รอบหน้าค่อยตัดสินใหม่
    const s = page.get(); if (id === A3D_LOOK_ID) { const { tab: _t, ...d } = s.look; void _t; return itemHash("look", d) !== hash; }
    for (const k of LISTS) { const o = s.lists[k]?.find((x) => x.id === id); if (o) return itemHash(k, o.data) !== hash; }
    return hash !== undefined;
  };

  async function pullAll() {
    const r = await call("/api/avatar-3d"), j = await json(r), d = j.data as { off?: boolean; items?: A3dRow[]; max?: number; user_id?: string; photo?: Avatar3dPhoto | null } | null | undefined;
    if (!r.ok || !d) throw new Net(j.error ?? "load");
    if (d.off || !d.user_id) throw new Off("off");
    remote.clear(); for (const x of d.items ?? []) remote.set(x.id, x);
    set({ max: d.max ?? 0, photo: d.photo ?? null }); full = Date.now();
    return d.user_id;
  }
  async function send(items: A3dPut[], acct: Acct, hashes: Map<string, string>, dv = new Map<string, string>()): Promise<boolean> {
    const r = await call("/api/avatar-3d", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) }), j = await json(r);
    const res = (j.data as { results?: { id: string; rev?: number; conflict?: A3dRow; error?: string; code?: string }[] } | null)?.results;
    if (!r.ok || !res) throw new Net(j.error ?? "save");
    let clash = false;
    for (const x of res) {
      const it = items.find((i) => i.id === x.id); if (!it) continue;
      if (x.conflict) { remote.set(x.id, x.conflict); clash = true; continue; }
      if (x.code === "off") throw new Off("off");
      if (x.code === "db" || x.code === "file") throw new Net(x.error ?? "save");
      if (x.error) { skip.set(x.id, hashes.get(x.id) ?? ""); const why = x.code === "quota" || x.code === "full" || x.code === "big" ? x.code : "bad"; keep(x.id, nameOf(it.kind, it.data ?? {}), why); continue; }
      const old = remote.get(x.id);
      if (it.deleted) { if (old) remote.set(x.id, { ...old, deleted: true, deleted_at: new Date().toISOString(), rev: x.rev ?? 0 }); delete acct.base[x.id]; }
      else {
        remote.set(x.id, { id: x.id, kind: it.kind, name: it.name ?? null, data: it.data ?? old?.data ?? {}, rev: x.rev ?? 1, bytes: it.file ? it.file.bytes : old?.bytes ?? 0, file: it.file ? { up: it.file.up, parts: it.file.parts } : old?.file ?? null, deleted: false, deleted_at: null, updated_at: new Date().toISOString() });
        acct.base[x.id] = { rev: x.rev ?? 1, h: hashes.get(x.id) ?? "", ...(dv.has(x.id) ? { dv: dv.get(x.id) } : acct.base[x.id]?.dv ? { dv: acct.base[x.id].dv } : {}) };
        if (st.kept.some((k) => k.id === x.id)) set({ kept: st.kept.filter((k) => k.id !== x.id) });
      }
    }
    writeAcct(acct);
    return clash;
  }
  const keep = (id: string, name: string | null, why: DollSyncState["kept"][number]["why"]) => set({ kept: [...st.kept.filter((k) => k.id !== id), { id, name: name ?? tr("ไม่มีชื่อ", "Unnamed"), why }] });
  const wantsFile = (it: LocalItem & { data: Data }, acct: Acct) => it.kind === "piece" && it.data.route !== "A" && acct.base[it.id]?.dv !== String(it.data.dv ?? "0");

  /** คนละบัญชีกับครั้งก่อนในเบราว์เซอร์นี้ → เก็บของคนเดิมไว้ให้ครบ แล้วเอาของคนใหม่ (ถ้าเคยเก็บไว้) กลับมา */
  async function swapUser(from: string, to: string) {
    const s = await stashDb(), d = await db(); if (!d) { s.close(); throw new Net("db"); }   // อ่านชิ้นของคนเดิมไม่ได้ = ยังไม่สลับ (กันของปนบัญชี)
    const both = async (st2: string) => ((await tx(d, [st2], "readonly", (t) => t.objectStore(st2).getAll())) as Data[]);
    const [m, dd] = [await both("m"), await both("d")], ls: Record<string, string> = {};
    for (const k of LS) { const v = localStorage.getItem(k); if (v) ls[k] = v; }
    const has = await tx(s, ["p"], "readonly", (t) => t.objectStore("p").getKey(from));
    if (!has) await tx(s, ["p"], "readwrite", (t) => { t.objectStore("p").put({ uid: from, ls, m, d: dd, acct: readAcct() }); });
    const mine = (await tx(s, ["p"], "readonly", (t) => t.objectStore("p").get(to))) as { ls: Record<string, string>; m: Data[]; d: Data[]; acct: Acct } | undefined;
    page.listen(null);
    await tx(d, ["m", "d"], "readwrite", (t) => { for (const [n, a] of [["m", mine?.m], ["d", mine?.d]] as const) { const o = t.objectStore(n); o.clear(); for (const x of a ?? []) o.put(x); } });
    for (const k of LS) { const v = mine?.ls[k]; if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); }
    writeAcct(mine?.acct ?? { uid: to, base: {} });
    if (mine) await tx(s, ["p"], "readwrite", (t) => { t.objectStore("p").delete(to); });
    s.close(); pdb?.close(); dead = true; win.location.reload();   // กรอบโหลดใหม่ → Doll3dFrame เริ่มตัวเชื่อมใหม่เอง
  }

  async function step(s: SyncStep, L: Local, acct: Acct): Promise<void> {
    const l = L.items.get(s.id), r = remote.get(s.id);
    const lists = (k: A3dKind): k is ListKind => (LISTS as string[]).includes(k);
    /** ของในบัญชี → ตัวใหม่ในเครื่อง (อีกเวอร์ชันของตัวที่แก้ชนกัน) */
    const copyIn = async (row: A3dRow) => {
      const tag = tr("อีกเครื่อง", "other device"), nm = (x: string | null) => `${(x ?? tr("ตัวละคร", "Character")).slice(0, 26)} (${tag})`;
      if (row.kind === "look" || row.kind === "slot") {
        const { img, ...rest } = row.data, s2 = row.kind === "look" ? rest : (rest.s as Data);
        const same = itemHash("slot", { s: s2 }); if (page.get().lists.slot.some((o) => itemHash("slot", { s: o.data.s }) === same)) return;
        page.put("slot", [{ id: rid(), data: { s: { ...s2, nm: nm(nameOf(row.kind, row.data)) }, img: img ?? "" } }]);
      } else if (lists(row.kind)) page.put(row.kind, [{ id: rid(), data: row.kind === "makeup" || row.kind === "logo" || row.kind === "face" ? { ...row.data, nm: nm(nameOf(row.kind, row.data)).slice(0, 24) } : row.kind === "hand" ? { ...row.data, n: nm(nameOf("hand", row.data) ?? tr("ท่ามือ", "Hand shape")).slice(0, 30) } : row.data }]);
      else if (row.kind === "piece") {
        const id = String(Date.now()), d = row.file ? await download(row) : null; if (row.file && !d) throw new Net("file");
        await putPiece({ ...row.data, id, name: nm(row.name), ts: Number(id) } as Card, d ? { ...d, id } : undefined); await reload([id]);
      }
    };
    if (s.do === "same") acct.base[s.id] = { ...acct.base[s.id], rev: s.rev, h: s.h };
    else if (s.do === "forget") { delete acct.base[s.id]; if (L.snap.gone.includes(s.id)) page.gone([s.id], 0); }
    else if (s.do === "drop") {
      if (lists(s.kind)) { if (changed(s.id, l?.hash)) return; page.put(s.kind, [], [s.id]); }
      else if (s.kind === "piece" && l) { await putPiece({ ...l.data, id: s.id, del: Date.now() } as Card); await reload([s.id]); }
      delete acct.base[s.id];
    } else if (s.do === "pull" && r) {
      if (r.kind === "look") { if (changed(s.id, l?.hash)) return; if (page.look(r.data)) { const { tab: _t, ...d } = page.get().look; void _t; acct.base[s.id] = { rev: r.rev, h: itemHash("look", d) }; } else acct.base[s.id] = { rev: r.rev, h: l?.hash ?? "" }; }
      else if (lists(r.kind)) { if (l && changed(s.id, l.hash)) return; if (page.put(r.kind, [{ id: s.id, data: r.data }])) acct.base[s.id] = { rev: r.rev, h: itemHash(r.kind, r.data) }; }
      else {
        const have = L.bin.get(s.id) ?? (l ? ({ ...l.data, id: s.id } as Card) : null), dv = String(r.data.dv ?? "0"); let d: Data | null = null;
        if (r.file && (!have || String(have.dv ?? "0") !== dv || !(await heavy(s.id)))) { d = await download(r); if (!d) throw new Net("file"); }
        await putPiece({ ...r.data, id: s.id } as Card, d ? { ...d, id: s.id } : undefined);
        acct.base[s.id] = { rev: r.rev, h: itemHash("piece", r.data), dv }; await reload([s.id]);
      }
    } else if (s.do === "swapLook" && r && l) {
      const same = itemHash("slot", { s: l.data });
      if (!L.snap.lists.slot.some((o) => itemHash("slot", { s: o.data.s }) === same)) page.put("slot", [{ id: rid(), data: { s: { ...l.data, nm: nameOf("look", l.data) ?? tr("ตัวที่แต่งในเครื่องนี้", "Made on this device") }, img: page.thumb() } }]);
      if (page.look(r.data)) { const { tab: _t, ...d } = page.get().look; void _t; acct.base[s.id] = { rev: r.rev, h: itemHash("look", d) }; }
    } else if (s.do === "keepBoth" && r && l) {
      if (r.kind === "fest") page.put("fest", [{ id: s.id, data: mergeFest(l.data, r.data) }]); else await copyIn(r);
      acct.base[s.id] = { ...acct.base[s.id], rev: r.rev, h: r.kind === l.kind ? itemHash(r.kind, r.data) : "" };   // รอบถัดไป = แก้ฝั่งเดียว → ส่งของเครื่องนี้ขึ้น
    } else if (s.do === "push" && l) {
      let file: A3dPut["file"]; const dv = new Map<string, string>(), hs = new Map([[s.id, l.hash]]);
      if (wantsFile(l, acct)) { const u = await upload(s.id); if (u === "big" || u === "quota") { skip.set(s.id, l.hash); keep(s.id, nameOf(l.kind, l.data), u); return; } if (u !== "none") file = u; dv.set(s.id, String(l.data.dv ?? "0")); }
      await send([{ id: s.id, kind: l.kind, name: nameOf(l.kind, l.data), data: l.data, rev: s.rev, ...(file ? { file } : {}) }], acct, hs, dv);
    } else if (s.do === "delete") { await send([{ id: s.id, kind: s.kind, rev: s.rev, deleted: true }], acct, new Map()); page.gone([s.id], 0); }
    writeAcct(acct);
  }

  const ORDER: Record<SyncStep["do"], number> = { same: 0, forget: 0, delete: 1, drop: 1, keepBoth: 2, pull: 3, swapLook: 5, push: 6 };
  /** อีกแท็บเทียบไปแล้วหลังเราโหลดรายการ (รุ่นที่จำร่วมกันใหม่กว่าที่แท็บนี้รู้) → ต้องโหลดใหม่ก่อน ไม่งั้นเข้าใจผิดว่าแก้ชนกัน */
  const behind = () => { const a = readAcct(); return a.uid !== who || Object.entries(a.base).some(([id, b]) => { const r = remote.get(id); return !r || r.rev < b.rev; }); };
  async function pass(fetchAll: boolean) {
    if (fetchAll || !full || behind()) {
      const uid = await pullAll(), a = readAcct();
      if (a.uid && a.uid !== uid) { await swapUser(a.uid, uid); return; }
      if (a.uid !== uid) writeAcct({ uid, base: {} });
      who = uid;
    }
    for (let turn = 0; turn < 5 && !dead; turn++) {
      const noDb = !(await db()), acct = readAcct(), L = await local(acct.base), look = new Set(page.worn()), rl = remote.get(A3D_LOOK_ID);
      for (const k of ["iT", "iB", "iH", "iA", "iC"]) { const v = rl?.data[k]; if (typeof v === "string") look.add(v.split(",")[0]); }
      const steps = planSync({ local: [...L.items.values()], gone: L.gone, base: acct.base, lookIsNew: L.snap.isNew, remote: [...remote.values()].map((r) => ({ id: r.id, kind: r.kind, hash: r.deleted ? "" : itemHash(r.kind, r.data), rev: r.rev, deleted: r.deleted })) })
        .filter((s) => !(noDb && (remote.get(s.id)?.kind ?? L.items.get(s.id)?.kind ?? "piece") === "piece") && !(s.do === "push" && skip.get(s.id) === L.items.get(s.id)?.hash));
      if (!steps.some((s) => s.do !== "same" && s.do !== "forget")) { for (const s of steps) await step(s, L, acct); break; }
      if (turn === 4) { again = true; break; }
      set({ mode: "busy" });
      // ลำดับ: ลบ → เก็บอีกเวอร์ชัน → ดึงรายการ · ชิ้นที่ตัวละครใส่ · ตัวที่แต่ง → ส่งขึ้น → ดึงชิ้นที่เหลือ
      const rank = (s: SyncStep) => (s.do === "pull" ? (s.kind === "piece" ? (look.has(s.id) ? 3.5 : 9) : s.kind === "look" ? 5 : 3) : s.do === "push" && s.kind === "piece" ? 7 : ORDER[s.do]);
      steps.sort((a, b) => rank(a) - rank(b));
      const small = steps.filter((s): s is Extract<SyncStep, { do: "push" }> => s.do === "push" && !(L.items.get(s.id) && wantsFile(L.items.get(s.id)!, acct)));
      let sent = false;
      for (const s of steps) {
        if (dead) return;
        if (!small.includes(s as never)) { await step(s, L, acct); continue; }
        if (sent) continue; sent = true;
        // ของเล็กส่งรวมกันทีละชุด (≤ 20 ชิ้น · ≤ 2.5 MB)
        let batch: A3dPut[] = [], size = 0; const hs = new Map(small.map((x) => [x.id, L.items.get(x.id)!.hash]));
        const flush = async () => { if (batch.length) await send(batch, acct, hs); batch = []; size = 0; };
        for (const x of small) {
          const it = L.items.get(x.id)!, data = it.kind === "look" ? { ...it.data, img: page.thumb() } : it.data, n = JSON.stringify(data).length;
          if (batch.length >= 20 || size + n > 2_500_000) await flush();
          batch.push({ id: it.id, kind: it.kind, name: nameOf(it.kind, it.data), data, rev: x.rev }); size += n;
        }
        await flush();
      }
      tidy();
    }
    if (!dead) { tidy(); set({ mode: "ok", at: Date.now() }); }
  }
  async function run(fetchAll = false) {
    if (dead || off) return;
    if (running) { again = true; if (fetchAll) full = 0; return; }
    running = true;
    try {
      const go = () => pass(fetchAll);
      // เปิดสองแท็บ = ทำทีละแท็บ
      if (navigator.locks) await navigator.locks.request("doll-acct", go); else await go();
      back = 0;
    } catch (e) {
      if (dead) { /* ปิดไปแล้ว */ }
      else if (e instanceof Off) { off = true; set({ mode: "off" }); }
      else { if (!(e instanceof Net)) console.error("[doll3d]", e); set({ mode: "offline" }); full = 0; back = Math.min(300_000, back ? back * 2 : 20_000); plan(back); }
    } finally { running = false; if (again && !dead) { again = false; plan(400); } }
  }
  const edit = () => { onEdit?.(); if (st.mode === "ok") set({ mode: "busy" }); plan(back ? Math.max(back, 2500) : 2500); };
  const look = () => { if (document.hidden) return; if (Date.now() - full > 45_000 || st.mode === "offline") void run(true); };
  const online = () => { back = 0; void run(true); };
  page.listen(edit);
  window.addEventListener("focus", look); document.addEventListener("visibilitychange", look); window.addEventListener("online", online);
  onState(st); void run(true);

  return {
    now: () => { back = 0; skip.clear(); set({ kept: [] }); void run(true); },
    setPhoto: (photo) => set({ photo }),
    restore: async (row) => {
      try {
        const r = await call("/api/avatar-3d", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: [{ id: row.id, kind: row.kind, rev: row.rev, deleted: false }] }) }), j = await json(r);
        const x = (j.data as { results?: { rev?: number; error?: string }[] } | null)?.results?.[0];
        if (!r.ok || !x || x.error) return false;
        void run(true); return true;   // rev ใหม่/ชนกัน = โหลดรายการล่าสุดแล้วดึงลงเอง
      } catch { return false; }
    },
    stop: () => {
      if (dead) return;
      window.removeEventListener("focus", look); document.removeEventListener("visibilitychange", look); window.removeEventListener("online", online);
      const pending = !!timer || running; if (timer) clearTimeout(timer);
      try { page.listen(null); } catch { /* กรอบหายไปแล้ว */ }
      if (off || st.mode === "offline" || st.mode === "start") { dead = true; pdb?.close(); return; }
      // ปิดก่อนครบ 2.5 วิ: ส่งเฉพาะของเล็กที่แก้ค้างอยู่ จากภาพล่าสุดของหน้า 3D (ที่เหลือรอบหน้าเก็บต่อ — ในเครื่องยังมีครบ)
      let snap: Snapshot | null = null; try { if (pending) snap = page.get(); } catch { /* อ่านไม่ได้ = รอบหน้า */ }
      const wasRunning = running; dead = true; pdb?.close();
      if (!snap || wasRunning) return;
      const acct = readAcct(), out: A3dPut[] = [], hs = new Map<string, string>();
      const add = (id: string, kind: A3dKind, data: Data) => { const h = itemHash(kind, data), b = acct.base[id], r = remote.get(id); if (b && b.h !== h && r && !r.deleted && r.rev === b.rev) { out.push({ id, kind, name: nameOf(kind, data), data: kind === "look" && r.data.img ? { ...data, img: r.data.img } : data, rev: b.rev }); hs.set(id, h); } else if (!b && !r) { out.push({ id, kind, name: nameOf(kind, data), data, rev: 0 }); hs.set(id, h); } };
      const { tab: _t, ...d } = snap.look; void _t; add(A3D_LOOK_ID, "look", d);
      for (const k of LISTS) for (const o of snap.lists[k] ?? []) add(o.id, k, o.data);
      if (out.length) void send(out.slice(0, 20), acct, hs).catch(() => {});
    },
  };
}

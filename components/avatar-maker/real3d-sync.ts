/**
 * ตัวเชื่อม "3D สมจริง" (public/real3d) กับบัญชี — ใช้โดย real3d-frame เท่านั้น
 *   หน้า 3D เก็บในเบราว์เซอร์ตามปกติ (แยกตามคน) · ตัวนี้เทียบกับบัญชีด้วยกติกาเดียวกับตุ๊กตา 3D (planSync + /api/avatar-3d?real=1)
 *   1 ชิ้น = ตัวละคร (t: body) · ชุด (t: fit) · ตัวที่แต่งอยู่ (t: now) · ลบ = ถังขยะของหน้า 3D + ถังขยะบัญชี 30 วัน
 */
import { apiFetch } from "@/lib/api";
import { itemHash, planSync, type A3dPut, type A3dRow, type SyncBase } from "@/lib/avatar3d";
import { REAL3D_NOW_ID } from "@/lib/avatar3d-real";
import { tr } from "@/lib/lang";

type Data = Record<string, unknown>;
type Item = { id: string; name: string; img?: string; del?: number; s?: Data; w?: string };
export type RealState = "local" | "saving" | "ok" | "err";
export type RealWindow = Window & {
  REAL_CHANGED?: ((k: string) => void) | null;
  REALD?: { ready: [string, [string, string], Data][]; state: (s: RealState) => void; lang: (l: string) => void; reload: (now: boolean) => void };
};
export const realNs = (uid: string): string => `.${uid.slice(0, 13)}`;

export function startRealSync(win: RealWindow, uid: string): { stop: () => void } {
  const LS = `adultdoll.v1${realNs(uid)}`;
  const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(`${LS}.${k}`); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
  const write = (k: string, v: unknown) => { try { localStorage.setItem(`${LS}.${k}`, JSON.stringify(v)); } catch { /* ที่เก็บในเครื่องเต็ม: รอบหน้าลองใหม่ */ } };
  const remote = new Map<string, A3dRow>(), skip = new Map<string, string>();
  let timer: ReturnType<typeof setTimeout> | null = null, running = false, again = false, dead = false, back = 0, off = false;
  const show = (s: RealState) => { if (!dead) try { win.REALD?.state(s); } catch { /* กรอบหายไปแล้ว */ } };
  const plan = (ms: number) => { if (dead || off) return; if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; void run(); }, ms); };

  function local(base: SyncBase) {
    const m = new Map<string, { id: string; kind: "real"; hash: string; data: Data; name: string }>(), gone: string[] = [];
    const add = (id: string, name: string, data: Data) => m.set(id, { id, kind: "real", data, name, hash: itemHash("real", data) });
    for (const [t, L] of [["body", read<Item[]>("list", [])], ["fit", read<Item[]>("fits", [])]] as const) for (const x of L) {
      if (x.del) { if (base[x.id]) gone.push(x.id); continue; }
      add(x.id, x.name, { t, nm: x.name, ...(t === "body" ? { s: x.s ?? {} } : { w: x.w ?? "" }), img: x.img ?? "" });
    }
    const s = read<Data | null>("draft", null), nm = read("name", "");
    if (s) {
      const first = win.REALD?.ready[0]?.[2], fresh = !nm && !base[REAL3D_NOW_ID] && !!first && Object.keys(first).every((k) => String(s[k]) === String(first[k]));
      if (!fresh) add(REAL3D_NOW_ID, nm, { t: "now", nm, s });   // ยังไม่ได้แต่งอะไรในเครื่องนี้ = ไม่ทับของในบัญชี
    }
    return { m, gone };
  }
  const listOf = (d: Data) => (d.t === "fit" ? "fits" : "list");
  const put = (id: string, d: Data) => {
    if (d.t === "now") { write("draft", d.s); write("name", d.nm ?? ""); return; }
    const k = listOf(d), L = read<Item[]>(k, []), x: Item = { id, name: String(d.nm ?? ""), img: String(d.img ?? ""), ...(d.t === "fit" ? { w: String(d.w ?? "") } : { s: (d.s ?? {}) as Data }) };
    const i = L.findIndex((q) => q.id === id); if (i >= 0) L[i] = x; else L.unshift(x); write(k, L);
  };

  async function send(items: A3dPut[], base: SyncBase, hs: Map<string, string>) {
    const r = await apiFetch("/api/avatar-3d", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items }) });
    const res = ((await r.json().catch(() => null)) as { data?: { results?: { id: string; rev?: number; conflict?: A3dRow; error?: string; code?: string }[] } } | null)?.data?.results;
    if (!r.ok || !res) throw new Error("save");
    for (const x of res) {
      const it = items.find((q) => q.id === x.id); if (!it) continue;
      if (x.conflict) { remote.set(x.id, x.conflict); again = true; continue; }
      if (x.code === "db" || x.code === "off") throw new Error("save");
      if (x.error) { skip.set(x.id, hs.get(x.id) ?? ""); continue; }
      const old = remote.get(x.id), now = new Date().toISOString();
      remote.set(x.id, { id: x.id, kind: "real", name: it.name ?? null, data: it.data ?? old?.data ?? {}, rev: x.rev ?? 1, bytes: 0, file: null, deleted: !!it.deleted, deleted_at: it.deleted ? now : null, updated_at: now });
      if (it.deleted) delete base[x.id]; else base[x.id] = { rev: x.rev ?? 1, h: hs.get(x.id) ?? "" };
    }
    write("acct", base);
  }

  async function pass() {
    const r = await apiFetch("/api/avatar-3d?real=1"), d = ((await r.json().catch(() => null)) as { data?: { off?: boolean; items?: A3dRow[] } } | null)?.data;
    if (!r.ok || !d) throw new Error("load");
    if (d.off) { off = true; show("local"); return; }
    remote.clear(); for (const x of d.items ?? []) remote.set(x.id, x);
    const base = read<SyncBase>("acct", {}), L = local(base);
    const steps = planSync({ local: [...L.m.values()], gone: L.gone, base, lookIsNew: false, remote: [...remote.values()].map((x) => ({ id: x.id, kind: "real" as const, hash: x.deleted ? "" : itemHash("real", x.data), rev: x.rev, deleted: x.deleted })) })
      .filter((s) => !(s.do === "push" && skip.get(s.id) === L.m.get(s.id)?.hash));
    const out: A3dPut[] = [], hs = new Map<string, string>(); let lists = false, now = false;
    for (const s of steps) {
      const row = remote.get(s.id), mine = L.m.get(s.id);
      if (s.do === "same") base[s.id] = { rev: s.rev, h: s.h };
      else if (s.do === "forget") delete base[s.id];
      else if (s.do === "delete") out.push({ id: s.id, kind: "real", rev: s.rev, deleted: true });
      else if (s.do === "drop") { for (const k of ["list", "fits"]) write(k, read<Item[]>(k, []).filter((x) => x.id !== s.id)); delete base[s.id]; lists = true; }
      else if (s.do === "pull" && row) { put(s.id, row.data); base[s.id] = { rev: row.rev, h: itemHash("real", row.data) }; if (row.data.t === "now") now = true; else lists = true; }
      else if (s.do === "keepBoth" && row && mine) {
        // แก้จากสองเครื่อง: ของอีกเครื่องเก็บเป็นตัวใหม่ ของเครื่องนี้ส่งขึ้นรอบถัดไป
        const nm = `${String(row.data.nm || tr("ตัวละคร", "Character")).slice(0, 40)} (${tr("อีกเครื่อง", "other device")})`;
        put(`r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, { ...row.data, nm, ...(row.data.t === "now" ? { t: "body", img: "" } : {}) });
        base[s.id] = { rev: row.rev, h: itemHash("real", row.data) }; lists = true; again = true;
      } else if (s.do === "push" && mine) { out.push({ id: s.id, kind: "real", name: mine.name || null, data: mine.data, rev: s.rev }); hs.set(s.id, mine.hash); }
    }
    write("acct", base);
    if (lists || now) win.REALD?.reload(now);
    for (let i = 0; i < out.length; i += 20) await send(out.slice(i, i + 20), base, hs);
    show("ok");
  }
  async function run() {
    if (dead || off) return;
    if (running) { again = true; return; }
    running = true;
    try { if (navigator.locks) await navigator.locks.request("real3d-acct", pass); else await pass(); back = 0; }
    catch { show("err"); back = Math.min(300_000, back ? back * 2 : 20_000); plan(back); }
    finally { running = false; if (again && !dead) { again = false; plan(500); } }
  }
  const changed = (k: string) => { if (off) return; if (k !== "draft" && k !== "name") skip.clear(); show("saving"); plan(back ? Math.max(back, 2500) : 2500); };
  const focus = () => { if (!document.hidden) plan(300); };
  win.REAL_CHANGED = changed;
  window.addEventListener("online", focus); document.addEventListener("visibilitychange", focus);
  void run();
  return { stop: () => {
    if (dead) return;
    const pending = !!timer; if (timer) clearTimeout(timer);
    win.REAL_CHANGED = null; window.removeEventListener("online", focus); document.removeEventListener("visibilitychange", focus);
    // ปิดก่อนครบ 2.5 วิ: ส่งที่ค้างอยู่ต่อให้จบ (ค่าอยู่ใน localStorage แล้ว ไม่ต้องใช้กรอบ)
    if (pending && !running && !off) void pass().catch(() => {});
    dead = true;
  } };
}

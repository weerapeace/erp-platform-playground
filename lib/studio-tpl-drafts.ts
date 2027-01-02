// ============================================================
// 🗂 ดราฟต์ย่อยของเทมเพลต Photoshop (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-02) — กติกาบริสุทธิ์ มีเทสต์
//   ผูกกับ "รหัส" เทมเพลต (ออกรุ่นใหม่ดราฟต์ยังอยู่) · ทั้งทีมเห็นและแก้ต่อได้ · rev กันสองคนบันทึกทับกัน
//   ตัวหลัก = แบบของเทมเพลต ไม่ถูกแก้ · DraftDesk = คนคุมว่าเปิดดราฟต์ไหนอยู่ + บันทึกเองหลังหยุดแก้
// ============================================================
import { firstPages } from "@/lib/studio-album";
import { cleanAdjust, type JobLettering, type LetteringAdjust } from "@/lib/studio-lettering";
import type { JobPage, JobPhoto, PsdTemplate } from "@/lib/studio-psd-templates";
import { ELEMENT_MAX, cleanElements, cleanPos, type DraftElement } from "@/lib/studio-tpl-elements";
import { isTypeKey, typeKey, typeOf, typeTag } from "@/lib/studio-type-art";
import { cleanFxPart } from "@/lib/studio-tpl-fx";
import { cleanDraftPieces } from "@/lib/studio-tpl-pieces";
import { cleanSwatchColors } from "@/lib/studio-tpl-swatches";
import { cleanGrade, cleanJobLook, cleanTextLook, type DraftLook, type TextLook } from "@/lib/studio-tpl-look";

export const TPL_DRAFTS_TABLE = "studio_tpl_drafts";
export const DRAFT_NAME_MAX = 60, DRAFT_BYTES_MAX = 300_000, THUMB_MAX = 40_000, AUTOSAVE_MS = 2500;

/** ตัวหนังสือแต่งที่เลือกในร่าง (ตำแหน่งจริงคิดตอนวาด/ส่ง ตามขนาดที่เลือก) · by = ปรับแยกแต่ละขนาด · typed = วาดใหม่เปลี่ยนสีได้ */
export type DraftLettering = Pick<JobLettering, "id" | "key" | "label" | "width" | "height"> & { by: Record<string, LetteringAdjust>; typed: boolean; /** คำและสไตล์ไว้แก้ซ้ำ */ type?: string };
/** ทุกอย่างที่แต่งไว้ในหน้าตัวแก้ */
export type DraftData = {
  size_key: string; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null; project_id: string; title: string; brand_theme_id: string; festival_id: string; pages: JobPage[]; lettering: DraftLettering | null;
  /** ชิ้นส่วนที่วางเพิ่ม */ elements: DraftElement[]; /** หน้าตาคำ สีต่อส่วน โทนทั้งภาพ */ look: DraftLook; /** ขนาดที่จะส่งพร้อมกัน · null = ค่าเริ่ม (startSizes) */ send: string[] | null;
};
export type TplDraftRow = { id: string; template_code: string; name: string; thumb: string | null; rev: number; created_by_name: string | null; updated_by_name: string | null; updated_at: string; deleted_at: string | null };

// ─── ตรวจก่อนบันทึก ───
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid = (v: unknown) => (typeof v === "string" && UUID.test(v) ? v : "");
const SIZE = /^\w{1,20}$/;
/** แผนที่ที่ชื่อช่องมาจากผู้ใช้: จำกัดจำนวน ตัดช่องที่อ่านไม่ได้ทิ้ง */
const mapOf = <T,>(v: unknown, max: number, key: (k: string) => boolean, f: (x: unknown) => T | undefined): Record<string, T> =>
  Object.fromEntries(Object.entries(obj(v)).filter(([k]) => k !== "__proto__" && key(k)).slice(0, max).flatMap(([k, x]) => { const y = f(x); return y === undefined ? [] : [[k, y] as const]; }));
const textKey = (k: string) => k.length <= 200;

export const cleanDraftName = (v: unknown): string => str(v, 400).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, DRAFT_NAME_MAX);
export const cleanThumb = (v: unknown): string | null => (typeof v === "string" && v.length <= THUMB_MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null);

export function cleanDraftData(raw: unknown, safe: (k: string) => boolean): DraftData | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Obj, fileOk = (k: string) => !!k && safe(k) && !k.startsWith("drive:"), look = obj(r.look), base = cleanJobLook({ colors: look.colors }, []), pieces = cleanDraftPieces(look.pieces), swatches = cleanSwatchColors(look.swatches);
  const texts = (v: unknown) => mapOf<TextLook>(v, 200, textKey, (x) => { const l = cleanTextLook(x); return Object.keys(l).length ? l : undefined; });
  const elements: DraftElement[] = (Array.isArray(r.elements) ? r.elements : []).slice(0, ELEMENT_MAX).flatMap((x) => {
    const c = cleanElements([x], safe); if (!c.ok || !c.elements[0]) return [];
    const { x: _x, y: _y, w: _w, rot: _r, ...rest } = c.elements[0];
    return [{ ...rest, at: mapOf(obj(x).at, 20, (k) => SIZE.test(k), (p) => cleanPos(obj(p))) }];
  }).filter((e, i, a) => a.findIndex((y) => y.id === e.id) === i);
  const l = obj(r.lettering), lid = uuid(l.id), live = typeOf(l.key), lkey = live ? typeKey(live) : str(l.key, 400);
  return {
    size_key: str(r.size_key, 20), title: str(r.title, 80), color: typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : null,
    project_id: uuid(r.project_id), brand_theme_id: uuid(r.brand_theme_id), festival_id: uuid(r.festival_id),
    photos: mapOf<JobPhoto>(r.photos, 150, textKey, (x) => {
      const p = obj(x), key = str(p.key, 400), rk = str(p.raw, 400), blur = num(p.blur), zoom = num(p.zoom);
      return fileOk(key) ? { key, label: str(p.label, 120), ...(fileOk(rk) ? { raw: rk } : {}), ...(blur === undefined ? {} : { blur }), ...(zoom === undefined ? {} : { zoom }), ...cleanFxPart(p, fileOk) } : undefined;
    }),
    words: mapOf<string>(r.words, 400, textKey, (x) => str(x, 300) || undefined),
    pages: (Array.isArray(r.pages) ? r.pages : []).slice(0, 30).flatMap((x) => { const p = obj(x), uid = str(p.uid, 40), page = str(p.page, 60); return uid && page ? [{ uid, page }] : []; }),
    lettering: live || (lid && !isTypeKey(lkey) && fileOk(lkey)) ? { id: lid, key: lkey, label: str(l.label, 120), width: num(l.width) ?? 1, height: num(l.height) ?? 1, typed: l.typed === true, ...typeTag(l.type), by: mapOf(l.by, 20, (k) => SIZE.test(k), cleanAdjust) } : null,
    elements, look: { all: texts(look.all), by: mapOf(look.by, 20, (k) => SIZE.test(k), texts), colors: base?.colors ?? {}, ...cleanGrade(look), ...(pieces ? { pieces } : {}), ...(Object.keys(swatches).length ? { swatches } : {}) },
    send: Array.isArray(r.send) ? r.send.filter((x): x is string => typeof x === "string" && SIZE.test(x)).slice(0, 8) : null,
  };
}
/** เนื้อเดียวกันไหม โดยไม่สนลำดับช่อง (ฐานข้อมูลเรียงชื่อช่องใหม่) */
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canon(x)]) : v);
export const sameDraft = (a: unknown, b: unknown): boolean => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
/** เปิดกับเทมเพลตรุ่นปัจจุบัน: ขนาดหรือแบบแผ่นที่ไม่มีแล้ว กลับไปใช้ค่าเริ่ม */
export function fitDraft<D extends DraftData>(d: D, tpl: Pick<PsdTemplate, "sizes">): D {
  const size = tpl.sizes.find((z) => z.key === d.size_key) ?? tpl.sizes[0], types = size?.pages ?? [], pages = d.pages.filter((p) => types.some((x) => x.key === p.page)), send = d.send?.filter((k) => tpl.sizes.some((z) => z.key === k)) ?? null;
  return { ...d, size_key: size?.key ?? "", pages: pages.length ? pages : firstPages(types), send: send?.length ? send : null };
}
/** ลายเซ็นของงาน ใช้ดูว่าแก้ไปจากที่บันทึกไว้ไหม · ดูคนละขนาดหรือติ๊กขนาดที่จะส่ง ไม่นับว่าแก้ */
export const draftKey = (d: DraftData, words: (w: Record<string, string>) => Record<string, string> = (w) => w): string =>
  JSON.stringify([d.photos, Object.entries(words(d.words)).sort(([a], [b]) => (a < b ? -1 : 1)), d.color, d.project_id, d.title, d.brand_theme_id, d.festival_id, d.pages, d.lettering, d.elements, d.look]);

// ─── คนคุมดราฟต์ที่เปิดอยู่ ───
export type SaveResult = { ok: true; rev: number } | { ok: false; why: "conflict"; by: string | null } | { ok: false; why: "gone" | "error" };
export type DeskState = "ok" | "saving" | "error" | "conflict" | "gone";
export type OpenDraft<D> = { id: string; tplId: string; name: string; rev: number; draft: D; saved: string; keyOf: (d: D) => string; token: number; state: DeskState; by: string | null };
export type DeskSnap<D> = { main: Record<string, D>; open: OpenDraft<D> | null; token: number };
type DeskApi<D> = { save: (o: OpenDraft<D>, draft: D, auto: boolean) => Promise<SaveResult>; /** บันทึกไม่ได้หลังออกจากดราฟต์ไปแล้ว · kept = งานย้ายไปอยู่ที่ตัวหลัก */ onLost?: (o: OpenDraft<D>, kept: boolean) => void };

export class DraftDesk<D> {
  private main: Record<string, D> = {};
  private open: OpenDraft<D> | null = null;
  private token = 1;
  /** หน้าแก้รอบไหนเขียนลงที่ไหน (อัปโหลดที่เสร็จช้าหลังสลับดราฟต์ ต้องไม่ไปลงผิดอัน) */
  private target = new Map<number, string | null>([[1, null]]);
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private subs = new Set<() => void>();
  private snap: DeskSnap<D> = { main: {}, open: null, token: 1 };
  constructor(private api: DeskApi<D>, private wait = AUTOSAVE_MS) {}

  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.snap;
  private emit() { this.snap = { main: { ...this.main }, open: this.open && { ...this.open }, token: this.token }; this.subs.forEach((f) => f()); }
  private next(id: string | null) { this.token++; this.target.set(this.token, id); }
  private stop() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  private later(ms = this.wait) { this.stop(); this.timer = setTimeout(() => void this.save(true), ms); }
  dirty() { const o = this.open; return !!o && o.keyOf(o.draft) !== o.saved; }

  write(token: number, tplId: string, d: D) {
    const id = this.target.get(token), o = this.open;
    if (id === undefined) return;
    if (id === null) this.main[tplId] = d;
    else if (o?.id === id) { o.draft = d; if (this.dirty() && o.state !== "conflict" && o.state !== "gone") this.later(); }
    else return;
    this.emit();
  }
  setMain(tplId: string, d: D | null) { if (d) this.main[tplId] = d; else delete this.main[tplId]; if (!this.open) this.next(null); this.emit(); }

  private push(o: OpenDraft<D>, auto: boolean): Promise<boolean> {
    const run = this.chain.then(async () => {
      if (o.state === "conflict" || o.state === "gone") return o.keyOf(o.draft) === o.saved;
      const d = o.draft, k = o.keyOf(d);
      if (k === o.saved) return true;
      o.state = "saving"; this.emit();
      const r = await this.api.save({ ...o }, d, auto).catch((): SaveResult => ({ ok: false, why: "error" }));
      if (r.ok) { o.rev = r.rev; o.saved = k; o.state = "ok"; } else { o.state = r.why; o.by = r.why === "conflict" ? r.by : null; }
      // ระหว่างบันทึกมีการแก้ต่อ หรือเน็ตหลุด → ลองใหม่เอง
      if (this.open === o && (r.ok ? this.dirty() : r.why === "error")) this.later(r.ok ? this.wait : this.wait * 6);
      this.emit();
      return r.ok;
    });
    this.chain = run.catch(() => false);
    return run;
  }
  /** บันทึกให้ครบถึงค่าล่าสุด · false = ยังบันทึกไม่ได้ */
  async save(auto = false): Promise<boolean> {
    const o = this.open; if (!o) return true;
    this.stop();
    if (!(await this.push(o, auto))) return false;
    return auto || o.keyOf(o.draft) === o.saved ? true : this.push(o, auto);
  }
  /** รอที่กำลังบันทึกอยู่ให้เสร็จ (ก่อนโหลดดราฟต์เดิมกลับมา) */
  idle() { return this.chain; }
  show(x: Pick<OpenDraft<D>, "id" | "tplId" | "name" | "rev" | "draft" | "keyOf">) {
    this.leave(); this.next(x.id);
    this.open = { ...x, saved: x.keyOf(x.draft), token: this.token, state: "ok", by: null };
    this.emit();
  }
  /** งานบนจอตอนนี้กลายเป็นดราฟต์ใหม่ (หน้าแก้ไม่เริ่มใหม่ ย้อนกลับได้ต่อ) · saved = ค่าที่ส่งไปบันทึก */
  adopt(x: Pick<OpenDraft<D>, "id" | "tplId" | "name" | "rev" | "keyOf">, saved: D) {
    const was = this.open, now = was ? was.draft : this.main[x.tplId] ?? saved;
    this.stop(); if (!was) delete this.main[x.tplId];
    this.target.set(this.token, x.id);
    this.open = { ...x, draft: now, saved: x.keyOf(saved), token: this.token, state: "ok", by: null };
    if (this.dirty()) this.later();
    this.emit();
  }
  rename(id: string, name: string) { if (this.open?.id === id) { this.open.name = name; this.emit(); } }
  /** ปิดดราฟต์ กลับไปตัวหลัก · งานที่ยังไม่ได้บันทึก บันทึกต่อเบื้องหลัง */
  leave(keep = true) {
    const o = this.open; if (!o) return;
    this.stop(); this.open = null; this.next(null); this.emit();
    if (!keep || o.keyOf(o.draft) === o.saved) return;
    void this.push(o, false).then((ok) => { if (ok) return; const kept = !this.main[o.tplId]; if (kept) this.setMain(o.tplId, o.draft); this.api.onLost?.(o, kept); });
  }
}

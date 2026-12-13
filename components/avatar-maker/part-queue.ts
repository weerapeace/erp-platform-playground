"use client";
/**
 * คิวหลายรูปของห้องทำชิ้นส่วน (ของกลาง avatar-maker · ใช้ใน part-studio)
 *   อัปโหลดทีละหลายรูป → แต่ละรูปเป็น 1 รายการ ตัดพื้นอัตโนมัติเบื้องหลังทีละรูป (แบบ A) · สลับรายการเป็นแบบ B (เฉพาะชิ้น + วางเอง) ได้
 *   แต่ละรายการมีหมวด/เพศ/ชื่อไทย-อังกฤษ/รอยเก็บขอบของตัวเอง · รายการใหม่เดาหมวด/เพศจากรายการก่อนหน้า
 *   ส่งทั้งหมดที่พร้อม (ทีละรายการผ่าน POST /api/avatar-parts) · AI ตั้งชื่อ (/api/avatar-parts/ai-name) · วางรายชื่อจาก ChatGPT
 *   เก็บคิวใน IndexedDB (lib/avatar-queue-store) → เปิดหน้าใหม่ถาม "กู้คิวเดิม"
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { AvatarCategory, AvatarGender } from "@/lib/avatar-parts";
import { fillNames, type PartName } from "@/lib/avatar-name-list";
import { clearAvatarQueue, loadAvatarQueue, saveAvatarQueue, type SavedQueue, type SavedQueueItem } from "@/lib/avatar-queue-store";
import { PART_PLACE_DEFAULT, alignAiImage, cutFromWarped, imageDataToBlob, imageDataToUrl, loadPartOnly, placePart, urlToImageData, type PartImage, type PartPlace } from "./cut-run";
import { callParts } from "./parts-common";
import { normalizePlace } from "@/lib/avatar-place";
import { ZONE_2, ZONE_3, ZONE_DARK_DEFAULT, autoZonesFor, encodeZones, isColourMode, normalizeZoneInfo, type ColourMode, type ZoneInfo } from "@/lib/avatar-zones";
import { AVATAR_H, AVATAR_W } from "@/lib/avatar-parts";

export type Kind = "a" | "b";
export type Cand = { layer: ImageData; source: ImageData; orig: ImageData; url: string; edited: boolean; /** แผนที่โซนสี · null = ระบายอัตโนมัติ */ zones: Uint8Array | null };
export const cand = (layer: ImageData, source: ImageData): Cand => ({ layer, source, orig: layer, url: imageDataToUrl(layer), edited: false, zones: null });
/** แผนที่โซน → รูป (ดูตัวอย่าง: data URL · อัปโหลด: PNG) */
const zoneUrls = new WeakMap<Uint8Array, string>();
const zonesImage = (z: Uint8Array) => new ImageData(encodeZones(z) as Uint8ClampedArray<ArrayBuffer>, AVATAR_W, AVATAR_H);
export function zonesUrl(z: Uint8Array) { let u = zoneUrls.get(z); if (!u) { u = imageDataToUrl(zonesImage(z)); zoneUrls.set(z, u); } return u; }
export const zonesBlob = (z: Uint8Array) => imageDataToBlob(zonesImage(z));

export type QItem = {
  id: string;
  fileA: File | null; fileB: File | null;
  variant: Kind;
  cat: AvatarCategory; g: AvatarGender;
  nameTh: string; nameEn: string;
  solid: boolean; clipHair: boolean;
  /** ความเข้มโซนสีหลักเข้ม */
  dark: number;
  /** ชื่อโซน + สีตั้งต้นที่คนอัปโหลดตั้ง */
  zinfo?: ZoneInfo;
  /** ชุดแทนทั้งตัว (ไม่วาดตัวเปล่าใต้คอ) */
  fullBody: boolean;
  /** โหมดสี: key = สีคีย์ (แบ่งโซนจากสี) · finished = ชุดสำเร็จ (หาแค่ผิว) · null = แบบเดิม */
  cmode: ColourMode | null;
  a: Cand | null; aBusy: boolean; aErr: boolean;
  part: PartImage | null; place: PartPlace | null; b: Cand | null; bBusy: boolean; bErr: boolean;
  sent: boolean; sending: boolean; err: string | null; naming: boolean;
};
export type QStatus = "sent" | "sending" | "cutting" | "error" | "noname" | "ready";
export type QDefaults = { cat: AvatarCategory; g: AvatarGender; solid: boolean; clipHair: boolean; cmode: ColourMode | null };
const zoneModeOf = (cat: AvatarCategory) => (cat === "hair" ? "hair" as const : "cloth" as const);

export const curOf = (it: QItem | null | undefined): Cand | null => (it ? ((it.variant === "b" ? it.b : it.a) ?? it.a ?? it.b) : null);
export const curKindOf = (it: QItem): Kind => (curOf(it) === it.b && it.b ? "b" : "a");
export function statusOf(it: QItem): QStatus {
  if (it.sent) return "sent";
  if (it.sending) return "sending";
  if (!curOf(it)) return it.aBusy || it.bBusy ? "cutting" : it.aErr || it.bErr || it.err ? "error" : "cutting";
  if (it.err) return "error";
  return it.nameTh.trim() ? "ready" : "noname";
}

let seq = 0;
const newId = () => `q${Date.now().toString(36)}${(seq++).toString(36)}`;
const fileIds = new WeakMap<File, number>();
let fileSeq = 0;
const fid = (f: File | null) => { if (!f) return 0; let n = fileIds.get(f); if (!n) { n = ++fileSeq; fileIds.set(f, n); } return n; };
const blobCache = new WeakMap<ImageData, Blob>();
async function pngOf(d: ImageData) { let b = blobCache.get(d); if (!b) { b = await imageDataToBlob(d); blobCache.set(d, b); } return b; }
async function blobToImageData(b: Blob) { const u = URL.createObjectURL(b); try { return await urlToImageData(u); } finally { URL.revokeObjectURL(u); } }

/** รูปเล็กสำหรับ AI ตั้งชื่อ — ครอบเฉพาะส่วนที่มีชิ้น + พื้นขาว + JPEG */
function aiThumb(d: ImageData): string {
  const { width: W, height: H, data } = d;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) { x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1; }
  const pad = 12; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
  const src = document.createElement("canvas"); src.width = W; src.height = H; src.getContext("2d")!.putImageData(d, 0, 0);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(1, 384 / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, x0, y0, w, h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export function usePartQueue(defaults: QDefaults) {
  const [items, setItems] = useState<QItem[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [offer, setOffer] = useState<SavedQueue | null>(null);
  const [persist, setPersist] = useState(false);
  const itemsRef = useRef(items); itemsRef.current = items;
  const sigA = useRef(new Map<string, string>());
  const sigB = useRef(new Map<string, number>());
  const warpCache = useRef(new Map<string, Promise<Uint8ClampedArray>>());
  const pending = useRef(new Map<string, { editA?: Blob | null; editB?: Blob | null; place?: PartPlace | null; zonesA?: Uint8Array | null; zonesB?: Uint8Array | null }>());
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const upd = useCallback((id: string, f: (it: QItem) => QItem) => setItems((xs) => xs.map((x) => (x.id === id ? f(x) : x))), []);
  const enqueue = (job: () => Promise<void>) => { chain.current = chain.current.then(job, job); };

  // เปิดหน้า: มีคิวค้างไหม
  useEffect(() => { let live = true; loadAvatarQueue().then((q) => { if (!live) return; if (q) setOffer(q); else setPersist(true); }); return () => { live = false; }; }, []);

  // โหมดสีคีย์/สำเร็จ: ผลตัดใหม่ที่ยังไม่มีโซน → แบ่งโซนจากสีให้อัตโนมัติ (ครั้งเดียวต่อผลตัด)
  const autoDone = useRef(new WeakSet<Cand>());
  useEffect(() => {
    for (const it of items) {
      if (!it.cmode) continue;
      for (const k of ["a", "b"] as const) {
        const c = it[k]; if (!c || c.zones || autoDone.current.has(c)) continue;
        autoDone.current.add(c);
        const z = autoZonesFor(c.layer.data, zoneModeOf(it.cat), it.cmode);
        upd(it.id, (x) => { const p = x[k]; return p === c ? { ...x, [k]: { ...p, zones: z } } : x; });
      }
    }
  }, [items, upd]);

  // ตัดเบื้องหลัง: A เมื่อรูป/เพศ/หมวด/ของทึบเปลี่ยน · B เมื่อรูป B เปลี่ยน
  useEffect(() => {
    for (const it of items) {
      const sa = it.fileA ? `${fid(it.fileA)}|${it.g}|${it.cat}|${it.solid}|${it.cat === "outfit" && it.fullBody}` : "";
      if (sa && sigA.current.get(it.id) !== sa) {
        sigA.current.set(it.id, sa);
        const { id, fileA, g, cat, solid } = it, fullBody = it.cat === "outfit" && it.fullBody;
        upd(id, (x) => ({ ...x, aBusy: true, aErr: false }));
        enqueue(async () => {
          if (sigA.current.get(id) !== sa) return;
          try {
            const wk = `${fid(fileA)}|${g}`;
            let w = warpCache.current.get(wk);
            if (!w) { w = alignAiImage(fileA!, g); warpCache.current.set(wk, w); w.catch(() => warpCache.current.delete(wk)); }
            const r = await cutFromWarped(await w, cat, g, { solid, fullBody });
            if (sigA.current.get(id) !== sa) return;
            let c = cand(r.layer, r.source);
            const p = pending.current.get(id);
            if (p?.editA) { try { const e = await blobToImageData(p.editA); c = { ...cand(e, r.source), edited: true }; } catch { /* ใช้ผลตัด */ } p.editA = null; }
            if (p?.zonesA) { c = { ...c, zones: p.zonesA }; p.zonesA = null; }
            upd(id, (x) => ({ ...x, a: c, aBusy: false }));
          } catch { if (sigA.current.get(id) === sa) upd(id, (x) => ({ ...x, aBusy: false, aErr: true })); }
        });
      }
      const sb = fid(it.fileB);
      if (sb && sigB.current.get(it.id) !== sb) {
        sigB.current.set(it.id, sb);
        const { id, fileB } = it;
        upd(id, (x) => ({ ...x, bBusy: true, bErr: false, b: null, part: null }));
        enqueue(async () => {
          if (sigB.current.get(id) !== sb) return;
          try {
            const part = await loadPartOnly(fileB!);
            if (sigB.current.get(id) !== sb) return;
            const p = pending.current.get(id);
            let edit: ImageData | null = null;
            if (p?.editB) { try { edit = await blobToImageData(p.editB); } catch { /* ใช้ผลวาง */ } p.editB = null; }
            const savedPlace = p?.place ?? null; if (p) p.place = null;
            const savedZones = p?.zonesB ?? null; if (p) p.zonesB = null;
            upd(id, (x) => {
              const place = savedPlace ?? PART_PLACE_DEFAULT[x.cat];
              const r = placePart(part, place);
              const nb = edit ? { ...cand(edit, r.source), edited: true } : cand(r.layer, r.source);
              return { ...x, part, place, b: { ...nb, zones: savedZones }, bBusy: false };
            });
          } catch { if (sigB.current.get(id) === sb) upd(id, (x) => ({ ...x, bBusy: false, bErr: true })); }
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // เก็บคิวลงเครื่อง (หน่วง 1 วิ)
  useEffect(() => {
    if (!persist) return;
    const h = setTimeout(async () => {
      const out: SavedQueueItem[] = [];
      for (const it of itemsRef.current) {
        out.push({
          id: it.id, fileA: it.fileA, fileB: it.fileB,
          editA: it.a?.edited ? await pngOf(it.a.layer) : null, editB: it.b?.edited ? await pngOf(it.b.layer) : null,
          variant: it.variant, cat: it.cat, g: it.g, nameTh: it.nameTh, nameEn: it.nameEn, solid: it.solid, clipHair: it.clipHair,
          place: it.place, sent: it.sent, zonesA: it.a?.zones ?? null, zonesB: it.b?.zones ?? null, dark: it.dark, zinfo: it.zinfo, fullBody: it.fullBody, cmode: it.cmode,
        });
      }
      await saveAvatarQueue({ items: out, active, savedAt: Date.now() });
    }, 1000);
    return () => clearTimeout(h);
  }, [items, active, persist]);

  const blank = (over: Partial<QItem>): QItem => {
    const last = itemsRef.current[itemsRef.current.length - 1];
    const d = last ? { cat: last.cat, g: last.g, solid: last.solid, clipHair: last.clipHair, cmode: last.cmode } : defaults;
    return { id: newId(), fileA: null, fileB: null, variant: "a", ...d, dark: ZONE_DARK_DEFAULT, fullBody: false, nameTh: "", nameEn: "", a: null, aBusy: false, aErr: false, part: null, place: null, b: null, bBusy: false, bErr: false, sent: false, sending: false, err: null, naming: false, ...over };
  };
  /** เพิ่มหลายรูปเข้าคิว · kind = ช่องที่วาง (A รูปมีตัว / B เฉพาะชิ้น) · คืนจำนวนที่เพิ่ม */
  const addFiles = (files: File[], kind: Kind = "a") => {
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (!imgs.length) return 0;
    const made: QItem[] = [];
    for (const f of imgs) {
      const it = blank(kind === "b" ? { fileB: f, variant: "b" } : { fileA: f });
      itemsRef.current = [...itemsRef.current, it];   // รายการถัดไปเดาหมวดจากรายการนี้
      made.push(it);
    }
    setItems((xs) => [...xs, ...made]);
    setActive(made[0].id);
    return imgs.length;
  };
  const remove = (id: string) => {
    const xs = itemsRef.current; const i = xs.findIndex((x) => x.id === id);
    sigA.current.delete(id); sigB.current.delete(id); pending.current.delete(id);
    setItems((p) => p.filter((x) => x.id !== id));
    if (active === id) setActive(xs[i + 1]?.id ?? xs[i - 1]?.id ?? null);
  };
  /** แก้หมวด/เพศ/ชื่อ/ตัวเลือก · เปลี่ยนหมวด = ตำแหน่ง B กลับค่าเริ่มของหมวดใหม่ */
  const update = (id: string, patch: Partial<Pick<QItem, "cat" | "g" | "nameTh" | "nameEn" | "solid" | "clipHair" | "variant" | "dark" | "zinfo" | "fullBody" | "cmode">>) => upd(id, (x) => {
    let n: QItem = { ...x, ...patch, err: null };
    if (patch.variant === "b" && !n.fileB && n.fileA) n = { ...n, fileB: n.fileA };
    if (patch.variant === "a" && !n.fileA && n.fileB) n = { ...n, fileA: n.fileB };
    // เปลี่ยนโหมดสี → แบ่งโซนใหม่ตามโหมด (A และ B)
    if (patch.cmode && patch.cmode !== x.cmode) {
      const re = (c: Cand | null) => (c ? { ...c, zones: autoZonesFor(c.layer.data, zoneModeOf(n.cat), patch.cmode) } : c);
      n = { ...n, a: re(n.a), b: re(n.b) };
    }
    if (patch.cat && patch.cat !== x.cat && n.part) { const place = PART_PLACE_DEFAULT[patch.cat]; const r = placePart(n.part, place); n = { ...n, place, b: cand(r.layer, r.source) }; }
    return n;
  });
  const setFile = (id: string, kind: Kind, f: File) => upd(id, (x) => (kind === "b" ? { ...x, fileB: f, variant: "b", err: null } : { ...x, fileA: f, a: null, variant: "a", err: null }));
  const setPlace = (id: string, place: PartPlace) => upd(id, (x) => { if (!x.part) return x; const r = placePart(x.part, place); return { ...x, place, b: cand(r.layer, r.source) }; });
  const setLayer = (id: string, kind: Kind, layer: ImageData) => {
    const c = new ImageData(new Uint8ClampedArray(layer.data), layer.width, layer.height);
    upd(id, (x) => { const p = kind === "b" ? x.b : x.a; if (!p) return x; const np = { ...p, layer: c, url: imageDataToUrl(c), edited: true }; return kind === "b" ? { ...x, b: np } : { ...x, a: np }; });
  };
  /** โซนสีของแบบ A/B (null = กลับไประบายอัตโนมัติ) */
  const setZones = (id: string, kind: Kind, z: Uint8Array | null) => upd(id, (x) => { const p = kind === "b" ? x.b : x.a; if (!p) return x; const np = { ...p, zones: z }; return kind === "b" ? { ...x, b: np } : { ...x, a: np }; });
  /** ออกจากรายการ = เก็บรอยเก็บขอบเป็นจุดเริ่มของตัวแก้ (กลับมาแล้วยังเห็นรอยเดิม) */
  const select = (id: string | null) => {
    if (active && active !== id) upd(active, (x) => ({ ...x, a: x.a ? { ...x.a, orig: x.a.layer } : null, b: x.b ? { ...x.b, orig: x.b.layer } : null }));
    setActive(id);
  };
  const move = (d: 1 | -1) => {
    const xs = itemsRef.current; if (!xs.length) return;
    const i = Math.max(0, xs.findIndex((x) => x.id === active));
    select(xs[(i + d + xs.length) % xs.length].id);
  };

  /** ส่ง 1 รายการ → ส่งแล้ว / ผิดพลาด (คืน true = สำเร็จ) */
  const sendOne = async (id: string): Promise<boolean> => {
    const it = itemsRef.current.find((x) => x.id === id); const c = curOf(it);
    if (!it || !c || it.sent || !it.nameTh.trim()) return false;
    upd(id, (x) => ({ ...x, sending: true, err: null }));
    try {
      const fd = new FormData();
      fd.append("category", it.cat); fd.append("gender", it.g); fd.append("name_th", it.nameTh.trim()); fd.append("name_en", it.nameEn.trim());
      fd.append("clip_hair", it.cat === "hat" && it.clipHair ? "1" : "0");
      fd.append("file", new File([await pngOf(c.layer)], "part.png", { type: "image/png" }));
      fd.append("source", new File([await pngOf(c.source)], "source.png", { type: "image/png" }));
      if (c.zones) {
        fd.append("zones", new File([await zonesBlob(c.zones)], "zones.png", { type: "image/png" }));
        fd.append("dark", String(it.dark)); fd.append("zone2", c.zones.includes(ZONE_2) ? "1" : "0"); fd.append("zone3", c.zones.includes(ZONE_3) ? "1" : "0");
        const zi = normalizeZoneInfo(it.zinfo); if (zi) fd.append("zone_info", JSON.stringify(zi));
      }
      if (it.cat === "outfit" && it.fullBody) fd.append("full_body", "1");
      if (it.cmode) fd.append("colour_mode", it.cmode);
      await callParts("POST", fd);
      upd(id, (x) => ({ ...x, sending: false, sent: true }));
      return true;
    } catch (e) { upd(id, (x) => ({ ...x, sending: false, err: e instanceof Error ? e.message : String(e) })); return false; }
  };
  /** ส่งทุกรายการที่พร้อม ทีละรายการ · คืน { ok, fail } */
  const sendAll = async () => {
    let ok = 0, fail = 0;
    for (const it of itemsRef.current.filter((x) => statusOf(x) === "ready")) { if (await sendOne(it.id)) ok++; else fail++; }
    return { ok, fail };
  };

  /** AI ตั้งชื่อ 1 รายการ · onlyEmpty = ไม่ทับชื่อที่มีแล้ว · คืนข้อความ error (null = สำเร็จ) */
  const aiName = async (id: string, onlyEmpty = false): Promise<string | null> => {
    const it = itemsRef.current.find((x) => x.id === id); const c = curOf(it);
    if (!it || !c) return null;
    upd(id, (x) => ({ ...x, naming: true }));
    try {
      const res = await apiFetch("/api/avatar-parts/ai-name", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: it.cat, image: aiThumb(c.layer) }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "error");
      const n = j.data as PartName;
      upd(id, (x) => ({ ...x, naming: false, nameTh: onlyEmpty && x.nameTh.trim() ? x.nameTh : n.th || x.nameTh, nameEn: onlyEmpty && x.nameEn.trim() ? x.nameEn : n.en || x.nameEn }));
      return null;
    } catch (e) { upd(id, (x) => ({ ...x, naming: false })); return e instanceof Error ? e.message : String(e); }
  };

  /** วางรายชื่อ: เติมตามลำดับเฉพาะช่องว่าง · คืนชื่อเดิมไว้ย้อนกลับ */
  const applyNames = (names: PartName[]) => {
    const before = itemsRef.current.map((x) => ({ id: x.id, nameTh: x.nameTh, nameEn: x.nameEn }));
    const r = fillNames(itemsRef.current, names);
    setItems(r.items);
    return { filled: r.filled, undo: () => setItems((xs) => xs.map((x) => { const b = before.find((y) => y.id === x.id); return b ? { ...x, nameTh: b.nameTh, nameEn: b.nameEn } : x; })) };
  };

  const restore = () => {
    const q = offer; if (!q) return;
    const made = q.items.map((s) => {
      pending.current.set(s.id, { editA: s.editA, editB: s.editB, place: normalizePlace(s.place), zonesA: s.zonesA ?? null, zonesB: s.zonesB ?? null });
      return blank({
        id: s.id, fileA: s.fileA ? new File([s.fileA], "a.png", { type: s.fileA.type || "image/png" }) : null, fileB: s.fileB ? new File([s.fileB], "b.png", { type: s.fileB.type || "image/png" }) : null,
        variant: s.variant, cat: s.cat, g: s.g, nameTh: s.nameTh, nameEn: s.nameEn, solid: s.solid, clipHair: s.clipHair, sent: s.sent, dark: s.dark ?? ZONE_DARK_DEFAULT, zinfo: normalizeZoneInfo(s.zinfo), fullBody: !!s.fullBody, cmode: isColourMode(s.cmode) ? s.cmode : null,
      });
    });
    setItems((xs) => [...made, ...xs.filter((x) => !made.some((m) => m.id === x.id))]);
    setActive(q.active && made.some((m) => m.id === q.active) ? q.active : made[0]?.id ?? null);
    setOffer(null); setPersist(true);
  };
  const discardSaved = () => { setOffer(null); setPersist(true); void clearAvatarQueue(); };
  const clearAll = () => { sigA.current.clear(); sigB.current.clear(); pending.current.clear(); setItems([]); setActive(null); void clearAvatarQueue(); };
  const clearSent = () => { const xs = itemsRef.current.filter((x) => !x.sent); setItems(xs); if (!xs.some((x) => x.id === active)) setActive(xs[0]?.id ?? null); };

  const activeItem = items.find((x) => x.id === active) ?? null;
  return { items, active, activeItem, offer, addFiles, remove, update, setFile, setPlace, setLayer, setZones, select, move, sendOne, sendAll, aiName, applyNames, restore, discardSaved, clearAll, clearSent };
}

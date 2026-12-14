"use client";
/**
 * คิวหลายรูปของห้องทำชิ้นส่วน (ของกลาง avatar-maker · ใช้ใน part-studio)
 *   อัปโหลดทีละหลายรูป → แต่ละรูปเป็น 1 รายการ ตัดพื้นอัตโนมัติเบื้องหลังทีละรูป (แบบ A) · สลับรายการเป็นแบบ B (เฉพาะชิ้น + วางเอง) ได้
 *   แต่ละรายการมีหมวด/เพศ/ชื่อไทย-อังกฤษ/รอยเก็บขอบของตัวเอง · รายการใหม่เดาหมวด/เพศจากรายการก่อนหน้า
 *   ส่งทั้งหมดที่พร้อม (ทีละรายการผ่าน POST /api/avatar-parts) · AI ตั้งชื่อ (/api/avatar-parts/ai-name) · วางรายชื่อจาก ChatGPT
 *   เก็บคิวใน IndexedDB (lib/avatar-queue-store) → เปิดหน้าใหม่ถาม "กู้คิวเดิม"
 *   แก้แบบไม่ทำลาย: แต่ละแบบ (A/B) เก็บรูปชิ้น + รอยลบ/คืน + โซนสี ในพิกัดของชิ้นเอง (local/raw/lz) กับตำแหน่ง (place)
 *     ชั้น 362×620 (layer/source/zones) = ผลวางลงตัวละคร คำนวณใหม่ทุกครั้งที่แก้ (compose) → ย้าย/ยืด/หมุนแล้วรอยลบไม่หาย
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { AvatarCategory, AvatarGender } from "@/lib/avatar-parts";
import { fillNames, type PartName } from "@/lib/avatar-name-list";
import { clearAvatarQueue, loadAvatarQueue, saveAvatarQueue, type SavedQueue, type SavedQueueItem } from "@/lib/avatar-queue-store";
import { PART_PLACE_DEFAULT, alignAiImage, blobToImageDataNatural, cropImage, cutFromWarped, imageDataToBlob, imageDataToUrl, loadPartOnly, placePart, type PartPlace } from "./cut-run";
import { callParts } from "./parts-common";
import { callSeasons } from "./use-season";
import { isSeasonCat } from "@/lib/avatar-seasons";
import { tr } from "@/lib/lang";
import { cropMap, normalizePlace, paddedBox, placeMap, placeOfBox, resolvePlace, type Box } from "@/lib/avatar-place";
import { ZONE_2, ZONE_3, ZONE_DARK_DEFAULT, autoZonesFor, encodeZones, isColourMode, keepBack, zoneHas, normalizeZoneInfo, type ColourMode, type ZoneInfo } from "@/lib/avatar-zones";
import { AVATAR_GENDERED, AVATAR_H, AVATAR_W, isLayerCat, normalizePartLayer, type AvatarPartLayer } from "@/lib/avatar-parts";

export type Kind = "a" | "b";
/** สิ่งที่แก้ได้ของแบบหนึ่ง (พิกัดของชิ้นเอง) */
export type CandEdit = {
  /** รูปชิ้นที่แก้แล้ว (รอยลบ/คืนอยู่ที่นี่) */ local: ImageData;
  /** รูปเดิมขนาดเดียวกัน (พู่กันคืน) */ raw: ImageData;
  /** โซนสีในพิกัดของชิ้น · null = ระบายอัตโนมัติ */ lz: Uint8Array | null;
  /** ตำแหน่งบนตัวละคร */ place: PartPlace;
  /** กรอบที่ตัดมาจากภาพ 362×620 (แบบ A) — ไว้ตัดรูปเดิมซ้ำตอนกู้คิว · ตำแหน่งเริ่มของ "กลับตำแหน่งเริ่ม" */ box: Box | null;
  edited: boolean;
};
/** + ผลวางลงตัวละคร 362×620 (ตัวอย่าง/ส่ง) */
export type Cand = CandEdit & { layer: ImageData; source: ImageData; zones: Uint8Array | null; url: string };
/** วางชิ้นลงตัวละคร (ชั้นรูป + รูปเดิม + แผนที่โซน) */
export function compose(e: CandEdit): Cand {
  const r = placePart({ cut: e.local, raw: e.raw, url: "" }, e.place);
  const zones = e.lz ? placeMap(e.lz, e.local.width, e.local.height, resolvePlace(e.place, e.local.height / e.local.width), AVATAR_W, AVATAR_H) : null;
  return { ...e, layer: r.layer, source: r.source, zones, url: imageDataToUrl(r.layer) };
}
/** ผลตัดแบบ A (ภาพ 362×620) → ชิ้นในกรอบพอดีเนื้อ + ขอบเผื่อ 40 จุด (คืนส่วนที่ถูกตัดใกล้ ๆ ได้) · วางกลับที่เดิมพอดี */
export const CAND_PAD = 40;
export function fromStage(layer: ImageData, source: ImageData, zones: Uint8Array | null = null, box: Box = paddedBox(layer.data, layer.width, layer.height, CAND_PAD)): CandEdit {
  return { local: cropImage(layer, box), raw: cropImage(source, box), lz: zones && zones.length === layer.width * layer.height ? cropMap(zones, layer.width, box) : null, place: placeOfBox(box), box, edited: false };
}
export const cand = (layer: ImageData, source: ImageData): Cand => compose(fromStage(layer, source));
/** ตำแหน่งเริ่มของแบบนี้ (ปุ่ม กลับตำแหน่งเริ่ม) */
/** รูปดูเหมือนชุดเต็มตัว (มีเนื้อชิ้นตรงช่วงขากลางตัว) — ใช้เตือนเมื่อหมวดเป็นผม · ผมยาวห้อยด้านข้าง ไม่ลงกลางขา */
export function looksLikeOutfit(layer: ImageData | null | undefined): boolean {
  if (!layer || layer.width !== AVATAR_W) return false;
  const d = layer.data, w = layer.width; let n = 0;
  for (let y = 470; y < Math.min(600, layer.height); y += 2) for (let x = 140; x < 222; x += 2) if (d[(y * w + x) * 4 + 3] > 128) n++;
  return n > 400;
}
export const placeInitOf = (c: CandEdit, cat: AvatarCategory): PartPlace => (c.box ? placeOfBox(c.box) : PART_PLACE_DEFAULT[cat]);
/** แผนที่โซน → รูป (ดูตัวอย่าง: data URL · อัปโหลด: PNG) */
const zoneUrls = new WeakMap<Uint8Array, string>();
const zonesImage = (z: Uint8Array) => new ImageData(encodeZones(z) as Uint8ClampedArray<ArrayBuffer>, AVATAR_W, AVATAR_H);
export function zonesUrl(z: Uint8Array) { let u = zoneUrls.get(z); if (!u) { u = imageDataToUrl(zonesImage(z)); zoneUrls.set(z, u); } return u; }
export const zonesBlob = (z: Uint8Array) => imageDataToBlob(zonesImage(z));

export type QItem = {
  id: string;
  fileA: File | null; fileB: File | null;
  variant: Kind;
  cat: AvatarCategory; /** ตัวเปล่าที่ใช้วาด/ตัด */ g: AvatarGender;
  /** ใช้ได้ทั้งสองเพศ (ส่งเป็น gender = null) · ไม่ติ๊ก = เฉพาะเพศ g */
  uni: boolean;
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
  /** ลำดับชั้นของชิ้น (meta.layer) · ไม่มี = ตามหมวด */
  layer?: AvatarPartLayer;
  /** แท็กเทศกาล (avatar_tags.id) · so = โผล่เฉพาะช่วงเทศกาล (meta.season_only) · ใช้เฉพาะหมวดเทศกาล */
  tags: string[]; so: boolean;
  a: Cand | null; aBusy: boolean; aErr: boolean;
  b: Cand | null; bBusy: boolean; bErr: boolean;
  sent: boolean; sending: boolean; err: string | null; naming: boolean;
};
export type QStatus = "sent" | "sending" | "cutting" | "error" | "noname" | "ready";
export type QDefaults = { cat: AvatarCategory; g: AvatarGender; uni: boolean; solid: boolean; clipHair: boolean; cmode: ColourMode | null; tags: string[]; so: boolean };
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
const normBox = (v: unknown): Box | null => { const b = v as Box | null; return b && [b.x, b.y, b.w, b.h].every((n) => Number.isInteger(n) && n >= 0) && b.w > 0 && b.h > 0 && b.x + b.w <= AVATAR_W && b.y + b.h <= AVATAR_H ? { x: b.x, y: b.y, w: b.w, h: b.h } : null; };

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
  /** ของที่กู้จากเครื่อง รอผลตัดเสร็จแล้วค่อยใส่ */
  const pending = useRef(new Map<string, { editA?: Blob | null; editB?: Blob | null; place?: PartPlace | null; zonesA?: Uint8Array | null; zonesB?: Uint8Array | null;
    localA?: Blob | null; localB?: Blob | null; lzA?: Uint8Array | null; lzB?: Uint8Array | null; placeA?: PartPlace | null; boxA?: Box | null }>());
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
        const c = it[k]; if (!c || c.lz || autoDone.current.has(c)) continue;
        autoDone.current.add(c);
        const z = autoZonesFor(c.local.data, zoneModeOf(it.cat), it.cmode, c.local.width);
        upd(it.id, (x) => { const p = x[k]; if (p !== c) return x; const n = compose({ ...p, lz: z }); autoDone.current.add(n); return { ...x, [k]: n }; });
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
            let e = fromStage(r.layer, r.source);
            const p = pending.current.get(id);
            if (p?.localA && p.boxA) {
              // กู้แบบใหม่: รูปชิ้น + โซน + ตำแหน่ง ในพิกัดของชิ้น
              try { const l = await blobToImageDataNatural(p.localA); if (l.width === p.boxA.w && l.height === p.boxA.h) e = { local: l, raw: cropImage(r.source, p.boxA), lz: p.lzA && p.lzA.length === l.width * l.height ? p.lzA : null, place: p.placeA ?? placeOfBox(p.boxA), box: p.boxA, edited: true }; } catch { /* ใช้ผลตัด */ }
            } else if (p?.editA) {
              // ของเก่า: รอยเก็บขอบเป็นภาพ 362×620
              try { const old = await blobToImageDataNatural(p.editA); if (old.width === AVATAR_W && old.height === AVATAR_H) e = { ...fromStage(old, r.source, p.zonesA ?? null), edited: true }; } catch { /* ใช้ผลตัด */ }
            } else if (p?.zonesA) e = fromStage(r.layer, r.source, p.zonesA);
            if (p) { p.localA = p.editA = null; p.zonesA = p.lzA = null; }
            const c = compose(e);
            upd(id, (x) => ({ ...x, a: c, aBusy: false }));
          } catch { if (sigA.current.get(id) === sa) upd(id, (x) => ({ ...x, aBusy: false, aErr: true })); }
        });
      }
      const sb = fid(it.fileB);
      if (sb && sigB.current.get(it.id) !== sb) {
        sigB.current.set(it.id, sb);
        const { id, fileB } = it;
        upd(id, (x) => ({ ...x, bBusy: true, bErr: false, b: null }));
        enqueue(async () => {
          if (sigB.current.get(id) !== sb) return;
          try {
            const part = await loadPartOnly(fileB!);
            if (sigB.current.get(id) !== sb) return;
            const p = pending.current.get(id);
            let local: ImageData | null = null, old: ImageData | null = null;
            if (p?.localB) { try { const l = await blobToImageDataNatural(p.localB); if (l.width === part.cut.width && l.height === part.cut.height) local = l; } catch { /* ใช้รูปชิ้น */ } }
            else if (p?.editB) { try { old = await blobToImageDataNatural(p.editB); } catch { /* ใช้ผลวาง */ } }
            const savedPlace = p?.place ?? null, lz = p?.lzB ?? null, oldZones = p?.zonesB ?? null;
            if (p) { p.localB = p.editB = null; p.place = null; p.zonesB = p.lzB = null; }
            upd(id, (x) => {
              const place = savedPlace ?? PART_PLACE_DEFAULT[x.cat];
              let e: CandEdit = { local: local ?? part.cut, raw: part.raw, lz: local && lz && lz.length === local.width * local.height ? lz : null, place, box: null, edited: !!local };
              // ของเก่า: รอยเก็บขอบเป็นภาพ 362×620 ที่วางแล้ว → ใช้ภาพนั้นเป็นชิ้น (วางที่เดิม)
              if (old && old.width === AVATAR_W && old.height === AVATAR_H) e = { ...fromStage(old, placePart(part, place).source, oldZones), edited: true };
              return { ...x, b: compose(e), bBusy: false };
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
          editA: null, editB: null,
          localA: it.a?.edited ? await pngOf(it.a.local) : null, localB: it.b?.edited ? await pngOf(it.b.local) : null,
          lzA: it.a?.lz ?? null, lzB: it.b?.lz ?? null, placeA: it.a?.place ?? null, boxA: it.a?.box ?? null,
          variant: it.variant, cat: it.cat, g: it.g, uni: it.uni, nameTh: it.nameTh, nameEn: it.nameEn, solid: it.solid, clipHair: it.clipHair,
          place: it.b?.place ?? null, sent: it.sent, dark: it.dark, zinfo: it.zinfo, fullBody: it.fullBody, cmode: it.cmode, layer: it.layer, tags: it.tags, so: it.so,
        });
      }
      await saveAvatarQueue({ items: out, active, savedAt: Date.now() });
    }, 1000);
    return () => clearTimeout(h);
  }, [items, active, persist]);

  const blank = (over: Partial<QItem>): QItem => {
    const last = itemsRef.current[itemsRef.current.length - 1];
    const d = last ? { cat: last.cat, g: last.g, uni: last.uni, solid: last.solid, clipHair: last.clipHair, cmode: last.cmode, tags: last.tags, so: last.so } : defaults;
    return { id: newId(), fileA: null, fileB: null, variant: "a", ...d, dark: ZONE_DARK_DEFAULT, fullBody: d.cat === "outfit" && d.cmode === "finished", nameTh: "", nameEn: "", a: null, aBusy: false, aErr: false, b: null, bBusy: false, bErr: false, sent: false, sending: false, err: null, naming: false, ...over };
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
  const update = (id: string, patch: Partial<Pick<QItem, "cat" | "g" | "uni" | "layer" | "tags" | "so" | "nameTh" | "nameEn" | "solid" | "clipHair" | "variant" | "dark" | "zinfo" | "fullBody" | "cmode">>) => upd(id, (x) => {
    let n: QItem = { ...x, ...patch, err: null };
    // เปลี่ยนหมวด (ไม่ได้เลือกเพศมาด้วย) = เพศกลับเป็นค่าเริ่มของหมวด (ผม/ชุด/ตา = เฉพาะเพศ · นอกนั้น = ทั้งสองเพศ)
    if (patch.cat && patch.cat !== x.cat && patch.uni === undefined) n.uni = !AVATAR_GENDERED[patch.cat];
    if (patch.variant === "b" && !n.fileB && n.fileA) n = { ...n, fileB: n.fileA };
    if (patch.variant === "a" && !n.fileA && n.fileB) n = { ...n, fileA: n.fileB };
    // เปลี่ยนโหมดสี → แบ่งโซนใหม่ตามโหมด (A และ B)
    if (patch.cmode && patch.cmode !== x.cmode) {
      const re = (c: Cand | null) => (c ? compose({ ...c, lz: keepBack(autoZonesFor(c.local.data, zoneModeOf(n.cat), patch.cmode, c.local.width), c.lz) }) : c);
      n = { ...n, a: re(n.a), b: re(n.b) };
    }
    // เปลี่ยนหมวด = แบบ B ย้ายไปตำแหน่งเริ่มของหมวดใหม่ (รอยลบ/โซนยังอยู่)
    if (patch.cat && patch.cat !== x.cat && n.b && !n.b.box) n = { ...n, b: compose({ ...n.b, place: PART_PLACE_DEFAULT[patch.cat] }) };
    // ผม ↔ ผ้า แบ่งโซนคนละแบบ → แบ่งใหม่ตามหมวดใหม่ (บิตชั้นหลังยังอยู่) · แบบ A ตัดใหม่เองตามหมวด
    if (patch.cat && patch.cat !== x.cat && zoneModeOf(patch.cat) !== zoneModeOf(x.cat)) {
      const re = (c: Cand | null) => (c?.lz ? compose({ ...c, lz: keepBack(autoZonesFor(c.local.data, zoneModeOf(patch.cat!), n.cmode, c.local.width), c.lz) }) : c);
      n = { ...n, a: re(n.a), b: re(n.b) };
    }
    return n;
  });
  const setFile = (id: string, kind: Kind, f: File) => upd(id, (x) => (kind === "b" ? { ...x, fileB: f, variant: "b", err: null } : { ...x, fileA: f, a: null, variant: "a", err: null }));
  /** ผลจากตัวแต่งชิ้น (รูปชิ้น / โซน / ตำแหน่ง ในพิกัดของชิ้น) → วางลงตัวละครใหม่ */
  const setEdit = (id: string, kind: Kind, e: { local?: ImageData; lz?: Uint8Array | null; place?: PartPlace }) => upd(id, (x) => {
    const p = kind === "b" ? x.b : x.a; if (!p) return x;
    const np = compose({ ...p, ...(e.local ? { local: e.local, edited: true } : {}), ...(e.lz !== undefined ? { lz: e.lz } : {}), ...(e.place ? { place: e.place } : {}) });
    if (e.lz !== undefined) autoDone.current.add(np);
    return kind === "b" ? { ...x, b: np } : { ...x, a: np };
  });
  const select = (id: string | null) => setActive(id);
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
      fd.append("category", it.cat); fd.append("gender", it.uni ? "both" : it.g); fd.append("gender_set", "1"); fd.append("name_th", it.nameTh.trim()); fd.append("name_en", it.nameEn.trim());
      fd.append("clip_hair", it.cat === "hat" && it.clipHair ? "1" : "0");
      if (it.layer && isLayerCat(it.cat)) fd.append("layer", JSON.stringify(it.layer));
      fd.append("file", new File([await pngOf(c.layer)], "part.png", { type: "image/png" }));
      fd.append("source", new File([await pngOf(c.source)], "source.png", { type: "image/png" }));
      if (c.zones) {
        fd.append("zones", new File([await zonesBlob(c.zones)], "zones.png", { type: "image/png" }));
        fd.append("dark", String(it.dark)); fd.append("zone2", zoneHas(c.zones, ZONE_2) ? "1" : "0"); fd.append("zone3", zoneHas(c.zones, ZONE_3) ? "1" : "0");
        const zi = normalizeZoneInfo(it.zinfo); if (zi) fd.append("zone_info", JSON.stringify(zi));
      }
      if (it.cat === "outfit" && it.fullBody) fd.append("full_body", "1");
      if (it.cmode) fd.append("colour_mode", it.cmode);
      const row = await callParts("POST", fd);
      // ติดแท็กเทศกาล (คนส่งแก้แท็กชิ้นที่ยังไม่อนุมัติได้) · ไม่สำเร็จ = ชิ้นส่งแล้ว แจ้งให้ไปติดในป๊อปแก้ชิ้น
      let tagErr: string | null = null;
      if (isSeasonCat(it.cat) && it.tags.length && row?.id) {
        try { await callSeasons({ action: "part_tags", part_id: row.id, tags: it.tags, season_only: it.so }); }
        catch { tagErr = tr("ส่งแล้ว แต่ติดแท็กเทศกาลไม่สำเร็จ — ติดเองในป๊อปแก้ชิ้น", "Sent, but the festive tags were not saved. Add them in Edit part."); }
      }
      upd(id, (x) => ({ ...x, sending: false, sent: true, err: tagErr }));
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
      pending.current.set(s.id, { editA: s.editA, editB: s.editB, place: normalizePlace(s.place), zonesA: s.zonesA ?? null, zonesB: s.zonesB ?? null,
        localA: s.localA ?? null, localB: s.localB ?? null, lzA: s.lzA ?? null, lzB: s.lzB ?? null, placeA: normalizePlace(s.placeA), boxA: normBox(s.boxA) });
      return blank({
        id: s.id, fileA: s.fileA ? new File([s.fileA], "a.png", { type: s.fileA.type || "image/png" }) : null, fileB: s.fileB ? new File([s.fileB], "b.png", { type: s.fileB.type || "image/png" }) : null,
        variant: s.variant, cat: s.cat, g: s.g, uni: typeof s.uni === "boolean" ? s.uni : !AVATAR_GENDERED[s.cat], nameTh: s.nameTh, nameEn: s.nameEn, solid: s.solid, clipHair: s.clipHair, sent: s.sent, dark: s.dark ?? ZONE_DARK_DEFAULT, zinfo: normalizeZoneInfo(s.zinfo), fullBody: !!s.fullBody, cmode: isColourMode(s.cmode) ? s.cmode : null, layer: normalizePartLayer(s.layer),
        tags: Array.isArray(s.tags) ? s.tags.filter((x): x is string => typeof x === "string") : [], so: s.so === true,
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
  return { items, active, activeItem, offer, addFiles, remove, update, setFile, setEdit, select, move, sendOne, sendAll, aiName, applyNames, restore, discardSaved, clearAll, clearSent };
}

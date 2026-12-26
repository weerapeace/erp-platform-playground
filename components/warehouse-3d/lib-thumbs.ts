"use client";
/**
 * รูปโมเดล 3D ในการ์ดคลังวัตถุ / ประตู·หน้าต่าง / ไฟ (2026-12-17 เจ้าของเลือก ข้อ 1.1-1.2)
 *   - วาดของ 1 ชิ้นด้วยตัววาดผังเดิม (floorModel บนผังจำลองที่มีชิ้นเดียว) → ประกอบเป็นกลุ่ม three
 *   - ถ่ายรูปด้วยตัวถ่ายรูปของคลังโมเดลกลาง (makeThumbnailer · lib/model3d-split) — ไม่สร้างตัววาดใหม่
 *   - เข้าคิวทีละชิ้น · วาดเมื่อการ์ดโผล่ในจอ · จำไว้ทั้งรอบที่เปิดหน้า (key รวมขนาด/สี → เปลี่ยนค่าแล้ววาดใหม่)
 *   - ระหว่างรอ/วาดไม่ได้ = ไอคอนเดิม (ผู้เรียกจัดการ)
 *   - libEntryObject() = กลุ่ม three ของชิ้นนั้น ส่งให้ ModelViewer (ตัวดูหมุนได้ของคลังโมเดลกลาง) ตอนชี้ค้าง
 */
import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";
import { loadThree, type Three } from "@/lib/three-loader";
import { floorModel } from "./models";
import { cleanItem, cleanPart, ITEM_DEF, type WhFloorItem, type WhFloorPart, type WhLayoutTree } from "@/lib/warehouse-layout";
import type { LibEntry } from "@/lib/warehouse-library";
import type { StageBox, StageRoll } from "./engine";

const VER = "t4";
export const libThumbKey = (e: LibEntry) => (e.act.t === "item" || e.act.t === "part" ? `${VER}:${e.id}:${JSON.stringify(e.act)}` : null);

/** กล่องของชิ้นเดียว (พิกัดผัง) จากตัววาดผังเดิม · ไม่รองรับ = null */
function entryBoxes(e: LibEntry): { boxes: StageBox[]; rolls: StageRoll[] } | null {
  const ID = "libthumb", HOST = "libthumb-wall", F = "libthumb-floor";
  let items: WhFloorItem[] = [], parts: WhFloorPart[] = [];
  const W = 8, D = 8;
  if (e.act.t === "item") {
    const def = ITEM_DEF[e.act.kind]; if (!def) return null;
    if (def.catalog) return null;   // โมเดลไฟล์ .glb/ของแอปจัดร้าน = ใช้รูปของคลังโมเดลอยู่แล้ว (ref: true = คลังเฟอร์นิเจอร์ วาดจากโค้ด ได้)
    const ov = e.act.over ?? {};
    const w = ov.w ?? def.w, d = ov.d ?? def.d;
    items = [{ ...cleanItem({ kind: e.act.kind, width: w, depth: d, height: ov.h ?? def.h, color: ov.color ?? null, levels: ov.levels ?? def.storage?.levels, bins: ov.bins ?? def.storage?.bins, ref: ov.ref ?? null, bin_cfg: ov.seat ? { seat: ov.seat } : null, label: "", pos_x: (W - w) / 2, pos_y: (D - d) / 2, elev: 0 } as Partial<WhFloorItem>), id: ID, floor_id: F } as WhFloorItem];
  } else if (e.act.t === "part") {
    // ประตู/หน้าต่างวาดได้เฉพาะในผนัง → มีผนังสั้น ๆ รองรับ (ผนังติดไปในรูปด้วย ให้เห็นว่าอยู่ในผนัง)
    parts = [
      { ...cleanPart({ kind: "wall", pos_x: 2.4, pos_y: 3, width: 2.2, depth: 0.15 } as Partial<WhFloorPart>), id: HOST, floor_id: F } as WhFloorPart,
      { ...cleanPart({ kind: e.act.kind, style: e.act.style, pos_x: 3, pos_y: 3, width: 1, depth: 0.15 } as Partial<WhFloorPart>), id: ID, floor_id: F } as WhFloorPart,
    ];
  } else return null;
  const tree: WhLayoutTree = {
    sites: [{ id: "s", name: "", sort: 0, grid_w: W, grid_d: D } as WhLayoutTree["sites"][number]],
    buildings: [{ id: "b", site_id: "s", code: "T", name: "", pos_x: 0, pos_y: 0, width: W, depth: D, sort: 0 } as WhLayoutTree["buildings"][number]],
    floors: [{ id: F, building_id: "b", name: "", sort: 0 } as WhLayoutTree["floors"][number]],
    racks: [], zones: [], parts, items,
  };
  try {
    const m = floorModel(tree, F, { editable: true, stockZones: [], zoneFilter: null, hideLabels: true } as Parameters<typeof floorModel>[2]);
    const out = m.boxes.filter((b) => (b.dragId === ID || b.dragId === HOST) && (b.opacity ?? 1) > 0.05);
    if (!out.some((b) => b.dragId === ID)) return null;
    return { boxes: out, rolls: (m.rolls ?? []).filter((b) => b.dragId === ID) };
  } catch { return null; }
}

/** กลุ่ม three ของชิ้นนี้ (หมุนดูได้ใน ModelViewer / ถ่ายรูป) */
export function libEntryObject(T: Three, e: LibEntry): Three | null {
  const got = entryBoxes(e); if (!got) return null;
  const g = new T.Group();
  for (const b of got.boxes) {
    const op = b.opacity ?? 1;
    const mat = b.glow ? new T.MeshBasicMaterial({ color: b.color }) : new T.MeshStandardMaterial({ color: b.color, roughness: 0.7, metalness: 0.05, transparent: op < 1, opacity: op });
    const mesh = new T.Mesh(new T.BoxGeometry(Math.max(b.w, 0.005), Math.max(b.h, 0.005), Math.max(b.d, 0.005)), mat);
    mesh.position.set(b.x + b.w / 2, b.z + b.h / 2, b.y + b.d / 2);
    g.add(mesh);
  }
  // ทรงกระบอก (ล้อจักร หลอดด้าย เบาะ)
  for (const c of got.rolls) {
    const mesh = new T.Mesh(new T.CylinderGeometry(c.r, c.r, c.len, 18), new T.MeshStandardMaterial({ color: c.color, roughness: 0.7, metalness: 0.05 }));
    if (c.axis === "x") mesh.rotation.z = Math.PI / 2; else if (c.axis === "y") mesh.rotation.x = Math.PI / 2;
    mesh.position.set(c.x, c.z, c.y);
    g.add(mesh);
  }
  return g;
}

// ── คิวถ่ายรูปทีละชิ้น ──────────────────────────────────────────────
const cache = new Map<string, string | "x">();   // url · "x" = วาดไม่ได้ (ใช้ไอคอน)
const subs = new Set<() => void>();
let ver = 0;
const emit = () => { ver++; for (const f of subs) f(); };
const queue: { key: string; e: LibEntry }[] = [];
let running = false;

function disposeObj(obj: Three) { obj.traverse?.((o: Three) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }

async function pump() {
  if (running) return;
  running = true;
  let shooter: { shot: (o: Three) => Promise<Blob | null>; dispose: () => void } | null = null;
  try {
    const T = await loadThree();
    const { makeThumbnailer } = await import("@/lib/model3d-split");
    shooter = makeThumbnailer(T);
    while (queue.length) {
      const { key, e } = queue.shift()!;
      if (cache.has(key)) continue;
      let res: string | "x" = "x";
      const obj = libEntryObject(T, e);
      if (obj) {
        try { const blob = await shooter.shot(obj); if (blob) res = URL.createObjectURL(blob); } catch { /* ใช้ไอคอน */ }
        disposeObj(obj);
      }
      cache.set(key, res); emit();
      await new Promise((r) => setTimeout(r, 16));   // เว้นจังหวะให้แผงเลื่อนลื่น
    }
  } catch {
    for (const q of queue.splice(0)) cache.set(q.key, "x");   // เครื่องนี้วาด 3D ไม่ได้ = ไอคอนทั้งหมด
    emit();
  } finally {
    shooter?.dispose();
    running = false;
  }
}

/** รูปของการ์ดนี้ (วาดเมื่อการ์ดโผล่ในจอ) · null = ยังไม่มี/วาดไม่ได้ → ใช้ไอคอน */
export function useLibThumb(e: LibEntry, el: RefObject<Element | null>): string | null {
  const key = libThumbKey(e);
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => ver, () => 0);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!key || cache.has(key) || seen) return;
    const node = el.current; if (!node) return;
    const io = new IntersectionObserver(([en]) => { if (en.isIntersecting) { setSeen(true); io.disconnect(); } }, { rootMargin: "120px" });
    io.observe(node);
    return () => io.disconnect();
  }, [key, el, seen]);
  useEffect(() => {
    if (!key || !seen || cache.has(key) || queue.some((q) => q.key === key)) return;
    queue.push({ key, e }); void pump();
  }, [key, seen, e]);
  const v = key ? cache.get(key) : undefined;
  return v && v !== "x" ? v : null;
}

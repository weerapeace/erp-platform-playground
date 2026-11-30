/**
 * 🎬 Reference ของงาน (เจ้าของเลือก 2026-11-30 · 2A 2B 2C) — คลิป/ลิงก์/รูปบนกระดานบรีฟของงาน เป็นรายการ + ติ๊กเสร็จ
 *  • อ่านรายการด้วยตัวจัดอัลบัมกลางของแอปอ้างอิงถ่ายงาน (lib/campaign-shoot buildShootAlbums) — ไม่มีที่เก็บใหม่
 *  • ติ๊กเสร็จ = เก็บที่ตัวคลิปบนกระดานเลย (element.customData.refDone = { by, at }) · ยกเลิก = ลบออก
 *  • เพิ่มลิงก์จากรายการ = วางกล่องคลิปลงกระดานบรีฟ (ใต้ของเดิม)
 * pure (ไม่ยิง DB) · ใช้ที่ /api/creative-tasks/[id]/references + app/tasks/task-reference-list · เทสต์ lib/__tests__/task-references.test.ts
 */
import { buildShootAlbums, type ShootAlbum, type ShootScene } from "@/lib/campaign-shoot";

export type RefMark = { by: string | null; at: string };
type El = Record<string, unknown> & { id?: string; type?: string; isDeleted?: boolean; customData?: Record<string, unknown> | null; x?: number; y?: number; width?: number; height?: number; version?: number };
type Scene = { elements?: unknown[]; files?: Record<string, unknown>; appState?: unknown } & Record<string, unknown>;

const live = (scene: Scene | null | undefined): El[] => (Array.isArray(scene?.elements) ? (scene!.elements as El[]) : []).filter((e) => e && typeof e === "object" && !e.isDeleted);

/** รายการ Reference + ติ๊กแล้ว */
export function taskReferences(scene: Scene | null | undefined): { albums: ShootAlbum[]; marks: Record<string, RefMark>; total: number; done: number } {
  const albums = buildShootAlbums(scene as ShootScene);
  const marks: Record<string, RefMark> = {};
  const keys = new Set(albums.flatMap((a) => a.items.map((i) => i.key)));
  for (const e of live(scene)) {
    const m = e.customData?.refDone as RefMark | undefined;
    if (e.id && keys.has(e.id) && m && typeof m === "object" && m.at) marks[e.id] = { by: m.by ?? null, at: String(m.at) };
  }
  return { albums, marks, total: keys.size, done: Object.keys(marks).length };
}

const bump = (e: El, now: number): El => ({ ...e, version: (Number(e.version) || 1) + 1, versionNonce: Math.floor(Math.random() * 2 ** 31), updated: now });

/** ติ๊ก/ยกเลิกเสร็จ — คืน scene ใหม่ (null = ไม่เจอชิ้นนี้บนกระดาน) */
export function setReferenceMark(scene: Scene, itemKey: string, mark: RefMark | null, now = Date.now()): Scene | null {
  const els = Array.isArray(scene.elements) ? (scene.elements as El[]) : [];
  let found = false;
  const next = els.map((e) => {
    if (!e || e.id !== itemKey || e.isDeleted) return e;
    found = true;
    const cd = { ...(e.customData ?? {}) };
    if (mark) cd.refDone = mark; else delete cd.refDone;
    return bump({ ...e, customData: Object.keys(cd).length ? cd : null }, now);
  });
  return found ? { ...scene, elements: next } : null;
}

/** วางกล่องคลิป (embeddable) ใต้ของเดิมบนกระดาน — คืน scene ใหม่ + id ชิ้นใหม่ */
export function appendReferenceEmbed(scene: Scene | null | undefined, embed: { link: string; width: number; height: number }, now = Date.now()): { scene: Scene; id: string } {
  const base: Scene = scene && typeof scene === "object" ? scene : { elements: [] };
  const els = live(base);
  const maxY = els.reduce((m, e) => Math.max(m, (Number(e.y) || 0) + (Number(e.height) || 0)), 0);
  const minX = els.length ? Math.min(...els.map((e) => Number(e.x) || 0)) : 0;
  const id = `ref${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const el: El = {
    id, type: "embeddable", x: minX, y: els.length ? maxY + 40 : 0,
    width: Math.max(80, Math.min(1200, Math.round(embed.width))), height: Math.max(80, Math.min(1600, Math.round(embed.height))),
    angle: 0, strokeColor: "transparent", backgroundColor: "#ffffff", fillStyle: "solid", strokeWidth: 2, strokeStyle: "solid",
    roughness: 0, opacity: 100, groupIds: [], frameId: null, roundness: { type: 3 }, seed: Math.floor(Math.random() * 2 ** 31),
    version: 1, versionNonce: Math.floor(Math.random() * 2 ** 31), isDeleted: false, boundElements: null, updated: now,
    link: embed.link, locked: false, customData: null,
  };
  return { scene: { ...base, elements: [...(Array.isArray(base.elements) ? base.elements : []), el] }, id };
}

"use client";

/**
 * 🧊 HolderMini3D — ภาพ 3D เล็กของชั้นวาง/ตู้ตัวเดียว + ไฮไลต์ช่องที่เลือก (ของกลางชุดตัวเลือกช่อง · เจ้าของเลือก 2026-12-18 แบบ A + ข้อ 1-4)
 *
 *   <HolderMini3D data={layout} holderId={spot.holder.id} level={spot.level} bin={spot.bin} countLines={lines} onOpen={() => setMapOpen(true)} />
 *
 * - ใช้ตัววาดเดิม components/warehouse-3d (ไม่มีตัวที่ 2) · ตัดผังให้เหลือชิ้นเดียว กล้องเข้าใกล้พอดีชิ้น (model.tight)
 * - ช่องที่เลือก = กรอบสีฟ้า · ส่ง countLines = ช่องที่นับแล้วสีเขียว / ต่างมาก / กำลังนับ ตามสีรอบนับเดิม (COUNT_TINT)
 * - เปลี่ยนช่อง = ไฮไลต์กะพริบ 2 ครั้ง · ลากหมุนดูได้ · แตะ (ไม่ลาก) = onOpen (เช่น เปิดป๊อปคลัง 3D เต็ม)
 * - อ่านอย่างเดียว ไม่แก้ผัง · ใช้ได้ทั้งชั้นวางและตู้/ชั้นเลื่อน/กล่องอะไหล่/ราวตะขอ
 */
import { useEffect, useMemo, useState } from "react";
import { Warehouse3D, floorModel } from "@/components/warehouse-3d";
import { binCountStatus, itemBaseSize, COUNT_DIFF_DEFAULT, type CountDiffRule, type WhBinCountStatus, type WhCountLineLite, type WhLayoutResponse, type WhLayoutTree } from "@/lib/warehouse-layout";
import { layoutTreeOf, zoneSpots } from "./shared";

const M = 0.35;   // ขอบรอบชิ้น (เมตร)

/** ผังย่อที่มีแค่ชิ้นนี้ วางที่มุม (M, M) — คืน null ถ้าไม่เจอ */
export function soloTree(tree: WhLayoutTree, holderId: string): { tree: WhLayoutTree; floorId: string; h: number } | null {
  const r = tree.racks.find((x) => x.id === holderId);
  const it = r ? undefined : (tree.items ?? []).find((x) => x.id === holderId);
  const src = r ?? it;
  if (!src) return null;
  const floor = tree.floors.find((f) => f.id === src.floor_id);
  const b = floor ? tree.buildings.find((x) => x.id === floor.building_id) : undefined;
  if (!floor || !b) return null;
  let fw = src.width, fd = src.depth, h = 2;
  if (it) { const bs = itemBaseSize(it); fw = it.rot % 2 ? bs.d : bs.w; fd = it.rot % 2 ? bs.w : bs.d; h = it.height; }
  else if (r) h = Math.max(1, (r.level_heights ?? []).reduce((a, x) => a + (Number(x) || 0), 0) || r.levels * 0.45 + 0.2);
  return {
    floorId: floor.id, h,
    tree: {
      ...tree,
      buildings: [{ ...b, width: fw + M * 2, depth: fd + M * 2 }], floors: [floor], parts: [], zones: [],
      racks: r ? [{ ...r, pos_x: M, pos_y: M, stack_on: null, parked: false }] : [],
      items: it ? [{ ...it, pos_x: M, pos_y: M, elev: 0, parked: false }] : [],
    },
  };
}

export function HolderMini3D({ data, holderId, level, bin, countLines, rule = COUNT_DIFF_DEFAULT, warehouseId, onOpen, className = "h-24 w-28" }: {
  data: WhLayoutResponse;
  holderId: string;
  level: number;
  bin: number;
  /** ผลนับของรอบ → ระบายสีช่องที่นับแล้ว · ไม่ส่ง = ไม่ระบาย */
  countLines?: WhCountLineLite[];
  rule?: CountDiffRule;
  warehouseId?: string | null;
  onOpen?: () => void;
  className?: string;
}) {
  const tree = useMemo(() => layoutTreeOf(data), [data]);
  const solo = useMemo(() => soloTree(tree, holderId), [tree, holderId]);
  // กะพริบ 2 ครั้งตอนเปลี่ยนช่อง (ข้อ 4): 0 = ติด · 1,3 = ดับ · 2 = ติด
  const [blink, setBlink] = useState(0);
  useEffect(() => {
    setBlink(1);
    const ts = [180, 360, 540].map((ms, i) => window.setTimeout(() => setBlink(i + 2 > 3 ? 0 : i + 2), ms));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [holderId, level, bin]);

  const bins = useMemo(() => {
    if (!countLines) return null;
    const st = binCountStatus(countLines, { rule });
    const out: Record<string, WhBinCountStatus> = {};
    for (const s of zoneSpots(tree, warehouseId)) {
      if (s.holder.id !== holderId) continue;
      const v = st.get(s.code.toUpperCase());
      if (v) out[`${s.holder.id}:${s.level}:${s.bin}`] = v;
    }
    return out;
  }, [countLines, rule, tree, holderId, warehouseId]);

  const model = useMemo(() => {
    if (!solo) return null;
    const kind = data.racks.some((r) => r.id === holderId) ? "rack" : "item";
    const on = blink === 0 || blink === 2;
    const m = floorModel(solo.tree, solo.floorId, {
      editable: false, stockZones: data.stockZones, zoneColors: data.zoneColors ?? {}, zoneFilter: null, tinyWalls: true,
      selected: { kind, id: holderId, level, bin },
      binItems: data.binItems ?? [], boxes: data.boxes ?? [],
      countTint: bins ? { bins } : null,
    });
    // เหลือแค่ตัวชั้น/ตู้ (ตัดพื้น ตาราง ผนัง ป้ายชื่อ ที่ดูรก) · ช่องที่เลือก = กล่องสีส้มทึบ เห็นชัดในภาพเล็ก (เจ้าของขอ 2026-12-18)
    const selPick = `${kind === "rack" ? "r" : "i"}:${holderId}:${level}:${bin}`;
    // bin 0 = นับทั้งชั้น (level) / ทั้งตู้ (level 0) → ไฮไลต์ทุกช่องในกลุ่ม
    const isSel = (p: string) => p === selPick || (bin === 0 && p.startsWith(`${kind === "rack" ? "r" : "i"}:${holderId}:`) && (level === 0 || p.split(":")[2] === String(level)));
    const boxes = m.boxes.filter((b) => typeof b.pick === "string" && b.pick.includes(holderId)).map((b) => (isSel(String(b.pick))
      ? (on ? { ...b, color: "#F97316", opacity: 0.85, outline: "sel" as const } : { ...b, opacity: 0, outline: null })
      : b));
    return { ...m, boxes, plates: [], labels: [], viewKey: `mini:${holderId}`, tight: true, area: { ...m.area, h: solo.h } };
  }, [solo, data, holderId, level, bin, blink, bins]);

  if (!model) return null;
  return (
    <div className={`relative shrink-0 overflow-hidden rounded-md bg-slate-100 ${className}`}>
      <Warehouse3D model={model} bare tool="orbit" onPick={() => onOpen?.()} className="h-full w-full" />
    </div>
  );
}

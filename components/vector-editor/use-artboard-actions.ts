"use client";
/**
 * Vector Editor — คำสั่งอาร์ตบอร์ด (หลายอาร์ตบอร์ดบนผ้าใบเดียว แบบ Illustrator) · 2026-12-10
 *   เลือก (ซูมพอดี) · เปลี่ยนชื่อ · เลื่อนลำดับ · เพิ่ม · ทำสำเนา (พร้อมชิ้นงานในกรอบ) · ลบ (ชิ้นงานอยู่ครบ + ปุ่มย้อนกลับ) · ย้าย (ชิ้นงานในกรอบย้ายตาม)
 *   ทุกคำสั่งลงประวัติ (Ctrl+Z) · รายการเก็บใน data-ve-artboards (lib/vector-editor/artboards)
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx (แผงหน้า/อาร์ตบอร์ด · แถบสลับ · ผ้าใบ)
 */
import { useCallback } from "react";
import type { CommandHistory } from "@/lib/vector-editor/command-history";
import type { PageState, VectorScene } from "@/lib/vector-editor/scene";
import { boxEmpty, type Box } from "@/lib/vector-editor/geometry";
import { ARTBOARD_GAP_MM, artboardLabel, nextArtboardBox, ownerOf, type Artboard } from "@/lib/vector-editor/artboards";
import type { useToast } from "@/components/toast";

type Toast = ReturnType<typeof useToast>;

/** ชิ้นระดับบน (เลือกได้) ที่จุดกลางอยู่ในอาร์ตบอร์ด i — ไม่นับชิ้นล็อก/ซ่อน */
export function artboardObjects(scene: VectorScene, i: number): string[] {
  const boards = scene.artboards.map((a) => a.box);
  const seen = new Set<string>(), out: string[] = [];
  for (const it of scene.items) {
    if (it.hidden || it.locked) continue;
    const t = scene.pickTarget(it.vid, "group", null);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    const b = scene.boxOf(t);
    if (boxEmpty(b)) continue;
    if (ownerOf([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], boards) === i) out.push(t);
  }
  return out;
}

export function useArtboardActions(o: {
  scene: VectorScene | null;
  history: CommandHistory;
  refresh: () => void;
  toast: Toast;
  /** ซูมพอดีกรอบ */
  fitBox: (b: Box) => void;
  /** แจ้งหน้าว่าเปลี่ยนอาร์ตบอร์ดที่ใช้งาน (เลขหน้าในแถบ/แผง) */
  onActive: (i: number) => void;
  translate: (vids: string[], dx: number, dy: number) => void;
  duplicate: (dxMm: number, dyMm: number, times: number, vids: string[]) => void;
}) {
  const { scene, history, refresh, toast, fitBox, onActive, translate, duplicate } = o;

  const commit = useCallback((list: Artboard[], label: string, active?: number) => {
    if (!scene) return;
    let prev: PageState | null = null;
    history.run({
      label,
      do: () => { prev = scene.setArtboards(list, active ?? scene.active); onActive(scene.active); refresh(); },
      undo: () => { if (prev) scene.restorePage(prev); onActive(scene.active); refresh(); },
    });
  }, [scene, history, refresh, onActive]);

  const pick = useCallback((i: number, fit = true) => {
    if (!scene?.artboards[i]) return;
    scene.setActiveArtboard(i);
    onActive(i);
    if (fit) fitBox(scene.artboards[i].box);
    refresh();
  }, [scene, onActive, fitBox, refresh]);

  const rename = useCallback((i: number, name: string) => {
    if (!scene?.artboards[i]) return;
    const n = name.trim();
    if (n === scene.artboards[i].name) return;
    commit(scene.artboards.map((a, k) => (k === i ? { ...a, name: n } : a)), `เปลี่ยนชื่ออาร์ตบอร์ดเป็น "${artboardLabel(i, n)}"`);
  }, [scene, commit]);

  /** เลื่อนลำดับ (ลำดับ = ลำดับหน้าตอนบันทึก/ส่งออก · ตำแหน่งบนผ้าใบไม่ขยับ) */
  const reorder = useCallback((i: number, dir: -1 | 1) => {
    if (!scene) return;
    const j = i + dir;
    if (j < 0 || j >= scene.artboards.length) return;
    const list = [...scene.artboards];
    [list[i], list[j]] = [list[j], list[i]];
    commit(list, "เรียงลำดับอาร์ตบอร์ด", scene.active === i ? j : scene.active === j ? i : scene.active);
  }, [scene, commit]);

  const add = useCallback(() => {
    if (!scene) return;
    const ref = scene.artboards[scene.active]?.box ?? scene.page;
    const box = nextArtboardBox(scene.artboards.map((a) => a.box), ref[2] - ref[0], ref[3] - ref[1], ARTBOARD_GAP_MM / scene.mmPerUnit);
    const list = [...scene.artboards, { name: "", box, src: null }];
    commit(list, "เพิ่มอาร์ตบอร์ด", list.length - 1);
    fitBox(box);
  }, [scene, commit, fitBox]);

  /** ทำสำเนาอาร์ตบอร์ด + ชิ้นงานในกรอบ วางต่อท้ายแถว */
  const duplicateAb = useCallback((i: number) => {
    if (!scene?.artboards[i]) return;
    const src = scene.artboards[i];
    const w = src.box[2] - src.box[0], h = src.box[3] - src.box[1];
    const box = nextArtboardBox(scene.artboards.map((a) => a.box), w, h, ARTBOARD_GAP_MM / scene.mmPerUnit);
    const objs = artboardObjects(scene, i);
    const dxMm = (box[0] - src.box[0]) * scene.mmPerUnit, dyMm = (box[1] - src.box[1]) * scene.mmPerUnit;
    history.batch(`ทำสำเนาอาร์ตบอร์ด "${artboardLabel(i, src.name)}"`, () => {
      commit([...scene.artboards, { name: src.name ? `${src.name} สำเนา` : "", box, src: null }], "ทำสำเนาอาร์ตบอร์ด", scene.artboards.length);
      if (objs.length) duplicate(dxMm, dyMm, 1, objs);
    });
    fitBox(box);
  }, [scene, history, commit, duplicate, fitBox]);

  /** ลบอาร์ตบอร์ด — ชิ้นงานอยู่ครบ (แบบ Illustrator) · ย้อนกลับได้ */
  const remove = useCallback((i: number) => {
    if (!scene?.artboards[i]) return;
    if (scene.artboards.length <= 1) { toast.info("ต้องมีอาร์ตบอร์ดอย่างน้อย 1 อัน"); return; }
    const name = artboardLabel(i, scene.artboards[i].name);
    const list = scene.artboards.filter((_, k) => k !== i);
    commit(list, `ลบอาร์ตบอร์ด "${name}"`, Math.min(scene.active > i ? scene.active - 1 : scene.active, list.length - 1));
    toast.undo(`ลบอาร์ตบอร์ด "${name}" แล้ว · ชิ้นงานยังอยู่`, () => { history.undo(); });
  }, [scene, commit, toast, history]);

  /** ย้ายอาร์ตบอร์ด + ชิ้นงานในกรอบ (เครื่องมืออาร์ตบอร์ด Shift+O ลากในกรอบ) */
  const moveBy = useCallback((i: number, dx: number, dy: number) => {
    if (!scene?.artboards[i] || (!dx && !dy)) return;
    const objs = artboardObjects(scene, i);
    history.batch("ย้ายอาร์ตบอร์ด", () => {
      commit(scene.artboards.map((a, k) => (k === i ? { ...a, box: [a.box[0] + dx, a.box[1] + dy, a.box[2] + dx, a.box[3] + dy] as Box } : a)), "ย้ายอาร์ตบอร์ด", i);
      if (objs.length) translate(objs, dx, dy);
    });
  }, [scene, history, commit, translate]);

  return { pick, rename, reorder, add, duplicate: duplicateAb, remove, moveBy };
}

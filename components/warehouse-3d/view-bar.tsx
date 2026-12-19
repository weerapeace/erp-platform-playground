"use client";

/**
 * 🧰 แถบมุมมอง 3D — ของกลาง (2026-12-19 · เจ้าของเลือกจากหน้าโกดัง QC)
 *   ปุ่มชุดเดียวกันทุกจอ 3D: ความสูงผนัง 4 ระดับ · ซ่อน/โชว์ชื่อชั้น · (เต็มจอ ถ้าส่ง fs)
 *   ใส่ใน prop `corner` ของ <Warehouse3D> (มุมขวาล่าง ข้างปุ่มซูม/จัดมุมกล้องที่ Warehouse3D มีให้อยู่แล้ว)
 *
 *   const view = useWh3dView();                 // จำต่อคน (ค่าเดียวกันทุกหน้า 3D)
 *   floorModel(data, fid, { ...view.modelFlags, ... })
 *   <Warehouse3D corner={<Wh3dViewBar view={view} fs={fs} />} … />
 *
 *   ใช้ที่: คลัง 3D (/inventory/layout) · การ์ดผังโซนแผนก (DeptZone3D) · ป๊อปเลือกช่องเก็บของ
 *   ห้ามทำปุ่มผนัง/ซ่อนชื่อเองในหน้า 3D ใหม่ — ใช้ตัวนี้ · docs/dept-zone-3d.md
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { BoardFullscreenButton } from "@/components/board-kit";
import { useUserPref } from "@/lib/use-user-pref";

export type Wh3dWallMode = "tiny" | "low" | "full" | "solid";
export const WH3D_WALL_MODES: Wh3dWallMode[] = ["tiny", "low", "full", "solid"];

/** ค่าที่ส่งเข้า floorModel (lib/warehouse-layout) */
export function wallFlags(mode: Wh3dWallMode): { fullWalls: boolean; solidWalls: boolean; tinyWalls: boolean } {
  return { fullWalls: mode === "full" || mode === "solid", solidWalls: mode === "solid", tinyWalls: mode === "tiny" };
}

export type Wh3dView = {
  wallMode: Wh3dWallMode;
  setWallMode: (m: Wh3dWallMode) => void;
  hideLabels: boolean;
  setHideLabels: (v: boolean) => void;
  toggleLabels: () => void;
  modelFlags: { fullWalls: boolean; solidWalls: boolean; tinyWalls: boolean; hideLabels: boolean };
};

/** ความสูงผนัง + ซ่อนชื่อ จำต่อคน (ข้อเสนอ 3) — ทุกหน้า 3D ใช้ค่าเดียวกัน */
export function useWh3dView(): Wh3dView {
  const [wallMode, setWallMode] = useUserPref<Wh3dWallMode>("wh3d_wall_mode", "low", (v) => (typeof v === "string" && (WH3D_WALL_MODES as string[]).includes(v) ? (v as Wh3dWallMode) : null));
  const [hideLabels, setHideLabels] = useUserPref<boolean>("wh3d_hide_labels", false, (v) => (typeof v === "boolean" ? v : null));
  return {
    wallMode, setWallMode, hideLabels, setHideLabels,
    toggleLabels: () => setHideLabels(!hideLabels),
    modelFlags: { ...wallFlags(wallMode), hideLabels },
  };
}

const pill = "flex h-8 items-center gap-1 rounded-lg border px-2 text-xs shadow-sm";

export function Wh3dViewBar({ view, fs, labels = true, walls = true }: {
  view: Wh3dView;
  /** ปุ่มเต็มจอ (useFullscreenStage / useBoardFullscreen) — ไม่ส่ง = ไม่โชว์ */
  fs?: { on: boolean; toggle: () => void };
  labels?: boolean;
  walls?: boolean;
}) {
  const t = useT();
  const modes: [Wh3dWallMode, string, string][] = [
    ["tiny", t("เตี้ยสุด", "Lowest"), t("ผนังเตี้ยสุด — เห็นแค่แนวผนัง", "Lowest walls — outline only")],
    ["low", t("เตี้ย", "Low"), t("ผนังเตี้ย 1.2 ม. — เห็นข้างในชัด", "Low walls 1.2 m — clear view inside")],
    ["full", t("เต็ม·โปร่ง", "Full·fade"), t("ผนังเต็ม — ด้านที่หันเข้ากล้องโปร่งจาง", "Full walls — the side facing the camera fades")],
    ["solid", t("เต็มจริง", "Full·solid"), t("ผนังเต็มแบบของจริง — ทึบทุกด้าน หมุนไปทางไหนก็เต็ม", "Real full walls — solid from every angle")],
  ];
  return (
    <>
      {labels && (
        <button type="button" onClick={view.toggleLabels} aria-pressed={view.hideLabels} aria-label={view.hideLabels ? t("โชว์ชื่อชั้น", "Show names") : t("ซ่อนชื่อชั้น", "Hide names")}
          title={view.hideLabels ? t("โชว์ชื่อชั้นวาง/ป้ายทั้งหมด (L)", "Show rack and item names (L)") : t("ซ่อนชื่อชั้นวาง/ป้าย — ชิ้นที่เลือก/ค้นเจอยังโชว์ (L)", "Hide rack and item names — selected/found pieces still show (L)")}
          className={`${pill} ${view.hideLabels ? "border-blue-300 bg-blue-50 text-blue-700" : "border-slate-200 bg-white/95 text-slate-700 hover:bg-slate-50"}`}>
          <Icon value={view.hideLabels ? "i:eye-off" : "i:tag"} /><span className="hidden md:inline">{view.hideLabels ? t("ซ่อนชื่อแล้ว", "Names hidden") : t("ชื่อชั้น", "Names")}</span>
        </button>
      )}
      {walls && (
        <div role="group" aria-label={t("ความสูงผนัง", "Wall height")} className="flex h-8 items-center gap-0.5 rounded-lg border border-slate-200 bg-white/95 p-0.5 text-xs shadow-sm">
          <span className="mx-1 text-slate-500"><Icon value="i:wall" /></span>
          {modes.map(([k, label, tip]) => (
            <button key={k} type="button" onClick={() => view.setWallMode(k)} aria-pressed={view.wallMode === k} title={tip}
              className={`h-full rounded-md px-1.5 ${view.wallMode === k ? "bg-violet-100 font-medium text-violet-700" : "text-slate-600 hover:bg-slate-100"}`}>{label}</button>
          ))}
        </div>
      )}
      {fs && <BoardFullscreenButton on={fs.on} onToggle={fs.toggle} />}
    </>
  );
}

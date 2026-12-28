"use client";

/**
 * 👁 แผง "ชั้นข้อมูล" ของภาพคลัง 3D — ซ่อน/ล็อกทีละหมวด (2026-12-28 · เจ้าของเลือกข้อเสนอ 1)
 *   ซ่อน = หายจากจอของคนนั้นเท่านั้น · ล็อก = โหมดจัดผังลาก/แก้/ลบไม่ได้ (โชว์แม่กุญแจเฉพาะโหมดจัดผัง)
 *   กติกาแต่ละหมวดอยู่ที่ lib/wh3d-layers · ไม่ใช้ components/layers-panel เพราะตัวนั้นเป็นลำดับทับซ้อนของรูป
 */
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { NO_LAYERS, toggleLayer, type Wh3dLayer, type Wh3dLayerDef, type Wh3dLayers } from "@/lib/wh3d-layers";

export function Wh3dLayerList({ defs, value, onChange, canLock, counts }: {
  defs: Wh3dLayerDef[]; value: Wh3dLayers; onChange: (v: Wh3dLayers) => void; canLock: boolean; counts?: Partial<Record<Wh3dLayer, number>>;
}) {
  const t = useT();
  const sq = "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[17px]";
  return (
    <div className="space-y-2 text-sm">
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {defs.map((d) => {
          const name = t(d.th, d.en), off = value.hide.includes(d.key), locked = canLock && value.lock.includes(d.key), n = counts?.[d.key];
          return (
            <li key={d.key} className="flex items-center gap-1 px-2 py-1">
              <span className={off ? "text-slate-300" : "text-slate-500"}><Icon name={d.icon} /></span>
              <span className={`min-w-0 flex-1 pl-1 ${off ? "text-slate-400" : "text-slate-800"}`}>
                {name}{n ? <span className="ml-1 text-xs tabular-nums text-slate-400">{n.toLocaleString("th-TH")}</span> : null}
                {off && d.noteTh ? <span className="block text-[11px] text-slate-400">{t(d.noteTh, d.noteEn ?? d.noteTh)}</span> : null}
              </span>
              <button type="button" onClick={() => onChange(toggleLayer(value, "hide", d.key))} aria-pressed={off} aria-label={off ? t(`โชว์ ${name}`, `Show ${name}`) : t(`ซ่อน ${name}`, `Hide ${name}`)} title={off ? t("โชว์", "Show") : t("ซ่อน", "Hide")}
                className={`${sq} ${off ? "bg-blue-50 text-blue-700" : "text-slate-500 hover:bg-slate-100"}`}><Icon name={off ? "eye-off" : "eye"} /></button>
              {canLock && (
                <button type="button" onClick={() => onChange(toggleLayer(value, "lock", d.key))} aria-pressed={locked} aria-label={locked ? t(`ปลดล็อก ${name}`, `Unlock ${name}`) : t(`ล็อก ${name}`, `Lock ${name}`)} title={locked ? t("ปลดล็อก", "Unlock") : t("ล็อก — ลาก แก้ ลบไม่ได้", "Lock — no moving, editing or deleting")}
                  className={`${sq} ${locked ? "bg-amber-50 text-amber-700" : "text-slate-300 hover:bg-slate-100 hover:text-slate-500"}`}><Icon name={locked ? "lock" : "lock-open"} /></button>
              )}
            </li>
          );
        })}
      </ul>
      <button type="button" disabled={!value.hide.length && !value.lock.length} onClick={() => onChange(NO_LAYERS)}
        className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"><Icon name="eye" />{t("โชว์และปลดล็อกทั้งหมด", "Show and unlock all")}</button>
      <p className="text-xs text-slate-500">{t("มีผลเฉพาะจอของคุณ ผังจริงไม่เปลี่ยน และจำไว้ให้ครั้งหน้า", "Only affects your screen. The layout is unchanged, and your choice is remembered.")}</p>
    </div>
  );
}

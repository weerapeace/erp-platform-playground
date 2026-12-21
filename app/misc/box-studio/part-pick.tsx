"use client";
/**
 * 📦 Box Studio — เลือกชิ้นที่จะผลิต (เจ้าของเลือก 2026-12-21 widget + ข้อเสนอ 1, 2, 3, 4, 6)
 *   ติ๊กเอา/ไม่เอา · ปรับจำนวนต่อชุด · ปุ่มลัด ทั้งหมด / เฉพาะตัวกล่อง / ไม่เอาเลย
 *   ใช้ชุดเดียวกันกับ ไฟล์มีด (SVG/PDF/DXF/CSV) · ไฟล์ตัดเลเซอร์ · จัดแผ่นและต้นทุน — สูตรกลาง applyPartPick (lib/box-studio)
 *   จำต่อโปรเจกต์ในเครื่องนี้ (ไม่แตะแบบกล่อง ไม่ต้องกดบันทึก) · "ทั้งหมด" = คืนตามแบบ
 */
import { useCallback, useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { cleanPartPick, PART_PICK_MAX, partPickSkipped, type Generated, type PartPick } from "@/lib/box-studio";

const keyOf = (projectId: string | number | null | undefined) => `box-studio.part-pick:${projectId ?? "new"}`;

/** การเลือกชิ้นของโปรเจกต์นี้ (จำในเครื่อง) */
export function usePartPick(projectId: string | number | null | undefined): [PartPick, (p: PartPick) => void] {
  const [pick, setPickState] = useState<PartPick>({});
  useEffect(() => {
    try { const s = localStorage.getItem(keyOf(projectId)); setPickState(s ? (JSON.parse(s) as PartPick) : {}); } catch { setPickState({}); }
  }, [projectId]);
  const setPick = useCallback((p: PartPick) => {
    setPickState(p);
    try { if (Object.keys(p).length) localStorage.setItem(keyOf(projectId), JSON.stringify(p)); else localStorage.removeItem(keyOf(projectId)); } catch { /* เต็ม */ }
  }, [projectId]);
  return [pick, setPick];
}

/** แผงเลือกชิ้น — g = ชุดชิ้นเต็มตามแบบ (ก่อนเลือก) */
export function PartPickBar({ g, pick, onPick }: { g: Generated; pick: PartPick; onPick: (p: PartPick) => void }) {
  const t = useT();
  const c = cleanPartPick(g, pick);
  const countOf = (code: string, per: number) => (code in c ? c[code] : per);
  const setCount = (code: string, per: number, n: number) => {
    const v = Math.max(0, Math.min(PART_PICK_MAX, n));
    const next = { ...c };
    if (v === per) delete next[code]; else next[code] = v;
    onPick(next);
  };
  const mainCode = g.body.code;
  const onlyMain = () => onPick(Object.fromEntries(g.parts.filter((p) => p.code !== mainCode).map((p) => [p.code, 0])));
  const none = () => onPick(Object.fromEntries(g.parts.map((p) => [p.code, 0])));
  const kinds = g.parts.filter((p) => countOf(p.code, p.perSet) > 0).length;
  const pcs = g.parts.reduce((s, p) => s + countOf(p.code, p.perSet), 0);
  const skipped = partPickSkipped(g, pick);
  const changed = Object.keys(c).length > 0;
  if (g.parts.length < 2 && !changed) return null;
  const sbtn = "rounded-md border border-slate-200 px-2 py-0.5 text-[11px] hover:bg-slate-50";

  return (
    <div className={`rounded-lg border p-2 text-xs ${changed ? "border-amber-300 bg-amber-50/40" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Icon value="i:list-check" />
        <span className="font-medium text-slate-700">{t("ชิ้นที่จะผลิต", "Parts to produce")}</span>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{t(`${kinds}/${g.parts.length} ชนิด · ${pcs} ชิ้นต่อชุด`, `${kinds}/${g.parts.length} kinds · ${pcs} pcs per set`)}</span>
        <span className="flex-1" />
        <button type="button" onClick={() => onPick({})} className={sbtn}>{t("ทั้งหมด", "All")}</button>
        <button type="button" onClick={onlyMain} className={sbtn}>{t("เฉพาะตัวกล่อง", "Box only")}</button>
        <button type="button" onClick={none} className={sbtn}>{t("ไม่เอาเลย", "None")}</button>
      </div>
      <div className="mt-1.5 divide-y divide-slate-100">
        {g.parts.map((p) => {
          const n = countOf(p.code, p.perSet);
          return (
            <div key={p.code} className={`flex items-center gap-2 py-1 ${n ? "" : "text-slate-400"}`}>
              <input type="checkbox" checked={n > 0} onChange={(e) => setCount(p.code, p.perSet, e.target.checked ? p.perSet : 0)} aria-label={t(p.th, p.en)} className="h-4 w-4" />
              <span className={`min-w-0 flex-1 truncate ${n ? "" : "line-through"}`}>
                {t(p.th, p.en)}
                {p.code === mainCode && <span className="ml-1 rounded bg-indigo-50 px-1 text-[10px] text-indigo-600">{t("ชิ้นหลัก", "Main")}</span>}
                {p.material && <span className="ml-1 rounded bg-sky-50 px-1 text-[10px] text-sky-700">{t(p.material.th, p.material.en)}</span>}
              </span>
              <span className="hidden text-[11px] text-slate-400 sm:inline">{t(`แบบกำหนด ${p.perSet}`, `Design: ${p.perSet}`)}</span>
              <span className="flex items-center gap-1">
                <button type="button" onClick={() => setCount(p.code, p.perSet, n - 1)} disabled={n <= 0} aria-label={t("ลด", "Less")} className="h-6 w-6 rounded border border-slate-200 disabled:opacity-30">−</button>
                <span className="w-5 text-center tabular-nums">{n}</span>
                <button type="button" onClick={() => setCount(p.code, p.perSet, n + 1)} disabled={n >= PART_PICK_MAX} aria-label={t("เพิ่ม", "More")} className="h-6 w-6 rounded border border-slate-200 disabled:opacity-30">+</button>
              </span>
            </div>
          );
        })}
      </div>
      {pcs === 0 && <div className="mt-1 text-[11px] text-rose-600">{t("ยังไม่ได้เลือกชิ้น — ส่งออกไม่ได้", "No parts picked — nothing to export")}</div>}
      {skipped.length > 0 && pcs > 0 && (
        <div className="mt-1 text-[11px] text-amber-800">
          {t("ไม่ผลิตครบครั้งนี้: ", "Not fully produced this time: ")}
          {skipped.map((s) => (s.take ? t(`${s.th} (เอา ${s.take}/${s.of})`, `${s.en} (${s.take}/${s.of})`) : t(s.th, s.en))).join(" · ")}
          <span className="text-slate-500">{t(" · ใช้กับไฟล์มีด เลเซอร์ และต้นทุน · แบบกล่องไม่เปลี่ยน", " · applies to die files, laser and cost · the box design is unchanged")}</span>
        </div>
      )}
    </div>
  );
}

"use client";
/**
 * 🧵 ชุด R (2026-12-05 · ปรับ UX หน้าแก้ลายปัก) — ปุ่ม/ป้ายของแถบบนและแถบล่างกระดาน
 *   ExportMenu  = ปุ่ม "ส่งออก ▾" ปุ่มเดียว (.DST · .PES · ยี่ห้ออื่น · ใบสั่งปัก) แทนปุ่ม 4 ปุ่ม
 *   StatsChip   = ชิปตัวเลขสรุป (ฝี · เวลา) กดแล้วเห็นรายละเอียด + เทียบค่าที่บันทึก/ไฟล์ช่าง
 *   ReadyBadge  = ป้าย "พร้อมปัก %" กดแล้วเห็นรายการปัญหา กดข้อ = ซูมไป + ปุ่มแก้ (คิดจาก lib/embroidery-ready)
 *   ViewMenu    = เมนู "แสดง" (ด้ายจริง · ตาราง · กระโดด · ชนิดฝี) แทนติ๊ก 4 ช่องใต้กระดาน
 *   BoardHelp   = ปุ่ม ? วิธีซูม/เลื่อน/เลือกหลายชิ้น (แทนข้อความยาวบนจอ)
 *   Hint        = ไอคอน (i) กดดูคำอธิบาย (แทนข้อความเทายาว ๆ ในแท็บฝีเข็ม)
 *   ทุกเมนูใช้ Popover กลาง (components/popover) — ลอยพ้นแผงที่เลื่อนได้ ไม่โดนตัด
 */
import type { ReactNode } from "react";
import { Popover } from "@/components/popover";
import { Icon } from "@/components/icon";
import { dstFileName, planQuality, type EmbPlan } from "@/lib/embroidery";
import { otherFileName } from "@/lib/embroidery-formats";
import type { ReadyIssue } from "@/lib/embroidery-ready";
import { OTHER_FORMATS } from "./other-formats";
import { downloadDst, downloadPes, fmtNum, saveBytes } from "./shared";

const itemCls = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-50";

export function ExportMenu({ plan, code, name, onSheet, align = "right", compact }: {
  plan: EmbPlan; code: string; name: string; onSheet: () => void; align?: "left" | "right"; compact?: boolean;
}) {
  return (
    <Popover align={align} panelClassName="w-64 p-1"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open}
          className={`inline-flex items-center gap-1 rounded-lg bg-indigo-600 font-medium text-white hover:bg-indigo-700 ${compact ? "h-9 px-3 text-sm" : "h-8 px-3 text-sm"}`}>
          <Icon name="download" /> ส่งออก <Icon value="i:chevron-down" size={14} />
        </button>
      )}>
      {(close) => (<>
        <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-slate-400">ไฟล์เครื่องปัก</div>
        <button type="button" className={itemCls} onClick={() => { close(); downloadDst(plan, code, name); }}><b className="w-12">.DST</b><span className="text-xs text-slate-500">Tajima และเครื่องส่วนใหญ่</span></button>
        <button type="button" className={itemCls} onClick={() => { close(); downloadPes(plan, code, name); }}><b className="w-12">.PES</b><span className="text-xs text-slate-500">Brother</span></button>
        {OTHER_FORMATS.map((f) => (
          <button key={f.ext} type="button" className={itemCls} onClick={() => { close(); saveBytes(f.build(plan), otherFileName(dstFileName(code, name), f.ext)); }}>
            <b className="w-12">{f.label}</b><span className="text-xs text-slate-500">{f.brand} · ยังไม่ทดสอบเครื่องจริง</span>
          </button>
        ))}
        <div className="my-1 h-px bg-slate-100" />
        <button type="button" className={itemCls} onClick={() => { close(); onSheet(); }}><Icon name="printer" /> ใบสั่งปัก (พิมพ์ให้ร้าน)</button>
        <p className="px-2 pb-1 pt-1 text-[11px] leading-snug text-slate-400">ไฟล์ปักไม่เก็บสีจริง — ร้านดูลำดับสีจากใบสั่งปัก</p>
      </>)}
    </Popover>
  );
}

const diffPct = (was: number, now: number) => (was > 0 && Math.round(was) !== Math.round(now) ? Math.round(((now - was) / was) * 100) : null);
function Diff({ was, now }: { was?: number | null; now: number }) {
  if (was == null) return null;
  const d = diffPct(was, now);
  if (!d) return null;
  return <span className={`ml-1 text-[11px] tabular-nums ${d < 0 ? "text-emerald-700" : "text-red-600"}`}>{d > 0 ? "+" : "−"}{Math.abs(d)}%</span>;
}

/** ชิปตัวเลข → ป๊อปรายละเอียด · cmp = ค่าที่บันทึกล่าสุด (มีการแก้ที่ยังไม่บันทึก) · shop = ไฟล์จากร้าน/ช่าง */
export function StatsChip({ plan, cmp, shop, compareOn, onCompare }: {
  plan: EmbPlan; cmp: EmbPlan | null; shop: EmbPlan | null; compareOn?: boolean; onCompare?: () => void;
}) {
  const min = (p: EmbPlan) => Math.max(1, Math.round(p.minutes));
  const d = cmp ? diffPct(cmp.stitches, plan.stitches) : null;
  const q = planQuality(plan), qs = shop ? planQuality(shop) : null;
  const rows: { label: string; now: string; nowN?: number; was?: number | null; shop?: string }[] = [
    { label: "ฝีเข็ม", now: fmtNum(plan.stitches), nowN: plan.stitches, was: cmp?.stitches, shop: shop ? fmtNum(shop.stitches) : undefined },
    { label: "เวลาปัก (ประมาณ)", now: `~${min(plan)} นาที`, nowN: plan.minutes, was: cmp?.minutes, shop: shop ? `~${min(shop)} นาที` : undefined },
    { label: "สีด้าย / เปลี่ยนด้าย", now: `${plan.colors.length} / ${plan.colorChanges}`, shop: shop ? `${shop.colors.length} / ${shop.colorChanges}` : undefined },
    { label: "ตัดด้าย", now: fmtNum(plan.trims), nowN: plan.trims, was: cmp?.trims, shop: shop ? fmtNum(shop.trims) : undefined },
    { label: "ขนาด (ซม.)", now: `${(plan.width / 10).toFixed(1)} × ${(plan.height / 10).toFixed(1)}`, shop: shop ? `${(shop.width / 10).toFixed(1)} × ${(shop.height / 10).toFixed(1)}` : undefined },
    { label: "ด้ายที่ใช้ (ประมาณ)", now: `${q.threadM.toFixed(1)} ม.`, shop: qs ? `${qs.threadM.toFixed(1)} ม.` : undefined },
  ];
  return (
    <Popover align="right" panelClassName="w-80 p-3"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open} title="ดูตัวเลขทั้งหมด"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 text-xs text-slate-600 hover:bg-slate-200">
          <b className="tabular-nums text-slate-800">{fmtNum(plan.stitches)}</b> ฝี · ~{min(plan)} นาที
          {d ? <span className={`tabular-nums ${d < 0 ? "text-emerald-700" : "text-red-600"}`}>{d > 0 ? "+" : "−"}{Math.abs(d)}%</span> : null}
          <Icon value="i:chevron-down" size={13} />
        </button>
      )}>
      {() => (<>
        <table className="w-full text-xs">
          <thead><tr className="text-[11px] text-slate-400"><th className="pb-1 text-left font-normal">งานนี้</th><th className="pb-1 text-right font-normal">ตอนนี้</th>{shop && <th className="pb-1 text-right font-normal">ไฟล์ช่าง</th>}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-slate-100">
                <td className="py-1.5 text-slate-500">{r.label}</td>
                <td className="py-1.5 text-right font-medium tabular-nums text-slate-800">{r.now}{r.nowN != null && <Diff was={r.was} now={r.nowN} />}</td>
                {shop && <td className="py-1.5 text-right tabular-nums text-slate-600">{r.shop}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {cmp && <p className="mt-2 text-[11px] text-slate-400">ตัวเลขเขียว/แดง = เทียบค่าที่บันทึกไว้ล่าสุด · บันทึกแล้วเริ่มเทียบใหม่</p>}
        {shop && onCompare && (
          <button type="button" onClick={onCompare} className="mt-2 w-full rounded-lg border border-slate-200 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
            {compareOn ? "ปิดภาพเทียบ 2 ฝั่ง" : "ดูภาพเทียบ 2 ฝั่ง (ระบบ / ไฟล์ช่าง)"}
          </button>
        )}
      </>)}
    </Popover>
  );
}

/** ป้ายพร้อมปัก % · onShow = ซูม+เลือกชิ้นของข้อนั้น · onFix = ทำทางแก้ (หน้าเป็นคนทำ) */
export function ReadyBadge({ score, issues, canEdit, onShow, onFix, onAll }: {
  score: number; issues: ReadyIssue[]; canEdit: boolean;
  onShow: (i: ReadyIssue) => void; onFix: (i: ReadyIssue) => void; onAll?: () => void;
}) {
  const tone = score >= 90 ? "border-emerald-200 bg-emerald-50 text-emerald-700" : score >= 70 ? "border-amber-200 bg-amber-50 text-amber-800" : "border-red-200 bg-red-50 text-red-700";
  const groupCount = issues.filter((i) => i.group).length;
  return (
    <Popover align="right" panelClassName="w-[22rem] max-w-[calc(100vw-1rem)] p-2"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open} title="ดูสิ่งที่ควรแก้ก่อนส่งร้าน"
          className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-xs font-medium ${tone}`}>
          <Icon value={score >= 90 ? "i:circle-check" : "i:alert-triangle"} size={14} /> พร้อมปัก {score}%
          {issues.length > 0 && <span className="rounded-full bg-white/70 px-1.5 text-[10px] tabular-nums">{issues.length}</span>}
        </button>
      )}>
      {(close) => (<>
        <div className="flex items-center gap-2 px-1 pb-1.5 text-xs font-medium text-slate-600">
          พร้อมปัก {score}% {issues.length ? `· ${issues.length} เรื่องที่ควรดู` : ""}
        </div>
        {!issues.length && <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">ไม่เจอส่วนที่ระบบรู้ว่าจะปักไม่สวย — ยังควรให้ร้านปักทดสอบ 1 ชิ้นก่อนสั่งจริง</p>}
        <ul className="max-h-[60vh] space-y-1.5 overflow-y-auto">
          {issues.slice(0, 12).map((i) => (
            <li key={i.key} className={`rounded-lg border p-2 text-xs ${i.level === "danger" ? "border-red-100 bg-red-50/60" : "border-amber-100 bg-amber-50/60"}`}>
              <button type="button" disabled={!i.box && !i.ids.length} onClick={() => { close(); onShow(i); }} className="block w-full text-left disabled:cursor-default">
                <span className={i.level === "danger" ? "text-red-700" : "text-amber-900"}>{i.title}</span>
                {(i.box || i.ids.length > 0) && <span className="ml-1 whitespace-nowrap text-[11px] text-indigo-600 underline">ดูในภาพ</span>}
              </button>
              {canEdit && i.fix && i.fixLabel && (
                <button type="button" onClick={() => { close(); onFix(i); }} className="mt-1.5 rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-700 hover:bg-slate-50">{i.fixLabel}</button>
              )}
            </li>
          ))}
        </ul>
        {groupCount > 0 && onAll && (
          <button type="button" onClick={() => { close(); onAll(); }} className="mt-2 w-full rounded-lg border border-slate-200 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
            ทางแก้ส่วนบาง/เล็กทั้งหมด ({groupCount} จุด) — เดินเส้น · ถมเต็ม · ขยายงาน
          </button>
        )}
      </>)}
    </Popover>
  );
}

export type ViewOpt = { key: string; label: string; on: boolean; set: (v: boolean) => void; hidden?: boolean };
export function ViewMenu({ opts }: { opts: ViewOpt[] }) {
  const shown = opts.filter((o) => !o.hidden);
  const n = shown.filter((o) => o.on).length;
  return (
    <Popover align="right" panelClassName="w-56 p-1"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 hover:bg-slate-50">
          <Icon value="i:eye" size={14} /> แสดง <span className="text-slate-400">{n}</span> <Icon value="i:chevron-down" size={13} />
        </button>
      )}>
      {() => (<>
        {shown.map((o) => (
          <label key={o.key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            <input type="checkbox" checked={o.on} onChange={(e) => o.set(e.target.checked)} /> {o.label}
          </label>
        ))}
      </>)}
    </Popover>
  );
}

export function BoardHelp({ lines }: { lines: [string, string][] }) {
  return (
    <Popover align="right" panelClassName="w-72 p-2"
      trigger={(toggle, open) => (
        <button type="button" onClick={toggle} aria-expanded={open} aria-label="วิธีใช้กระดาน" title="วิธีใช้กระดาน"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50">
          <Icon value="i:help-circle" size={15} />
        </button>
      )}>
      {() => (
        <ul className="divide-y divide-slate-100 text-xs">
          {lines.map(([k, v]) => (
            <li key={k} className="flex items-center justify-between gap-3 py-1.5">
              <span className="text-slate-600">{v}</span>
              <kbd className="whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[11px] text-slate-600">{k}</kbd>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}

/** ไอคอน (i) → คำอธิบายสั้น (กดเปิด ใช้ได้ทั้งเมาส์และจอสัมผัส) */
export function Hint({ children }: { children: ReactNode }) {
  return (
    <Popover panelClassName="w-64 p-2.5 text-xs leading-relaxed text-slate-600"
      trigger={(toggle) => (
        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggle(); }} aria-label="คำอธิบาย"
          className="inline-flex h-5 w-5 items-center justify-center rounded-full text-slate-300 hover:bg-slate-100 hover:text-slate-600">
          <Icon value="i:info-circle" size={14} />
        </button>
      )}>
      {() => <>{children}</>}
    </Popover>
  );
}

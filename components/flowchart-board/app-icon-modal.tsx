"use client";

// ป๊อปเลือกโลโก้ของกล่อง "ไอคอนแอป" (ใช้ภายใน components/flowchart-board · เจ้าของสั่ง 2026-12-04)
// 4 ทาง: ไอคอนในระบบ (ไอคอนเส้นชุดกลาง + สีพื้น) · โลโก้จากชื่อเว็บ · วางลิงก์รูป · อัปโหลด
// รูปจากเว็บ/อัปโหลด → /api/board-icon เก็บเข้าคลังของเราเอง (R2 board-icons) แล้วได้ลิงก์ /api/r2-image?key=...

import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useT } from "@/components/i18n";
import { Icon, useIconSettings } from "@/components/icon";
import { IconPickerModal } from "@/components/icon/icon-picker-modal";
import { apiFetch } from "@/lib/api";
import { splitIconColor } from "@/lib/icon-registry";

export type AppIconPick = { img?: string; icon?: string; fill?: string; label: string };
type Tab = "sys" | "site" | "url" | "up";
const TILE_COLORS = ["#ee4d2d", "#06c755", "#111827", "#1a73e8", "#7c3aed", "#f59e0b", "#e11d48", "#0891b2", "#64748b"];

export function AppIconModal({ open, initial, onClose, onDone }: { open: boolean; initial: AppIconPick | null; onClose: () => void; onDone: (p: AppIconPick) => void }) {
  const t = useT();
  const settings = useIconSettings();
  const [tab, setTab] = useState<Tab>("site");
  const [cur, setCur] = useState<AppIconPick>({ label: "" });
  const [site, setSite] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    setCur(initial ?? { label: "" }); setErr(null); setSite(""); setUrl("");
    setTab(initial?.icon && !initial.img ? "sys" : "site");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ส่งไปเก็บในคลัง แล้วใช้รูปที่ได้ */
  const store = async (body: { site?: string; url?: string } | File) => {
    setBusy(true); setErr(null);
    try {
      const init: RequestInit = body instanceof File
        ? (() => { const fd = new FormData(); fd.append("file", body); return { method: "POST", body: fd }; })()
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
      const r = await apiFetch("/api/board-icon", init);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.data?.img) throw new Error(j?.error || t("ดึงรูปไม่สำเร็จ", "Could not get the image"));
      const guess = body instanceof File ? "" : body.site ? body.site.replace(/^https?:\/\//, "").split(/[./]/)[0] : "";
      setCur((c) => ({ ...c, img: j.data.img, icon: undefined, fill: undefined, label: c.label || (guess ? guess.charAt(0).toUpperCase() + guess.slice(1) : c.label) }));
    } catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  const { value: iconVal } = splitIconColor(cur.icon ?? "");
  const tileBg = cur.img ? (cur.fill ?? "#ffffff") : cur.fill ?? "#7c3aed";
  const tabBtn = (k: Tab, label: string) => (
    <button key={k} type="button" onClick={() => { setTab(k); setErr(null); }}
      className={`h-9 border-b-2 px-2.5 text-[12.5px] whitespace-nowrap ${tab === k ? "border-violet-600 font-medium text-violet-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}>{label}</button>
  );
  const input = "h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-2.5 text-[13px] outline-none focus:border-violet-400";
  const go = "h-9 shrink-0 rounded-lg bg-violet-600 px-3 text-[12.5px] text-white hover:bg-violet-700 disabled:opacity-50";

  return (
    <>
      <ERPModal open={open} onClose={onClose} title={t("เลือกไอคอนแอป", "Choose an app icon")} size="md" defaultExpanded={false}
        footer={(
          <div className="flex w-full items-center gap-2">
            {initial && (initial.img || initial.icon) && (
              <button type="button" onClick={() => onDone({ label: cur.label })} className="h-9 rounded-lg border border-slate-200 px-3 text-[12.5px] text-slate-600 hover:bg-slate-50">{t("ลบโลโก้", "Remove logo")}</button>
            )}
            <span className="flex-1" />
            <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 px-3 text-[12.5px] text-slate-600 hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
            <button type="button" disabled={!cur.img && !cur.icon} onClick={() => onDone(cur)} className={go}>{t("ใช้ไอคอนนี้", "Use this icon")}</button>
          </div>
        )}>
        <div className="flex items-start gap-3">
          {/* ตัวอย่าง */}
          <div className="flex w-24 shrink-0 flex-col items-center gap-1.5">
            <div className={`flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl ${cur.img ? "border border-slate-200 p-2" : ""}`} style={{ background: cur.img || cur.icon ? tileBg : "#f1f5f9" }}>
              {cur.img ? <img src={cur.img} alt="" className="h-full w-full object-contain" />
                : iconVal ? <span className="leading-[0] text-white"><Icon value={iconVal} size={32} /></span>
                : <span className="text-[10.5px] text-slate-400">{t("ยังไม่มี", "None yet")}</span>}
            </div>
            <input value={cur.label} onChange={(e) => setCur((c) => ({ ...c, label: e.target.value.slice(0, 40) }))} placeholder={t("ชื่อใต้ไอคอน", "Caption")}
              className="h-8 w-full rounded-md border border-slate-200 px-1.5 text-center text-[12px] outline-none focus:border-violet-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap border-b border-slate-200">
              {tabBtn("site", t("โลโก้จากชื่อเว็บ", "From a website"))}{tabBtn("sys", t("ไอคอนในระบบ", "System icons"))}{tabBtn("url", t("วางลิงก์รูป", "Image link"))}{tabBtn("up", t("อัปโหลด", "Upload"))}
            </div>
            <div className="pt-3 text-[12.5px]">
              {tab === "site" && (
                <>
                  <div className="flex gap-2">
                    <input value={site} onChange={(e) => setSite(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && site.trim()) void store({ site }); }}
                      placeholder={t("เช่น shopee.co.th", "e.g. shopee.co.th")} className={input} autoFocus />
                    <button type="button" disabled={busy || !site.trim()} onClick={() => void store({ site })} className={go}>{busy ? t("กำลังดึง...", "Getting...") : t("ดึงโลโก้", "Get logo")}</button>
                  </div>
                  <p className="mt-1.5 text-[11.5px] text-slate-500">{t("ระบบไปเอาไอคอนของเว็บนั้นมาเก็บในคลังรูปของเราเอง — เว็บนอกเปลี่ยนทีหลัง รูปบนกระดานยังอยู่", "We copy the site's icon into our own library")}</p>
                </>
              )}
              {tab === "sys" && (
                <>
                  <button type="button" onClick={() => setPickOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 hover:bg-slate-50">
                    <Icon value={iconVal || "i:star"} />{t("เลือกไอคอนจากชุดกลาง", "Pick from the icon set")}
                  </button>
                  <div className="mt-2.5 text-[11.5px] text-slate-500">{t("สีพื้นกรอบ", "Tile colour")}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {TILE_COLORS.map((c) => (
                      <button key={c} type="button" onClick={() => setCur((x) => ({ ...x, fill: c }))} aria-label={c}
                        className={`h-6 w-6 rounded-full border-2 border-white ${cur.fill === c ? "ring-2 ring-violet-500" : "ring-1 ring-slate-300"}`} style={{ background: c }} />
                    ))}
                  </div>
                </>
              )}
              {tab === "url" && (
                <>
                  <div className="flex gap-2">
                    <input value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && url.trim()) void store({ url }); }}
                      placeholder="https://…/logo.png" className={input} autoFocus />
                    <button type="button" disabled={busy || !url.trim()} onClick={() => void store({ url })} className={go}>{busy ? t("กำลังดึง...", "Getting...") : t("ใช้ลิงก์นี้", "Use link")}</button>
                  </div>
                  <p className="mt-1.5 text-[11.5px] text-slate-500">{t("คัดลอกรูปมาเก็บในคลังของเรา · รับ PNG / JPG / WEBP / GIF / ICO ไม่เกิน 1.5MB", "Copied into our library · PNG/JPG/WEBP/GIF/ICO up to 1.5MB")}</p>
                </>
              )}
              {tab === "up" && (
                <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 py-6 text-center text-slate-500 hover:border-violet-400 hover:bg-violet-50/40"
                  onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void store(f); }}>
                  <Icon value="i:upload" size={20} />
                  {busy ? t("กำลังอัปโหลด...", "Uploading...") : t("ลากรูปมาวาง หรือกดเลือกไฟล์ (PNG / JPG / WEBP ไม่เกิน 1.5MB)", "Drop an image or click to choose (up to 1.5MB)")}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/x-icon" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void store(f); e.target.value = ""; }} />
                </label>
              )}
              {err && <p className="mt-2 text-[12px] text-rose-600">{err}</p>}
            </div>
          </div>
        </div>
      </ERPModal>
      <IconPickerModal open={pickOpen} onClose={() => setPickOpen(false)} title={t("ไอคอนในกรอบแอป", "Icon for the tile")} value={iconVal || null} settings={settings}
        onPick={(v) => { setPickOpen(false); if (v) setCur((c) => ({ ...c, icon: v, img: undefined, fill: c.fill ?? "#7c3aed" })); }} />
    </>
  );
}

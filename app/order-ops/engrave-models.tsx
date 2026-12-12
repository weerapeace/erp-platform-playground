"use client";

// ============================================================
// ตั้งค่า › สลักชื่อรายรุ่น (เจ้าของเลือก 2026-12-12 ข้อเสนอ 1)
//   รุ่นที่เคยมีงานสลัก + รุ่นที่ตั้ง "สินค้าสลักชื่อ" · ตั้งตำแหน่งบนรูปแล้วหรือยัง · เปิดปั๊มบนเว็บไหม · จำนวนงาน
//   กดรุ่น = ป๊อปตั้งค่าสลักชื่อ (ของกลาง components/engrave-look · ค่าชุดเดียวกับปั๊มชื่อบนเว็บร้าน)
//   ข้อมูล: GET /api/order-ops?t=engrave_models (lib/engrave-look-server listEngraveModels)
// ============================================================

import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { usePermission } from "@/components/auth";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { EngraveLookModal, EngraveSetupModal } from "@/components/engrave-look";
import { r2ImageUrl } from "@/lib/r2-image";
import { formatDate } from "@/lib/date";
import type { EngraveModelRow } from "@/lib/engrave-look";
import { opsJson } from "./shared";

export function EngraveModelsPanel() {
  const t = useT();
  const canSetupPos = usePermission("products.edit");
  const [rows, setRows] = useState<EngraveModelRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "todo">("all");
  const [open, setOpen] = useState<{ code: string; mode: "setup" | "look" } | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try { setRows((await opsJson<{ models: EngraveModelRow[] }>("/api/order-ops?t=engrave_models")).models); }
    catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const todo = (rows ?? []).filter((r) => !r.ready).length;
  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || !r.ready), [rows, filter]);
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs ${on ? "border-sky-400 bg-sky-50 text-sky-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <div className="space-y-2">
      <p className="text-[12px] text-slate-500">{t(
        "ตั้งตำแหน่งชื่อบนรูปของแต่ละรุ่น — ปุ่ม \"ดูของจริง\" ในงานพิเศษใช้ค่านี้ · เป็นค่าชุดเดียวกับปั๊มชื่อบนเว็บร้าน (ตั้งได้โดยไม่ต้องเปิดให้ลูกค้าปั๊มบนเว็บ)",
        "Set where the name sits on each model's photo — the \"See real look\" button uses this · same settings as name stamping on the web shop (can be set without opening it to web customers)",
      )}</p>
      {!canSetupPos && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t("ดูได้อย่างเดียว — ตั้งตำแหน่งต้องมีสิทธิ์แก้สินค้า (products.edit)", "View only — setting positions needs product edit rights (products.edit)")}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => setFilter("all")} className={chip(filter === "all")}>{t("ทั้งหมด", "All")} {rows ? `(${rows.length})` : ""}</button>
        <button type="button" onClick={() => setFilter("todo")} className={chip(filter === "todo")}>{t("ยังไม่ตั้ง", "Not set")} {rows ? `(${todo})` : ""}</button>
        <button type="button" onClick={() => void load()} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="refresh" className="h-3.5 w-3.5" />{t("โหลดใหม่", "Reload")}</button>
      </div>
      {err ? <ErrorState hint={err} onRetry={() => void load()} />
        : !rows ? <LoadingState rows={3} />
        : !shown.length ? <EmptyState title={filter === "todo" ? t("ตั้งครบทุกรุ่นแล้ว", "All models are set") : t("ยังไม่มีรุ่นที่มีงานสลัก", "No engraved models yet")} />
        : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {shown.map((r) => {
              const img = r2ImageUrl(r.image_key, 160);
              return (
                <div key={r.parent_id} className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {img ? <img src={img} alt="" className="h-12 w-12 shrink-0 rounded-md object-cover" /> : <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-400"><Icon name="photo" className="h-5 w-5" /></div>}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-sm font-semibold text-slate-800">{r.code}</span>
                      {r.ready
                        ? <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">{t("ตั้งแล้ว", "Set")}</span>
                        : <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">{t("ยังไม่ตั้ง", "Not set")}</span>}
                      {r.web_on && <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700" title={t("ลูกค้าปั๊มชื่อบนเว็บได้", "Web customers can stamp")}>{t("เปิดบนเว็บ", "On web")}</span>}
                      {r.colors > 0 && (r.own_photos > 0
                        ? <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${r.own_photos >= r.colors ? "bg-violet-50 text-violet-700" : "bg-amber-50 text-amber-700"}`} title={t("สีที่อัปโหลดรูปสลักเอง (สีที่เหลือใช้รูปเว็บ)", "Colours with an own engraving photo (the rest use web photos)")}>{t(`รูปสลักเอง ${r.own_photos}/${r.colors} สี`, `Own photo ${r.own_photos}/${r.colors} colours`)}</span>
                        : r.ready && <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500" title={t("ยังใช้รูปเว็บทุกสี — ถ้ารูปมีตัวหนังสือติด อัปโหลดรูปสะอาดได้ที่ ตั้ง/แก้", "All colours use web photos — if a photo has text on it, upload a clean one via Set/Edit")}>{t("ใช้รูปเว็บ", "Web photos")}</span>)}
                    </div>
                    <div className="truncate text-[11px] text-slate-500">{r.name ?? "-"}</div>
                    <div className="text-[11px] text-slate-400">
                      {t(`${r.jobs.toLocaleString("th-TH")} งานสลัก`, `${r.jobs.toLocaleString("en-US")} engraving jobs`)}
                      {r.last_at ? ` · ${t("ล่าสุด", "last")} ${formatDate(r.last_at)}` : ""}
                      {!r.shop_id ? ` · ${t("ยังไม่อยู่ในร้านเว็บ", "not in a web shop")}` : ""}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    {r.ready && <button type="button" onClick={() => setOpen({ code: r.code, mode: "look" })} className="inline-flex h-7 items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 text-[11px] text-sky-700 hover:bg-sky-100"><Icon name="eye" className="h-3.5 w-3.5" />{t("ดู", "View")}</button>}
                    {canSetupPos && <button type="button" onClick={() => setOpen({ code: r.code, mode: "setup" })} className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] ${r.ready ? "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50" : "bg-amber-600 font-medium text-white hover:bg-amber-700"}`}><Icon name="settings" className="h-3.5 w-3.5" />{r.ready ? t("แก้", "Edit") : t("ตั้ง", "Set")}</button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      {open?.mode === "setup" && <EngraveSetupModal open onClose={() => { setOpen(null); void load(); }} sku={open.code} />}
      {open?.mode === "look" && (
        <EngraveLookModal open onClose={() => setOpen(null)} sku={open.code} text="" type="พิมพ์จม" position="มุมขวา"
          onSetup={canSetupPos ? () => setOpen({ code: open.code, mode: "setup" }) : undefined} />
      )}
    </div>
  );
}

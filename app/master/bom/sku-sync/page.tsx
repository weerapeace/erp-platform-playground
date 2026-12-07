"use client";

/**
 * 🔗 BOM ที่ต้องอัปเดต — /master/bom/sku-sync (เจ้าของเลือก 2026-12-03)
 *   1) รหัสที่หายไป: รหัสวัตถุดิบในสูตรที่ไม่มีใน SKU แล้ว → เลือก SKU ใหม่ครั้งเดียว แก้ทุกสูตรที่ใช้รหัสนั้น (ย้อนกลับได้)
 *   2) สูตรที่ค่าไม่ตรง SKU: หน้ากว้าง/ขนาดผืน/หน่วย/มาเป็น → กดเปิดสูตร แล้วกด อัปเดต / คงค่าสูตร ที่หน้าแก้สูตร
 *   ไม่แตะใบสั่งผลิตที่เปิดไปแล้ว · กติกา lib/bom-sku-drift · API /api/bom/sku-sync · คู่มือ docs/bom-sku-sync.md
 *   ของกลาง: PlaygroundShell · ComponentPicker (เลือกวัตถุดิบ) · useToast.undo · state-views
 */
import { useCallback, useEffect, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { ComponentPicker } from "@/components/material-picker";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { useT } from "@/components/i18n";

type Guess = { id: string; code: string; name: string } | null;
type Orphan = { code: string; name: string; lines: number; boms: number; bom_codes: string[]; guess: Guess };
type Drift = { bom_code: string; lines: number; codes: string[]; bom_id: string | null; product_name: string | null; status: string | null };
type Data = { orphans: Orphan[]; drift: Drift[]; totals: { orphan_lines: number; orphan_codes: number; drift_lines: number; drift_boms: number } };
type UndoItem = { id: string; code: string; name: string | null };

export default function BomSkuSyncPage() {
  const t = useT();
  const toast = useToast();
  const canView = usePermission("products.view");
  const canEdit = usePermission("products.edit");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const res = await apiFetch("/api/bom/sku-sync"); const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      setData(j as Data);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (canView) void load(); }, [canView, load]);

  const post = async (body: unknown) => {
    const res = await apiFetch("/api/bom/sku-sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error ?? "บันทึกไม่สำเร็จ"); return j;
  };
  const replace = async (o: Orphan, skuId: string) => {
    setBusy(o.code);
    try {
      const j = await post({ action: "replace", old_code: o.code, sku_id: skuId }) as { lines: number; boms: number; new_code: string; undo: UndoItem[] };
      toast.undo(t(`เปลี่ยน ${o.code} → ${j.new_code} แล้ว ${j.lines} บรรทัดใน ${j.boms} สูตร`, `Replaced ${o.code} → ${j.new_code} on ${j.lines} lines in ${j.boms} BOMs`), async () => {
        try { await post({ action: "undo", items: j.undo }); toast.success(t(`ย้อนกลับเป็น ${o.code} แล้ว`, `Restored ${o.code}`)); void load(); }
        catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 10000 });
      void load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(null); }
  };

  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้า (products.view)" /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1100px] p-3 sm:p-5 space-y-4">
        <div>
          <a href="/master/bom/health" className="float-right ml-2 inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] text-slate-600 hover:bg-slate-50">{t("ตรวจสุขภาพ BOM ทั้งหมด", "Full BOM health check")} →</a>
          <h1 className="text-lg font-semibold text-slate-800">{t("BOM ที่ต้องอัปเดตตาม SKU", "BOMs out of date with SKUs")}</h1>
          <p className="text-sm text-slate-500">{t("เปลี่ยนรหัส/ชื่อ SKU แล้วสูตรตามเองอัตโนมัติ · ค่าที่กระทบการคำนวณ (หน้ากว้าง/ขนาดผืน/หน่วย) ต้องกดยืนยันเองที่หน้าแก้สูตร · ใบสั่งผลิตที่เปิดไปแล้วไม่เปลี่ยน",
            "SKU code/name changes flow into BOMs automatically · values that affect calculation (width/sheet/unit) need your OK in the BOM editor · existing MOs don't change")}</p>
        </div>

        {loading && !data ? <LoadingState label={t("กำลังเทียบสูตรกับ SKU…", "Comparing BOMs with SKUs…")} />
          : err ? <ErrorState title={t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load")} hint={err} onRetry={() => void load()} />
          : data && (<>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                [t("รหัสที่หายไป", "Missing codes"), data.totals.orphan_codes],
                [t("บรรทัดที่กระทบ", "Lines affected"), data.totals.orphan_lines],
                [t("สูตรที่ค่าไม่ตรง", "BOMs with changes"), data.totals.drift_boms],
                [t("บรรทัดที่ค่าไม่ตรง", "Lines with changes"), data.totals.drift_lines],
              ].map(([l, n]) => (
                <div key={String(l)} className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">{l}</div><div className="text-xl font-semibold text-slate-800">{Number(n).toLocaleString()}</div></div>
              ))}
            </div>

            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="px-3 py-2 border-b border-slate-100">
                <div className="font-medium text-slate-800">{t("รหัสที่หายไปจาก SKU", "Codes no longer in SKUs")}</div>
                <div className="text-xs text-slate-500">{t("เลือก SKU ใหม่ครั้งเดียว ระบบแก้ทุกสูตรที่ใช้รหัสนั้น · ย้อนกลับได้จากแจ้งผลมุมจอ", "Pick the new SKU once — every BOM using that code is fixed · undo from the notice")}</div>
              </div>
              {!data.orphans.length ? <EmptyState title={t("ไม่มีรหัสที่หายไป", "No missing codes")} hint={t("ทุกบรรทัดในสูตรผูกกับ SKU ที่มีอยู่", "Every BOM line points at an existing SKU")} />
                : <div className="divide-y divide-slate-100">
                  {data.orphans.map((o) => (
                    <div key={o.code} className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_340px] gap-2 px-3 py-2.5" data-orphan={o.code}>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-sm text-rose-700">{o.code}</span>
                          <span className="text-xs px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{t(`${o.lines} บรรทัด · ${o.boms} สูตร`, `${o.lines} lines · ${o.boms} BOMs`)}</span>
                        </div>
                        <div className="text-sm text-slate-600 truncate">{o.name || "—"}</div>
                        <div className="text-[11px] text-slate-400 truncate">{o.bom_codes.join(", ")}{o.boms > o.bom_codes.length ? " …" : ""}</div>
                        {o.guess && <div className="text-xs text-emerald-700 mt-0.5">{t("ระบบเดา (ชื่อตรง)", "Suggested (same name)")}: <span className="font-mono">{o.guess.code}</span> {o.guess.name}</div>}
                      </div>
                      {canEdit && (
                        <div className="flex flex-col gap-1.5">
                          {o.guess && (
                            <button type="button" disabled={busy === o.code} onClick={() => void replace(o, o.guess!.id)}
                              className="h-8 px-3 text-sm rounded-lg border border-emerald-300 text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">
                              {busy === o.code ? t("กำลังบันทึก…", "Saving…") : t(`ใช้ ${o.guess.code}`, `Use ${o.guess.code}`)}
                            </button>
                          )}
                          <ComponentPicker sku="" name="" placeholder={t("— เลือก SKU ใหม่ —", "— Pick the new SKU —")} onPick={(c) => void replace(o, c.id)} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white">
              <div className="px-3 py-2 border-b border-slate-100">
                <div className="font-medium text-slate-800">{t("สูตรที่มีค่าไม่ตรง SKU", "BOMs whose values differ from the SKU")}</div>
                <div className="text-xs text-slate-500">{t("กดเปิดสูตร แล้วกด \"อัปเดต\" หรือ \"คงค่าสูตร\" ที่ป้ายสีเหลืองในแต่ละบรรทัด", "Open the BOM, then press \"Update\" or \"Keep BOM value\" on each yellow badge")}</div>
              </div>
              {!data.drift.length ? <EmptyState title={t("ทุกสูตรตรงกับ SKU", "All BOMs match their SKUs")} />
                : <div className="divide-y divide-slate-100">
                  {data.drift.map((d) => (
                    <div key={d.bom_code} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-800">{d.bom_code} <span className="text-xs font-normal text-slate-500">{d.product_name ?? ""}</span></div>
                        <div className="text-[11px] text-slate-500 truncate">{t(`${d.lines} บรรทัด`, `${d.lines} lines`)} · {d.codes.join(", ")}</div>
                      </div>
                      {d.bom_id && (
                        <a href={`/master/bom?bom=${encodeURIComponent(d.bom_id)}`} target="_blank" rel="noreferrer"
                          className="inline-flex items-center gap-1 h-8 px-3 text-sm rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50">
                          <Icon value="i:external-link" className="text-[13px]" />{t("เปิดสูตร", "Open BOM")}
                        </a>
                      )}
                    </div>
                  ))}
                </div>}
            </section>
          </>)}
      </div>
    </PlaygroundShell>
  );
}

"use client";

/**
 * แท็บ "ส่งยอดขึ้นร้าน" ในหน้าสต็อกขายออนไลน์ (ข้อ 4+5 รอบซิงก์ · 2026-11-30)
 *   การ์ดร้าน×แบรนด์: โหมด ปิด / ดูตัวอย่าง / ส่งจริง (ล็อก) + เผื่อยอด → ตารางทดลอง "ถ้าส่งตอนนี้ร้านจะเปลี่ยนเป็นอะไร"
 *   ยอดลอยรายรุ่น (สินค้าสั่งผลิต) ตั้งในลิ้นชัก SKU แท็บสต็อก
 * ⚠️ หน้านี้ไม่ส่งอะไรขึ้นร้าน — ส่งจริงล็อกรายแบรนด์ จนกว่าจะปิดซิงก์ในโปรแกรมเดิม (Louis Montini = Zort · IG International = BigSeller) + เจ้าของสั่งสวิตช์ใหญ่
 * ของกลาง: DataTable · useToast · ข้อมูล /api/online-stock/sync · กติกา lib/online-stock-sync
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { toneClass } from "@/lib/tone";
import Link from "next/link";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, type RowAction } from "@/components/data-table";
import { ConfirmDialog } from "@/components/modal";
import { LedgerCard } from "./ledger-card";
import { Icon } from "@/components/icon";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { STOCK_SHOP_LABEL } from "@/lib/online-stock";
import { migrationChecklist } from "@/lib/online-stock-sync";
import type { CompareSummary } from "@/lib/stock-compare-server";
import { SYNC_MODES, SYNC_MODE_LABEL, SYNC_MODE_HINT, PLAN_STATUS_LABEL, SHARE_MODES, SHARE_MODE_LABEL, EXTERNAL_TOOLS, EXTERNAL_TOOL_LABEL, externalLabel, externalStillSyncing, type SyncMode, type ShareMode, type PlanLine, type PlanSummary, type PlanStatus, type ExternalSync, type ExternalTool } from "@/lib/online-stock-sync";

type Channel = { id: string; brand_id: string; shop: keyof typeof STOCK_SHOP_LABEL; label: string; brand_name: string | null; mode: SyncMode; buffer_qty: number; share_mode?: ShareMode; summary: PlanSummary; live_allowed?: boolean };
type Row = PlanLine & Record<string, unknown> & { status_label: string; note: string };
const n0 = (n: number) => n.toLocaleString("th-TH");
// ป้ายภาษาอังกฤษคู่กับป้ายไทยใน lib/online-stock-sync (ยังไม่มี *_EN ในไฟล์กติกา)
const SYNC_MODE_LABEL_EN: Record<SyncMode, string> = { off: "Off", dry_run: "Preview", live: "Live" };
const SYNC_MODE_HINT_EN: Record<SyncMode, string> = {
  off: "No calculation, nothing sent",
  dry_run: "Shows what each shop would change to if sent now, but sends nothing (to compare with the old system)",
  live: "Sends stock to the shops automatically",
};
const SHARE_MODE_LABEL_EN: Record<ShareMode, string> = { split: "Split evenly", full: "Full qty to every code" };
const PLAN_STATUS_LABEL_EN: Record<PlanStatus, string> = {
  up: "Goes up", down: "Goes down", same: "No change",
  skip_no_erp: "Skip: not counted in system yet", skip_unmatched: "Skip: code not matched yet", skip_ignored: "Skip: set to no matching",
};
const toolLabelEn = (tool: ExternalTool) => (tool === "none" ? "None" : EXTERNAL_TOOL_LABEL[tool]);
/** externalLabel() ฉบับอังกฤษ — ตรรกะเดียวกับ lib/online-stock-sync */
function externalLabelEn(ext: Record<string, ExternalSync>, brandId: string): string {
  const e = ext[brandId];
  if (!e) return "Sync program not set";
  if (e.tool === "none") return "No other program syncing";
  return e.off_at ? `Sync turned off in ${toolLabelEn(e.tool)}` : `${toolLabelEn(e.tool)} still syncing`;
}
const CHECKLIST_LABEL_EN = (key: string, toolLabel: string) =>
  key === "matched" ? "Shop codes matched" : key === "counted" ? "Online warehouse has stock" : key === "compare" ? `Stock matches ${toolLabel}` : `Sync turned off in ${toolLabel}`;
const CHECKLIST_DETAIL_EN: Record<string, string> = { "ยังไม่เคยเทียบ": "Not compared yet", "ยืนยันแล้ว": "Confirmed", "ยังไม่ยืนยัน": "Not confirmed" };
// สีป้าย = ของกลาง lib/tone (5 สีตามความหมาย)
const STATUS_CLS: Record<PlanStatus, string> = {
  up: toneClass("success"), down: toneClass("warning"), same: toneClass("neutral"),
  skip_no_erp: toneClass("neutral"), skip_unmatched: toneClass("neutral"), skip_ignored: toneClass("neutral"),
};

export function OnlineStockSyncView({ onGoMatch }: { onGoMatch: () => void }) {
  const { can } = useAuth();
  const toast = useToast();
  const t = useT();
  const canEdit = can("products.platforms.edit");
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [erpCounted, setErpCounted] = useState(0);
  const [masterLive, setMasterLive] = useState(false);
  const [external, setExternal] = useState<Record<string, ExternalSync>>({});
  const [offAsk, setOffAsk] = useState<{ brand_id: string; name: string; tool: ExternalTool; off: boolean } | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [lines, setLines] = useState<PlanLine[] | null>(null);
  const [filter, setFilter] = useState<"change" | "all" | "skip">("change");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testLine, setTestLine] = useState<Row | null>(null);
  // เช็กลิสต์ก่อนย้ายระบบ (สต๊อกรวม 2026-12-03): % ตรงจากการเทียบไฟล์โปรแกรมเดิมล่าสุด
  const [compare, setCompare] = useState<Record<string, CompareSummary>>({});
  useEffect(() => { void apiFetch("/api/online-stock/adjust").then((r) => r.json()).then((j) => setCompare(j.compare ?? {})).catch(() => {}); }, []);

  const load = useCallback(async (fresh = false) => {
    setError(null);
    try {
      const q = new URLSearchParams(); if (fresh) q.set("fresh", "1"); if (sel) q.set("channel", sel);
      const r = await apiFetch(`/api/online-stock/sync?${q}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("โหลดไม่สำเร็จ", "Load failed"));
      const chs = j.channels as Channel[];
      setChannels(chs); setErpCounted(Number(j.erp_counted) || 0); setMasterLive(!!j.master_live); setExternal((j.external ?? {}) as Record<string, ExternalSync>);
      if (!sel && chs.length) setSel(chs[0].id);
      setLines((j.lines as PlanLine[] | undefined) ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ กรุณาลองใหม่", "Load failed, please try again")); }
  }, [sel, t]);
  useEffect(() => { void load(); }, [load]);

  const patch = async (ch: Channel, body: { mode?: SyncMode; buffer_qty?: number; share_mode?: ShareMode }, undo = false) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/sync", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel_id: ch.id, ...body }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      if (undo) toast.success(t("ย้อนกลับแล้ว", "Undone"));
      else toast.undo(`${ch.label}: ${body.mode ? t(`โหมด${SYNC_MODE_LABEL[body.mode]}`, `Mode: ${SYNC_MODE_LABEL_EN[body.mode]}`) : body.share_mode ? t(`ไซซ์ที่ใช้ยอดร่วม = ${SHARE_MODE_LABEL[body.share_mode]}`, `Shared-stock sizes = ${SHARE_MODE_LABEL_EN[body.share_mode]}`) : t(`เผื่อ ${body.buffer_qty} ชิ้น`, `Buffer ${body.buffer_qty} pcs`)}`,
        () => patch(ch, body.mode ? { mode: j.previous.mode } : body.share_mode ? { share_mode: j.previous.share_mode } : { buffer_qty: j.previous.buffer_qty }, true));
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); }
  };

  const rows: Row[] = useMemo(() => (lines ?? [])
    .filter((l) => filter === "all" || (filter === "change" ? l.status === "up" || l.status === "down" : l.status.startsWith("skip")))
    .map((l) => ({
      ...l, status_label: t(PLAN_STATUS_LABEL[l.status], PLAN_STATUS_LABEL_EN[l.status]),
      note: [l.floating ? t("ยอดลอย", "Fixed display qty") : "", l.shared > 1 ? t(`แชร์ยอด ${l.shared} รหัส`, `Shared by ${l.shared} codes`) : "", l.send === 0 && (l.shop_now ?? 0) > 0 ? t("จะขึ้นหมด", "Will show sold out") : ""].filter(Boolean).join(" · "),
    })), [lines, filter, t]);
  const cur = channels?.find((c) => c.id === sel) ?? null;
  // ส่งทดสอบ 1 รหัส (ร้านจริง) — เฉพาะร้านโหมดส่งจริง + ปลดล็อกแล้ว · ต้องยืนยันก่อนทุกครั้ง
  const canPush = can("products.platforms.publish") && !!cur?.live_allowed && cur?.mode === "live";
  const canAccounts = can("products.platforms.manage_accounts");
  const brands = [...new Map((channels ?? []).map((c) => [c.brand_id, c.brand_name ?? t("แบรนด์", "Brand")])).entries()];
  /** ตั้งโปรแกรมซิงก์ภายนอก / ยืนยันว่าปิดแล้ว (ย้อนได้) */
  const setExt = async (brandId: string, ext: { tool?: ExternalTool; off?: boolean }, undo = false) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/sync", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: brandId, external: ext }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("บันทึกไม่สำเร็จ", "Save failed"));
      const prev = j.previous as { tool: ExternalTool; off: boolean } | null;
      if (undo) toast.success(t("ย้อนกลับแล้ว", "Undone"));
      else toast.undo(t("บันทึกโปรแกรมซิงก์ของแบรนด์แล้ว", "Brand sync program saved"), () => setExt(brandId, prev ? { tool: prev.tool, off: prev.off } : { tool: "zort", off: false }, true));
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    finally { setBusy(false); setOffAsk(null); }
  };
  const testPush = async (l: Row) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel_id: cur!.id, code: l.code }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || t("ส่งไม่สำเร็จ", "Send failed"));
      if (j.failed?.length) toast.error(t(`ส่งไม่สำเร็จ: ${j.failed[0].error}`, `Send failed: ${j.failed[0].error}`)); else toast.success(t(`ส่ง ${l.code} = ${l.send} ขึ้น ${cur!.label} แล้ว`, `Sent ${l.code} = ${l.send} to ${cur!.label}`));
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งไม่สำเร็จ", "Send failed")); }
    finally { setBusy(false); setTestLine(null); }
  };
  const rowActions: RowAction<Row>[] = canPush ? [{ id: "push1", label: t("ส่งทดสอบรหัสนี้ขึ้นร้าน", "Test-send this code to the shop"), onClick: (r) => setTestLine(r), show: (r) => r.send != null && (r.status === "up" || r.status === "down") }] : [];

  const cols: ColumnDef<Row>[] = [
    { id: "code", accessorKey: "code", header: t("รหัสบนร้าน", "Shop code"), size: 170, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { id: "sku_code", accessorKey: "sku_code", header: t("SKU ในระบบ", "System SKU"), size: 140, cell: ({ row }) => <span className="font-mono text-xs text-slate-600">{row.original.sku_code ?? "—"}</span> },
    { id: "erp", accessorKey: "erp", header: t("ในระบบ", "In system"), size: 70, cell: ({ row }) => row.original.erp == null ? <span className="text-slate-300">–</span> : n0(row.original.erp) },
    { id: "pending", accessorKey: "pending", header: t("รอส่ง", "To ship"), size: 60, cell: ({ row }) => row.original.pending ? n0(row.original.pending) : "" },
    { id: "buffer", accessorKey: "buffer", header: t("เผื่อ", "Buffer"), size: 55 },
    { id: "send", accessorKey: "send", header: t("จะส่ง", "Will send"), size: 70, cell: ({ row }) => row.original.send == null ? <span className="text-slate-300">–</span> : <b className="tabular-nums">{n0(row.original.send)}</b> },
    { id: "shop_now", accessorKey: "shop_now", header: t("ร้านตอนนี้", "Shop now"), size: 80, cell: ({ row }) => row.original.shop_now == null ? "?" : n0(row.original.shop_now) },
    { id: "status_label", accessorKey: "status_label", header: t("ผล", "Result"), size: 170, cell: ({ row }) => <span className={`rounded px-1.5 py-px text-[11px] ${STATUS_CLS[row.original.status]}`}>{row.original.status_label}</span> },
    { id: "note", accessorKey: "note", header: t("หมายเหตุ", "Note"), size: 160, cell: ({ row }) => <span className="text-[11px] text-amber-700">{row.original.note}</span> },
  ];

  return (
    <div className="space-y-3">
      <Link href="/admin/stock-migration" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 hover:bg-emerald-100">
        <Icon value="i:scissors" /> {t("ย้ายระบบทีละขั้น + ปุ่มตัดริบบิ้น อยู่ที่ ตั้งค่า › ย้ายระบบสต๊อก", "Step-by-step migration and the go-live ribbon are in Settings › Stock migration")} <span className="ml-auto">→</span>
      </Link>
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <Icon value="i:alert-triangle" className="mr-1" />
        {t("ตอนนี้โปรแกรมเดิมยังเป็นคนส่งยอดขึ้นร้าน → หน้านี้", "The old system still sends stock to the shops → this page is")} <b>{t("ดูตัวอย่างอย่างเดียว", "preview only")}</b> {t("ไม่ส่งอะไรขึ้นร้าน · โหมด \"ส่งจริง\" ล็อกรายแบรนด์ จนกว่าจะปิดซิงก์ในโปรแกรมเดิม", "and sends nothing · \"Live\" mode is locked per brand until sync is turned off in the old system")}{masterLive ? "" : t(" และคุณสั่งเปิดสวิตช์ใหญ่", " and you turn on the master switch")}
        <div className="mt-1 text-[11px] text-amber-800">{t("โหมดของแต่ละร้าน:", "Shop modes:")} <b>{t("ปิด", "Off")}</b> = {t("ไม่คิด ไม่ส่ง", "no calculation, nothing sent")} · <b>{t("ดูตัวอย่าง", "Preview")}</b> = {t("คิดให้ดูว่าถ้าส่งตอนนี้ร้านจะเปลี่ยนเป็นเท่าไร แต่ไม่ส่ง", "shows what the shop would change to if sent now, but sends nothing")} · <b>{t("ส่งจริง", "Live")}</b> = {t("ส่งยอดขึ้นร้านอัตโนมัติ", "sends stock to the shop automatically")}</div>
        <div className="mt-1.5 flex flex-col gap-1">
          {brands.map(([bid, name]) => {
            const e = external[bid]; const still = externalStillSyncing(external, bid);
            return (
              <div key={bid} className="flex flex-wrap items-center gap-2">
                <b>{name}</b>
                <span className={`rounded px-1.5 py-px ${still ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>{t(externalLabel(external, bid), externalLabelEn(external, bid))}</span>
                {canAccounts && (
                  <>
                    <select value={e?.tool ?? ""} disabled={busy} onChange={(ev) => ev.target.value && void setExt(bid, { tool: ev.target.value as ExternalTool })}
                      className="h-6 rounded border border-amber-200 bg-white px-1 text-[11px]" aria-label={t(`โปรแกรมซิงก์ของ ${name}`, `Sync program for ${name}`)}>
                      {!e && <option value="">{t("— เลือกโปรแกรม —", "— Pick a program —")}</option>}
                      {EXTERNAL_TOOLS.map((tl) => <option key={tl} value={tl}>{t(EXTERNAL_TOOL_LABEL[tl], toolLabelEn(tl))}</option>)}
                    </select>
                    {e && e.tool !== "none" && (still
                      ? <button type="button" disabled={busy} onClick={() => setOffAsk({ brand_id: bid, name, tool: e.tool, off: true })} className="rounded border border-amber-300 bg-white px-2 py-px text-[11px] hover:bg-amber-100">{t(`ยืนยันว่าปิดซิงก์ใน ${EXTERNAL_TOOL_LABEL[e.tool]} แล้ว`, `Confirm sync is off in ${toolLabelEn(e.tool)}`)}</button>
                      : <button type="button" disabled={busy} onClick={() => setOffAsk({ brand_id: bid, name, tool: e.tool, off: false })} className="rounded border border-slate-300 bg-white px-2 py-px text-[11px] hover:bg-slate-50">{t(`${EXTERNAL_TOOL_LABEL[e.tool]} กลับมาซิงก์อีก`, `${toolLabelEn(e.tool)} is syncing again`)}</button>)}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <ConfirmDialog open={!!offAsk} onClose={() => setOffAsk(null)} loading={busy} variant={offAsk?.off ? "danger" : "default"}
        title={offAsk?.off ? t(`ปิดซิงก์สต็อกใน ${EXTERNAL_TOOL_LABEL[offAsk.tool]} แล้วจริงไหม?`, `Is stock sync really off in ${toolLabelEn(offAsk.tool)}?`) : t("บันทึกว่ากลับมาใช้โปรแกรมเดิมซิงก์", "Record that the old program syncs again")}
        message={offAsk?.off ? t(`${offAsk.name}: ยืนยันว่าปิดการซิงก์สต็อกใน ${EXTERNAL_TOOL_LABEL[offAsk.tool]} ทุกร้านแล้ว — ถ้ายังไม่ปิด แล้วเปิดส่งจริงที่นี่ สองระบบจะส่งยอดทับกันไปมา · ยืนยันแล้วยังต้องตั้งร้านเป็น "ส่งจริง" เองอีกขั้น · ย้อนได้`, `${offAsk.name}: confirm stock sync is off in ${toolLabelEn(offAsk.tool)} for every shop — if it isn't and you turn on Live here, the two systems will overwrite each other · after confirming you still need to set each shop to "Live" · can be undone`) : t(`${offAsk?.name ?? ""}: ร้านที่ตั้ง "ส่งจริง" ของแบรนด์นี้จะหยุดส่งทันที (ล็อกกลับ)`, `${offAsk?.name ?? ""}: shops of this brand set to "Live" stop sending right away (locked again)`)}
        requireTyped={offAsk?.off ? t("ปิดแล้ว", "OFF") : undefined}
        confirmText={offAsk?.off ? t("ยืนยัน", "Confirm") : t("บันทึก", "Save")} onConfirm={() => { if (offAsk) void setExt(offAsk.brand_id, { off: offAsk.off }); }} />
      {erpCounted === 0 && channels && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          {t("คลังออนไลน์ในระบบ (WH-ONLINE) ยังไม่มียอด → ทุกรหัสจะขึ้น \"ไม่ส่ง: ยังไม่มียอดในระบบ\" · ขั้นแรก:", "The online warehouse (WH-ONLINE) has no stock yet → every code will show \"Not sent: no stock in system\" · First:")} <Link href="/inventory/count" className="underline">{t("เปิดรอบนับคลังออนไลน์", "start an online warehouse count")}</Link> {t("แล้วสแกนนับ · และ", "and scan-count · then")} <button type="button" onClick={onGoMatch} className="underline">{t("จับคู่รหัสร้าน", "match shop codes")}</button> {t("ให้ครบ", "fully")}
        </div>
      )}
      <LedgerCard />
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error} <button type="button" onClick={() => void load(true)} className="ml-2 underline">{t("ลองใหม่", "Retry")}</button></div>}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(channels ?? []).map((c) => {
          const on = c.id === sel;
          const s = c.summary;
          return (
            <div key={c.id} role="button" tabIndex={0} onClick={() => { setSel(c.id); setLines(null); }} onKeyDown={(e) => { if (e.key === "Enter") { setSel(c.id); setLines(null); } }}
              className={`cursor-pointer rounded-xl border p-3 text-sm ${on ? "border-blue-400 bg-blue-50/60" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
              <div className="flex items-center justify-between gap-2"><span className="font-medium text-slate-800">{STOCK_SHOP_LABEL[c.shop]}</span><span className="truncate text-xs text-slate-500">{c.brand_name ?? ""}</span></div>
              <div className="mt-2 flex gap-1" onClick={(e) => e.stopPropagation()}>
                {SYNC_MODES.map((m) => {
                  const locked = m === "live" && !c.live_allowed;
                  return (
                    <button key={m} type="button" disabled={!canEdit || busy || (locked && c.mode !== "live")} title={locked ? t(`ล็อกไว้: ${externalLabel(external, c.brand_id)}${masterLive ? "" : " · สวิตช์ใหญ่ยังปิด"}`, `Locked: ${externalLabelEn(external, c.brand_id)}${masterLive ? "" : " · master switch is off"}`) : t(SYNC_MODE_HINT[m], SYNC_MODE_HINT_EN[m])}
                      onClick={() => c.mode !== m && void patch(c, { mode: m })}
                      className={`rounded-md border px-2 py-0.5 text-xs ${c.mode === m ? (m === "live" ? "border-rose-400 bg-rose-50 text-rose-700" : "border-blue-400 bg-blue-100 text-blue-800") : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"} disabled:opacity-50`}>
                      {locked && <Icon value="i:lock" className="mr-0.5" />}{t(SYNC_MODE_LABEL[m], SYNC_MODE_LABEL_EN[m])}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500" onClick={(e) => e.stopPropagation()}>
                {t("เผื่อ", "Buffer")}
                <input type="number" min={0} defaultValue={c.buffer_qty} disabled={!canEdit || busy} key={`${c.id}-${c.buffer_qty}`}
                  onBlur={(e) => { const v = Math.floor(Number(e.target.value)); if (Number.isFinite(v) && v >= 0 && v !== c.buffer_qty) void patch(c, { buffer_qty: v }); }}
                  className="h-7 w-14 rounded border border-slate-200 px-1.5 text-right tabular-nums" aria-label={t(`เผื่อยอด ${c.label}`, `Buffer qty ${c.label}`)} />
                {t("ชิ้น/รหัส", "pcs/code")}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500" onClick={(e) => e.stopPropagation()} title={t("หลายรหัสบนร้าน (เช่น ไซซ์ S/M/L) ชี้ SKU เดียวในระบบ", "Several shop codes (e.g. sizes S/M/L) point to one system SKU")}>
                {t("ไซซ์ใช้ยอดร่วม", "Shared-stock sizes")}
                <select value={c.share_mode ?? "split"} disabled={!canEdit || busy} onChange={(e) => void patch(c, { share_mode: e.target.value as ShareMode })}
                  className="h-7 rounded border border-slate-200 bg-white px-1 text-xs" aria-label={t(`ไซซ์ใช้ยอดร่วม ${c.label}`, `Shared-stock sizes ${c.label}`)}>
                  {SHARE_MODES.map((m) => <option key={m} value={m}>{t(SHARE_MODE_LABEL[m], SHARE_MODE_LABEL_EN[m])}</option>)}
                </select>
              </div>
              {(() => {
                const tool = external[c.brand_id]?.tool;
                const toolLabel = tool && tool !== "none" ? EXTERNAL_TOOL_LABEL[tool] : "โปรแกรมเดิม";
                const toolLabelForEn = tool && tool !== "none" ? EXTERNAL_TOOL_LABEL[tool] : "the old system";
                const ck = migrationChecklist(c.summary, tool && tool !== "none" ? compare[tool]?.pct_same ?? null : 100, !externalStillSyncing(external, c.brand_id), toolLabel);
                return (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-white/70 px-2 py-1.5 text-[11px]" title={t("พร้อมย้าย = ครบทุกข้อ · ส่งจริงยังต้องผ่านล็อกเดิม (สวิตช์ใหญ่ + ยืนยันปิดโปรแกรมเดิม + โหมดส่งจริง)", "Ready = every item passes · Live still needs the existing locks (master switch + old system confirmed off + Live mode)")}>
                    <div className={`mb-0.5 font-medium ${ck.ready ? "text-emerald-700" : "text-slate-600"}`}>{ck.ready ? t("พร้อมย้ายระบบ", "Ready to migrate") : t("ก่อนย้ายระบบ", "Before migrating")}</div>
                    {ck.items.map((i) => <div key={i.key} className="flex items-center gap-1"><span className={i.ok ? "text-emerald-600" : "text-rose-500"}>{i.ok ? "✓" : "✗"}</span><span className="flex-1 text-slate-600">{t(i.label, CHECKLIST_LABEL_EN(i.key, toolLabelForEn))}</span><span className="tabular-nums text-slate-400">{t(i.detail, CHECKLIST_DETAIL_EN[i.detail] ?? i.detail)}</span></div>)}
                  </div>
                );
              })()}
              <div className="mt-2 text-[11px] text-slate-500">
                <b className="font-medium text-slate-600">{t("ถ้าส่งตอนนี้:", "If sent now:")}</b> {t(`ยอดเปลี่ยน ${n0(s.up + s.down)} รหัส · กลายเป็นหมด ${n0(s.to_zero)} · ข้าม ${n0(s.skip_no_erp + s.skip_unmatched + s.skip_ignored)}`, `${n0(s.up + s.down)} codes change · ${n0(s.to_zero)} go to zero · ${n0(s.skip_no_erp + s.skip_unmatched + s.skip_ignored)} skipped`)}
                {(s.skip_no_erp + s.skip_unmatched + s.skip_ignored) > 0 && <span className="text-slate-400"> ({t(`ยังไม่นับ ${n0(s.skip_no_erp)} · ยังไม่จับคู่ ${n0(s.skip_unmatched)}`, `not counted ${n0(s.skip_no_erp)} · not matched ${n0(s.skip_unmatched)}`)}{s.skip_ignored ? t(` · ไม่ต้องจับคู่ ${n0(s.skip_ignored)}`, ` · no matching needed ${n0(s.skip_ignored)}`) : ""})</span>}
                {s.shared ? <span> · {t("ไซซ์ใช้ยอดร่วม", "Shared-stock sizes")} {n0(s.shared)}</span> : null}
              </div>
            </div>
          );
        })}
        {channels && !channels.length && <p className="text-sm text-slate-500">{t("ยังไม่มีร้านที่มีรายการสินค้า", "No shops with listings yet")}</p>}
      </div>

      {cur && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <b className="text-slate-800">{t(`ดูตัวอย่าง: ถ้าส่งตอนนี้ ${cur.label} จะเปลี่ยนเป็น`, `Preview: if sent now, ${cur.label} would change to`)}</b>
            {(["change", "all", "skip"] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600"}`}>
                {f === "change" ? t(`ยอดเปลี่ยน ${n0(cur.summary.up + cur.summary.down)}`, `Changes ${n0(cur.summary.up + cur.summary.down)}`) : f === "all" ? t(`ทั้งหมด ${n0(cur.summary.total)}`, `All ${n0(cur.summary.total)}`) : t(`ข้าม ${n0(cur.summary.skip_no_erp + cur.summary.skip_unmatched + cur.summary.skip_ignored)}`, `Skipped ${n0(cur.summary.skip_no_erp + cur.summary.skip_unmatched + cur.summary.skip_ignored)}`)}
              </button>
            ))}
            <button type="button" onClick={() => void load(true)} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs hover:bg-slate-50"><Icon value="i:refresh" />{t("คิดใหม่", "Recalculate")}</button>
          </div>
          <DataTable<Row> data={rows} columns={cols} loading={lines == null} emptyMessage={filter === "change" ? t("ไม่มีรหัสที่ยอดจะเปลี่ยน", "No codes will change") : t("ไม่มีรายการ", "No items")}
            searchPlaceholder={t("ค้นรหัสบนร้าน / SKU", "Search shop code / SKU")} searchableKeys={["code", "sku_code"]} tableId="online-stock-sync" pageSize={50} rowActions={rowActions}
            exportFilename={`stock-sync-plan-${cur.shop}`} exportEntityType="online_stock_sync_plan" canCheck={(p) => can(p as Parameters<typeof can>[0])}
            enableCards cardConfig={{ primary: "code", subtitle: "status_label", metrics: ["erp", "send", "shop_now"], lines: ["sku_code", "note"] }} />
          <ConfirmDialog open={!!testLine} onClose={() => setTestLine(null)} loading={busy} variant="danger" title={t("ส่งยอดขึ้นร้านจริง 1 รหัส?", "Send stock for 1 code to the live shop?")}
            message={t(`${cur.label}: ${testLine?.code ?? ""} จาก ${testLine?.shop_now ?? "?"} → ${testLine?.send ?? "?"} ชิ้น · แก้บนร้านจริงทันที (ย้อนได้ด้วยการส่งยอดเดิมกลับหรือแก้ในร้าน) · ตรวจให้แน่ใจว่าปิดซิงก์ในโปรแกรมเดิม (Zort / BigSeller) แล้ว`, `${cur.label}: ${testLine?.code ?? ""} from ${testLine?.shop_now ?? "?"} → ${testLine?.send ?? "?"} pcs · changes the live shop right away (undo by sending the old qty back or editing in the shop) · make sure sync is off in the old system (Zort / BigSeller)`)}
            confirmText={t("ส่งขึ้นร้าน", "Send to shop")} onConfirm={() => { if (testLine) void testPush(testLine); }} />
          <p className="text-[11px] text-slate-400">{t("จะส่ง = ในระบบ − รอส่ง − เผื่อ · ยอดลอย (สินค้าสั่งผลิต) ตั้งในลิ้นชัก SKU แท็บสต็อก · \"แชร์ยอด\" = หลายรหัสบนร้าน (เช่นไซซ์) ใช้ SKU เดียว · ค่าเริ่ม \"แบ่งเท่ากัน\" (กันขายเกิน) เปลี่ยนเป็น \"ส่งเต็มทุกรหัส\" ได้ที่การ์ดร้าน", "Will send = in system − to ship − buffer · fixed display qty (made to order) is set in the SKU drawer, Stock tab · \"Shared\" = several shop codes (e.g. sizes) use one SKU · default \"Split evenly\" (prevents overselling), can switch to \"Full qty to every code\" on the shop card")}</p>
        </>
      )}
    </div>
  );
}

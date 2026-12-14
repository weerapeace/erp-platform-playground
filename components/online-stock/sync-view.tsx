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
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      const chs = j.channels as Channel[];
      setChannels(chs); setErpCounted(Number(j.erp_counted) || 0); setMasterLive(!!j.master_live); setExternal((j.external ?? {}) as Record<string, ExternalSync>);
      if (!sel && chs.length) setSel(chs[0].id);
      setLines((j.lines as PlanLine[] | undefined) ?? null);
    } catch (e) { setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่"); }
  }, [sel]);
  useEffect(() => { void load(); }, [load]);

  const patch = async (ch: Channel, body: { mode?: SyncMode; buffer_qty?: number; share_mode?: ShareMode }, undo = false) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/sync", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel_id: ch.id, ...body }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      if (undo) toast.success("ย้อนกลับแล้ว");
      else toast.undo(`${ch.label}: ${body.mode ? `โหมด${SYNC_MODE_LABEL[body.mode]}` : body.share_mode ? `ไซซ์ที่ใช้ยอดร่วม = ${SHARE_MODE_LABEL[body.share_mode]}` : `เผื่อ ${body.buffer_qty} ชิ้น`}`,
        () => patch(ch, body.mode ? { mode: j.previous.mode } : body.share_mode ? { share_mode: j.previous.share_mode } : { buffer_qty: j.previous.buffer_qty }, true));
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const rows: Row[] = useMemo(() => (lines ?? [])
    .filter((l) => filter === "all" || (filter === "change" ? l.status === "up" || l.status === "down" : l.status.startsWith("skip")))
    .map((l) => ({
      ...l, status_label: PLAN_STATUS_LABEL[l.status],
      note: [l.floating ? "ยอดลอย" : "", l.shared > 1 ? `แชร์ยอด ${l.shared} รหัส` : "", l.send === 0 && (l.shop_now ?? 0) > 0 ? "จะขึ้นหมด" : ""].filter(Boolean).join(" · "),
    })), [lines, filter]);
  const cur = channels?.find((c) => c.id === sel) ?? null;
  // ส่งทดสอบ 1 รหัส (ร้านจริง) — เฉพาะร้านโหมดส่งจริง + ปลดล็อกแล้ว · ต้องยืนยันก่อนทุกครั้ง
  const canPush = can("products.platforms.publish") && !!cur?.live_allowed && cur?.mode === "live";
  const canAccounts = can("products.platforms.manage_accounts");
  const brands = [...new Map((channels ?? []).map((c) => [c.brand_id, c.brand_name ?? "แบรนด์"])).entries()];
  /** ตั้งโปรแกรมซิงก์ภายนอก / ยืนยันว่าปิดแล้ว (ย้อนได้) */
  const setExt = async (brandId: string, ext: { tool?: ExternalTool; off?: boolean }, undo = false) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/sync", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brand_id: brandId, external: ext }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const prev = j.previous as { tool: ExternalTool; off: boolean } | null;
      if (undo) toast.success("ย้อนกลับแล้ว");
      else toast.undo("บันทึกโปรแกรมซิงก์ของแบรนด์แล้ว", () => setExt(brandId, prev ? { tool: prev.tool, off: prev.off } : { tool: "zort", off: false }, true));
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(false); setOffAsk(null); }
  };
  const testPush = async (l: Row) => {
    setBusy(true);
    try {
      const r = await apiFetch("/api/online-stock/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ channel_id: cur!.id, code: l.code }) });
      const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "ส่งไม่สำเร็จ");
      if (j.failed?.length) toast.error(`ส่งไม่สำเร็จ: ${j.failed[0].error}`); else toast.success(`ส่ง ${l.code} = ${l.send} ขึ้น ${cur!.label} แล้ว`);
      await load(true);
    } catch (e) { toast.error(e instanceof Error ? e.message : "ส่งไม่สำเร็จ"); }
    finally { setBusy(false); setTestLine(null); }
  };
  const rowActions: RowAction<Row>[] = canPush ? [{ id: "push1", label: "ส่งทดสอบรหัสนี้ขึ้นร้าน", onClick: (r) => setTestLine(r), show: (r) => r.send != null && (r.status === "up" || r.status === "down") }] : [];

  const cols: ColumnDef<Row>[] = [
    { id: "code", accessorKey: "code", header: "รหัสบนร้าน", size: 170, cell: ({ row }) => <span className="font-mono text-xs">{row.original.code}</span> },
    { id: "sku_code", accessorKey: "sku_code", header: "SKU ในระบบ", size: 140, cell: ({ row }) => <span className="font-mono text-xs text-slate-600">{row.original.sku_code ?? "—"}</span> },
    { id: "erp", accessorKey: "erp", header: "ในระบบ", size: 70, cell: ({ row }) => row.original.erp == null ? <span className="text-slate-300">–</span> : n0(row.original.erp) },
    { id: "pending", accessorKey: "pending", header: "รอส่ง", size: 60, cell: ({ row }) => row.original.pending ? n0(row.original.pending) : "" },
    { id: "buffer", accessorKey: "buffer", header: "เผื่อ", size: 55 },
    { id: "send", accessorKey: "send", header: "จะส่ง", size: 70, cell: ({ row }) => row.original.send == null ? <span className="text-slate-300">–</span> : <b className="tabular-nums">{n0(row.original.send)}</b> },
    { id: "shop_now", accessorKey: "shop_now", header: "ร้านตอนนี้", size: 80, cell: ({ row }) => row.original.shop_now == null ? "?" : n0(row.original.shop_now) },
    { id: "status_label", accessorKey: "status_label", header: "ผล", size: 170, cell: ({ row }) => <span className={`rounded px-1.5 py-px text-[11px] ${STATUS_CLS[row.original.status]}`}>{row.original.status_label}</span> },
    { id: "note", accessorKey: "note", header: "หมายเหตุ", size: 160, cell: ({ row }) => <span className="text-[11px] text-amber-700">{row.original.note}</span> },
  ];

  return (
    <div className="space-y-3">
      <Link href="/admin/stock-migration" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 hover:bg-emerald-100">
        <Icon value="i:scissors" /> {t("ย้ายระบบทีละขั้น + ปุ่มตัดริบบิ้น อยู่ที่ ตั้งค่า › ย้ายระบบสต๊อก", "Step-by-step migration and the go-live ribbon are in Settings › Stock migration")} <span className="ml-auto">→</span>
      </Link>
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
        <Icon value="i:alert-triangle" className="mr-1" />
        ตอนนี้โปรแกรมเดิมยังเป็นคนส่งยอดขึ้นร้าน → หน้านี้ <b>ดูตัวอย่างอย่างเดียว</b> ไม่ส่งอะไรขึ้นร้าน · โหมด &quot;ส่งจริง&quot; ล็อกรายแบรนด์ จนกว่าจะปิดซิงก์ในโปรแกรมเดิม{masterLive ? "" : " และคุณสั่งเปิดสวิตช์ใหญ่"}
        <div className="mt-1 text-[11px] text-amber-800">โหมดของแต่ละร้าน: <b>ปิด</b> = ไม่คิด ไม่ส่ง · <b>ดูตัวอย่าง</b> = คิดให้ดูว่าถ้าส่งตอนนี้ร้านจะเปลี่ยนเป็นเท่าไร แต่ไม่ส่ง · <b>ส่งจริง</b> = ส่งยอดขึ้นร้านอัตโนมัติ</div>
        <div className="mt-1.5 flex flex-col gap-1">
          {brands.map(([bid, name]) => {
            const e = external[bid]; const still = externalStillSyncing(external, bid);
            return (
              <div key={bid} className="flex flex-wrap items-center gap-2">
                <b>{name}</b>
                <span className={`rounded px-1.5 py-px ${still ? "bg-amber-100 text-amber-900" : "bg-emerald-100 text-emerald-800"}`}>{externalLabel(external, bid)}</span>
                {canAccounts && (
                  <>
                    <select value={e?.tool ?? ""} disabled={busy} onChange={(ev) => ev.target.value && void setExt(bid, { tool: ev.target.value as ExternalTool })}
                      className="h-6 rounded border border-amber-200 bg-white px-1 text-[11px]" aria-label={`โปรแกรมซิงก์ของ ${name}`}>
                      {!e && <option value="">— เลือกโปรแกรม —</option>}
                      {EXTERNAL_TOOLS.map((t) => <option key={t} value={t}>{EXTERNAL_TOOL_LABEL[t]}</option>)}
                    </select>
                    {e && e.tool !== "none" && (still
                      ? <button type="button" disabled={busy} onClick={() => setOffAsk({ brand_id: bid, name, tool: e.tool, off: true })} className="rounded border border-amber-300 bg-white px-2 py-px text-[11px] hover:bg-amber-100">ยืนยันว่าปิดซิงก์ใน {EXTERNAL_TOOL_LABEL[e.tool]} แล้ว</button>
                      : <button type="button" disabled={busy} onClick={() => setOffAsk({ brand_id: bid, name, tool: e.tool, off: false })} className="rounded border border-slate-300 bg-white px-2 py-px text-[11px] hover:bg-slate-50">{EXTERNAL_TOOL_LABEL[e.tool]} กลับมาซิงก์อีก</button>)}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <ConfirmDialog open={!!offAsk} onClose={() => setOffAsk(null)} loading={busy} variant={offAsk?.off ? "danger" : "default"}
        title={offAsk?.off ? `ปิดซิงก์สต็อกใน ${EXTERNAL_TOOL_LABEL[offAsk.tool]} แล้วจริงไหม?` : "บันทึกว่ากลับมาใช้โปรแกรมเดิมซิงก์"}
        message={offAsk?.off ? `${offAsk.name}: ยืนยันว่าปิดการซิงก์สต็อกใน ${EXTERNAL_TOOL_LABEL[offAsk.tool]} ทุกร้านแล้ว — ถ้ายังไม่ปิด แล้วเปิดส่งจริงที่นี่ สองระบบจะส่งยอดทับกันไปมา · ยืนยันแล้วยังต้องตั้งร้านเป็น "ส่งจริง" เองอีกขั้น · ย้อนได้` : `${offAsk?.name ?? ""}: ร้านที่ตั้ง "ส่งจริง" ของแบรนด์นี้จะหยุดส่งทันที (ล็อกกลับ)`}
        requireTyped={offAsk?.off ? "ปิดแล้ว" : undefined}
        confirmText={offAsk?.off ? "ยืนยัน" : "บันทึก"} onConfirm={() => { if (offAsk) void setExt(offAsk.brand_id, { off: offAsk.off }); }} />
      {erpCounted === 0 && channels && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
          คลังออนไลน์ในระบบ (WH-ONLINE) ยังไม่มียอด → ทุกรหัสจะขึ้น &quot;ไม่ส่ง: ยังไม่มียอดในระบบ&quot; · ขั้นแรก: <Link href="/inventory/count" className="underline">เปิดรอบนับคลังออนไลน์</Link> แล้วสแกนนับ · และ <button type="button" onClick={onGoMatch} className="underline">จับคู่รหัสร้าน</button> ให้ครบ
        </div>
      )}
      <LedgerCard />
      {error && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error} <button type="button" onClick={() => void load(true)} className="ml-2 underline">ลองใหม่</button></div>}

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
                    <button key={m} type="button" disabled={!canEdit || busy || (locked && c.mode !== "live")} title={locked ? `ล็อกไว้: ${externalLabel(external, c.brand_id)}${masterLive ? "" : " · สวิตช์ใหญ่ยังปิด"}` : SYNC_MODE_HINT[m]}
                      onClick={() => c.mode !== m && void patch(c, { mode: m })}
                      className={`rounded-md border px-2 py-0.5 text-xs ${c.mode === m ? (m === "live" ? "border-rose-400 bg-rose-50 text-rose-700" : "border-blue-400 bg-blue-100 text-blue-800") : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"} disabled:opacity-50`}>
                      {locked && <Icon value="i:lock" className="mr-0.5" />}{SYNC_MODE_LABEL[m]}
                    </button>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-500" onClick={(e) => e.stopPropagation()}>
                เผื่อ
                <input type="number" min={0} defaultValue={c.buffer_qty} disabled={!canEdit || busy} key={`${c.id}-${c.buffer_qty}`}
                  onBlur={(e) => { const v = Math.floor(Number(e.target.value)); if (Number.isFinite(v) && v >= 0 && v !== c.buffer_qty) void patch(c, { buffer_qty: v }); }}
                  className="h-7 w-14 rounded border border-slate-200 px-1.5 text-right tabular-nums" aria-label={`เผื่อยอด ${c.label}`} />
                ชิ้น/รหัส
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500" onClick={(e) => e.stopPropagation()} title="หลายรหัสบนร้าน (เช่น ไซซ์ S/M/L) ชี้ SKU เดียวในระบบ">
                ไซซ์ใช้ยอดร่วม
                <select value={c.share_mode ?? "split"} disabled={!canEdit || busy} onChange={(e) => void patch(c, { share_mode: e.target.value as ShareMode })}
                  className="h-7 rounded border border-slate-200 bg-white px-1 text-xs" aria-label={`ไซซ์ใช้ยอดร่วม ${c.label}`}>
                  {SHARE_MODES.map((m) => <option key={m} value={m}>{SHARE_MODE_LABEL[m]}</option>)}
                </select>
              </div>
              {(() => {
                const tool = external[c.brand_id]?.tool;
                const toolLabel = tool && tool !== "none" ? EXTERNAL_TOOL_LABEL[tool] : "โปรแกรมเดิม";
                const ck = migrationChecklist(c.summary, tool && tool !== "none" ? compare[tool]?.pct_same ?? null : 100, !externalStillSyncing(external, c.brand_id), toolLabel);
                return (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-white/70 px-2 py-1.5 text-[11px]" title="พร้อมย้าย = ครบทุกข้อ · ส่งจริงยังต้องผ่านล็อกเดิม (สวิตช์ใหญ่ + ยืนยันปิดโปรแกรมเดิม + โหมดส่งจริง)">
                    <div className={`mb-0.5 font-medium ${ck.ready ? "text-emerald-700" : "text-slate-600"}`}>{ck.ready ? "พร้อมย้ายระบบ" : "ก่อนย้ายระบบ"}</div>
                    {ck.items.map((i) => <div key={i.key} className="flex items-center gap-1"><span className={i.ok ? "text-emerald-600" : "text-rose-500"}>{i.ok ? "✓" : "✗"}</span><span className="flex-1 text-slate-600">{i.label}</span><span className="tabular-nums text-slate-400">{i.detail}</span></div>)}
                  </div>
                );
              })()}
              <div className="mt-2 text-[11px] text-slate-500">
                <b className="font-medium text-slate-600">ถ้าส่งตอนนี้:</b> ยอดเปลี่ยน {n0(s.up + s.down)} รหัส · กลายเป็นหมด {n0(s.to_zero)} · ข้าม {n0(s.skip_no_erp + s.skip_unmatched + s.skip_ignored)}
                {(s.skip_no_erp + s.skip_unmatched + s.skip_ignored) > 0 && <span className="text-slate-400"> (ยังไม่นับ {n0(s.skip_no_erp)} · ยังไม่จับคู่ {n0(s.skip_unmatched)}{s.skip_ignored ? ` · ไม่ต้องจับคู่ ${n0(s.skip_ignored)}` : ""})</span>}
                {s.shared ? <span> · ไซซ์ใช้ยอดร่วม {n0(s.shared)}</span> : null}
              </div>
            </div>
          );
        })}
        {channels && !channels.length && <p className="text-sm text-slate-500">ยังไม่มีร้านที่มีรายการสินค้า</p>}
      </div>

      {cur && (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <b className="text-slate-800">ดูตัวอย่าง: ถ้าส่งตอนนี้ {cur.label} จะเปลี่ยนเป็น</b>
            {(["change", "all", "skip"] as const).map((f) => (
              <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1 text-xs ${filter === f ? "border-blue-400 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-600"}`}>
                {f === "change" ? `ยอดเปลี่ยน ${n0(cur.summary.up + cur.summary.down)}` : f === "all" ? `ทั้งหมด ${n0(cur.summary.total)}` : `ข้าม ${n0(cur.summary.skip_no_erp + cur.summary.skip_unmatched + cur.summary.skip_ignored)}`}
              </button>
            ))}
            <button type="button" onClick={() => void load(true)} className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs hover:bg-slate-50"><Icon value="i:refresh" />คิดใหม่</button>
          </div>
          <DataTable<Row> data={rows} columns={cols} loading={lines == null} emptyMessage={filter === "change" ? "ไม่มีรหัสที่ยอดจะเปลี่ยน" : "ไม่มีรายการ"}
            searchPlaceholder="ค้นรหัสบนร้าน / SKU" searchableKeys={["code", "sku_code"]} tableId="online-stock-sync" pageSize={50} rowActions={rowActions}
            exportFilename={`stock-sync-plan-${cur.shop}`} exportEntityType="online_stock_sync_plan" canCheck={(p) => can(p as Parameters<typeof can>[0])}
            enableCards cardConfig={{ primary: "code", subtitle: "status_label", metrics: ["erp", "send", "shop_now"], lines: ["sku_code", "note"] }} />
          <ConfirmDialog open={!!testLine} onClose={() => setTestLine(null)} loading={busy} variant="danger" title="ส่งยอดขึ้นร้านจริง 1 รหัส?"
            message={`${cur.label}: ${testLine?.code ?? ""} จาก ${testLine?.shop_now ?? "?"} → ${testLine?.send ?? "?"} ชิ้น · แก้บนร้านจริงทันที (ย้อนได้ด้วยการส่งยอดเดิมกลับหรือแก้ในร้าน) · ตรวจให้แน่ใจว่าปิดซิงก์ในโปรแกรมเดิม (Zort / BigSeller) แล้ว`}
            confirmText="ส่งขึ้นร้าน" onConfirm={() => { if (testLine) void testPush(testLine); }} />
          <p className="text-[11px] text-slate-400">จะส่ง = ในระบบ − รอส่ง − เผื่อ · ยอดลอย (สินค้าสั่งผลิต) ตั้งในลิ้นชัก SKU แท็บสต็อก · &quot;แชร์ยอด&quot; = หลายรหัสบนร้าน (เช่นไซซ์) ใช้ SKU เดียว · ค่าเริ่ม &quot;แบ่งเท่ากัน&quot; (กันขายเกิน) เปลี่ยนเป็น &quot;ส่งเต็มทุกรหัส&quot; ได้ที่การ์ดร้าน</p>
        </>
      )}
    </div>
  );
}

"use client";

/**
 * 🩺 ตรวจสุขภาพ BOM — /master/bom/health (เจ้าของเลือก 2026-12-07 · สเปก BOM Enhancement §8)
 *   ต้องแก้ (แดง): จำนวน 0/ติดลบ · รหัสหาไม่เจอ · วัตถุดิบเลิกใช้   ควรดู (เหลือง): หน่วย/ขนาดไม่ตรง SKU · บรรทัดซ้ำ · สีในรุ่นยังไม่มีสูตร
 *   จัดกลุ่มตามรุ่น · กดการ์ดตัวเลข = กรองชนิดนั้น · ?parent=<id> = เฉพาะรุ่น (ป้ายในลิ้นชักรุ่น) · ?bom=<รหัสสูตร> = เฉพาะสูตร (BomHealthBadge)
 *   ยกเว้นพร้อมเหตุผล (ย้อนกลับได้จากแจ้งผล / แท็บ "ยกเว้นแล้ว") · ส่งออก Excel · ไม่แก้สูตรเอง — ปุ่มพาไปหน้าแก้
 *   API /api/bom/health · กติกา lib/bom-health · คู่มือ docs/bom-health.md
 *   ของกลาง: PlaygroundShell · MiniTable (จัดกลุ่ม/ค้นหา/Excel/การ์ดมือถือ) · askText · useToast.undo · state-views
 */
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { askText } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  KIND_META, KIND_ORDER, filterIssues, fixHref, healthTotals, issueDetail, sortIssues,
  type BomHealthIssue, type BomHealthKind, type BomHealthSeverity,
} from "@/lib/bom-health";

type Data = { issues: BomHealthIssue[]; parents: Record<string, { code: string | null; name: string | null }> };

const sevPill = (s: BomHealthSeverity) => s === "error"
  ? "bg-rose-50 text-rose-700 border-rose-200"
  : "bg-amber-50 text-amber-800 border-amber-200";

function Inner() {
  const sp = useSearchParams();
  const parentParam = sp.get("parent") ?? "";
  const bomParam = sp.get("bom") ?? "";
  const toast = useToast();
  const canView = usePermission("products.view");
  const canEdit = usePermission("products.edit");
  const phone = useMediaQuery("(max-width: 767px)");
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [severity, setSeverity] = useState<BomHealthSeverity | "">("");
  const [kind, setKind] = useState<BomHealthKind | "">("");
  const [showIgnored, setShowIgnored] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const res = await apiFetch(`/api/bom/health${bomParam ? `?bom_code=${encodeURIComponent(bomParam)}` : parentParam ? `?parent_id=${encodeURIComponent(parentParam)}` : ""}`);
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      setData({ issues: j.issues ?? [], parents: j.parents ?? {} });
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setLoading(false); }
  }, [parentParam, bomParam]);
  useEffect(() => { if (canView) void load(); }, [canView, load]);

  const post = async (body: unknown) => {
    const res = await apiFetch("/api/bom/health", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json(); if (!res.ok || j.error) throw new Error(j.error ?? "บันทึกไม่สำเร็จ");
  };
  const setIgnored = (key: string, v: BomHealthIssue["ignored"]) =>
    setData((d) => d && { ...d, issues: d.issues.map((i) => (i.issue_key === key ? { ...i, ignored: v } : i)) });

  const ignore = async (i: BomHealthIssue) => {
    const reason = await askText({ title: "ยกเว้นปัญหานี้", message: `${issueDetail(i)} — ระบบจะไม่นับรายการนี้อีก (เลิกยกเว้นได้ที่แท็บ "ยกเว้นแล้ว")`, placeholder: "เหตุผล เช่น ใช้ผ้า 2 ชั้นจริง ตั้งใจให้ซ้ำ", required: true });
    if (!reason) return;
    setBusy(i.issue_key);
    try {
      await post({ action: "ignore", issue_key: i.issue_key, reason });
      setIgnored(i.issue_key, { reason, by: null, at: new Date().toISOString() });
      toast.undo("ยกเว้นแล้ว", async () => {
        try { await post({ action: "unignore", issue_key: i.issue_key }); setIgnored(i.issue_key, null); }
        catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 8000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(null); }
  };
  const unignore = async (i: BomHealthIssue) => {
    setBusy(i.issue_key);
    const prev = i.ignored ?? null;
    try {
      await post({ action: "unignore", issue_key: i.issue_key });
      setIgnored(i.issue_key, null);
      toast.undo("เลิกยกเว้นแล้ว — กลับไปนับเป็นปัญหา", async () => {
        try { await post({ action: "ignore", issue_key: i.issue_key, reason: prev?.reason || "ยกเว้นเดิม" }); setIgnored(i.issue_key, prev); }
        catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      }, { ms: 8000 });
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setBusy(null); }
  };

  const issues = data?.issues ?? [];
  const totals = useMemo(() => healthTotals(issues), [issues]);
  const rows = useMemo(() => sortIssues(filterIssues(issues, { severity, kind, showIgnored })), [issues, severity, kind, showIgnored]);
  const parentLabel = useCallback((id: string | null) => {
    if (!id) return "ไม่ระบุรุ่น";
    const p = data?.parents[id];
    return p ? [p.code, p.name].filter(Boolean).join(" · ") || "ไม่ระบุรุ่น" : "ไม่ระบุรุ่น";
  }, [data]);

  const actionsFor = (i: BomHealthIssue) => {
    const href = fixHref(i);
    const m = KIND_META[i.kind];
    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
        {href && (
          <a href={href} target="_blank" rel="noreferrer"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 px-2 text-[12px] text-slate-700 hover:bg-slate-50 whitespace-nowrap">
            <Icon value="i:external-link" className="text-[12px]" />{m.fix === "sku_sync" ? "ไปแก้รหัส/ค่า" : m.fix === "copy" ? "เปิดหน้าสูตร" : "เปิดสูตร"}
          </a>
        )}
        {i.bom_code && !phone && (
          <a href={`/master/bom/view?code=${encodeURIComponent(i.bom_code)}`} target="_blank" rel="noreferrer"
            className="inline-flex h-7 items-center rounded-md px-2 text-[12px] text-slate-500 hover:bg-slate-100" title="ดูสูตรแบบช่างตัด / จัดซื้อ">ดู</a>
        )}
        {canEdit && (i.ignored
          ? <button type="button" disabled={busy === i.issue_key} onClick={() => void unignore(i)} className="h-7 rounded-md border border-slate-200 px-2 text-[12px] text-slate-600 hover:bg-slate-50 disabled:opacity-50">เลิกยกเว้น</button>
          : <button type="button" disabled={busy === i.issue_key} onClick={() => void ignore(i)} className="h-7 rounded-md px-2 text-[12px] text-slate-500 hover:bg-slate-100 disabled:opacity-50" title="ไม่นับรายการนี้ (ต้องใส่เหตุผล)">ยกเว้น</button>)}
      </div>
    );
  };

  const columns: MiniColumn<BomHealthIssue>[] = [
    { key: "sev", header: "ระดับ", width: "5.5rem", sortValue: (i) => (i.severity === "error" ? 0 : 1), exportValue: (i) => (i.severity === "error" ? "ต้องแก้" : "ควรดู"),
      cell: (i) => <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] ${sevPill(i.severity)}`}>{i.severity === "error" ? "ต้องแก้" : "ควรดู"}</span> },
    { key: "kind", header: "ปัญหา", width: "9rem", sortValue: (i) => KIND_ORDER.indexOf(i.kind), exportValue: (i) => KIND_META[i.kind].th,
      cell: (i) => <span className="text-[12.5px] text-slate-700" title={KIND_META[i.kind].hintTh}>{KIND_META[i.kind].th}</span> },
    { key: "product", header: "สินค้า (สูตร)", width: "1.4fr", sortValue: (i) => i.product_sku ?? "", exportValue: (i) => `${i.product_sku ?? ""} ${i.product_name ?? ""}`.trim(),
      cell: (i) => (
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-medium text-slate-800">{i.product_sku ?? "—"}</div>
          <div className="truncate text-[11px] text-slate-400">{i.bom_code ?? i.product_name ?? ""}</div>
        </div>) },
    { key: "comp", header: "วัตถุดิบ / รายละเอียด", width: "2fr", sortValue: (i) => i.component_sku ?? "", exportValue: (i) => issueDetail(i),
      cell: (i) => (
        <div className="min-w-0">
          {i.component_sku
            ? <div className="truncate text-[12.5px] text-slate-700"><span className="font-mono">{i.component_sku}</span> {i.component_name ?? ""}</div>
            : <div className="text-[12.5px] text-slate-500">{KIND_META[i.kind].hintTh}</div>}
          {i.component_sku && <div className="truncate text-[11px] text-slate-400">{KIND_META[i.kind].hintTh}{i.uom ? ` · หน่วยในสูตร ${i.uom}` : ""}</div>}
          {i.ignored && <div className="truncate text-[11px] text-slate-500">ยกเว้น: {i.ignored.reason}</div>}
        </div>) },
    { key: "qty", header: "จำนวน", align: "right", width: "5.5rem", sortValue: (i) => i.qty ?? 0, exportValue: (i) => i.qty,
      cell: (i) => <span className="tabular-nums text-[12.5px] text-slate-600">{i.qty == null ? "—" : i.qty.toLocaleString("th-TH", { maximumFractionDigits: 4 })}</span> },
    { key: "act", header: "", align: "right", width: "13rem", noExport: true, cell: actionsFor },
  ];

  const renderCard = (i: BomHealthIssue) => (
    <div className="space-y-1.5 p-2.5">
      <div className="flex items-center gap-2">
        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] ${sevPill(i.severity)}`}>{i.severity === "error" ? "ต้องแก้" : "ควรดู"}</span>
        <span className="text-[13px] font-medium text-slate-800">{KIND_META[i.kind].th}</span>
      </div>
      <div className="text-[13px] text-slate-700 break-words">{i.product_sku}{i.component_sku ? <> · <span className="font-mono">{i.component_sku}</span> {i.component_name}</> : null}</div>
      <div className="text-[12px] text-slate-500">{KIND_META[i.kind].hintTh}{i.qty != null ? ` · จำนวน ${i.qty}` : ""}</div>
      {i.ignored && <div className="text-[12px] text-slate-500">ยกเว้น: {i.ignored.reason}</div>}
      {actionsFor(i)}
    </div>
  );

  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้า (products.view)" /></PlaygroundShell>;

  const segBtn = (on: boolean) => `h-8 rounded-lg border px-3 text-[12.5px] ${on ? "border-blue-500 bg-blue-50 text-blue-700 font-medium" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1200px] space-y-4 p-3 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-slate-800">ตรวจสุขภาพ BOM{bomParam ? ` — สูตร ${bomParam}` : parentParam && data ? ` — ${parentLabel(parentParam)}` : ""}</h1>
            <p className="text-sm text-slate-500">หาจุดผิดในสูตรผลิตที่ใช้งานอยู่ · แดง = ต้องแก้ก่อนเปิดผลิต · เหลือง = ควรดู · หน้านี้ไม่แก้สูตรเอง กดปุ่มเพื่อไปแก้</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(parentParam || bomParam) && <a href="/master/bom/health" className="inline-flex h-8 items-center rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] text-slate-600 hover:bg-slate-50">ดูทุกรุ่น</a>}
            <button type="button" onClick={() => void load()} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] text-slate-600 hover:bg-slate-50"><Icon value="i:refresh" />ตรวจใหม่</button>
          </div>
        </div>

        {loading && !data ? <LoadingState label="กำลังตรวจสูตรทั้งหมด…" />
          : err ? <ErrorState title="ตรวจสูตรไม่สำเร็จ" hint={err} onRetry={() => void load()} />
          : data && (<>
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center rounded-full bg-rose-50 px-3 py-1 text-[12.5px] font-medium text-rose-700">ต้องแก้ {totals.error.toLocaleString()}</span>
              <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-[12.5px] font-medium text-amber-800">ควรดู {totals.warning.toLocaleString()}</span>
              {totals.ignored > 0 && <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-[12.5px] text-slate-600">ยกเว้นแล้ว {totals.ignored.toLocaleString()}</span>}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {KIND_ORDER.filter((k) => k !== "qty_negative" || totals.byKind.qty_negative > 0).map((k) => {
                const m = KIND_META[k]; const on = kind === k;
                return (
                  <button key={k} type="button" onClick={() => { setKind(on ? "" : k); setSeverity(""); setShowIgnored(false); }}
                    className={`rounded-xl border p-2.5 text-left transition-colors ${on ? "border-blue-400 bg-blue-50" : "border-transparent bg-slate-50 hover:bg-slate-100"}`}
                    title={m.hintTh}>
                    <div className={`text-xl font-semibold tabular-nums ${m.severity === "error" ? "text-rose-700" : "text-amber-700"}`}>{totals.byKind[k].toLocaleString()}</div>
                    <div className="text-[11.5px] leading-tight text-slate-500">{m.th}</div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button type="button" className={segBtn(!severity && !showIgnored)} onClick={() => { setSeverity(""); setShowIgnored(false); }}>ทั้งหมด</button>
              <button type="button" className={segBtn(severity === "error" && !showIgnored)} onClick={() => { setSeverity("error"); setShowIgnored(false); setKind(""); }}>ต้องแก้</button>
              <button type="button" className={segBtn(severity === "warning" && !showIgnored)} onClick={() => { setSeverity("warning"); setShowIgnored(false); setKind(""); }}>ควรดู</button>
              <button type="button" className={segBtn(showIgnored)} onClick={() => { setShowIgnored(!showIgnored); setSeverity(""); setKind(""); }}>ยกเว้นแล้ว {totals.ignored ? `(${totals.ignored})` : ""}</button>
              {kind && <button type="button" className="h-8 rounded-lg px-2 text-[12.5px] text-blue-600 hover:underline" onClick={() => setKind("")}>ล้างตัวกรอง: {KIND_META[kind].th} ✕</button>}
            </div>

            <MiniTable
              rows={rows}
              columns={columns}
              rowKey={(i) => i.issue_key}
              searchText={(i) => `${i.product_sku ?? ""} ${i.product_name ?? ""} ${i.bom_code ?? ""} ${i.component_sku ?? ""} ${i.component_name ?? ""} ${parentLabel(i.parent_id)}`}
              searchPlaceholder="ค้นรหัสสูตร / สินค้า / วัตถุดิบ / รุ่น…"
              groupBy={(i) => parentLabel(i.parent_id)}
              groupLabel="รุ่น"
              defaultGrouped
              groupCollapsible
              groupExtra={(rs) => {
                const e = rs.filter((r) => r.severity === "error").length;
                return <span className="text-[11.5px] text-slate-500">{e ? <span className="text-rose-600">ต้องแก้ {e}</span> : null}{e && rs.length - e ? " · " : ""}{rs.length - e ? <span className="text-amber-700">ควรดู {rs.length - e}</span> : null}</span>;
              }}
              countUnit="รายการ"
              layout={phone ? "cards" : "table"}
              renderCard={renderCard}
              dense
              stickyHeader="page"
              emptyText={showIgnored ? "ยังไม่มีรายการที่ยกเว้น" : "ไม่พบปัญหาในสูตร — เยี่ยม!"}
              exportOpts={{ filename: "ตรวจสุขภาพ-BOM", entityType: "bom_health" }}
              footnote="ตรวจจากสูตรที่ใช้งานอยู่ทุกใบ · ใบสั่งผลิตที่เปิดไปแล้วมีสำเนาของตัวเอง แก้สูตรแล้วใบเดิมไม่เปลี่ยน"
            />
          </>)}
      </div>
    </PlaygroundShell>
  );
}

export default function BomHealthPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}

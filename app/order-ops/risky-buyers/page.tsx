"use client";

// ============================================================
// ⚠️ ผู้ซื้อเสี่ยง (แบล็กลิสต์) — /order-ops/risky-buyers (แอปขายออนไลน์ · เจ้าของเลือก 2026-12-03: แบบ A + ข้อเสนอ 1-5)
// แท็บ: รายชื่อ (ค่าเริ่ม) · ระบบเสนอ (?tab=suggest) · ถังขยะ (?tab=trash)
// กติกา lib/risky-buyers · API /api/order-ops/risky-buyers · ชิ้นส่วน components/risky-buyer
// ตัวตน = ช่องทาง + ร้าน + ชื่อบัญชีผู้ซื้อ — Shopee แม่น · Lazada/TikTok ชื่อถูกปิดบัง (ใช้ไม่ได้) · ออเดอร์จากเมลไม่มีชื่อ
// ⚠️ เตือนอย่างเดียว (ศูนย์ออเดอร์ · สถานีแพ็ค · หน้าออเดอร์) — ไม่ยกเลิกออเดอร์บนร้าน
// ============================================================

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState, ErrorState } from "@/components/state-views";
import { ScrollTabs } from "@/components/scroll-tabs";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { ERPModal } from "@/components/modal";
import { ToneChip } from "@/components/tone-chip";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { useMediaQuery } from "@/lib/use-media-query";
import { RISK_LEVELS, SUGGEST_RULES, riskLevelLabel, statsSummary, type RiskLevel } from "@/lib/risky-buyers";
import type { FoundBuyer, RiskyRow, Suggestion } from "@/lib/risky-buyers-server";
import { RISKY_API, RiskyBuyerModal, type RiskyEditValue } from "@/components/risky-buyer";

type Tab = "list" | "suggest" | "trash";
const TABS: [Tab, string][] = [["list", "รายชื่อ"], ["suggest", "ระบบเสนอ"], ["trash", "ถังขยะ"]];
const jsend = (method: "POST" | "DELETE", body: Record<string, unknown>) => apiFetch(RISKY_API, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "2-digit" }) : "-");

export default function RiskyBuyersPage() {
  const { permsReady } = useAuth();
  const canView = usePermission("platform_orders.view");
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-6xl px-3 py-3 sm:px-4">
        {!permsReady ? <LoadingState label="กำลังตรวจสิทธิ์…" />
          : !canView ? <AccessDenied message="หน้านี้มีชื่อผู้ซื้อ — สำหรับผู้มีสิทธิ์ดูออเดอร์ (platform_orders.view)" />
          : <Suspense fallback={<LoadingState />}><Body /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}

type Editing = { kind: "row"; row: RiskyRow } | { kind: "suggest"; s: Suggestion } | { kind: "order"; f: FoundBuyer };

function Body() {
  const toast = useToast();
  const canEdit = usePermission("order_ops.edit");
  const phone = useMediaQuery("(max-width: 767px)");
  const router = useRouter();
  const sp = useSearchParams();
  const tab = (TABS.some(([k]) => k === sp.get("tab")) ? sp.get("tab") : "list") as Tab;
  const setTab = (t: Tab) => router.replace(t === "list" ? "/order-ops/risky-buyers" : `/order-ops/risky-buyers?tab=${t}`, { scroll: false });

  const [rows, setRows] = useState<RiskyRow[] | null>(null);
  const [trash, setTrash] = useState<RiskyRow[] | null>(null);
  const [sugs, setSugs] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [level, setLevel] = useState<"all" | RiskLevel | "ignored">("all");
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saving, setSaving] = useState(false);
  const [findOpen, setFindOpen] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [a, b, c] = await Promise.all([
        apiFetch(RISKY_API).then((r) => r.json()), apiFetch(`${RISKY_API}?suggest=1`).then((r) => r.json()), apiFetch(`${RISKY_API}?trash=1`).then((r) => r.json()),
      ]);
      if (a.error) throw new Error(a.error);
      setRows(a.rows ?? []); setSugs(b.suggestions ?? []); setTrash(c.rows ?? []);
    } catch (e) { setError((e as Error).message || "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const active = useMemo(() => (rows ?? []).filter((r) => r.level !== "ignored"), [rows]);
  const shown = useMemo(() => (rows ?? []).filter((r) => (level === "all" ? r.level !== "ignored" : r.level === level)), [rows, level]);
  const ignoredN = (rows ?? []).length - active.length;

  // ── บันทึกจากป๊อป (แก้รายชื่อ / เพิ่มจากระบบเสนอ / เพิ่มเองจากออเดอร์) ──
  const save = async (v: RiskyEditValue) => {
    if (!editing || saving) return;
    setSaving(true);
    try {
      const body = editing.kind === "row" ? { action: "update", id: editing.row.id, level: v.level, reason: v.reason }
        : editing.kind === "suggest" ? { action: "add", platform_id: editing.s.platform_id, brand_id: editing.s.brand_id, buyer_name: editing.s.buyer_name, level: v.level, reason: v.reason, source: "suggested", stats: editing.s.stats }
        : { action: "add", order_id: editing.f.order_id, level: v.level, reason: v.reason };
      const r = await jsend("POST", body);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "บันทึกไม่สำเร็จ"); return; }
      const undoBody = editing.kind === "row" ? { action: "undo_add", id: editing.row.id, before: j.before } : { action: "undo_add", id: j.id, before: j.before };
      setEditing(null); setFindOpen(false); void load();
      toast.action(editing.kind === "row" ? "บันทึกแล้ว" : `เพิ่มเป็น${RISK_LEVELS[v.level].label}แล้ว`, "ย้อนกลับ", async () => {
        const u = await jsend("POST", undoBody);
        if (u.ok) { toast.success("ย้อนแล้ว"); void load(); } else toast.error("ย้อนกลับไม่สำเร็จ");
      }, { ms: 10_000 });
    } catch { toast.error("เน็ตหลุด — บันทึกไม่สำเร็จ"); }
    finally { setSaving(false); }
  };

  const ignore = async (s: Suggestion) => {
    const r = await jsend("POST", { action: "add", platform_id: s.platform_id, brand_id: s.brand_id, buyer_name: s.buyer_name, level: "ignored", reason: "ไม่ใช่ผู้ซื้อเสี่ยง (ซ่อนจากระบบเสนอ)", source: "suggested", stats: s.stats });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "ทำไม่สำเร็จ"); return; }
    void load();
    toast.action(`ซ่อน ${s.buyer_name} จากระบบเสนอแล้ว`, "ย้อนกลับ", async () => { const u = await jsend("POST", { action: "undo_add", id: j.id, before: j.before }); if (u.ok) void load(); else toast.error("ย้อนกลับไม่สำเร็จ"); }, { ms: 8000 });
  };
  const trashRow = async (row: RiskyRow, restore: boolean) => {
    const r = await jsend("DELETE", { id: row.id, restore });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || "ทำไม่สำเร็จ"); return; }
    void load();
    if (restore) toast.success("กู้คืนแล้ว");
    else toast.action(`เอา ${row.buyer_name} ออกแล้ว (อยู่ในถังขยะ)`, "ย้อนกลับ", async () => { const u = await jsend("DELETE", { id: row.id, restore: true }); if (u.ok) void load(); else toast.error("ย้อนกลับไม่สำเร็จ"); }, { ms: 8000 });
  };

  const levelChip = (l: string) => (l === "blacklist" || l === "watch"
    ? <ToneChip tone={RISK_LEVELS[l as RiskLevel].tone} size="sm">{RISK_LEVELS[l as RiskLevel].label}</ToneChip>
    : <ToneChip tone="neutral" size="sm">{riskLevelLabel(l)}</ToneChip>);
  const who = (r: { buyer_name: string; platform: string | null; brand: string | null }) => (
    <div className="min-w-0"><div className="truncate font-medium text-slate-900">{r.buyer_name}</div><div className="truncate text-[11px] text-slate-500">{r.platform ?? "-"}{r.brand ? ` · ${r.brand}` : " · ทุกร้าน"}</div></div>
  );
  const btn = "rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50";

  const listCols: MiniColumn<RiskyRow>[] = [
    { key: "who", header: "ผู้ซื้อ", width: "minmax(10rem,1.3fr)", cell: who, sortValue: (r) => r.buyer_name },
    { key: "level", header: "ระดับ", width: "7rem", cell: (r) => levelChip(r.level), sortValue: (r) => (r.level === "blacklist" ? 0 : r.level === "watch" ? 1 : 2) },
    { key: "why", header: "เหตุผล / ประวัติ (365 วัน)", width: "minmax(12rem,2fr)", cell: (r) => <div className="min-w-0 text-xs"><div className="truncate text-slate-800">{r.reason || "—"}</div><div className="truncate text-slate-500">{statsSummary(r.stats)}</div></div> },
    { key: "by", header: "เพิ่มโดย", width: "8rem", cell: (r) => <span className="text-[11px] text-slate-500">{r.created_by_name ?? "-"} · {when(r.created_at)}</span>, sortValue: (r) => r.created_at },
    ...(canEdit ? [{ key: "act", header: "", width: "8.5rem", cell: (r: RiskyRow) => <span className="flex gap-1"><button type="button" onClick={() => setEditing({ kind: "row", row: r })} className={btn}>แก้</button><button type="button" onClick={() => void trashRow(r, false)} className={btn}>เอาออก</button></span> }] : []),
  ];
  const sugCols: MiniColumn<Suggestion>[] = [
    { key: "who", header: "ผู้ซื้อ", width: "minmax(10rem,1.3fr)", cell: who, sortValue: (s) => s.buyer_name },
    { key: "why", header: "ทำไมเสนอ", width: "minmax(14rem,2.2fr)", cell: (s) => <div className="min-w-0 text-xs"><div className="truncate text-slate-800">{s.reasons.join(" · ")}</div><div className="truncate text-slate-500">ล่าสุด {when(s.last_order_at)}{s.sample_order_no ? ` · ${s.sample_order_no}` : ""}</div></div>, sortValue: (s) => s.score },
    { key: "lv", header: "แนะนำ", width: "7rem", cell: (s) => levelChip(s.level) },
    ...(canEdit ? [{ key: "act", header: "", width: "8rem", cell: (s: Suggestion) => <span className="flex gap-1"><button type="button" onClick={() => setEditing({ kind: "suggest", s })} className={`${btn} border-slate-900 bg-slate-900 text-white hover:bg-slate-800`}>เพิ่ม</button><button type="button" onClick={() => void ignore(s)} className={btn}>ไม่ใช่</button></span> }] : []),
  ];
  const trashCols: MiniColumn<RiskyRow>[] = [
    { key: "who", header: "ผู้ซื้อ", width: "minmax(10rem,1.3fr)", cell: who },
    { key: "level", header: "ระดับเดิม", width: "7rem", cell: (r) => levelChip(r.level) },
    { key: "why", header: "เหตุผล", width: "minmax(10rem,2fr)", cell: (r) => <span className="truncate text-xs text-slate-600">{r.reason || "—"}</span> },
    { key: "del", header: "เอาออกโดย", width: "9rem", cell: (r) => <span className="text-[11px] text-slate-500">{r.deleted_by_name ?? "-"} · {when(r.deleted_at)}</span> },
    ...(canEdit ? [{ key: "act", header: "", width: "5rem", cell: (r: RiskyRow) => <button type="button" onClick={() => void trashRow(r, true)} className={btn}>กู้คืน</button> }] : []),
  ];

  const card = (r: { buyer_name: string; platform: string | null; brand: string | null }, chip: React.ReactNode, lines: React.ReactNode, act: React.ReactNode) => (
    <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">{who(r)}{chip}</div>
      <div className="text-xs">{lines}</div>
      {act && <div className="flex justify-end gap-1.5">{act}</div>}
    </div>
  );

  const editInit = editing?.kind === "row" ? { level: (editing.row.level === "ignored" ? "watch" : editing.row.level) as RiskLevel, reason: editing.row.reason ?? "" }
    : editing?.kind === "suggest" ? { level: editing.s.level, reason: editing.s.reasons.join(" · ") } : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">ผู้ซื้อเสี่ยง</h1>
          <p className="text-sm text-slate-500">จำผู้ซื้อที่ยกเลิกบ่อย / ไม่รับของ / คืนบ่อย แล้วเตือนในศูนย์ออเดอร์และสถานีแพ็ค · เตือนอย่างเดียว ไม่ยกเลิกออเดอร์บนร้าน</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/master/platform-orders?card=risky" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"><Icon name="receipt" /> ออเดอร์ของผู้ซื้อเสี่ยง</Link>
          {canEdit && <button type="button" onClick={() => setFindOpen(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"><Icon name="plus" /> เพิ่มเอง (จากเลขออเดอร์)</button>}
        </div>
      </div>
      <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <Icon name="info-circle" /> จับคนเดิมได้แม่นเฉพาะ <b className="font-medium">Shopee</b> (ชื่อบัญชีผู้ซื้อครบ · ภายในร้านเดียวกัน) · Lazada/TikTok ร้านปิดบังชื่อ (เช่น s***a) และออเดอร์จากเมลไม่มีชื่อ — ใส่รายชื่อไม่ได้ · ข้ามร้านจับไม่ได้ (ไม่มีเบอร์/อีเมล)
      </p>

      <ScrollTabs activeKey={tab}>
        {TABS.map(([k, label]) => (
          <button key={k} data-tab-key={k} type="button" onClick={() => setTab(k)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
            {label}
            {k === "list" && active.length > 0 && <span className="ml-1.5 rounded-full bg-rose-100 px-1.5 text-[11px] text-rose-700">{active.length}</span>}
            {k === "suggest" && (sugs?.length ?? 0) > 0 && <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-800">{sugs?.length}</span>}
          </button>
        ))}
      </ScrollTabs>

      {error ? <ErrorState title={error} onRetry={() => void load()} /> : !rows || !sugs || !trash ? <LoadingState /> : (
        <>
          {tab === "list" && (
            <>
              <div className="flex flex-wrap gap-1.5">
                {([["all", `เตือนอยู่ (${active.length})`], ["blacklist", `แบล็กลิสต์ (${active.filter((r) => r.level === "blacklist").length})`], ["watch", `เฝ้าระวัง (${active.filter((r) => r.level === "watch").length})`], ["ignored", `ไม่ใช่ / ซ่อน (${ignoredN})`]] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setLevel(k)} className={`h-7 rounded-full border px-3 text-xs ${level === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{l}</button>
                ))}
              </div>
              <MiniTable<RiskyRow> rows={shown} columns={listCols} rowKey={(r) => r.id} searchText={(r) => `${r.buyer_name} ${r.platform ?? ""} ${r.brand ?? ""} ${r.reason ?? ""}`}
                searchPlaceholder="ค้นชื่อผู้ซื้อ / เหตุผล" countUnit="คน" storageKey="risky-buyers-list" layout={phone ? "cards" : "table"}
                emptyText={level === "all" ? "ยังไม่มีผู้ซื้อเสี่ยง — ดูแท็บ \"ระบบเสนอ\" หรือกด \"เพิ่มเอง\"" : "ไม่มีรายชื่อในกลุ่มนี้"}
                renderCard={(r) => card(r, levelChip(r.level), <><div className="text-slate-800">{r.reason || "—"}</div><div className="text-slate-500">{statsSummary(r.stats)}</div></>,
                  canEdit ? <><button type="button" onClick={() => setEditing({ kind: "row", row: r })} className={btn}>แก้</button><button type="button" onClick={() => void trashRow(r, false)} className={btn}>เอาออก</button></> : null)} />
            </>
          )}
          {tab === "suggest" && (
            <>
              <p className="text-xs text-slate-500">เกณฑ์: ผู้ซื้อกดยกเลิกเอง {SUGGEST_RULES.buyerCancels} ครั้งขึ้นไป · ยกเลิกหลังมีเลขพัสดุ (ไม่รับของ/ตีกลับ) {SUGGEST_RULES.afterShipCancels} ครั้งขึ้นไป · คืน/แจ้งปัญหา {SUGGEST_RULES.cases} ครั้งขึ้นไป (ย้อนหลัง 365 วัน) — ยังไม่เตือนจนกว่าจะกด &quot;เพิ่ม&quot;</p>
              <MiniTable<Suggestion> rows={sugs} columns={sugCols} rowKey={(s) => s.key} searchText={(s) => `${s.buyer_name} ${s.platform ?? ""} ${s.brand ?? ""}`}
                searchPlaceholder="ค้นชื่อผู้ซื้อ" countUnit="คน" storageKey="risky-buyers-suggest" layout={phone ? "cards" : "table"} emptyText="ไม่มีผู้ซื้อที่เข้าเกณฑ์"
                renderCard={(s) => card(s, levelChip(s.level), <><div className="text-slate-800">{s.reasons.join(" · ")}</div><div className="text-slate-500">ล่าสุด {when(s.last_order_at)}</div></>,
                  canEdit ? <><button type="button" onClick={() => void ignore(s)} className={btn}>ไม่ใช่</button><button type="button" onClick={() => setEditing({ kind: "suggest", s })} className={`${btn} border-slate-900 bg-slate-900 text-white`}>เพิ่ม</button></> : null)} />
            </>
          )}
          {tab === "trash" && (
            <MiniTable<RiskyRow> rows={trash} columns={trashCols} rowKey={(r) => r.id} searchText={(r) => `${r.buyer_name} ${r.reason ?? ""}`} countUnit="คน" storageKey="risky-buyers-trash"
              layout={phone ? "cards" : "table"} emptyText="ถังขยะว่าง"
              renderCard={(r) => card(r, levelChip(r.level), <div className="text-slate-500">เอาออกโดย {r.deleted_by_name ?? "-"} · {when(r.deleted_at)}</div>, canEdit ? <button type="button" onClick={() => void trashRow(r, true)} className={btn}>กู้คืน</button> : null)} />
          )}
        </>
      )}

      <RiskyBuyerModal open={!!editing} saving={saving} onClose={() => setEditing(null)} onSave={(v) => void save(v)} initial={editInit}
        title={editing?.kind === "row" ? "แก้ผู้ซื้อเสี่ยง" : "เพิ่มผู้ซื้อเสี่ยง"}
        subtitle={editing ? `ผู้ซื้อ: ${editing.kind === "row" ? editing.row.buyer_name : editing.kind === "suggest" ? editing.s.buyer_name : editing.f.buyer_name ?? ""}` : null} />
      <FindOrderModal open={findOpen} onClose={() => setFindOpen(false)} onPick={(f) => setEditing({ kind: "order", f })} />
    </div>
  );
}

/** เพิ่มเอง: พิมพ์/ยิงเลขออเดอร์หรือเลขพัสดุ → เลือกผู้ซื้อ */
function FindOrderModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (f: FoundBuyer) => void }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<FoundBuyer[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setQ(""); setFound(null); } }, [open]);
  const go = async () => {
    if (q.trim().length < 4) return;
    setBusy(true);
    try { const j = await apiFetch(`${RISKY_API}?find=${encodeURIComponent(q.trim())}`).then((r) => r.json()); setFound(j.found ?? []); }
    catch { setFound([]); } finally { setBusy(false); }
  };
  return (
    <ERPModal open={open} onClose={onClose} title="เพิ่มผู้ซื้อเสี่ยงจากออเดอร์" size="sm">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="เลขออเดอร์ / เลขพัสดุ" className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
        <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 text-sm text-white disabled:opacity-50">{busy ? "ค้น…" : "ค้น"}</button>
      </form>
      {found && (found.length === 0 ? <p className="mt-2 text-xs text-slate-500">ไม่พบออเดอร์นี้</p> : (
        <div className="mt-2 space-y-1.5">
          {found.map((f) => (
            <button key={f.order_id} type="button" disabled={f.masked} onClick={() => { onPick(f); onClose(); }}
              className="flex w-full items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">
              <span className="min-w-0 flex-1"><span className="font-mono text-xs">{f.order_no}</span> · {f.platform ?? "-"}{f.brand ? ` · ${f.brand}` : ""}<br /><span className="font-medium">{f.buyer_name ?? "ไม่มีชื่อผู้ซื้อ"}</span></span>
              {f.masked && <span className="text-[11px] text-amber-700">{f.buyer_name ? "ชื่อถูกปิดบัง" : "ไม่มีชื่อ"} — ใส่ไม่ได้</span>}
            </button>
          ))}
        </div>
      ))}
    </ERPModal>
  );
}

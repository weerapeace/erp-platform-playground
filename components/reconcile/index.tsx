"use client";
/**
 * ตรวจตามสเตทเมนต์ (Reconcile · สเปกการเงินข้อ 6 · ดีไซน์ภาพ 13) — หน้า /cashflow/reconcile
 *   หัวหน้า: ไอคอน + ชื่อ + คำอธิบาย · ปุ่ม "โหลดสเตทเมนต์ใหม่" (ช่องอัปโหลดกลาง) / "ดึงจากเมล/ธนาคาร" (ยังไม่มีระบบ — ป๊อปบอกเหตุผล)
 *   บัญชี: ชิปจัดกลุ่มตามบริษัท สีบริษัท · ช่วงเวลา: วันนี้/7/30/เลือกเดือน/กำหนดเอง
 *   4 การ์ด: ยอดปลายสเตทเมนต์ · ยอดตามระบบ · ส่วนต่าง · ตรวจแล้วถูกต้อง x/y
 *   ตัวกรอง: ทั้งหมด / ตรงกัน / ยอดไม่ตรง / ระบบไม่มี / สเตทเมนต์ไม่มี (+ จำนวน) · ⚙ สีสถานะต่อผู้ใช้
 *   แถว: แถบสีซ้าย · วันที่ · ตามสเตทเมนต์ · ยอด · ตามระบบ · ป้ายสถานะ + ดินสอ (ป๊อปกลางจอ) · ปุ่มแก้ให้ตรงตามชนิด
 *   ทุกปุ่มที่บันทึกมีกล่องยืนยัน · ย้อนกลับได้ (แจ้งผลมุมจอมีปุ่มย้อนกลับ) · audit + log ที่ API
 * กติกา lib/reconcile.ts · API /api/reconcile/* · คู่มือ docs/reconcile.md
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import nextDynamic from "next/dynamic";
import { useAuth, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { LoadingState, EmptyState, ErrorState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { useViewPref } from "@/lib/use-view-pref";
import { formatDate } from "@/lib/date";
import { DEFAULT_STATUS_COLORS, RECON_STATUSES, RECON_STATUS_LABEL, RESOLUTION_LABEL, lineAmount, rowActions,
  type ReconAction, type ReconRow, type ReconStatus } from "@/lib/reconcile";
import type { MailRangePreset } from "@/lib/payconfirm-mail";
import { PeriodBar, periodRange, type PeriodValue } from "./period-bar";
import { accountChipText, baht, companyColor, companyShort, ddmm, readJson, systemText, tint, type BankAccount, type ReconData, type StatusColors } from "./shared";
import type { EditPayload } from "./edit-modal";
import type { MatchPick } from "./pickers";

const StatementUploadModal = nextDynamic(() => import("./upload-modal").then((m) => m.StatementUploadModal), { ssr: false });
const ReconEditModal = nextDynamic(() => import("./edit-modal").then((m) => m.ReconEditModal), { ssr: false });
const StatusColorsModal = nextDynamic(() => import("./colors-modal").then((m) => m.StatusColorsModal), { ssr: false });
const MatchPickerModal = nextDynamic(() => import("./pickers").then((m) => m.MatchPickerModal), { ssr: false });
const OtherAccountModal = nextDynamic(() => import("./pickers").then((m) => m.OtherAccountModal), { ssr: false });

const PRESET_KEYS: readonly MailRangePreset[] = ["today", "7d", "30d", "month", "custom"];
const ACCOUNT_KEY = "reconcile:account";
type Filter = "all" | ReconStatus;

const ACTION_LABEL: Record<ReconAction, string> = {
  fix_amount: "แก้ยอดในระบบเป็น", release: "ปล่อยผ่าน", new_expense: "บันทึกเป็นรายจ่ายใหม่", fee: "บันทึกเป็นค่าธรรมเนียม",
  match_existing: "จับคู่กับรายการที่มีอยู่", undo_cut: "ยกเลิกการตัดยอด (กลับเป็นค้างจ่าย)", other_account: "จ่ายจากบัญชีอื่น",
};

type Ask = { action: ReconAction; row: ReconRow; pick?: MatchPick; other?: BankAccount };

export function ReconcilePage() {
  const { can, permsReady } = useAuth();
  const mayView = can("cashflow.view") || can("cashflow.manage");
  const mayManage = can("cashflow.manage");
  const toast = useToast();

  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [accountId, setAccountId] = useState("");
  const { view: preset, setView: setPreset, saveDefault: savePreset } = useViewPref<MailRangePreset>("reconcile.period", PRESET_KEYS, "7d");
  const [month, setMonth] = useState(() => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const period: PeriodValue = { preset, month, from, to };
  const range = periodRange(period);

  const [data, setData] = useState<ReconData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [colors, setColors] = useState<StatusColors>(DEFAULT_STATUS_COLORS);
  const [filter, setFilter] = useState<Filter>("all");

  const [showUpload, setShowUpload] = useState(false);
  const [showMailInfo, setShowMailInfo] = useState(false);
  const [showColors, setShowColors] = useState(false);
  const [editRow, setEditRow] = useState<ReconRow | null>(null);
  const [matchRow, setMatchRow] = useState<ReconRow | null>(null);
  const [otherRow, setOtherRow] = useState<ReconRow | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  // บัญชี + สี (ครั้งแรก)
  useEffect(() => {
    if (!permsReady || !mayView) return;
    (async () => {
      const [ra, rc] = await Promise.all([apiFetch("/api/reconcile"), apiFetch("/api/reconcile/colors")]);
      const ja = await readJson(ra), jc = await readJson(rc);
      const list = (ja.accounts ?? []) as BankAccount[];
      setAccounts(list);
      let saved = ""; try { saved = localStorage.getItem(ACCOUNT_KEY) ?? ""; } catch { /* ไม่เป็นไร */ }
      setAccountId((cur) => cur || (list.some((a) => a.id === saved) ? saved : list[0]?.id ?? ""));
      if (rc.ok && jc.colors) setColors(jc.colors as StatusColors);
      if (!list.length) setLoading(false);
    })();
  }, [permsReady, mayView]);

  const rangeKey = "error" in range ? "" : `${range.from}|${range.to}`;
  const load = useCallback(async () => {
    if (!accountId || !rangeKey) { setData(null); setLoading(false); return; }
    const [f, t] = rangeKey.split("|");
    setLoading(true); setLoadErr("");
    try {
      const res = await apiFetch(`/api/reconcile?account_id=${accountId}&from=${f}&to=${t}`);
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "โหลดไม่สำเร็จ"));
      setData(j as unknown as ReconData);
    } catch (e) { setLoadErr((e as Error).message); }
    finally { setLoading(false); }
  }, [accountId, rangeKey]);
  useEffect(() => { load(); }, [load]);

  const pickAccount = (id: string) => { setAccountId(id); try { localStorage.setItem(ACCOUNT_KEY, id); } catch { /* ไม่เป็นไร */ } };
  const account = accounts.find((a) => a.id === accountId) ?? null;
  const byCompany = useMemo(() => {
    const m = new Map<string, BankAccount[]>();
    for (const a of accounts) { const k = a.company_code || "_"; m.set(k, [...(m.get(k) ?? []), a]); }
    return [...m.entries()];
  }, [accounts]);

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const shown = filter === "all" ? rows : rows.filter((r) => r.status === filter);
  const sum = data?.summary;

  // ── ทำรายการ ─────────────────────────
  const post = async (body: Record<string, unknown>) => {
    const res = await apiFetch("/api/reconcile/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account_id: accountId, ...body }) });
    const j = await readJson(res);
    if (!res.ok || j.error) throw new Error(String(j.error || "ทำรายการไม่สำเร็จ"));
    return j;
  };
  const clearDecision = async (id: string) => { await post({ action: "clear", decision_id: id }); await load(); toast.success("ย้อนกลับแล้ว"); };
  const rowKeyBody = (r: ReconRow) => ({ line_id: r.line?.id ?? null, system_ref: r.system?.ref ?? null, system_label: r.system ? systemText(r) : "" });

  const startAction = (action: ReconAction, row: ReconRow) => {
    if (action === "match_existing") { setMatchRow(row); return; }
    if (action === "other_account") { setOtherRow(row); return; }
    setLabel(row.line ? (action === "fee" ? `ค่าธรรมเนียมธนาคาร · ${row.line.description}` : row.line.description) : "");
    setAsk({ action, row });
  };

  const runAsk = async () => {
    const a = ask; if (!a) return;
    setBusy(true);
    try {
      const r = a.row;
      const base = rowKeyBody(r);
      let j: Record<string, unknown> = {};
      let undo: (() => Promise<void>) | null = null;
      if (a.action === "fix_amount") j = await post({ action: "fix_amount", ...base, amount: r.line ? Math.abs(lineAmount(r.line)) : 0 });
      else if (a.action === "release") j = await post({ action: "release", ...base });
      else if (a.action === "new_expense" || a.action === "fee") j = await post({ action: a.action, line_id: r.line?.id, label });
      else if (a.action === "undo_cut") j = await post({ action: "undo_cut", system_ref: r.system?.ref, system_label: base.system_label });
      else if (a.action === "other_account" && a.other) j = await post({ action: "other_account", system_ref: r.system?.ref, system_label: base.system_label, other_account_id: a.other.id });
      else if (a.action === "match_existing" && a.pick) {
        j = a.pick.kind === "payable"
          ? await post({ action: "match_existing", line_id: r.line?.id, target_id: a.pick.p.id })
          : await post({ action: "match_existing", line_id: r.line?.id, pair_ref: a.pick.r.ref, system_label: `${a.pick.r.title} · ${a.pick.r.verb}` });
      }
      const dec = j.decision as { id?: string; match_id?: string | null } | undefined;
      if (dec?.id) {
        const did = dec.id;
        if (dec.match_id && (a.action === "new_expense" || a.action === "fee" || a.action === "match_existing")) {
          const mid = dec.match_id;
          undo = async () => { await post({ action: "undo_cut", system_ref: `pm:${mid}` }); await clearDecision(did); };
        } else if (a.action !== "undo_cut" && a.action !== "fix_amount") undo = () => clearDecision(did);
      }
      setAsk(null);
      const msg = `${ACTION_LABEL[a.action].replace(/เป็น$/, "")}แล้ว${typeof j.note === "string" && j.note ? ` — ${j.note}` : ""}`;
      if (undo) toast.undo(msg, undo, { ms: 8000 }); else toast.success(msg);
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  const saveEdit = async (p: EditPayload) => {
    const r = editRow; if (!r) return;
    setBusy(true);
    try {
      const j = await post({ action: "edit", ...rowKeyBody(r), status: p.status, amount: p.amount, note: p.note });
      const did = (j.decision as { id?: string } | undefined)?.id;
      setEditRow(null);
      if (did && !r.decision) toast.undo("บันทึกการแก้ไขแล้ว", () => clearDecision(did)); else toast.success("บันทึกการแก้ไขแล้ว");
      await load();
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  const clearEdit = async () => {
    const id = editRow?.decision?.id; if (!id) return;
    setBusy(true);
    try { await clearDecision(id); setEditRow(null); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const saveColors = async (c: StatusColors | "reset") => {
    setBusy(true);
    try {
      const res = await apiFetch("/api/reconcile/colors", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c === "reset" ? { reset: true } : { colors: c }) });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
      const before = colors;
      setColors(j.colors as StatusColors); setShowColors(false);
      toast.undo(c === "reset" ? "กลับเป็นสีเริ่มต้นแล้ว" : "บันทึกสีแล้ว", async () => {
        const r2 = await apiFetch("/api/reconcile/colors", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ colors: before }) });
        const j2 = await readJson(r2); if (r2.ok && j2.colors) setColors(j2.colors as StatusColors);
      });
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!permsReady) return <LoadingState />;
  if (!mayView) return <AccessDenied />;

  const btnDark = "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-[13px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50";
  const btnLight = "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-[13px] font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50";
  const chipBase = "inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium";

  return (
    <div className="mx-auto max-w-[1100px] space-y-3 p-3 sm:p-5">
      {/* ── หัว + บัญชี + ช่วงเวลา ── */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: "#7A5AA6" }}><Icon value="i:square-check" size={24} /></span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">ตรวจตามสเตทเมนต์</h1>
              <p className="text-[13px] text-slate-500">โหลดสเตทเมนต์จากธนาคาร แล้วเช็คว่าที่เราบันทึกในระบบถูกต้องตรงกับเงินเข้า-ออกจริงไหม</p>
            </div>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <button type="button" className={`${btnDark} flex-1 sm:flex-none`} disabled={!mayManage || !accounts.length} title={!mayManage ? "ต้องมีสิทธิ์จัดการกระแสเงินสด" : undefined} onClick={() => setShowUpload(true)}>
              <Icon value="i:upload" size={16} />โหลดสเตทเมนต์ใหม่
            </button>
            <button type="button" className={`${btnLight} flex-1 sm:flex-none`} onClick={() => setShowMailInfo(true)}>ดึงจากเมล/ธนาคาร</button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="text-[13px] text-slate-600">บัญชี</span>
          {accounts.length === 0 && !loading && <span className="text-[13px] text-slate-500">ยังไม่มีบัญชีธนาคารบริษัท</span>}
          {byCompany.map(([code, list]) => (
            <span key={code} className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-slate-200 p-1 pl-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold" style={{ color: companyColor(code) }}>
                <span className="h-2 w-2 rounded-full" style={{ background: companyColor(code) }} />{companyShort(list[0])}
              </span>
              {list.map((a) => {
                const on = a.id === accountId;
                return (
                  <button key={a.id} type="button" onClick={() => pickAccount(a.id)}
                    className={`min-h-[36px] rounded-full border px-3.5 text-[13px] ${on ? "border-transparent font-semibold text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"}`}
                    style={on ? { background: companyColor(code) } : undefined}>
                    {accountChipText(a)}
                  </button>
                );
              })}
            </span>
          ))}
        </div>

        <PeriodBar value={period} onChange={(v) => { if (v.preset !== preset) { setPreset(v.preset); if (v.preset !== "custom") void savePreset(v.preset); } setMonth(v.month); setFrom(v.from); setTo(v.to); }} />
      </section>

      {/* ── ยังไม่มีบัญชี ── */}
      {accounts.length === 0 && !loading && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <EmptyState icon={<Icon value="i:building-bank" size={28} />} title="ยังไม่มีบัญชีธนาคารของบริษัท"
            hint={<>เพิ่มบัญชี (เลือกบริษัทของแต่ละบัญชี) ที่หน้า <Link href="/cashflow/payconfirm" className="text-blue-700 underline">ยืนยันการจ่ายเงิน</Link> → ปุ่มตั้งค่า แล้วกลับมาโหลดสเตทเมนต์</>} />
        </section>
      )}

      {accounts.length > 0 && (
        <>
          {/* ── 4 การ์ดสรุป ── */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="ยอดปลายสเตทเมนต์" value={sum && data?.lineCount ? baht(sum.statementEnd) : "—"} hint={sum && data?.lineCount && !sum.hasBalance ? "ไฟล์ไม่มียอดคงเหลือ — แสดงยอดเข้า-ออกสุทธิ" : undefined} />
            <Tile label="ยอดตามระบบ" value={sum && data?.lineCount ? baht(sum.systemEnd) : "—"} />
            <Tile label="ส่วนต่าง" value={sum && data?.lineCount ? baht(sum.diff) : "—"} tone={sum && Math.abs(sum.diff) >= 0.01 ? "danger" : undefined} />
            <Tile label="ตรวจแล้วถูกต้อง" value={sum && sum.total ? `${sum.checked} / ${sum.total} รายการ` : "—"} tone="success" />
          </div>

          {/* ── ตัวกรอง + ⚙ ── */}
          <div className="flex items-center gap-2">
            <ScrollTabs activeKey={filter} className="min-w-0 flex-1">
              <button type="button" data-tab-key="all" onClick={() => setFilter("all")}
                className={`${chipBase} ${filter === "all" ? "border-slate-900 bg-slate-900 font-semibold text-white" : "border-slate-300 bg-white text-slate-800"}`}>ทั้งหมด {rows.length}</button>
              {RECON_STATUSES.map((s) => (
                <button key={s} type="button" data-tab-key={s} onClick={() => setFilter(s)}
                  className={`${chipBase} ${filter === s ? "border-slate-900 bg-slate-900 font-semibold text-white" : "border-slate-300 bg-white text-slate-800"}`}>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: colors[s] }} />{RECON_STATUS_LABEL[s]} {sum?.counts[s] ?? 0}
                </button>
              ))}
            </ScrollTabs>
            <button type="button" title="ปรับสีสถานะ (เฉพาะของคุณ)" onClick={() => setShowColors(true)} className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"><Icon value="i:settings" size={18} /></button>
          </div>

          {/* ── ตาราง ── */}
          <section className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4">
            {loading ? <LoadingState rows={5} />
              : loadErr ? <ErrorState title="โหลดผลตรวจไม่สำเร็จ" hint={loadErr} onRetry={load} />
                : !data?.lineCount ? (
                  <EmptyState icon={<Icon value="i:file-spreadsheet" size={28} />} title="ยังไม่ได้โหลดสเตทเมนต์ของบัญชีนี้ในช่วงเวลานี้"
                    hint={account ? `${companyShort(account)} · ${accountChipText(account)} — โหลดไฟล์ PDF / Excel / CSV จากแอปธนาคาร แล้วระบบจะเทียบกับที่บันทึกไว้ให้` : undefined}
                    action={mayManage ? { label: "โหลดสเตทเมนต์ใหม่", onClick: () => setShowUpload(true) } : undefined} />
                ) : (
                  <div className="space-y-2">
                    <div className="hidden grid-cols-[64px_minmax(0,1.6fr)_110px_minmax(0,1.6fr)_140px] gap-3 px-4 pb-1 text-[11px] text-slate-500 md:grid">
                      <span>วันที่</span><span>ตามสเตทเมนต์</span><span className="text-right">ยอด</span><span>ตามระบบ</span><span>ผลตรวจ</span>
                    </div>
                    {shown.length === 0 && <EmptyState title="ไม่มีรายการในตัวกรองนี้" onClearFilters={() => setFilter("all")} />}
                    {shown.map((r) => (
                      <RowCard key={r.key} r={r} color={colors[r.status]} mayManage={mayManage}
                        onEdit={() => setEditRow(r)} onAction={(a) => startAction(a, r)} />
                    ))}
                    {data.limits.map((t, i) => <div key={i} className="px-1 pt-1 text-xs text-slate-500">{t}</div>)}
                  </div>
                )}
          </section>
        </>
      )}

      {/* ── ป๊อป ── */}
      {showUpload && (
        <StatementUploadModal open={showUpload} onClose={() => setShowUpload(false)} accounts={accounts} defaultAccountId={accountId}
          onSaved={({ accountId: acc, from: f, to: t }) => {
            if (f && t) { pickAccount(acc); setPreset("custom"); setFrom(f); setTo(t); setFilter("all"); setShowUpload(false); }
            else load();
          }} />
      )}
      <ERPModal open={showMailInfo} onClose={() => setShowMailInfo(false)} title="ดึงสเตทเมนต์จากเมล/ธนาคาร" size="sm" storageKey="reconcile-mail-info"
        footer={<div className="flex justify-end gap-2">
          <button type="button" onClick={() => setShowMailInfo(false)} className={btnLight}>ปิด</button>
          {mayManage && <button type="button" onClick={() => { setShowMailInfo(false); setShowUpload(true); }} className={btnDark}><Icon value="i:upload" size={16} />โหลดไฟล์แทน</button>}
        </div>}>
        <div className="space-y-2 text-sm text-slate-700">
          <p>ยังดึงสเตทเมนต์อัตโนมัติไม่ได้ — ธนาคารยังไม่ได้เปิดช่องให้ระบบดึงรายการเดินบัญชีโดยตรง และเมลที่ธนาคารส่งมาเป็นเมลแจ้งโอนทีละรายการ (ใช้ที่หน้า ยืนยันการจ่ายเงิน) ไม่ใช่สเตทเมนต์ทั้งเดือน</p>
          <p>ตอนนี้ให้ดาวน์โหลดสเตทเมนต์ (PDF / Excel / CSV) จากแอปหรือเว็บธนาคาร แล้วกด <b>โหลดสเตทเมนต์ใหม่</b> — ลากวางหรือวาง Ctrl+V ได้เลย</p>
        </div>
      </ERPModal>
      <ReconEditModal row={editRow} colors={colors} open={!!editRow} onClose={() => setEditRow(null)} onSave={saveEdit} onClear={clearEdit} busy={busy} />
      {showColors && <StatusColorsModal open={showColors} onClose={() => setShowColors(false)} colors={colors} onSave={saveColors} busy={busy} />}
      {matchRow?.line && (
        <MatchPickerModal open={!!matchRow} onClose={() => setMatchRow(null)} amount={Math.abs(lineAmount(matchRow.line))} direction={lineAmount(matchRow.line) < 0 ? "out" : "in"}
          unpaired={data?.unpaired ?? []} companyId={account?.company_id ?? null}
          onPick={(pick) => { const row = matchRow; setMatchRow(null); setAsk({ action: "match_existing", row, pick }); }} />
      )}
      {otherRow && (
        <OtherAccountModal open={!!otherRow} onClose={() => setOtherRow(null)} accounts={accounts} currentId={accountId}
          onPick={(other) => { const row = otherRow; setOtherRow(null); setAsk({ action: "other_account", row, other }); }} />
      )}
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} onConfirm={runAsk} loading={busy}
        variant={ask?.action === "undo_cut" ? "danger" : "default"}
        title={ask ? `${ACTION_LABEL[ask.action]}${ask.action === "fix_amount" && ask.row.line ? ` ${baht(Math.abs(lineAmount(ask.row.line)))}` : ""}?` : ""}
        confirmText="ยืนยัน"
        message={ask ? <AskMessage ask={ask} label={label} setLabel={setLabel} /> : ""} />
    </div>
  );
}

function Tile({ label, value, tone, hint }: { label: string; value: string; tone?: "danger" | "success"; hint?: string }) {
  const danger = tone === "danger";
  return (
    <div className={`rounded-xl border p-3 sm:p-4 ${danger ? "border-red-200 bg-red-50" : "border-slate-200 bg-white"}`}>
      <div className={`text-xs ${danger ? "text-red-700" : "text-slate-500"}`}>{label}</div>
      <div className={`mt-1 text-lg font-bold tabular-nums sm:text-2xl ${danger ? "text-[#B3203F]" : tone === "success" ? "text-[#17613A]" : "text-slate-900"}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}

function RowCard({ r, color, mayManage, onEdit, onAction }: { r: ReconRow; color: string; mayManage: boolean; onEdit: () => void; onAction: (a: ReconAction) => void }) {
  const amt = r.line ? lineAmount(r.line) : null;
  const plain = r.status === "matched";
  const released = r.decision?.resolution === "released";
  const actions = mayManage ? rowActions(r) : [];
  const desc = r.line ? r.line.description || "(ไม่มีรายละเอียด)" : r.system && r.system.amount > 0 ? "ไม่พบเงินเข้าในสเตทเมนต์" : "ไม่พบเงินออกในสเตทเมนต์";
  const reasonText = r.decision?.note || (plain ? "" : r.reason);
  return (
    <div className="rounded-lg border border-l-4 px-3 py-3 sm:px-4" style={{ borderColor: plain ? "#e2e8f0" : tint(color, 0.45), borderLeftColor: color, background: plain ? "#fff" : tint(color, 0.07), borderLeftWidth: 4 }}>
      <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 md:grid-cols-[64px_minmax(0,1.6fr)_110px_minmax(0,1.6fr)_140px]">
        <span className="pt-0.5 text-[13px] text-slate-500">{ddmm(r.line?.date ?? r.system?.date)}</span>
        <span className="min-w-0 text-[13px] font-semibold text-slate-900 md:order-none">{desc}</span>
        <span className={`text-right text-[13px] font-bold tabular-nums md:order-none ${amt != null && amt > 0 ? "text-[#17613A]" : "text-slate-900"}`}>{amt == null ? "—" : baht(amt, amt > 0)}</span>
        <span className="col-span-3 min-w-0 text-[13px] md:col-span-1" style={!r.line ? { color, fontWeight: 600 } : undefined}>{systemText(r)}</span>
        <span className="col-span-3 flex items-center gap-2 md:col-span-1">
          <span className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold" style={{ background: tint(color, 0.15), color }}>{RECON_STATUS_LABEL[r.status]}</span>
          <button type="button" onClick={onEdit} title="แก้ผลตรวจ" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800"><Icon value="i:pencil" size={16} /></button>
        </span>
      </div>
      {(reasonText || released || r.decision?.resolution) && (
        <div className="mt-1 text-xs text-slate-600 md:pl-[76px]">
          {reasonText}
          {r.decision?.resolution && <span className="ml-1 text-slate-500">{reasonText ? "· " : ""}{RESOLUTION_LABEL[r.decision.resolution]}{r.decision.resolved_at ? ` (${formatDate(r.decision.resolved_at)})` : ""}</span>}
        </div>
      )}
      {actions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2 md:pl-[76px]">
          {actions.map((a, i) => (
            <button key={a} type="button" onClick={() => onAction(a)}
              className={`min-h-[40px] rounded-md px-3 text-[13px] font-semibold ${i === 0 ? "bg-slate-900 text-white hover:bg-slate-800" : "border border-slate-300 bg-white text-slate-900 hover:bg-slate-50"}`}>
              {a === "fix_amount" && r.line ? `แก้ยอดในระบบเป็น ${baht(Math.abs(lineAmount(r.line)))}` : ACTION_LABEL[a]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function AskMessage({ ask, label, setLabel }: { ask: Ask; label: string; setLabel: (s: string) => void }) {
  const r = ask.row;
  const lineTxt = r.line ? `${formatDate(r.line.date)} · ${r.line.description} · ${baht(lineAmount(r.line), true)}` : "";
  return (
    <div className="space-y-2 text-sm">
      {lineTxt && <div>สเตทเมนต์: <b>{lineTxt}</b></div>}
      {r.system && <div>ในระบบ: <b>{systemText(r)}</b></div>}
      {ask.action === "fix_amount" && <div className="text-xs text-slate-500">ใบสั่งซื้อ = แก้ยอดที่จ่ายจริงที่ใบ · รายการประเภทอื่น = เก็บยอดที่ถูกในผลตรวจ แล้วไปแก้ที่หน้าต้นทางด้วย</div>}
      {ask.action === "release" && <div className="text-xs text-slate-500">ยอมรับส่วนต่างนี้ ไม่นับเป็นส่วนต่างอีก (ย้อนกลับได้)</div>}
      {(ask.action === "new_expense" || ask.action === "fee") && (
        <label className="block">
          <span className="mb-1 block text-xs text-slate-500">ชื่อรายการ{ask.action === "fee" ? " (หมวดค่าธรรมเนียมธนาคาร)" : ""}</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={200} className="min-h-[40px] w-full rounded-md border border-slate-300 px-3" />
          <span className="mt-1 block text-xs text-slate-500">สร้างเป็นรายจ่ายครั้งเดียววันที่ตามสเตทเมนต์ แล้วติ๊กจ่ายแล้วให้ (ยกเลิกได้)</span>
        </label>
      )}
      {ask.action === "match_existing" && ask.pick && (
        <div>จับคู่กับ: <b>{ask.pick.kind === "payable" ? `${ask.pick.p.ref} · ${ask.pick.p.party} · ${baht(ask.pick.p.amount)}` : `${ask.pick.r.title} · ${baht(Math.abs(ask.pick.r.amount))}`}</b>
          <div className="text-xs text-slate-500">{ask.pick.kind === "payable" ? "ระบบจะตัดยอดรายการนี้ว่าจ่ายแล้ว (ยกเลิกได้)" : "จับคู่อย่างเดียว ไม่ตัดยอดซ้ำ"}</div></div>
      )}
      {ask.action === "undo_cut" && <div className="text-xs text-red-700">รายการนี้จะกลับเป็นค้างจ่ายในระบบ (คืนยอดที่ต้นทาง) — ทำเมื่อแน่ใจว่าตัดยอดผิด</div>}
      {ask.action === "other_account" && ask.other && <div>บัญชีที่จ่ายจริง: <b>{ask.other.label}</b></div>}
    </div>
  );
}

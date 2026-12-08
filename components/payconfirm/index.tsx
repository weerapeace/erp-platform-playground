"use client";
/**
 * PayConfirm — ยืนยันการจ่ายเงินจากสลิป (สเปกการเงินข้อ 5 · หน้า /cashflow/payconfirm)
 *   ไม่ใช้ Drawer (Patty ไม่เอา) · 3 แท็บ รอยืนยัน / ตัดยอดแล้ว / หาคู่ไม่เจอ · ซ้าย = รายการสลิป · ขวา = รายละเอียด
 *   มือถือ: แตะสลิป → รายละเอียดเต็มจอ + ปุ่มย้อนกลับ
 *   ทุกปุ่มที่บันทึก มีกล่องยืนยัน (ConfirmDialog) · ตัดแล้วยกเลิกได้ (คืนยอด) · audit ที่ API
 * กติกา lib/payconfirm.ts · API /api/payconfirm/*
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import nextDynamic from "next/dynamic";
import { useAuth, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { LoadingState, EmptyState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/date";
import { CASHFLOW_SOURCE } from "@/lib/cashflow";
import { PAY_TABS, PAY_STATUS_LABEL, PAY_TARGETS, type PayMatchStatus, type PayTab, type PayCandidate, type PayConfirmSettings } from "@/lib/payconfirm";
import { COMPANY_COLORS, type PayRow, type BankAccount, type Payable, money, readJson } from "./shared";

const UploadSlipsModal = nextDynamic(() => import("./upload-modal").then((m) => m.UploadSlipsModal), { ssr: false });
const MailPullModal = nextDynamic(() => import("./mail-pull-modal").then((m) => m.MailPullModal), { ssr: false });
const SettingsModal = nextDynamic(() => import("./settings-modal").then((m) => m.PayConfirmSettingsModal), { ssr: false });
const PayablesPickerModal = nextDynamic(() => import("./payables-picker").then((m) => m.PayablesPickerModal), { ssr: false });
const EditReadModal = nextDynamic(() => import("./edit-read-modal").then((m) => m.EditReadModal), { ssr: false });

type ListTab = PayTab | "hidden" | "undone";
type Ask =
  | { kind: "confirm"; target: Payable | PayCandidate }
  | { kind: "undo" }
  | { kind: "hide" }
  | { kind: "unhide" }
  | { kind: "new_expense" }
  | { kind: "as_out" };

const TONE: Record<string, string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  neutral: "bg-slate-50 text-slate-600 border-slate-200",
  accent: "bg-blue-50 text-blue-700 border-blue-200",
};

const CHANNEL_ICON: Record<string, { icon: string; label: string }> = {
  upload: { icon: "i:paperclip", label: "แนบสลิป" },
  email: { icon: "i:mail", label: "จากเมล" },
  line: { icon: "i:brand-line", label: "จากกลุ่ม LINE" },
  statement: { icon: "i:credit-card", label: "จากสเตทเมนต์" },
};

export function StatusBadge({ status }: { status: PayMatchStatus }) {
  const s = PAY_STATUS_LABEL[status];
  return <span className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] ${TONE[s.tone]}`}>{s.label}</span>;
}

export function AccountChip({ acc }: { acc: BankAccount | undefined }) {
  if (!acc) return <span className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-slate-500">ยังไม่รู้บัญชีต้นทาง</span>;
  const color = COMPANY_COLORS[acc.company_code] ?? "#64748b";
  return <span className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] text-white" style={{ background: color }}>{acc.label}</span>;
}

export function PayConfirmPage() {
  const { can, permsReady } = useAuth();
  const mayView = can("cashflow.view") || can("cashflow.manage");
  const mayManage = can("cashflow.manage");
  const toast = useToast();

  const [tab, setTab] = useState<ListTab>("waiting");
  const [rows, setRows] = useState<PayRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [settings, setSettings] = useState<PayConfirmSettings>({ autoCut: false });
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [chosen, setChosen] = useState<Record<string, string>>({});          // slip id → target id ที่ผู้ใช้เลือก
  const [extraTargets, setExtraTargets] = useState<Record<string, Payable>>({});   // รายการที่เลือกจาก "ดูบิลค้างทั้งหมด"
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const [expenseLabel, setExpenseLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [showMail, setShowMail] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showPicker, setShowPicker] = useState(false);
  const [showEdit, setShowEdit] = useState(false);

  const load = useCallback(async (t: ListTab, keepSel = true) => {
    setLoading(true); setLoadErr("");
    try {
      const res = await apiFetch(`/api/payconfirm?tab=${t}`);
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "โหลดไม่สำเร็จ"));
      const list = (j.rows ?? []) as PayRow[];
      setRows(list);
      setCounts((j.counts ?? {}) as Record<string, number>);
      setAccounts((j.accounts ?? []) as BankAccount[]);
      setSettings((j.settings ?? { autoCut: false }) as PayConfirmSettings);
      setSelId((cur) => (keepSel && cur && list.some((r) => r.id === cur) ? cur : list[0]?.id ?? null));
    } catch (e) { setLoadErr((e as Error).message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { if (permsReady && mayView) load(tab, false); }, [permsReady, mayView, tab, load]);

  const sel = useMemo(() => rows.find((r) => r.id === selId) ?? null, [rows, selId]);
  const accOf = useCallback((id: string | null) => accounts.find((a) => a.id === id), [accounts]);

  const candidates: (PayCandidate | Payable)[] = useMemo(() => {
    if (!sel) return [];
    const list: (PayCandidate | Payable)[] = [...(sel.candidates ?? [])];
    const extra = extraTargets[sel.id];
    if (extra && !list.some((c) => ("targetId" in c ? c.targetId : c.id) === extra.id)) list.unshift(extra);
    return list;
  }, [sel, extraTargets]);
  const idOf = (c: PayCandidate | Payable) => ("targetId" in c ? c.targetId : c.id);
  const chosenId = sel ? chosen[sel.id] ?? sel.target_id ?? "" : "";
  const chosenTarget = candidates.find((c) => idOf(c) === chosenId) ?? null;

  const act = async (body: Record<string, unknown>, okMsg: string) => {
    if (!sel) return;
    setBusy(true);
    try {
      const res = await apiFetch(`/api/payconfirm/${sel.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "ทำรายการไม่สำเร็จ"));
      const id = sel.id;
      if (body.action === "confirm" || body.action === "new_expense") {
        toast.action(okMsg + (j.warning ? ` · ${j.warning}` : ""), "ยกเลิกการตัด", () => { setSelId(id); setAsk({ kind: "undo" }); }, { ms: 10000 });
        if (j.hint) toast.info(String(j.hint));
      } else if (body.action === "hide") {
        toast.undo(okMsg, async () => {
          const r = await apiFetch(`/api/payconfirm/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "unhide" }) });
          if (r.ok) { toast.success("เอากลับมาแล้ว"); load(tab); } else toast.error("เอากลับมาไม่สำเร็จ");
        });
      } else toast.success(okMsg + (j.note ? ` · ${j.note}` : ""));
      setAsk(null); setReason("");
      await load(tab);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (permsReady && !mayView) return <AccessDenied message="หน้านี้ต้องมีสิทธิ์ดูกระแสเงินสด" />;

  const tabBtn = (key: ListTab, label: string, count?: number, extraCls = "") => (
    <button key={key} type="button" onClick={() => { setTab(key); setMobileDetail(false); }}
      className={`rounded-md border px-3 py-1.5 text-sm ${tab === key ? "border-orange-300 bg-orange-50 text-orange-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"} ${extraCls}`}>
      {label}{count != null ? <span className="ml-1 text-xs opacity-70">{count}</span> : null}
    </button>
  );

  const listPane = (
    <div className="min-w-0">
      {loading ? <LoadingState rows={4} /> : loadErr ? (
        <div className="p-4 text-sm text-red-700">{loadErr} <button type="button" className="underline" onClick={() => load(tab)}>ลองใหม่</button></div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Icon value="i:receipt" size={28} />} title={tab === "waiting" ? "ไม่มีสลิปรอยืนยัน" : "ยังไม่มีรายการในแท็บนี้"}
          hint={tab === "waiting" ? "กด \"อัปโหลดสลิป\" เพื่อให้ระบบอ่านสลิปและหารายการที่จ่าย" : undefined} />
      ) : rows.map((r) => {
        const ch = CHANNEL_ICON[r.channel] ?? CHANNEL_ICON.upload;
        return (
          <button key={r.id} type="button" onClick={() => { setSelId(r.id); setMobileDetail(true); }}
            className={`flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-slate-50 ${r.id === selId ? "bg-orange-50/60" : ""}`}>
            <HoverImage url={r.slip_mime.startsWith("image/") ? r.slip_url : null} size={34} previewSize={360} fallback={<Icon value="i:file-invoice" size={18} />} />
            <span className="min-w-0 flex-1">
              <span className="block truncate">สลิป → {r.to_name || r.target_label || r.file_name || "ยังไม่รู้ปลายทาง"}</span>
              <span className="block text-xs text-slate-500">{r.amount != null ? `฿${money(r.amount)}` : "ยังไม่มียอด"} · {formatDate(r.paid_at || r.created_at)}</span>
            </span>
            <StatusBadge status={r.status} />
            <span title={ch.label} className="text-slate-400"><Icon value={ch.icon} size={16} title={ch.label} /></span>
          </button>
        );
      })}
    </div>
  );

  const isOpen = sel && ["waiting", "not_found", "failed", "undone"].includes(sel.status);
  const isCut = sel && ["auto_done", "confirmed", "handoff"].includes(sel.status);

  const detailPane = !sel ? (
    <div className="p-6 text-sm text-slate-500">เลือกสลิปทางซ้ายเพื่อดูรายละเอียด</div>
  ) : (
    <div className="space-y-4 p-4 text-sm">
      <button type="button" className="flex items-center gap-1 text-slate-600 md:hidden" onClick={() => setMobileDetail(false)}>
        <Icon value="i:arrow-left" size={16} /> กลับไปรายการสลิป
      </button>

      {/* ① การ์ดสลิป */}
      <section className="rounded-lg border border-slate-200 p-3">
        <div className="mb-2 text-xs text-slate-500">{sel.channel === "email" ? "① เมลแจ้งโอนที่ได้รับ" : "① สลิปที่ได้รับ"}</div>
        <div className="flex gap-3">
          {sel.slip_url && sel.slip_mime.startsWith("image/") ? (
            <HoverImage url={sel.slip_url} size={84} previewSize={520} rounded="rounded-md" />
          ) : sel.slip_url ? (
            <a href={sel.slip_url} target="_blank" rel="noreferrer" className="flex h-[112px] w-[84px] flex-col items-center justify-center rounded-md border border-slate-200 text-xs text-slate-500">
              <Icon value="i:file-text" size={22} />เปิดไฟล์
            </a>
          ) : (
            <div className="flex h-[112px] w-[84px] items-center justify-center rounded-md border border-dashed border-slate-300 text-xs text-slate-400">ไม่มีรูป</div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-lg font-medium">{sel.amount != null ? `฿${money(sel.amount)}` : "ยังไม่มียอด"}</div>
            <div className="text-xs text-slate-500">{sel.paid_at ? formatDateTime(sel.paid_at) : "ไม่รู้เวลาโอน"}{sel.ref_no ? ` · อ้างอิง ${sel.ref_no}` : ""}</div>
            <div className="flex flex-wrap items-center gap-1.5">
              <AccountChip acc={accOf(sel.from_account_id)} />
              <Icon value="i:chevron-right" size={14} />
              <span className="truncate">{sel.to_name || "ไม่รู้ชื่อปลายทาง"}{sel.to_bank ? ` (${sel.to_bank})` : ""}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <StatusBadge status={sel.status} />
              {mayManage && isOpen && (
                <button type="button" onClick={() => setShowEdit(true)} className="flex items-center gap-1 text-xs text-blue-700 hover:underline">
                  <Icon value="i:pencil" size={13} /> แก้ผลอ่าน
                </button>
              )}
            </div>
          </div>
        </div>
        {sel.channel === "email" && (
          <details className="mt-2 rounded border border-slate-200 text-xs">
            <summary className="flex cursor-pointer items-center gap-1.5 px-2 py-1.5 text-slate-600"><Icon value="i:mail" size={14} /><span className="min-w-0 flex-1 truncate">{sel.mail_subject || "(ไม่มีหัวเรื่อง)"}</span></summary>
            <div className="space-y-1 border-t border-slate-100 px-2 py-1.5">
              <div className="text-slate-500">จาก {sel.mail_from} · กล่อง {sel.mail_box}</div>
              <div className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-slate-700">{sel.mail_body || "(ไม่มีเนื้อความ)"}</div>
            </div>
          </details>
        )}
        {sel.match_reason && <div className="mt-2 rounded bg-slate-50 px-2 py-1.5 text-xs text-slate-600">ผลเช็ก: {sel.match_reason}</div>}
        {sel.error && <div className="mt-2 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700">{sel.error}</div>}
      </section>

      {/* ② เลือกบิล / ผลการตัด */}
      {sel.status === "incoming" ? (
        <section className="rounded-lg border border-slate-200 p-3 text-sm">
          <div className="mb-2 text-xs text-slate-500">② เงินเข้า</div>
          <div className="text-slate-600">เมลแจ้งเงินเข้าบัญชี — เก็บไว้ดูแยก ไม่จับคู่กับรายการต้องจ่าย (ไว้ใช้กับหน้ารับชำระภายหลัง)</div>
          {mayManage && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setAsk({ kind: "as_out" })} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">จริง ๆ เป็นเงินออก · หาคู่</button>
              <button type="button" onClick={() => setAsk({ kind: "hide" })} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">ซ่อน</button>
            </div>
          )}
        </section>
      ) : isCut || sel.status === "hidden" ? (
        <section className="rounded-lg border border-slate-200 p-3">
          <div className="mb-2 text-xs text-slate-500">② รายการที่ตัดยอด</div>
          {sel.status === "hidden" ? <div className="text-slate-600">ซ่อนไว้ว่าไม่ใช่รายการจ่ายของบริษัท</div> : (
            <>
              <div className="font-medium">{sel.target_label}</div>
              <div className="text-xs text-slate-500">
                {sel.target_source ? (PAY_TARGETS[sel.target_source as keyof typeof PAY_TARGETS]?.label ?? sel.target_source) : ""}
                {sel.cut_at ? ` · ${formatDateTime(sel.cut_at)}` : ""}{sel.cut_by ? ` · โดย ${sel.cut_by}` : ""}
              </div>
              {sel.status === "handoff" && <div className="mt-2 rounded bg-blue-50 px-2 py-1.5 text-xs text-blue-800">{PAY_TARGETS.payroll?.hint} <a className="underline" href="/payroll/payments">ไปหน้าเงินเดือน</a></div>}
            </>
          )}
          {mayManage && (
            <div className="mt-3 flex flex-wrap gap-2">
              {isCut && <button type="button" onClick={() => setAsk({ kind: "undo" })} className="rounded-md border border-red-200 px-3 py-1.5 text-red-700 hover:bg-red-50">ยกเลิกการตัดยอด</button>}
              {sel.status === "hidden" && <button type="button" onClick={() => setAsk({ kind: "unhide" })} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">เอากลับมา</button>}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-lg border border-slate-200 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">② เลือกรายการที่ตรงกับสลิป</span>
            <button type="button" onClick={() => setShowPicker(true)} className="text-xs text-blue-700 hover:underline">ดูบิลค้างทั้งหมด</button>
          </div>
          {candidates.length === 0 ? (
            <div className="rounded border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">ไม่มีรายการใกล้เคียง — กด "ดูบิลค้างทั้งหมด" หรือ "บันทึกเป็นรายจ่ายใหม่"</div>
          ) : (
            <div className="space-y-1.5">
              {candidates.map((c) => {
                const id = idOf(c);
                const on = chosenId === id;
                const src = CASHFLOW_SOURCE[c.source as keyof typeof CASHFLOW_SOURCE];
                const isSuggested = id === sel.target_id;
                const amtMatch = sel.amount != null && Math.abs(Number(sel.amount) - c.amount) < 0.011;
                return (
                  <label key={id} className={`flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 ${on ? "border-orange-300 bg-orange-50/50" : "border-slate-200 hover:bg-slate-50"}`}>
                    <input type="radio" className="mt-1" checked={on} onChange={() => setChosen((m) => ({ ...m, [sel.id]: id }))} disabled={!mayManage} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{c.ref} · {c.party}</span>
                      <span className="block text-xs text-slate-500">{src?.label ?? c.source} · ครบ {formatDate(c.date)} · <span className={amtMatch ? "text-emerald-700" : "text-amber-700"}>฿{money(c.amount)}{amtMatch ? " (ยอดตรง)" : ""}</span></span>
                    </span>
                    {isSuggested && <span className="whitespace-nowrap rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">ระบบเลือกให้</span>}
                    {c.href && <a href={c.href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-slate-400 hover:text-slate-700" title="เปิดรายการต้นทาง"><Icon value="i:external-link" size={14} title="เปิดรายการต้นทาง" /></a>}
                  </label>
                );
              })}
            </div>
          )}
          {mayManage && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy}
                onClick={() => chosenTarget ? setAsk({ kind: "confirm", target: chosenTarget }) : toast.warning("เลือกรายการที่จ่ายก่อน")}
                className="rounded-md px-3 py-1.5 text-white" style={{ background: "#E8590C" }}>
                {chosenTarget && chosenTarget.source === "payroll" ? "แนบสลิปเข้ารอบจ่าย" : "ยืนยันตัดยอด"}
              </button>
              <button type="button" onClick={() => setShowPicker(true)} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">เลือกรายการอื่น</button>
              <button type="button" onClick={() => setAsk({ kind: "hide" })} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">ไม่ใช่รายการบริษัท</button>
              <button type="button" onClick={() => { setExpenseLabel(sel.to_name || ""); setAsk({ kind: "new_expense" }); }} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">บันทึกเป็นรายจ่ายใหม่</button>
            </div>
          )}
        </section>
      )}
      <div className="text-[11px] text-slate-400">อัปโหลด {formatDateTime(sel.created_at)}{sel.created_by ? ` โดย ${sel.created_by}` : ""}{sel.undone_at ? ` · ยกเลิกการตัดเมื่อ ${formatDateTime(sel.undone_at)}${sel.undone_by ? ` โดย ${sel.undone_by}` : ""}` : ""}</div>
    </div>
  );

  // ข้อความกล่องยืนยัน
  const askView = (() => {
    if (!ask || !sel) return null;
    const amt = sel.amount != null ? `฿${money(sel.amount)}` : "-";
    if (ask.kind === "confirm") {
      const t = ask.target;
      const isPayroll = t.source === "payroll";
      const diff = sel.amount != null && Math.abs(Number(sel.amount) - t.amount) >= 0.011;
      return {
        title: isPayroll ? "แนบสลิปเข้ารอบจ่ายเงินเดือน?" : "ยืนยันตัดยอด?",
        message: (
          <div className="space-y-2 text-sm">
            <div>สลิป {amt} → <b>{t.ref} · {t.party}</b> (ค้าง ฿{money(t.amount)})</div>
            {diff && <div className="rounded bg-amber-50 px-2 py-1 text-amber-800">ยอดสลิปไม่เท่ากับยอดค้าง — ระบบจะบันทึกจ่ายตามยอดสลิป</div>}
            <div className="text-xs text-slate-500">{isPayroll ? PAY_TARGETS.payroll?.hint : "บันทึกจ่ายที่รายการต้นทาง + แนบสลิปให้ · ยกเลิกได้ภายหลัง (คืนยอด)"}</div>
          </div>
        ),
        confirmText: isPayroll ? "แนบสลิป" : "ตัดยอด", variant: "default" as const,
        run: () => act({ action: "confirm", target_id: idOf(t) }, isPayroll ? "แนบสลิปเข้ารอบจ่ายแล้ว" : "ตัดยอดแล้ว"),
      };
    }
    if (ask.kind === "undo") return {
      title: "ยกเลิกการตัดยอด?",
      message: (
        <div className="space-y-2 text-sm">
          <div>{sel.target_label} จะกลับเป็น "ค้างจ่าย" (คืนยอด {amt})</div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เหตุผล (ไม่บังคับ)" className="w-full rounded border border-slate-300 px-2 py-1.5" />
        </div>
      ),
      confirmText: "ยกเลิกการตัด", variant: "danger" as const,
      run: () => act({ action: "undo", reason }, "ยกเลิกการตัดยอดแล้ว คืนยอดค้างจ่ายให้"),
    };
    if (ask.kind === "hide") return {
      title: "ไม่ใช่รายการจ่ายของบริษัท?",
      message: (
        <div className="space-y-2 text-sm">
          <div>ซ่อนสลิป {amt} ออกจากรายการ (ไม่ตัดยอดอะไร · เอากลับมาได้)</div>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น โอนส่วนตัว (ไม่บังคับ)" className="w-full rounded border border-slate-300 px-2 py-1.5" />
        </div>
      ),
      confirmText: "ซ่อน", variant: "default" as const,
      run: () => act({ action: "hide", reason }, "ซ่อนสลิปแล้ว"),
    };
    if (ask.kind === "as_out") return { title: "ย้ายไปหาคู่เป็นเงินออก?", message: `ระบบจะหารายการต้องจ่ายที่ตรงกับยอด ${amt} ให้ (ยังไม่ตัดยอด · ต้องกดยืนยันอีกที)`, confirmText: "ย้ายไปหาคู่", variant: "default" as const, run: () => act({ action: "as_out" }, "ย้ายไปหาคู่แล้ว") };
    if (ask.kind === "unhide") return { title: "เอาสลิปกลับมา?", message: "สลิปจะกลับไปที่รายการรอยืนยันหรือหาคู่ไม่เจอ", confirmText: "เอากลับมา", variant: "default" as const, run: () => act({ action: "unhide" }, "เอากลับมาแล้ว") };
    return {
      title: "บันทึกเป็นรายจ่ายใหม่?",
      message: (
        <div className="space-y-2 text-sm">
          <div>สร้างรายจ่ายครั้งเดียว {amt} ในกระแสเงินสด แล้วติ๊กว่าจ่ายแล้วให้ (ยกเลิกได้)</div>
          <input value={expenseLabel} onChange={(e) => setExpenseLabel(e.target.value)} placeholder="ชื่อรายจ่าย" className="w-full rounded border border-slate-300 px-2 py-1.5" />
        </div>
      ),
      confirmText: "บันทึก", variant: "default" as const,
      run: () => act({ action: "new_expense", label: expenseLabel }, "บันทึกรายจ่ายใหม่ + ตัดยอดแล้ว"),
    };
  })();

  return (
    <div className="mx-auto max-w-6xl space-y-3 p-3 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-medium">ยืนยันการจ่ายจากสลิป</h1>
          <p className="text-xs text-slate-500">โอนแล้วแต่ระบบยังไม่ตัดยอด → อัปโหลดสลิป ระบบอ่านและหารายการที่จ่ายให้ · ตรงชัด{settings.autoCut ? "ตัดเอง" : "ก็ยังถามก่อน (ปิดตัดเองอยู่)"} · ไม่ชัวร์ถามเสมอ</p>
        </div>
        {mayManage && (
          <button type="button" onClick={() => setShowUpload(true)} className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-white" style={{ background: "#E8590C" }}>
            <Icon value="i:upload" size={16} /> อัปโหลดสลิป
          </button>
        )}
        {mayManage && <button type="button" onClick={() => setShowMail(true)} className="flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
          <Icon value="i:mail" size={16} /> ดึงเมล
        </button>}
        <button type="button" onClick={() => setShowSettings(true)} className="rounded-md border border-slate-300 p-2 text-slate-600 hover:bg-slate-50" aria-label="ตั้งค่า" title="ตั้งค่า">
          <Icon value="i:settings" size={16} title="ตั้งค่า" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {PAY_TABS.map((t) => tabBtn(t.key, t.label, counts[t.key] ?? 0))}
        {(counts.failed ?? 0) > 0 && <span className="rounded bg-red-50 px-1.5 py-0.5 text-[11px] text-red-700">ตัดไม่สำเร็จ {counts.failed}</span>}
        <span className="ml-auto flex gap-1.5">
          {tabBtn("hidden", "ซ่อนไว้", counts.hidden ?? 0, "text-xs")}
          {tabBtn("undone", "ยกเลิกแล้ว", counts.undone ?? 0, "text-xs")}
        </span>
      </div>

      {accounts.filter((a) => a.is_active).length === 0 && !loading && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          ยังไม่มีบัญชีธนาคารบริษัท — กด <button type="button" className="underline" onClick={() => setShowSettings(true)}>ตั้งค่า</button> เพื่อเพิ่ม ระบบจะรู้ว่าสลิปจ่ายจากบัญชีไหน
        </div>
      )}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className={`${mobileDetail ? "hidden" : "block"} border-slate-200 md:block md:border-r`}>{listPane}</div>
        <div className={`${mobileDetail ? "block" : "hidden"} md:block`}>{detailPane}</div>
      </div>

      {askView && (
        <ConfirmDialog open onClose={() => { if (!busy) { setAsk(null); setReason(""); } }} onConfirm={askView.run}
          title={askView.title} message={askView.message} confirmText={askView.confirmText} cancelText="ยกเลิก" variant={askView.variant} loading={busy} />
      )}
      {showUpload && (
        <UploadSlipsModal open onClose={() => { setShowUpload(false); load(tab); }}
          onGoTo={(id, status) => { setShowUpload(false); const t = PAY_TABS.find((x) => x.statuses.includes(status))?.key ?? "waiting"; setTab(t); setSelId(id); setMobileDetail(true); load(t); }} />
      )}
      {showMail && (
        <MailPullModal open onClose={() => { setShowMail(false); load(tab); }}
          onDone={() => { setShowMail(false); setTab("waiting"); load("waiting"); }} />
      )}
      {showSettings && <SettingsModal open onClose={() => { setShowSettings(false); load(tab); }} mayManage={mayManage} settings={settings} />}
      {showPicker && sel && (
        <PayablesPickerModal open onClose={() => setShowPicker(false)} slipAmount={sel.amount != null ? Number(sel.amount) : null}
          onPick={(p) => { setExtraTargets((m) => ({ ...m, [sel.id]: p })); setChosen((m) => ({ ...m, [sel.id]: p.id })); setShowPicker(false); }} />
      )}
      {showEdit && sel && (
        <EditReadModal open row={sel} accounts={accounts.filter((a) => a.is_active)} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); load(tab); }} />
      )}
    </div>
  );
}

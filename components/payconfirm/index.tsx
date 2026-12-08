"use client";
/**
 * PayConfirm — ยืนยันการจ่ายเงิน (สเปกการเงินข้อ 5 · หน้า /cashflow/payconfirm · หน้าตาตามภาพดีไซน์ 12)
 *   ไม่ใช้ Drawer (Patty ไม่เอา) · แท็บ รอคุณยืนยัน / ตัดอัตโนมัติแล้ว / หาคู่ไม่เจอ (+ แท็บเสริมใต้ปุ่ม ⋯)
 *   ซ้าย = การ์ดรายการสลิป · ขวา = ① สลิป/เมลที่ได้รับ ② บิลที่ตรงกับสลิป + ผลเช็ก + ถามบัญชีต้นทาง + บิลใกล้เคียง
 *   แถบแดง "เตือนล่วงหน้า" = เงินในบัญชีจะไม่พอวันหักอัตโนมัติ (/api/payconfirm/debit-watch · ไม่มีข้อมูล = ไม่โชว์)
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
import { HoverImage, HoverPreview } from "@/components/hover-image";
import { LoadingState, EmptyState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/date";
import { PAY_TABS, PAY_STATUS_LABEL, PAY_TARGETS, namesMatch, sameAmount, suggestFromAccounts, type PayMatchStatus, type PayTab, type PayCandidate, type PayConfirmSettings, type SlipGroupMember, type DebitWarning } from "@/lib/payconfirm";
import { COMPANY_COLORS, type PayRow, type BankAccount, type Payable, baht, bankShort, whenLabel, readJson } from "./shared";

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
  | { kind: "as_out" }
  | { kind: "set_from"; account: BankAccount };

/** 3 แท็บหลักตามภาพ · ที่เหลือ (เงินเข้า / ซ่อนไว้ / ยกเลิกแล้ว) อยู่ใต้ปุ่ม ⋯ */
const MAIN_TABS: PayTab[] = ["waiting", "done", "not_found"];
const EXTRA_TABS: { key: ListTab; label: string }[] = [
  { key: "incoming", label: PAY_TABS.find((t) => t.key === "incoming")?.label ?? "เงินเข้า" },
  { key: "hidden", label: "ซ่อนไว้" },
  { key: "undone", label: "ยกเลิกแล้ว" },
];

const TONE: Record<string, string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  neutral: "bg-slate-50 text-slate-600 border-slate-200",
  accent: "bg-blue-50 text-blue-700 border-blue-200",
};
/** จุดสีหน้าแถว (ภาพ 12: เหลือง = รอ · แดง = หักไม่สำเร็จ) */
const DOT: Record<string, string> = { success: "bg-emerald-500", warning: "bg-amber-500", danger: "bg-red-600", neutral: "bg-slate-400", accent: "bg-blue-500" };

/** ป้ายที่มา (ข้อ 5.2: เมล / LINE / แนบ / สเตทเมนต์ เป็นไอคอนเส้น) */
const CHANNEL: Record<string, { icon: string; label: string; source: string; cls: string }> = {
  upload: { icon: "i:paperclip", label: "แนบสลิป", source: "สลิปที่แนบในระบบ", cls: "bg-slate-100 text-slate-700" },
  email: { icon: "i:mail", label: "จากเมล", source: "เมลแจ้งโอนจากธนาคาร", cls: "bg-blue-50 text-blue-700" },
  line: { icon: "i:message-circle", label: "จากกลุ่ม LINE", source: "สลิปในกลุ่ม LINE รับสลิป", cls: "bg-emerald-50 text-emerald-700" },
  statement: { icon: "i:credit-card", label: "จากสเตทเมนต์", source: "รายการในสเตทเมนต์", cls: "bg-violet-50 text-violet-700" },
};
const GREEN = "#1F6B3A";
const NAVY = "#1E3A6E";

export function StatusBadge({ status }: { status: PayMatchStatus }) {
  const s = PAY_STATUS_LABEL[status];
  return <span className={`whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] ${TONE[s.tone]}`}>{s.label}</span>;
}

export function AccountChip({ acc }: { acc: BankAccount | undefined }) {
  if (!acc) return <span className="rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-[11px] text-slate-500">ยังไม่รู้บัญชีต้นทาง</span>;
  const color = COMPANY_COLORS[acc.company_code] ?? "#64748b";
  return <span className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] text-white" style={{ background: color }}>{acc.label}</span>;
}

/** ป้ายเลขในวงกลม ① ② */
const Num = ({ n }: { n: number }) => <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-500 text-[10px] leading-none">{n}</span>;

export function PayConfirmPage() {
  const { can, permsReady } = useAuth();
  const mayView = can("cashflow.view") || can("cashflow.manage");
  const mayManage = can("cashflow.manage");
  const toast = useToast();

  const [tab, setTab] = useState<ListTab>("waiting");
  const [rows, setRows] = useState<PayRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [members, setMembers] = useState<SlipGroupMember[]>([]);
  const [warnings, setWarnings] = useState<DebitWarning[]>([]);
  const [settings, setSettings] = useState<PayConfirmSettings>({ autoCut: false });
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [selId, setSelId] = useState<string | null>(null);
  const [mobileDetail, setMobileDetail] = useState(false);
  const [showMoreTabs, setShowMoreTabs] = useState(false);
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

  // สมาชิกกลุ่มรับสลิป (เสนอบัญชีต้นทาง) + เตือนเงินไม่พอวันตัด — โหลดแยก ไม่ถ่วงรายการสลิป · พังก็ไม่กระทบหน้า
  const loadSide = useCallback(async () => {
    const [m, w] = await Promise.all([
      apiFetch("/api/payconfirm/members").then(readJson).catch(() => ({} as Record<string, unknown>)),
      apiFetch("/api/payconfirm/debit-watch").then(readJson).catch(() => ({} as Record<string, unknown>)),
    ]);
    setMembers(((m as { data?: unknown }).data ?? []) as SlipGroupMember[]);
    setWarnings(((w as { warnings?: unknown }).warnings ?? []) as DebitWarning[]);
  }, []);

  useEffect(() => { if (permsReady && mayView) load(tab, false); }, [permsReady, mayView, tab, load]);
  useEffect(() => { if (permsReady && mayView) loadSide(); }, [permsReady, mayView, loadSide]);

  const sel = useMemo(() => rows.find((r) => r.id === selId) ?? null, [rows, selId]);
  const accOf = useCallback((id: string | null) => accounts.find((a) => a.id === id), [accounts]);
  const activeAccounts = useMemo(() => accounts.filter((a) => a.is_active), [accounts]);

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

  /** ตั้งบัญชีต้นทางของสลิป (ตอบ "ใช่ ยืนยัน") — แก้ผลอ่านช่องเดียว ระบบหาคู่ใหม่ · ย้อนกลับได้ */
  const setFromAccount = async (account: BankAccount) => {
    if (!sel) return;
    const id = sel.id, prev = sel.from_account_id;
    const patch = async (v: string | null) => {
      const res = await apiFetch(`/api/payconfirm/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ from_account_id: v }) });
      const j = await readJson(res);
      if (!res.ok || j.error) throw new Error(String(j.error || "บันทึกไม่สำเร็จ"));
    };
    setBusy(true);
    try {
      await patch(account.id);
      toast.undo(`ตั้งบัญชีต้นทางเป็น ${account.label} แล้ว`, async () => {
        try { await patch(prev); toast.success("ย้อนกลับแล้ว"); load(tab); } catch (e) { toast.error((e as Error).message); }
      });
      setAsk(null);
      await load(tab);
    } catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  };

  if (permsReady && !mayView) return <AccessDenied message="หน้านี้ต้องมีสิทธิ์ดูกระแสเงินสด" />;

  const pickTab = (key: ListTab) => { setTab(key); setMobileDetail(false); };
  const mainTab = (key: PayTab) => {
    const def = PAY_TABS.find((t) => t.key === key)!;
    const on = tab === key;
    return (
      <button key={key} type="button" onClick={() => pickTab(key)}
        className={`min-h-[44px] rounded-full border px-4 text-sm font-medium md:min-h-[40px] ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
        {def.label} {counts[key] ?? 0}
      </button>
    );
  };
  const extraOn = EXTRA_TABS.some((t) => t.key === tab);

  // ── ซ้าย: การ์ดรายการสลิป
  const listPane = (
    <div className="space-y-2 p-2">
      {loading ? <LoadingState rows={4} /> : loadErr ? (
        <div className="p-4 text-sm text-red-700">{loadErr} <button type="button" className="underline" onClick={() => load(tab)}>ลองใหม่</button></div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Icon value="i:receipt" size={28} />} title={tab === "waiting" ? "ไม่มีสลิปรอยืนยัน" : "ยังไม่มีรายการในแท็บนี้"}
          hint={tab === "waiting" ? "กด \"อัปโหลดสลิป\" เพื่อให้ระบบอ่านสลิปและหารายการที่จ่าย" : undefined} />
      ) : rows.map((r) => {
        const ch = CHANNEL[r.channel] ?? CHANNEL.upload;
        const st = PAY_STATUS_LABEL[r.status];
        const from = accOf(r.from_account_id);
        const fromTxt = from ? bankShort(from.bank_name) || from.label : bankShort(r.from_bank) || "ไม่ระบุ";
        const toTxt = bankShort(r.to_bank) || "ไม่ระบุ";
        const on = r.id === selId;
        return (
          <button key={r.id} type="button" onClick={() => { setSelId(r.id); setMobileDetail(true); }}
            className={`flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition ${on ? "border-slate-800 bg-slate-50 ring-1 ring-slate-800" : "border-transparent hover:border-slate-200 hover:bg-slate-50"}`}>
            <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[st.tone]}`} aria-hidden />
            <HoverImage url={r.slip_mime.startsWith("image/") ? r.slip_url : null} size={40} previewSize={360} rounded="rounded-md" fallback={<Icon value="i:file-invoice" size={18} />} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">สลิป → {r.to_name || r.target_label || r.file_name || "ยังไม่รู้ปลายทาง"}</span>
              <span className="block truncate text-xs text-slate-500">{fromTxt} → {toTxt} · {st.label}</span>
              <span className={`mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${ch.cls}`}><Icon value={ch.icon} size={12} title={ch.label} />{ch.label}</span>
            </span>
            <span className="whitespace-nowrap font-semibold">{r.amount != null ? baht(r.amount) : "-"}</span>
          </button>
        );
      })}
    </div>
  );

  const isOpen = sel && ["waiting", "not_found", "failed", "undone"].includes(sel.status);
  const isCut = sel && ["auto_done", "confirmed", "handoff"].includes(sel.status);

  // ผลเช็กสลิปกับบิลที่เลือก (ภาพ 12: ✓ ยอดตรง · ! ชื่อผู้รับไม่ตรง ("A" ≠ "B"))
  const checks: { ok: boolean; text: string }[] = [];
  if (sel && chosenTarget) {
    if (sel.amount != null) {
      checks.push(sameAmount(Number(sel.amount), chosenTarget.amount)
        ? { ok: true, text: "ยอดตรง" }
        : { ok: false, text: `ยอดไม่ตรง (สลิป ${baht(sel.amount)} ≠ บิล ${baht(chosenTarget.amount)})` });
    }
    const nameOk = "nameMatch" in chosenTarget ? chosenTarget.nameMatch : !!sel.to_name && (namesMatch(sel.to_name, chosenTarget.party) || namesMatch(sel.to_name, chosenTarget.ref));
    checks.push(!sel.to_name ? { ok: false, text: "สลิปไม่มีชื่อผู้รับ — ตรวจชื่อเองก่อนตัด" }
      : nameOk ? { ok: true, text: "ชื่อผู้รับตรง" }
      : { ok: false, text: `ชื่อผู้รับไม่ตรง ("${sel.to_name}" ≠ "${chosenTarget.party}")` });
  }
  const bankMatchesBill = !!(sel?.to_bank && chosenTarget && (namesMatch(sel.to_bank, chosenTarget.party) || namesMatch(sel.to_bank, chosenTarget.ref)));

  // ถามบัญชีต้นทาง (แทนบอท LINE ที่ยังไม่มี OA) — ผู้ส่งเป็นสมาชิกกลุ่ม + ติ๊กบัญชีไว้ + สลิปยังไม่รู้บัญชี
  const sugg = sel ? suggestFromAccounts(sel.created_by, members, activeAccounts.map((a) => a.id)) : { member: null, accountIds: [] as string[] };
  const senderName = sugg.member?.name ? `คุณ${sugg.member.name.replace(/^คุณ/, "")}` : sel?.created_by || "";
  const askAccounts = sel && isOpen && mayManage && !sel.from_account_id ? sugg.accountIds.map((id) => accOf(id)).filter((a): a is BankAccount => !!a) : [];

  const detailPane = !sel ? (
    <div className="p-6 text-sm text-slate-500">เลือกสลิปทางซ้ายเพื่อดูรายละเอียด</div>
  ) : (
    <div className="space-y-3 p-4 text-sm">
      <button type="button" className="flex min-h-[44px] items-center gap-1 text-slate-600 md:hidden" onClick={() => setMobileDetail(false)}>
        <Icon value="i:arrow-left" size={16} /> กลับไปรายการสลิป
      </button>

      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-full border px-3 py-1 text-xs font-medium ${TONE[PAY_STATUS_LABEL[sel.status].tone]}`}>{PAY_STATUS_LABEL[sel.status].label}</span>
        <span className="text-xs text-slate-500">{whenLabel(sel.created_at)}</span>
      </div>
      <div className="text-xs text-slate-500">
        {sel.channel === "email" ? `${CHANNEL.email.source}${sel.mail_box ? ` · ${sel.mail_box}` : ""}` : (CHANNEL[sel.channel] ?? CHANNEL.upload).source}{senderName ? ` · ${senderName}` : ""}
      </div>

      {/* ① สลิป/เมลที่ได้รับ · ② บิลที่ตรงกับสลิป */}
      <div className="grid gap-3 md:grid-cols-2">
        <section className="flex gap-3 rounded-xl bg-slate-100 p-3">
          {sel.slip_url && sel.slip_mime.startsWith("image/") ? (
            <HoverPreview url={sel.slip_url} previewW={520}>
              <a href={sel.slip_url} target="_blank" rel="noreferrer" title="กดดูเต็มจอ" className="block h-[112px] w-[84px] shrink-0 overflow-hidden rounded-md border border-slate-200 bg-white">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={sel.slip_url} alt="สลิป" className="h-full w-full object-cover" />
              </a>
            </HoverPreview>
          ) : sel.slip_url ? (
            <a href={sel.slip_url} target="_blank" rel="noreferrer" className="flex h-[112px] w-[84px] shrink-0 flex-col items-center justify-center rounded-md border border-slate-200 bg-white text-xs text-slate-500">
              <Icon value="i:file-text" size={22} />เปิดไฟล์
            </a>
          ) : (
            <div className="flex h-[112px] w-[84px] shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-slate-300 bg-white text-[11px] text-slate-400">
              <Icon value={sel.channel === "email" ? "i:mail" : "i:photo"} size={20} />{sel.channel === "email" ? "เมล" : "ไม่มีรูป"}
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-slate-600"><Num n={1} /> {sel.channel === "email" ? "เมลที่ได้รับ" : "สลิป/เมลที่ได้รับ"}</div>
            <div className="text-xl font-bold">{sel.amount != null ? baht(sel.amount) : "ยังไม่มียอด"}</div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[11px] font-medium text-white">ต้นทาง: {accOf(sel.from_account_id) ? bankShort(accOf(sel.from_account_id)!.bank_name) || accOf(sel.from_account_id)!.label : bankShort(sel.from_bank) || "ไม่ระบุ"}</span>
              <Icon value="i:chevron-right" size={14} />
              <span className="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" style={{ background: NAVY }}>{bankShort(sel.to_bank) || "ไม่ระบุ"}</span>
            </div>
            <div className="truncate">{sel.to_name || "ไม่รู้ชื่อปลายทาง"}</div>
            <div className="text-xs text-slate-500">{accOf(sel.from_account_id) ? `โอนจาก ${accOf(sel.from_account_id)!.label}` : "ยังไม่รู้บัญชีบริษัทที่โอน"}</div>
            <div className="text-xs text-slate-500">{sel.paid_at ? formatDateTime(sel.paid_at) : "ไม่รู้เวลาโอน"}{sel.ref_no ? ` · อ้างอิง ${sel.ref_no}` : ""}</div>
            {bankMatchesBill && <div className="flex items-center gap-1 text-xs font-medium text-emerald-700">ธนาคารปลายทางตรงกับบิล <Icon value="i:check" size={12} /></div>}
            {mayManage && isOpen && (
              <button type="button" onClick={() => setShowEdit(true)} className="flex min-h-[32px] items-center gap-1 text-xs text-blue-700 hover:underline">
                <Icon value="i:pencil" size={13} /> แก้ผลอ่าน
              </button>
            )}
          </div>
        </section>

        <section className="flex gap-3 rounded-xl bg-amber-50/70 p-3">
          <div className="flex h-[112px] w-[84px] shrink-0 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-amber-200 bg-white text-[11px] text-slate-400">
            <Icon value="i:file-invoice" size={20} />ไม่มีรูปบิล
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 text-xs text-slate-600"><Num n={2} /> {isCut ? "รายการที่ตัดยอด" : "บิลที่ตรงกับสลิป"}</div>
            {isCut ? (
              <>
                <div className="font-bold">{sel.target_label}</div>
                <div className="text-xs text-slate-500">
                  {sel.target_source ? (PAY_TARGETS[sel.target_source as keyof typeof PAY_TARGETS]?.label ?? sel.target_source) : ""}
                  {sel.cut_at ? ` · ${formatDateTime(sel.cut_at)}` : ""}{sel.cut_by ? ` · โดย ${sel.cut_by}` : ""}
                </div>
              </>
            ) : chosenTarget ? (
              <>
                <div className="text-xl font-bold">{baht(chosenTarget.amount)}</div>
                <div className="font-semibold">{chosenTarget.party}</div>
                <div className="text-xs text-slate-500">{chosenTarget.ref} · ครบ {formatDate(chosenTarget.date)}</div>
              </>
            ) : (
              <div className="text-xs text-slate-500">{sel.status === "incoming" ? "เงินเข้า — ไม่จับคู่กับรายการต้องจ่าย" : sel.status === "hidden" ? "ซ่อนไว้ว่าไม่ใช่รายการจ่ายของบริษัท" : "ยังไม่ได้เลือกบิล — เลือกจากรายการด้านล่าง"}</div>
            )}
          </div>
        </section>
      </div>

      {checks.length > 0 && !isCut && (
        <div className="space-y-1 text-sm">
          {checks.map((c) => (
            <div key={c.text} className={`flex items-center gap-1.5 ${c.ok ? "text-emerald-700" : "font-medium text-red-700"}`}>
              {c.ok ? <Icon value="i:check" size={14} /> : <span className="w-[14px] text-center font-bold">!</span>}{c.text}
            </div>
          ))}
        </div>
      )}
      {sel.error && <div className="rounded border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-700">{sel.error}</div>}
      {!chosenTarget && sel.match_reason && !isCut && <div className="text-xs text-slate-500">ผลเช็ก: {sel.match_reason}</div>}

      {sel.channel === "email" && (
        <details className="rounded border border-slate-200 text-xs">
          <summary className="flex min-h-[36px] cursor-pointer items-center gap-1.5 px-2 py-1.5 text-slate-600"><Icon value="i:mail" size={14} /><span className="min-w-0 flex-1 truncate">{sel.mail_subject || "(ไม่มีหัวเรื่อง)"}</span></summary>
          <div className="space-y-1 border-t border-slate-100 px-2 py-1.5">
            <div className="text-slate-500">จาก {sel.mail_from} · กล่อง {sel.mail_box}</div>
            <div className="max-h-60 overflow-auto whitespace-pre-wrap break-words text-slate-700">{sel.mail_body || "(ไม่มีเนื้อความ)"}</div>
          </div>
        </details>
      )}

      {/* ถามบัญชีต้นทาง (จากบัญชีที่สมาชิกกลุ่มติ๊กไว้ · ข้อ 5.4 แบบในหน้าเว็บ — บอท LINE ยังไม่มี OA) */}
      {askAccounts.length > 0 && (
        <section className="space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-3">
          <div className="flex items-start gap-1.5 text-sm" style={{ color: NAVY }}>
            <Icon value="i:building-bank" size={16} />
            <span>{askAccounts.length === 1
              ? `ถาม${senderName}: "จับคู่ให้แล้วว่าจ่ายจาก ${askAccounts[0].label} ใช่ไหม?"`
              : `${senderName} ใช้หลายบัญชี — จ่ายจากบัญชีไหน?`}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {askAccounts.map((a) => (
              <button key={a.id} type="button" disabled={busy} onClick={() => setAsk({ kind: "set_from", account: a })}
                className="flex min-h-[44px] items-center gap-1 rounded-full px-4 text-sm font-medium text-white md:min-h-[36px]" style={{ background: NAVY }}>
                <Icon value="i:check" size={14} /> {askAccounts.length === 1 ? "ใช่ ยืนยัน " : ""}{a.label}
              </button>
            ))}
            <button type="button" onClick={() => setShowEdit(true)} className="min-h-[44px] rounded-full border bg-white px-4 text-sm md:min-h-[36px]" style={{ borderColor: NAVY, color: NAVY }}>
              ไม่ใช่ เลือกบัญชีอื่น
            </button>
          </div>
        </section>
      )}

      {/* ปุ่มหลัก */}
      {sel.status === "incoming" ? (
        mayManage && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setAsk({ kind: "as_out" })} className="min-h-[44px] rounded-md border border-slate-300 px-4 hover:bg-slate-50">จริง ๆ เป็นเงินออก · หาคู่</button>
            <button type="button" onClick={() => setAsk({ kind: "hide" })} className="min-h-[44px] rounded-md border border-slate-300 px-4 hover:bg-slate-50">ซ่อน</button>
          </div>
        )
      ) : isCut || sel.status === "hidden" ? (
        <>
          {sel.status === "handoff" && <div className="rounded bg-blue-50 px-2 py-1.5 text-xs text-blue-800">{PAY_TARGETS.payroll?.hint} <a className="underline" href="/payroll/payments">ไปหน้าเงินเดือน</a></div>}
          {mayManage && (
            <div className="flex flex-wrap gap-2">
              {isCut && <button type="button" onClick={() => setAsk({ kind: "undo" })} className="min-h-[44px] rounded-md border border-red-200 px-4 text-red-700 hover:bg-red-50">ยกเลิกการตัดยอด</button>}
              {sel.status === "hidden" && <button type="button" onClick={() => setAsk({ kind: "unhide" })} className="min-h-[44px] rounded-md border border-slate-300 px-4 hover:bg-slate-50">เอากลับมา</button>}
            </div>
          )}
        </>
      ) : (
        <>
          {mayManage && (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy}
                onClick={() => chosenTarget ? setAsk({ kind: "confirm", target: chosenTarget }) : toast.warning("เลือกบิลที่จ่ายก่อน")}
                className="min-h-[44px] rounded-md px-4 font-medium text-white disabled:opacity-60" style={{ background: GREEN }}>
                {chosenTarget && chosenTarget.source === "payroll" ? "แนบสลิปเข้ารอบจ่าย" : `ยืนยัน ตัดยอด${sel.amount != null ? ` ${baht(sel.amount)}` : ""}`}
              </button>
              <button type="button" onClick={() => setAsk({ kind: "hide" })} className="min-h-[44px] rounded-md border border-slate-300 bg-white px-4 hover:bg-slate-50">ไม่ใช่รายการจ่ายของบริษัท</button>
            </div>
          )}

          <section className="rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">บิลที่ใกล้เคียงสลิปใบนี้ (ระบบเรียงให้)</span>
              <button type="button" onClick={() => setShowPicker(true)} className="flex min-h-[40px] items-center gap-1 rounded-md border px-3 text-xs font-medium" style={{ borderColor: NAVY, color: NAVY }}>
                <Icon value="i:search" size={14} /> ดูบิลค้างทั้งหมด
              </button>
            </div>
            {candidates.length === 0 ? (
              <div className="rounded border border-dashed border-slate-300 p-3 text-center text-xs text-slate-500">ไม่มีบิลใกล้เคียง — กด &quot;ดูบิลค้างทั้งหมด&quot; หรือ &quot;บันทึกเป็นรายจ่ายใหม่&quot;</div>
            ) : (
              <div className="space-y-1.5">
                {candidates.map((c) => {
                  const id = idOf(c);
                  const on = chosenId === id;
                  const isSuggested = id === sel.target_id;
                  return (
                    <label key={id} className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 ${on ? "border-emerald-700 bg-emerald-50" : "border-slate-200 hover:bg-slate-50"}`}>
                      <input type="radio" checked={on} onChange={() => setChosen((m) => ({ ...m, [sel.id]: id }))} disabled={!mayManage} className="accent-emerald-700" />
                      <span className="min-w-0 flex-1 truncate">
                        {c.party}<span className="text-slate-500"> · {c.ref} · ครบ {formatDate(c.date)}</span>
                        {isSuggested && <span className="ml-1.5 text-xs font-semibold text-emerald-700">ระบบจับคู่ให้</span>}
                      </span>
                      <span className="whitespace-nowrap font-semibold">{baht(c.amount)}</span>
                      {c.href && <a href={c.href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="text-slate-400 hover:text-slate-700" title="เปิดรายการต้นทาง"><Icon value="i:external-link" size={14} title="เปิดรายการต้นทาง" /></a>}
                    </label>
                  );
                })}
              </div>
            )}
            {mayManage && (
              <div className="mt-2 text-right">
                <button type="button" onClick={() => { setExpenseLabel(sel.to_name || ""); setAsk({ kind: "new_expense" }); }} className="min-h-[36px] text-xs text-blue-700 hover:underline">ไม่มีในรายการ · บันทึกเป็นรายจ่ายใหม่</button>
              </div>
            )}
          </section>
        </>
      )}
      <div className="text-[11px] text-slate-400">อัปโหลด {formatDateTime(sel.created_at)}{sel.created_by ? ` โดย ${sel.created_by}` : ""}{sel.undone_at ? ` · ยกเลิกการตัดเมื่อ ${formatDateTime(sel.undone_at)}${sel.undone_by ? ` โดย ${sel.undone_by}` : ""}` : ""}</div>
    </div>
  );

  // ข้อความกล่องยืนยัน
  const askView = (() => {
    if (!ask || !sel) return null;
    const amt = sel.amount != null ? baht(sel.amount) : "-";
    if (ask.kind === "confirm") {
      const t = ask.target;
      const isPayroll = t.source === "payroll";
      const diff = sel.amount != null && !sameAmount(Number(sel.amount), t.amount);
      return {
        title: isPayroll ? "แนบสลิปเข้ารอบจ่ายเงินเดือน?" : "ยืนยันตัดยอด?",
        message: (
          <div className="space-y-2 text-sm">
            <div>สลิป {amt} → <b>{t.ref} · {t.party}</b> (ค้าง {baht(t.amount)})</div>
            {diff && <div className="rounded bg-amber-50 px-2 py-1 text-amber-800">ยอดสลิปไม่เท่ากับยอดค้าง — ระบบจะบันทึกจ่ายตามยอดสลิป</div>}
            {checks.filter((c) => !c.ok).map((c) => <div key={c.text} className="rounded bg-red-50 px-2 py-1 text-red-700">{c.text}</div>)}
            <div className="text-xs text-slate-500">{isPayroll ? PAY_TARGETS.payroll?.hint : "บันทึกจ่ายที่รายการต้นทาง + แนบสลิปให้ · ยกเลิกได้ภายหลัง (คืนยอด)"}</div>
          </div>
        ),
        confirmText: isPayroll ? "แนบสลิป" : "ตัดยอด", variant: "default" as const,
        run: () => act({ action: "confirm", target_id: idOf(t) }, isPayroll ? "แนบสลิปเข้ารอบจ่ายแล้ว" : "ตัดยอดแล้ว"),
      };
    }
    if (ask.kind === "set_from") return {
      title: "ตั้งบัญชีต้นทางของสลิปนี้?",
      message: `สลิป ${amt} จ่ายจาก ${ask.account.label} · ย้อนกลับได้จากแจ้งผล หรือแก้ภายหลังที่ "แก้ผลอ่าน"`,
      confirmText: "ใช่ ยืนยัน", variant: "default" as const,
      run: () => setFromAccount(ask.account),
    };
    if (ask.kind === "undo") return {
      title: "ยกเลิกการตัดยอด?",
      message: (
        <div className="space-y-2 text-sm">
          <div>{sel.target_label} จะกลับเป็น &quot;ค้างจ่าย&quot; (คืนยอด {amt})</div>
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

  const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

  return (
    <div className="mx-auto max-w-6xl space-y-3 p-3 md:p-5">
      {/* หัวหน้า (ภาพ 12) */}
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: GREEN }}><Icon value="i:check" size={26} /></span>
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold">ยืนยันการจ่ายเงิน</h1>
          <p className="text-xs text-slate-500">ตรงชัดเจนระบบตัดให้ · ไม่ชัวร์ถามก่อน{!settings.autoCut && <span className="text-slate-400"> (ตอนนี้ปิดตัดเอง — ถามทุกใบ)</span>}</p>
        </div>
        <div className="flex items-center gap-2">
          {mayManage && (
            <button type="button" onClick={() => setShowUpload(true)} className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white hover:bg-slate-800">
              <Icon value="i:upload" size={16} /> อัปโหลดสลิป
            </button>
          )}
          {mayManage && (
            <button type="button" onClick={() => setShowMail(true)} className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50">
              <Icon value="i:refresh" size={16} /> ดึงเมล
            </button>
          )}
          <button type="button" onClick={() => setShowSettings(true)} className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" aria-label="ตั้งค่า" title="ตั้งค่า">
            <Icon value="i:settings" size={18} title="ตั้งค่า" />
          </button>
        </div>
      </div>

      {/* เตือนล่วงหน้า — เงินในบัญชีจะไม่พอวันหักอัตโนมัติ (ข้อมูลจริงเท่านั้น · ไม่มี = ไม่โชว์) */}
      {warnings.map((w) => (
        <div key={`${w.accountId}-${w.date}-${w.label}`} className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800" title={`งวด: ${w.label} · ยอดคาดว่าเหลือ = ยอดตั้งต้นที่ผูกบัญชีนี้ − งวดหักอัตโนมัติก่อนหน้า (ไม่รวมรายจ่ายอื่นที่ไม่ได้ผูกบัญชี)`}>
          <Icon value="i:alert-triangle" size={16} />
          <span><b>เตือนล่วงหน้า</b> <span className="ml-1">บัญชี {w.accountLabel} วันตัด {ddmm(w.date)} ต้องมี {baht(w.need)} แต่คาดว่าเหลือ {baht(w.expected)} · เติมก่อนวันตัดกันค่าปรับ</span></span>
        </div>
      ))}

      {/* แท็บ */}
      <div className="flex flex-wrap items-center gap-2">
        {MAIN_TABS.map(mainTab)}
        {(counts.failed ?? 0) > 0 && <span className="rounded-full bg-red-50 px-2 py-1 text-xs text-red-700">หักไม่สำเร็จ {counts.failed}</span>}
        <button type="button" onClick={() => setShowMoreTabs((v) => !v)} aria-label="แท็บอื่น" title="แท็บอื่น"
          className={`flex h-11 w-11 items-center justify-center rounded-full border md:h-10 md:w-10 ${extraOn ? "border-slate-900 text-slate-900" : "border-slate-300 bg-white text-slate-500 hover:bg-slate-50"}`}>
          <Icon value="i:dots-vertical" size={16} title="แท็บอื่น" />
        </button>
        {(showMoreTabs || extraOn) && EXTRA_TABS.map((t) => (
          <button key={t.key} type="button" onClick={() => pickTab(t.key)}
            className={`min-h-[44px] rounded-full border px-3 text-xs md:min-h-[36px] ${tab === t.key ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
            {t.label} {counts[t.key] ?? 0}
          </button>
        ))}
      </div>

      {activeAccounts.length === 0 && !loading && (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          ยังไม่มีบัญชีธนาคารบริษัท — กด <button type="button" className="underline" onClick={() => setShowSettings(true)}>ตั้งค่า</button> เพื่อเพิ่ม ระบบจะรู้ว่าสลิปจ่ายจากบัญชีไหน
        </div>
      )}

      <div className="gap-4 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:items-start">
        <div className={`${mobileDetail ? "hidden" : "block"} rounded-xl border border-slate-200 bg-white md:block`}>{listPane}</div>
        <div className={`${mobileDetail ? "block" : "hidden"} rounded-xl border border-slate-200 bg-white md:block`}>{detailPane}</div>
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
      {showSettings && <SettingsModal open onClose={() => { setShowSettings(false); load(tab); loadSide(); }} mayManage={mayManage} settings={settings} />}
      {showPicker && sel && (
        <PayablesPickerModal open onClose={() => setShowPicker(false)} slipAmount={sel.amount != null ? Number(sel.amount) : null}
          onPick={(p) => { setExtraTargets((m) => ({ ...m, [sel.id]: p })); setChosen((m) => ({ ...m, [sel.id]: p.id })); setShowPicker(false); }} />
      )}
      {showEdit && sel && (
        <EditReadModal open row={sel} accounts={activeAccounts} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); load(tab); }} />
      )}
    </div>
  );
}

"use client";

// ============================================================
// 🎁 คำสั่งพิเศษ & การ์ด — /order-ops/instructions (แอป ช่องทางขาย/ออเดอร์ออนไลน์)
// รวมกับหน้าเขียนการ์ดของขวัญแล้ว (2026-11-25) — ส่วนงานเข้า/การ์ด/แม่แบบ มาจาก ../gift-panels
// ห่อของขวัญ · การ์ด · สลักชื่อ (พิมพ์ใบสลัก) · แก้ไซส์ · แท็บ "รอของ"
// ย้ายจากแอปเก่า order-instruction-manager (2026-11-24 · ช่วงทดลอง ยังไม่ย้ายข้อมูลจริง)
// API /api/order-ops · กติกา lib/order-ops · ชิ้นส่วนร่วม ./shared
// ============================================================

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PlaygroundShell, usePhoneBottomBarOverride } from "@/components/playground-shell";
import { Popover } from "@/components/popover";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { LoadingState, ErrorState } from "@/components/state-views";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { Pager } from "@/components/pager";
import { StatFilterCards } from "@/components/stat-filter-cards";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { useMediaQuery } from "@/lib/use-media-query";
import { INSTRUCTION_STATUS, commandSummary, invalidEngraveChars } from "@/lib/order-ops";
import {
  Field, HistoryList, OptionsManager, OrderNoField, Pill, SkuField, TrashToggle, TrialBanner, TrialPill,
  fmtDate, inputCls, opsJson, useOpsOptions, type OrderHit,
} from "../shared";
import type { Ins, InsPrefill } from "../instruction-form";
import { PlatformOrderPicker } from "@/components/platform-order-picker";
import Link from "next/link";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ExpandableText } from "@/components/expandable-text";
import { useT } from "@/components/i18n";
import nextDynamic from "next/dynamic";
// หน้าตั้งค่า (แม่แบบ/ตัวออกแบบการ์ด/ย้ายข้อมูล …) โหลดเฉพาะตอนเปิดแท็บตั้งค่า — หน้างานพิเศษไม่ต้องลากโค้ดก้อนนี้มาด้วย
const InstructionSettings = nextDynamic(() => import("../instruction-settings").then((m) => m.InstructionSettings), { ssr: false, loading: () => <LoadingState /> });
const PopLoading = () => <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/10"><LoadingState /></div>;
const InstructionForm = nextDynamic(() => import("../instruction-form").then((m) => m.InstructionForm), { ssr: false, loading: PopLoading });
const EngraveSettings = nextDynamic(() => import("../instruction-form").then((m) => m.EngraveSettings), { ssr: false, loading: PopLoading });
const ChatCaptureReview = nextDynamic(() => import("../chat-capture-review").then((m) => m.ChatCaptureReview), { ssr: false, loading: PopLoading });
import { usePullAll } from "@/app/master/platform-orders/use-pull-all";
import { CardDesignModal, GIFT_INBOX_TABS, GiftInbox, InstructionTrash, type GiftCounts, type GiftInboxKind, type GiftInboxTab } from "../gift-panels";

type Summary = { todo?: number; engrave?: number; waiting?: number; done_today?: number; trial?: number; trial_mode?: number };

const PLATFORMS = ["Shopee", "Lazada", "TikTok", "LINE", "Facebook", "IG", "เว็บไซต์", "อื่นๆ"];

export default function InstructionsPage() {
  const { permsReady } = useAuth();
  const canView = usePermission("order_ops.view");
  const t = useT();
  return (
    <PlaygroundShell>
      <div className="mx-auto w-full max-w-7xl px-3 py-3 sm:px-4">
        {!permsReady ? <LoadingState label={t("กำลังตรวจสิทธิ์…", "Checking permissions…")} />
          : !canView ? <AccessDenied message={t("หน้านี้สำหรับผู้มีสิทธิ์ดูงานหลังขาย (order_ops.view)", "This page needs after-sales view permission (order_ops.view)")} />
          : <Suspense fallback={<LoadingState />}><Body /></Suspense>}
      </div>
    </PlaygroundShell>
  );
}

// หน้ารวม "คำสั่งพิเศษ & การ์ด" — 4 ส่วน ?s= (เจ้าของเลือก 2026-11-25: รวมงานเข้า + คำสั่งพิเศษเป็นรายการเดียว)
//   inbox งานพิเศษ (1 แถว = 1 ออเดอร์ · การ์ดไม่ผูกออเดอร์ = ปุ่ม "ออกแบบการ์ด" ?design=1 · ?tab= สถานะงาน · ?kind= ชนิด) · settings = ../instruction-settings (แถบหัวข้อติดบน + #ลิงก์ สเปก 1.10)
//   2026-11-25 เจ้าของสั่ง: "รอของ" ย้ายไปหน้า รอของ & ซ่อม/เปลี่ยนคืน (?s=wait → ไปที่นั่น) · เอาแท็บการ์ดทั้งหมดออก (?s=cards → งานพิเศษ ชนิดการ์ด)
//   ลิงก์เก่า ?s=orders(&open=<คำสั่ง>) ?view=wait /order-ops/gift-cards พามาส่วนที่ถูกต้อง · ตัวเลขบนปุ่มส่วน = งานค้าง
type Section = "inbox" | "settings";
const SECTIONS: Section[] = ["inbox", "settings"];
const KINDS: GiftInboxKind[] = ["", "card", "engrave", "chat", "other"];

/** แถบล่างมือถือของหน้านี้ (แทนเมนูล่างของแอป · ปุ่ม "เมนู" เปิดเมนูแอป) — ออกจากหน้า/ไปแท็บตั้งค่า = เมนูแอปกลับมาเอง */
function PhoneActionBar({ onCapture, onNew }: { onCapture: () => void; onNew: () => void }) {
  const t = useT();
  const { openAppMenu } = usePhoneBottomBarOverride();
  const cls = "inline-flex h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium";
  return (
    <nav aria-label={t("คำสั่งของหน้านี้", "Page actions")} className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-2 border-t border-slate-200 bg-white px-3 pt-2 md:hidden"
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}>
      {openAppMenu && <button type="button" onClick={openAppMenu} className={`${cls} border border-slate-200 bg-white text-slate-700`}><Icon value="i:menu-2" /> {t("เมนู", "Menu")}</button>}
      <button type="button" onClick={onCapture} className={`${cls} min-w-0 flex-1 border border-sky-300 bg-white text-sky-700`}><Icon value="i:camera" /> {t("รูปแชท", "Chat photo")}</button>
      <button type="button" onClick={onNew} className={`${cls} min-w-0 flex-1 bg-sky-600 text-white`}><Icon value="i:plus" /> {t("คำสั่ง", "New")}</button>
    </nav>
  );
}

function Body() {
  const t = useT();
  const router = useRouter();
  const sp = useSearchParams();
  const canManage = usePermission("order_ops.manage");
  const raw = sp.get("s") ?? (sp.get("view") === "wait" ? "wait" : null);
  const legacyOrders = raw === "orders";
  // ลิงก์เก่า: รอของ → หน้าใหม่ · การ์ดทั้งหมด → งานพิเศษ ชนิดการ์ด
  useEffect(() => {
    if (raw === "wait") router.replace("/order-ops/after-sales?kind=wait");
    else if (raw === "cards") router.replace("/order-ops/instructions?tab=all&kind=card");
  }, [raw, router]);
  const section: Section = SECTIONS.includes(raw as Section) ? (raw as Section) : "inbox";
  const legacyTab = sp.get("tab");
  const inboxTab: GiftInboxTab = GIFT_INBOX_TABS.includes(legacyTab as GiftInboxTab) ? (legacyTab as GiftInboxTab)
    : legacyTab === "engrave_missing" ? "engrave_missing" : legacyOrders ? (sp.get("open") ? "all" : "open") : legacyTab ? "all" : "open";
  // ?kind= ชนิดตามคำสั่งที่ตั้งเอง (2026-12-17): c:<คำสั่ง> · c:* · cmd · cmd:<คำสั่ง> — ชื่อที่ไม่มีแล้วก็แค่ได้ตารางว่าง
  const kindParam = (sp.get("kind") ?? "").slice(0, 120);
  const inboxKind: GiftInboxKind = KINDS.includes(kindParam) || kindParam === "cmd" || (kindParam !== "c:*" && /^(c|cmd):./.test(kindParam)) ? kindParam
    : ["card", "engrave", "other"].includes(legacyTab ?? "") ? (legacyTab as GiftInboxKind) : "";
  const go = (s: Section, extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ ...(s === "inbox" ? {} : { s }), ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)) });
    router.replace(`/order-ops/instructions${p.toString() ? `?${p}` : ""}`);
  };
  const [summary, setSummary] = useState<Summary>({});
  const [gift, setGift] = useState<GiftCounts>({});
  const [bump, setBump] = useState(0);
  // "+ คำสั่งพิเศษ" = ลูกค้าแจ้งทางแชท (ไม่ได้ลงหมายเหตุ) → เลือกออเดอร์ในป๊อป
  const [chatNew, setChatNew] = useState(false);
  // แคปแชท → คำสั่งพิเศษ (docs/chat-capture.md): ?capture=<id> มาจากแอปปุ่มลัดบนเครื่อง · "new" = ปุ่ม "จากรูปแชท" (วาง/เลือกรูปเอง)
  const captureParam = sp.get("capture");
  const [capture, setCapture] = useState<string | null>(null);
  useEffect(() => { if (captureParam && /^[0-9a-f-]{36}$/i.test(captureParam)) setCapture(captureParam); }, [captureParam]);
  const closeCapture = () => { setCapture(null); if (captureParam) { const p = new URLSearchParams(sp.toString()); p.delete("capture"); router.replace(`/order-ops/instructions${p.toString() ? `?${p}` : ""}`); } };
  // ป๊อป "ออกแบบการ์ด" (?design=1) — อยู่ในลิงก์ เพื่อให้กดกลับจากหน้าแก้/พิมพ์การ์ดแล้วป๊อปยังเปิดอยู่
  const designOpen = sp.get("design") === "1";
  const setDesign = (on: boolean) => {
    const p = new URLSearchParams(sp.toString());
    if (on) p.set("design", "1"); else p.delete("design");
    router.replace(`/order-ops/instructions${p.toString() ? `?${p}` : ""}`);
  };
  const [trashOpen, setTrashOpen] = useState(false);
  const [optOpen, setOptOpen] = useState(false);
  const [engraveOpen, setEngraveOpen] = useState(false);
  const canEditIns = usePermission("order_ops.edit");
  const canDeleteIns = usePermission("order_ops.delete");
  // ปุ่ม "ดึงออเดอร์ตอนนี้" (เจ้าของเลือก 2026-12-17 ข้อ 1-3, 5) — ตัวดึงเดียวกับศูนย์ออเดอร์ · คนแก้คำสั่งพิเศษกดได้
  const canPullPO = usePermission("platform_orders.manage");
  const [pullSignal, setPullSignal] = useState(0);
  const pull = usePullAll({ canManage: canEditIns || canPullPO, onDone: () => setPullSignal((n) => n + 1), label: { th: "ดึงออเดอร์ตอนนี้", en: "Pull orders now" } });
  const { options: hubOptions, reload: reloadOptions } = useOpsOptions();
  const refresh = () => setBump((b) => b + 1);

  // ตัวเลขบนปุ่มส่วน — อยู่ส่วนงานพิเศษ: ได้จากรายการที่โหลดมาแล้ว (onCounts) ไม่ต้องยิงงานหนักซ้ำ (ความเร็ว 2026-12-15)
  //   อยู่ส่วนตั้งค่า (ไม่มีรายการ) ค่อยขอเฉพาะตัวเลข
  const inboxOpen = section === "inbox";
  useEffect(() => {
    void opsJson<{ summary: Summary }>("/api/order-ops?t=instructions&page=1&page_size=10&status=todo").then((r) => setSummary(r.summary)).catch(() => {});
  }, [bump]);
  useEffect(() => {
    if (!inboxOpen) void opsJson<{ counts: GiftCounts }>("/api/order-gift-cards?view=notes&counts=1").then((r) => setGift(r.counts)).catch(() => {});
  }, [bump, inboxOpen]);

  const tabs: { key: Section; label: string; badge?: number; danger?: boolean; icon: string }[] = [
    { key: "inbox", label: t("งานพิเศษ", "Special jobs"), badge: gift.open ?? ((gift.no_ins ?? 0) + (gift.ins_todo ?? 0)), danger: (gift.stage_incomplete ?? gift.engrave_missing ?? 0) > 0, icon: "i:inbox" },
    ...(canManage ? [{ key: "settings" as Section, label: t("ตั้งค่า", "Settings"), icon: "i:settings" }] : []),
  ];

  /** เมนู ⋮ บนหัวมือถือ — ปุ่มที่ใช้ไม่บ่อย */
  const moreItems: { key: string; icon: string; label: string; on: () => void }[] = [
    { key: "preview", icon: "i:wand", label: t("ทำตัวอย่างให้ลูกค้า", "Make a customer preview"), on: () => router.push("/order-ops/customer-preview") },
    { key: "design", icon: "i:palette", label: `${t("ออกแบบการ์ด", "Design cards")}${gift.design_open ? ` (${gift.design_open})` : ""}`, on: () => setDesign(true) },
    ...(canDeleteIns ? [{ key: "trash", icon: "i:trash", label: t("ถังขยะคำสั่ง", "Instruction trash"), on: () => setTrashOpen(true) }] : []),
    ...(canManage ? [{ key: "settings", icon: "i:settings", label: t("ตั้งค่า", "Settings"), on: () => go("settings") }] : []),
  ];
  const iconBtn = "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-50";

  return (
    <>
      {/* มือถือ (แบบ A · 2027-01-01): หัวแถวเดียว — ปุ่มใช้ไม่บ่อยอยู่ใน ⋯ · ปุ่มสร้างงานอยู่แถบล่าง */}
      <div className="mb-2 flex items-center gap-2 md:hidden">
        {section === "settings" && <button type="button" onClick={() => go("inbox")} aria-label={t("กลับรายการงานพิเศษ", "Back to special jobs")} className={iconBtn}><Icon value="i:arrow-left" /></button>}
        <h1 className="min-w-0 flex-1 truncate text-lg font-bold text-slate-900">{section === "settings" ? t("ตั้งค่า", "Settings") : t("คำสั่งพิเศษ & การ์ด", "Special orders & cards")}</h1>
        {section === "inbox" && <>
          {(canEditIns || canPullPO) && <button type="button" onClick={() => pull.run?.()} disabled={!pull.run || pull.running} aria-label={pull.running ? t("กำลังดึงออเดอร์", "Pulling orders") : t("ดึงออเดอร์ตอนนี้", "Pull orders now")} className={iconBtn}><Icon value="i:refresh" className={pull.running ? "animate-spin motion-reduce:animate-none" : ""} /></button>}
          <Popover align="right" panelClassName="w-64 p-1.5 text-sm" trigger={(toggle) => <button type="button" onClick={toggle} aria-haspopup="menu" aria-label={t("เพิ่มเติม", "More")} className={iconBtn}><Icon value="i:dots-vertical" /></button>}>
            {(close) => <>
              {moreItems.map((m) => <button key={m.key} type="button" onClick={() => { close(); m.on(); }} className="flex h-11 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-slate-700 active:bg-slate-100"><Icon value={m.icon} /> {m.label}</button>)}
              {pull.lastPulled && <div className="border-t border-slate-100 px-2.5 pb-1 pt-2">{pull.lastPulled}</div>}
            </>}
          </Popover>
        </>}
      </div>
      <div className="mb-2 hidden flex-wrap items-end justify-between gap-2 md:flex">
        <div className="min-w-0">
          <h1 className="text-xl font-bold text-slate-900">{t("คำสั่งพิเศษ & การ์ด", "Special orders & cards")}</h1>
          {/* คำอธิบาย: จอคอมโชว์เต็ม (ตัดบรรทัดเอง) · มือถือย่อ 2 บรรทัด + "อ่านเพิ่ม" (ของกลาง ExpandableText · สเปก 7.2 เจ้าของเลือก 2026-12-05) */}
          <ExpandableText className="max-w-[46rem] text-sm text-slate-500">{t("ออเดอร์ที่ลูกค้าฝากข้อความ/ซื้อสินค้าสลัก/แจ้งทางแชท → กดแถวสร้างคำสั่งพิเศษ → พิมพ์การ์ด/ใบสลัก → รอของ · เด้งเตือนที่หน้าแพ็กของตอนสแกนออเดอร์", "Orders with a customer message / engraved product / chat request → tap a row to create a special order → print the card/engrave sheet → wait for stock · a reminder pops up on the packing page when the order is scanned")}</ExpandableText>
        </div>
        <div className="flex flex-col items-end gap-1">
        <div className="flex flex-wrap justify-end gap-2">
          {section === "inbox" && pull.pullButton}
          {canEditIns && <button type="button" onClick={() => setCapture("new")} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-sky-300 bg-white px-3 text-sm font-medium text-sky-700 hover:bg-sky-50" title={t("วางรูปแคปแชท (Ctrl+V) ให้ AI อ่านชื่อสลัก/การ์ด/ห่อ แล้วตรวจก่อนบันทึก · แอปปุ่มลัดบนเครื่องก็เปิดหน้านี้", "Paste a chat screenshot (Ctrl+V) — AI reads the engraving/card/wrapping, you check before saving · the desktop hotkey app opens this too")}><Icon value="i:camera" /> {t("จากรูปแชท", "From chat picture")}</button>}
          {canEditIns && <button type="button" onClick={() => setChatNew(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700" title={t("ลูกค้าแจ้งทางแชท ไม่ได้ลงหมายเหตุในออเดอร์", "Customer told us in chat, not in the order note")}><Icon value="i:plus" /> {t("คำสั่งพิเศษ", "Special order")}</button>}
          <Link href="/order-ops/customer-preview" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50" title={t("ลูกค้ายังไม่สั่ง อยากเห็นก่อน — ลองสลักชื่อ/ทำการ์ดให้ดู แล้วส่งรูปในแชต", "Customer hasn't ordered yet — try the engraving/card and send the picture in chat")}><Icon value="i:wand" /> {t("ทำตัวอย่างให้ลูกค้า", "Customer preview")}</Link>
          {section === "inbox" && (
            <button type="button" onClick={() => setDesign(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50" title={t("การ์ดที่ทำเอง ไม่ผูกออเดอร์ · ทำการ์ดใหม่ได้ที่นี่", "Cards made without an order · create new ones here")}>
              <Icon value="i:palette" /> {t("ออกแบบการ์ด", "Design cards")}
              {!!gift.design_open && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] text-amber-700">{gift.design_open}</span>}
            </button>
          )}
          {section === "inbox" && canDeleteIns && <button type="button" onClick={() => setTrashOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-600 hover:bg-slate-50"><Icon value="i:trash" /> {t("ถังขยะคำสั่ง", "Jobs trash")}</button>}
        </div>
        {section === "inbox" && pull.pullButton && pull.lastPulled}
        </div>
      </div>
      {chatNew && (
        <InstructionForm row={null} prefill={{ via_chat: true }} options={hubOptions} onOptionsChanged={reloadOptions} readOnly={!canEditIns} canDelete={canDeleteIns}
          onClose={() => setChatNew(false)} onSaved={() => { setChatNew(false); refresh(); go("inbox", { tab: "ins_todo", kind: "chat" }); }}
          onOpenExisting={(id) => { setChatNew(false); router.replace(`/order-ops/instructions?s=orders&open=${id}`); }} />
      )}
      {capture && (
        <ChatCaptureReview key={capture} captureId={capture === "new" ? null : capture} options={hubOptions} onOptionsChanged={reloadOptions} canEdit={canEditIns} canDelete={canDeleteIns}
          onClose={closeCapture} onDone={() => { closeCapture(); refresh(); }} />
      )}
      <div className="hidden md:block"><ScrollTabs activeKey={section} className="mb-3 border-b border-slate-200">
        {tabs.map((t) => (
          <button key={t.key} type="button" data-tab-key={t.key} onClick={() => go(t.key)}
            className={`-mb-px inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm ${section === t.key ? "border-sky-600 font-medium text-sky-700" : "border-transparent text-slate-600 hover:text-slate-800"}`}>
            <Icon value={t.icon} /> {t.label}
            {!!t.badge && <span className={`rounded-full px-1.5 text-[11px] ${t.danger ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-700"}`}>{t.badge}</span>}
          </button>
        ))}
      </ScrollTabs></div>
      {section === "inbox" && pull.progress}
      {/* เหลือแค่แจ้งล้างข้อมูลทดลอง (ปิดโหมดทดลองแล้ว) = มือถือย้ายไปท้ายรายการ ไม่ดันงานลง */}
      {section === "inbox" && <div className={summary.trial_mode ? "" : "max-md:hidden"}><TrialBanner trialCount={summary.trial ?? 0} trialMode={summary.trial_mode !== 0} onChanged={refresh} /></div>}
      {section === "inbox" ? (
        <GiftInbox key={bump} commandOptions={hubOptions} pullSignal={pullSignal} tab={inboxTab} kind={inboxKind} openIns={legacyOrders ? sp.get("open") : null}
          onTab={(t) => go("inbox", { tab: t === "open" ? "" : t, kind: inboxKind })}
          onKind={(k) => go("inbox", { tab: k || inboxTab === "open" ? "" : inboxTab, kind: k })}   // กดชนิดงาน → ค้างทั้งหมด (ตัวเลขการ์ดนับงานค้างทั้งหมด · 2026-12-18)
          onCounts={(c) => setGift((x) => ({ ...x, ...c }))} />
      ) : canManage ? (
          <InstructionSettings options={hubOptions} onOptionsChanged={reloadOptions} onChanged={refresh}
            openCommands={() => setOptOpen(true)} openEngrave={() => setEngraveOpen(true)} openInsTrash={() => setTrashOpen(true)} />
        ) : <AccessDenied message={t("ตั้งค่าต้องมีสิทธิ์ order_ops.manage", "Settings need the order_ops.manage permission")} />}
      {section === "inbox" && summary.trial_mode === 0 && <div className="mt-4 md:hidden"><TrialBanner trialCount={summary.trial ?? 0} trialMode={summary.trial_mode !== 0} onChanged={refresh} /></div>}
      {section === "inbox" && canEditIns && <PhoneActionBar onCapture={() => setCapture("new")} onNew={() => setChatNew(true)} />}
      {designOpen && section === "inbox" && <CardDesignModal open onClose={() => setDesign(false)} onOpenCount={(n) => setGift((x) => ({ ...x, design_open: n }))} />}
      <InstructionTrash open={trashOpen} onClose={() => setTrashOpen(false)} onRestored={refresh} />
      <OptionsManager open={optOpen} onClose={() => setOptOpen(false)} kind="instruction_command" options={hubOptions} onChanged={reloadOptions} />
      {engraveOpen && <EngraveSettings open onClose={() => setEngraveOpen(false)} options={hubOptions} onChanged={reloadOptions} />}
    </>
  );
}

"use client";

/**
 * 📦 สถานีแพ็คสินค้า (ช่วงทดลอง) — docs/packing-station.md
 *
 * ยิงใบปะหน้า/เลขออเดอร์ หรือกดเลือกจากคิว → เปิดออเดอร์ + กล้องเริ่มอัด (≤ 60 วิ) → ยิงสินค้าเช็กของ → จบ
 * วิธีจบ (เจ้าของเลือก F1/F2/F3/F5): ยิงใบปะหน้าใบถัดไป · การ์ดบาร์โค้ด *PK-DONE · แป้นเหยียบ (Space/F9) · ปุ่มใหญ่
 * รอบ 3 (2026-11-19): คิวรอแพ็คให้เลือก (เครื่องยิงเสีย) · ย้อนการยิง / ย้อนออเดอร์ที่เพิ่งจบ / แก้ประวัติวันนี้ · ไม่มีกล้องก็แพ็คได้
 * กติกา = lib/packing · API = /api/packing · คลิปเก็บในเครื่องนี้ (clip-store) จนกว่าจะเชื่อม NAS
 * งานพิเศษ (สเปก 6 ธ.ค. · เจ้าของเลือกแบบบล็อก + ข้อเสนอ 1,2,3,5): ออเดอร์มีสลักชื่อ/ห่อ/การ์ด = กล่องชมพูตัวใหญ่ติดบนจอ
 *   ต้องรับทราบก่อน (การ์ด *PK-ACK · ปุ่ม · Space/Enter/แป้นเหยียบ) ถึงจะยิงสินค้า/จบได้ · เสียง "งานพิเศษ" ดังซ้ำทุก 5 วิ จนรับทราบ
 *   รับทราบแล้วย่อเป็นแถบเล็ก · บันทึกใคร/เมื่อไร/โต๊ะไหน ลง packing_sessions + audit + ฝังในคลิป
 * 📱 มือถือ 3 แบบ (2026-12-16 · lib/packing-remote): C มือถือ+เครื่องยิงบลูทูธ (อัดคลิปในมือถือ) · A ยิงให้คอม (จับคู่ QR · คอมอัด+บันทึก)
 *   · B กล้องมือถืออ่านบาร์โค้ดอย่างเดียว (ไม่มีคลิป) — แบบที่ใช้ต่อท้ายชื่อโต๊ะใน packing_sessions.station
 * ⚠️ ไม่ตัดสต๊อก ไม่ส่งสถานะไปร้านค้า
 * 🧪 โหมดทดลอง (2026-12-16 · เจ้าของเลือก widget + ข้อเสนอ 1-4): ปุ่ม "เข้าโหมดทดลอง" → ทุกอย่างทำงานเหมือนจริงแต่ไม่บันทึก
 *   ทุกคำขอผ่าน packFetch (./trial) → lib/packing-trial ตอบจากหน่วยความจำ · คลิปซ้อมอยู่ในหน่วยความจำ · ออกจากโหมด = ทิ้งทั้งหมด
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { packFetch, usePackTrial, enterPackTrial, exitPackTrial, restartPackTrial, clearStaleTrialFlag, trialClipStore, isPackTrial } from "./trial";   // 🧪 ด่านเดียวของโหมดทดลอง (ปกติ = apiFetch)
import { buildTrialSamples, trialSummary, trialPackedCount, trialLabels, isTrialId, TRIAL_LABELS_KEY, TRIAL_WRONG_CODE, TRIAL_CLIP_LIMIT, type TrialItem } from "@/lib/packing-trial";
import { ConfirmDialog, Drawer } from "@/components/modal";
import { CollapsibleSections, useSectionLayout } from "@/components/collapsible-sections";
import { r2ImageUrl } from "@/lib/r2-image";
import { shortcutKey } from "@/lib/shortcut-key";
import { useScanGun } from "@/components/scan-input/use-scan-gun";
import { useScanFocus, ScanReadyBadge } from "@/components/scan-input/scan-focus";
import { RiskyBuyerBanner, useOrderRisks } from "@/components/risky-buyer";
import { riskWarnText } from "@/lib/risky-buyers";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { CopyButton } from "@/components/copy-button";   // 📋 ปุ่มคัดลอกเลขออเดอร์ (ของกลาง)
import { decodeEngraveSku } from "@/lib/order-ops";
import { useToast } from "@/components/toast";
import { useMediaQuery } from "@/lib/use-media-query";
import { usePageOwnsBottomBar, usePageWantsFullFrame } from "@/lib/app-shell-bar";
import { PhoneHead, PhoneMenuSheet, PhoneTabBar, useHideAppHead, type PhoneMenuItem } from "./phone-shell";   // 📱 โครงมือถือแบบ A (2027-01-01)
import { PackLowStockChip } from "./low-stock-chip";
import { useT, useLang, LangToggle } from "@/components/i18n";
import { tr, getLang } from "@/lib/lang";
import { followupQueueId, followupReasonLabel } from "@/lib/order-followup";   // 📦 งานส่งของเพิ่ม   // 🌐 โหมดอังกฤษ (2026-12-06): JSX ใช้ t() · ข้อความในตัวจัดการเหตุการณ์ใช้ tr() (ไม่ต้องเพิ่ม deps)
import {
  applyItemScan, allChecked, boxSizeText, checkProgress, itemCount, parsePackCommand, undoItemScan, firstUnfinishedKey, MANUAL_REASONS, isFreshLock, PACK_PROBLEMS, manualReasonLabel, packSpecialItems, specialSummary,
  type SpecialItem, type CheckItem, type FinishMethod, type PackFinishStatus, type PackGate, type BoxSize,
} from "@/lib/packing";
import { useClipRecorder, type RecordedClip } from "./use-clip-recorder";
import { saveClip, sha256Hex, pruneClips, requestPersist, clipFileName } from "./clip-store";
import { writeToFolder, pruneFolder } from "./clip-folder";
import { usePackClipConfig } from "./use-pack-config";
import { clipMinLabel, mmss } from "@/lib/packing-config";
import { OrderTimeCell } from "./pack-pics";
import { playPackSound, setPackMasterVolume, type PackSound } from "./sounds";
import { usePackSoundBank } from "./sound-bank";
import { ScreenFlash, vibrateFor, type FlashPulse } from "./screen-flash";
import { openMyLook, useMyLook, useMyLookSection } from "@/components/my-look/store";
import { flashColors, setSectionField } from "@/lib/my-look";
import { CamScanFab } from "./cam-scan-fab";
import { PhoneModeSheet, ModeChip, modeLabel, PairPcModal, PcPairBadge, GunBadge, GunTestCard } from "./phone-modes";
import { RemotePhone } from "./remote-phone";
import { useRemotePc } from "./remote-link";
import { isPhoneMode, modeCamera, newChannelId, readPair, writePair, bkkToday, needsGunTest, type PhoneMode, type RemoteCmd, type RemoteState } from "@/lib/packing-remote";
import { useWakeLock } from "./use-wake-lock";
import { PackagingChip } from "./packaging-chip";
import { ManualTickModal } from "./manual-tick";
import { BigChoiceGrid } from "./big-choice";
/** ไอคอนปุ่มใหญ่ "มีปัญหาอะไร?" (คลังไอคอนกลาง) */
const PROBLEM_ICON: Record<string, string> = { missing: "package", wrong: "cancel", damaged: "warning", other: "edit" };
import { HoverImage } from "@/components/hover-image";
import { summarizePackaging } from "@/lib/packaging";
import { packAlertSound } from "@/lib/packing-sound";
import { loadSettings, saveSettings, type StationSettingsValue } from "./station-settings";
import { PackQueue, type QueueRow } from "./queue";
import { arrangeAfterPack } from "./arrange-after-pack";
import { TodayPacked, type TodaySession } from "./today-list";
import { DefectReportPanel, OrderDefectBlock, newDefectDraft, useDefectCodes, type DefectDraft } from "./defect-report";
import nextDynamic from "next/dynamic";
import { useIdlePreload } from "@/lib/idle-preload";
import { LoadingState } from "@/components/state-views";
import { usePermission } from "@/components/auth";
import { GiftAlert, type PackGift } from "./gift-alert";
import { SpecialAlert } from "./special-alert";
import { askText } from "@/components/modal/ask-dialog";
import { cleanSpecialState, emptySpecialState, specialBlockText, specialDone, specialLeft, specialTodo, type SpecialState } from "@/lib/packing-special";   // 🔒 งานพิเศษไม่เสร็จ = จบไม่ได้
import { blockingDefects, validateDefectInput, type DefectCase, type DefectOrderAction } from "@/lib/packing-defect";

/** โหลดเมื่อกด "แก้ชุดนี้" เท่านั้น — หน้าแพ็กไม่หนักขึ้น */
const SetEditModal = nextDynamic(() => import("@/components/sku-set-browser").then((m) => m.SetEditModal), { ssr: false });

// แท็บอื่นนอกจาก "แพ็ค" โหลดแยก (perf-check 2027-01-01) — โหลดรอไว้ตอนหน้าว่าง เพราะหน้านี้เปิดค้างทั้งวัน กดแท็บแล้วต้องขึ้นเลย
const loadClips = () => import("./local-clips");
const loadPackaging = () => import("./packaging");
const loadDefects = () => import("./defects-tab");
const loadSettingsTab = () => import("./settings");
const loadSummary = () => import("./summary");
const LocalClipsPanel = nextDynamic(() => loadClips().then((m) => m.LocalClipsPanel), { ssr: false, loading: () => <LoadingState /> });
const PackagingTab = nextDynamic(() => loadPackaging().then((m) => m.PackagingTab), { ssr: false, loading: () => <LoadingState /> });
const DefectsTab = nextDynamic(() => loadDefects().then((m) => m.DefectsTab), { ssr: false, loading: () => <LoadingState /> });
const StationSettings = nextDynamic(() => loadSettingsTab().then((m) => m.StationSettings), { ssr: false, loading: () => <LoadingState /> });
const PackSummaryTab = nextDynamic(() => loadSummary().then((m) => m.PackSummaryTab), { ssr: false, loading: () => <LoadingState /> });
const PRELOAD = [loadDefects, loadClips, loadSummary, loadPackaging, loadSettingsTab];

// ── ข้อมูลจาก /api/packing ──
type ApiItem = { /** 🔁 เปลี่ยนสินค้า (lib/order-swap): รหัสเดิม · รหัสร้านเดิม (ถอดรหัสสลัก) · รหัสของตัวเดิมที่ยิงแล้วต้องเตือน */ swap_from?: string | null; swap_shop_code?: string | null; swap_from_codes?: string[]; id: string; name: string; shop_code: string | null; sku_code: string | null; color: string | null; qty: number; image_key: string | null; matched: boolean; level: "sku" | "parent" | "none"; guessed?: "code" | "listing" | null; guess_code?: string | null; box: string | null; codes: string[]; packaging?: { id: string; code: string; name: string; image_key: string | null; qty: number }[]; pack_set?: { id: string; name: string } | null; /** 🎁 ชิ้นนี้แตกมาจากชุดสินค้า (รหัส/ชื่อชุด) */ from_set?: string | null; from_set_name?: string | null };
type ApiOrder = { ordered_at?: string | null; id: string; order_no: string | null; platform: string | null; platform_code: string | null; customer_name: string | null; status: string; platform_status: string | null; source?: string | null; ship_by_at: string | null; tracking_no: string | null; package_no: string | null; carrier: string | null; cod_amount: number; packed_at: string | null; packed_by_name: string | null; buyer_note: string | null };
type ApiSession = { id: string; status: string; packer_id: string | null; packer_name: string | null; started_at: string };
/** 💌 การ์ดของขวัญจากหน้า /order-ops/gift-cards (done = พิมพ์หรือเขียนมือแล้ว) */
type PackGiftCard = { id: string; message: string | null; done: boolean };
/** คำสั่งพิเศษจากหน้า /order-ops/instructions (ห่อ/การ์ด/สลักชื่อ) */
type PackInstruction = { id: string; commands: string[]; engrave: boolean; engrave_text: string | null; engrave_type: string | null; engrave_position: string | null; note: string | null; status: string; is_trial: boolean; address?: string | null };
type Lookup = { /** 🔁 เปลี่ยนสินค้าที่ข้อมูลขัดกัน */ swap_problems?: string[]; order: ApiOrder; items: ApiItem[]; box: BoxSize | null; missing_box: boolean; notes: { text: string; flags: string[]; parent: string }[]; instructions?: PackInstruction[]; gift_cards?: PackGiftCard[]; card_wanted?: boolean; wrap_only?: boolean; /** 🔒 ติ๊กงานพิเศษ + สวิตช์ล็อก */ special_state?: SpecialState; special_lock?: boolean; gate: PackGate; scanned_code: string; sessions?: ApiSession[]; gifts?: PackGift[];
  /** 📦 งานส่งของเพิ่ม (lib/order-followup) — order = ออเดอร์เดิม · items = ของที่ต้องส่งตาม · ไม่มี = ออเดอร์ปกติ */
  followup?: { id: string; case_no: string | null; topic: string | null; status: string; address: string | null } | null };

type Line = CheckItem & { info: ApiItem; reason: string | null };
/** 🎁 ของแถมที่ต้องใส่ (lib/gift-rules · /master/gift-rules) — นับแยกจากสินค้า · skipped = ข้ามเพราะของหมด · pick = ตัวที่หยิบจริง (กรณีเลือกได้ 1 อย่าง) */
type GiftLine = CheckItem & { gift: PackGift; skipped: boolean; reason: string | null; pick: string | null };
type Step = { key: string; kind: "scan" | "manual" };
type Active = {
  sessionId: string | null;
  data: Lookup;
  lines: Line[];
  /** 🎁 ของแถมของออเดอร์นี้ (ยังไม่ใส่และไม่ข้าม = จบไม่ได้) */
  gifts: GiftLine[];
  history: Step[];              // ลำดับการยิง/ติ๊ก — ใช้ "ย้อนการยิงล่าสุด"
  boxUsed: string | null;
  wrongScans: string[];
  overScans: number;
  /** 🔴 ยิงเกินล่าสุด (แถวไหน · เมื่อไร) — แถวนั้นกระพริบแดง 2.5 วิ (2026-12-17 ข้อเสนอ 3) */
  overFlash?: { key: string; at: number } | null;
  checkedAt: string | null;
  /** 🎁 รับทราบงานพิเศษเมื่อไร/ใคร (null = ยังไม่รับทราบ · ออเดอร์ไม่มีงานพิเศษไม่ต้องรับทราบ) */
  ackAt: string | null;
  ackBy: string | null;
  /** 🧯 ของเสียของออเดอร์นี้ (โหลดตอนเปิด + ที่แจ้งระหว่างแพ็ค) — ค้าง = จบไม่ได้ */
  defects: DefectCase[];
};
type Flash = { tone: "ok" | "error" | "warn" | "info"; text: string; at: number };
type Tab = "station" | "defects" | "clips" | "packaging" | "settings" | "summary";
type PhoneTab = "queue" | "pack" | "done";

const toLines = (items: ApiItem[]): Line[] => items.map((it) => ({ key: it.id, qty: it.qty, codes: it.codes, scanned: 0, manual: 0, info: it, reason: null }));
const toGiftLines = (gifts: PackGift[] | undefined): GiftLine[] => (gifts ?? []).map((g) => ({ key: g.key, qty: g.qty, codes: g.codes, scanned: 0, manual: 0, gift: g, skipped: false, reason: null, pick: g.options ? null : g.sku_id }));
/** 🎁 ของแถมที่ยังไม่ใส่และไม่ได้ข้าม — บล็อกการจบ (ข้อเสนอ 1 · ไม่มีทางลัดกดซ้ำ) */
const giftsLeft = (a: Pick<Active, "gifts"> | null): GiftLine[] => (a ? a.gifts.filter((g) => !g.skipped && itemCount(g) < g.qty) : []);
const giftBlockText = (n: number) => tr(`ยังไม่ได้ใส่ของแถม ${n} อย่าง — ยิงบาร์โค้ด/แตะ "ใส่แล้ว" ในกล่องสีส้ม หรือกด "ข้าม (ของหมด)"`, `${n} free gift(s) not added yet — scan or tap "Added" in the orange box, or press "Skip (out of stock)"`);
/** ของแถมเลือกได้ 1 อย่าง → ตัวที่ตรงกับรหัสที่ยิง */
const pickByCode = (g: PackGift, code: string): string | null => {
  const c = code.trim().toUpperCase();
  return g.options?.find((o) => o.codes.some((x) => x.trim().toUpperCase() === c))?.sku_id ?? g.sku_id;
};
/** งานพิเศษของออเดอร์ (สลักชื่อ/ห่อ/การ์ด) — lib/packing packSpecialItems */
const specialOf = (d: Lookup): SpecialItem[] => packSpecialItems(d.instructions ?? [], d.gift_cards ?? [], !!d.card_wanted, getLang(), !!d.wrap_only);
const spState = (d: Lookup): SpecialState => d.special_state ?? emptySpecialState();
const spLock = (d: Lookup): boolean => !!d.special_lock && !d.followup;
/** 🔒 งานพิเศษที่ยังขวางการจบออเดอร์ (ปิดสวิตช์/งานส่งตาม = ไม่ขวาง) */
const specialBlock = (a: Pick<Active, "data"> | null): SpecialItem[] => (a && spLock(a.data) ? specialLeft(specialOf(a.data), spState(a.data)) : []);
/** ผลจาก API (ติ๊ก/ปลดล็อก/เช็กอีกครั้ง) → เฉพาะช่องงานพิเศษที่ส่งมา */
const spPatch = (j: Record<string, unknown>): Partial<Lookup> => ({
  ...(Array.isArray(j.instructions) ? { instructions: j.instructions as PackInstruction[] } : {}), ...(Array.isArray(j.gift_cards) ? { gift_cards: j.gift_cards as PackGiftCard[] } : {}),
  ...(typeof j.card_wanted === "boolean" ? { card_wanted: j.card_wanted, wrap_only: j.wrap_only === true } : {}), ...(j.special_state ? { special_state: cleanSpecialState(j.special_state) } : {}),
  ...(typeof j.special_lock === "boolean" ? { special_lock: j.special_lock } : {}),
});
/** ยังต้องรับทราบงานพิเศษอยู่ไหม (บล็อกการยิงสินค้า/จบ) */
const needsAck = (a: Active | null): boolean => !!a && !a.ackAt && specialOf(a.data).length > 0;
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
const spLeftText = (n: number) => tr(`ของครบแล้ว — เหลืองานพิเศษ ${n} อย่าง (กล่องสีชมพู) ติ๊กให้ครบก่อนจบ`, `Items done — ${n} special task(s) left (pink box), tick them before finishing`);
const defectBlockText = () => tr("ออเดอร์นี้มีของเสีย — เลือก \"ส่งชิ้นใหม่แทน\" หรือ \"แจ้งลูกค้า (รอของ)\" ก่อนจบ", "This order has a defect — choose \"Replace\" or \"Tell customer\" before finishing");
const ackBlockText = () => tr("ยังไม่รับทราบงานพิเศษ — อ่านกล่องสีชมพู แล้วยิงการ์ด \"รับทราบ\" ก่อน", "Special work not acknowledged — read the pink box, then scan the \"Acknowledged\" card first");
// 📱 แบบการใช้มือถือ + การจับคู่ (lib/packing-remote) — จำในเครื่องนี้
const LS_MODE = "pack.phoneMode", LS_PAIR_PC = "pack.remote.pc", LS_PAIR_PHONE = "pack.remote.phone", LS_GUN_TEST = "pack.gunTestDay";
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string | null) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* ที่เก็บเต็ม/ปิด — ใช้ได้แค่รอบนี้ */ } };
const jpost = (body: Record<string, unknown>) => packFetch("/api/packing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function PackingStation({ packerName, packerId }: { packerName: string; packerId: string | null }) {
  const toast = useToast();
  const t = useT();
  const { lang } = useLang();
  const [tab, setTab] = useState<Tab>("station");
  useIdlePreload(PRELOAD);
  const [phoneTab, setPhoneTab] = useState<PhoneTab>("pack");   // มือถือเปิดมาที่ "แพ็ค" (เจ้าของสั่ง 2026-12-17)
  const [settings, setSettings] = useState<StationSettingsValue>(() => loadSettings());
  const [boxes, setBoxes] = useState<BoxSize[]>([]);
  const [active, setActive] = useState<Active | null>(null);
  const [pending, setPending] = useState<Lookup | null>(null);
  const [blocked, setBlocked] = useState<{ order_no: string | null; reasons: string[] } | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [busy, setBusy] = useState(false);
  const [problemOpen, setProblemOpen] = useState(false);
  const [problemNote, setProblemNote] = useState("");
  // 🧯 แจ้งของเสีย (สเปก 7 ธ.ค.) — แผงฝังในหน้า เครื่องยิงยิงเข้าแผงได้
  const [defectDraft, setDefectDraftState] = useState<DefectDraft | null>(null);
  const defectDraftRef = useRef<DefectDraft | null>(null);
  const setDefectDraft = useCallback((d: DefectDraft | null) => { defectDraftRef.current = d; setDefectDraftState(d); }, []);
  const [defectSaving, setDefectSaving] = useState(false);
  const [defectBusy, setDefectBusy] = useState(false);
  const defectCodes = useDefectCodes();
  const [defectsCount, setDefectsCount] = useState<number | null>(null);
  const [deepCase, setDeepCase] = useState<string | null>(null);
  // ตัวเลขบนแท็บ "ของเสียรอจัดการ" + ลิงก์จากกระดิ่ง (/packing?tab=defects&case=<id>)
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("tab") === "defects") { setTab("defects"); setDeepCase(sp.get("case")); }
    // 📦 ลิงก์ "ดูคลิป" จากประวัติแพ็ค (หน้า ส่งของเพิ่ม) → /packing?tab=clips&q=<เลขออเดอร์> (คลิปอยู่ในเครื่องโต๊ะแพ็คนี้)
    if (sp.get("tab") === "clips") { setClipsQuery(sp.get("q") ?? undefined); setTab("clips"); }
    clearStaleTrialFlag();          // 🧪 เปิดหน้าใหม่ = หน่วยความจำว่าง → ล้างธงโหมดทดลองที่อาจค้าง
    return () => exitPackTrial();   // ออกจากหน้า = ออกจากโหมดทดลองด้วย (ไม่มีอะไรค้าง)
  }, []);
  // 🧪 โหมดทดลอง (lib/packing-trial)
  const trial = usePackTrial();
  const [trialBusy, setTrialBusy] = useState(false);
  const [askTrialExit, setAskTrialExit] = useState(false);
  const [askTrialRestart, setAskTrialRestart] = useState(false);
  const settingsBeforeTrial = useRef<StationSettingsValue | null>(null);
  // ตัวเลขของเสีย: เข้า/ออกโหมดทดลอง = นับใหม่จากที่ที่ถูก (ซ้อม = หน่วยความจำ · ปกติ = ระบบจริง)
  useEffect(() => {
    void packFetch("/api/packing/defects?stats=1").then((r) => r.json()).then((j) => { if (j.stats) setDefectsCount(j.stats.open); }).catch(() => {});
  }, [trial.on]);
  const [typed, setTyped] = useState("");
  const [savingCount, setSavingCount] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = useCallback(() => setRefreshKey((n) => n + 1), []);

  const activeRef = useRef<Active | null>(null);
  const pendingRef = useRef<Lookup | null>(null);
  useEffect(() => { pendingRef.current = pending; }, [pending]);
  const autoClipRef = useRef<RecordedClip | null>(null);       // คลิปที่หยุดเองตอนครบ 60 วิ (ออเดอร์ยังไม่จบ)
  const doneConfirmAt = useRef(0);                              // กดจบตอนยังเช็กไม่ครบ = กดซ้ำภายใน 4 วิ เพื่อยืนยัน
  const busyRef = useRef(false);
  const isPhone = useMediaQuery("(max-width: 1023px)");
  // 🪟 ครึ่งจอ (640–1023px · PC แบ่งจอ / แท็บเล็ตพับ — เจ้าของเลือกแบบ A 2026-12-17): ไม่มีแท็บ · กล้อง+ช่องยิง+ออเดอร์ที่แพ็คอยู่บนสุด
  //   คิว = ช่องค้นหา (ผลไม่เกิน 5 ใบ + ปุ่มดูคิวทั้งหมดในลิ้นชัก) · แพ็คแล้ววันนี้ = แถบพับได้ · แบบมือถือ (gun/pair/camera) ยังทำงานเหมือนเดิม
  const half = useMediaQuery("(min-width: 640px) and (max-width: 1023px)");
  const finePointer = useMediaQuery("(pointer: fine)");                  // มีเมาส์ = PC แบ่งจอ → ช่องยิงจับโฟกัสเองได้ (ไม่มีคีย์บอร์ดเด้ง)
  const tabbed = isPhone && !half;                                       // แยกแท็บ แพ็ค/คิว/แพ็คแล้ว เฉพาะมือถือจอเล็ก
  const halfPc = half && finePointer;
  const [queueAllOpen, setQueueAllOpen] = useState(false);
  // 🪟 ครึ่งจอรอบ 2 (เจ้าของเลือกแบบ Y + ข้อเสนอ 1-4 · 2026-12-17): หัว/แถบทดลอง/แท็บ/ป้ายสถานะ พับเหลือแถบเดียว กด "เมนู" กางได้
  //   กล้องเล็กซ้าย + ข้อมูลออเดอร์/กล่องขวา · ช่องยิงใหญ่ · รายการเช็กของติดเหนือปุ่ม "แพ็คเสร็จ" (เลื่อนในกล่อง)
  const [headOpen, setHeadOpen] = useState(false);
  const folded = half && !headOpen;
  const doneLayout = useSectionLayout("packing-done-half", ["done"], { collapsed: ["done"] });
  const soundBank = usePackSoundBank();                              // ชุดเสียงกลาง (ใช้ร่วมทุกโต๊ะ)
  // หน้าตาของฉัน → แอปนี้ (ตามคน ทุกเครื่อง · lib/my-look "packing"): สีตอนยิง · ความดังของฉัน · ขนาดรูป · พื้นมืด · โชว์กล้อง/บรรจุภัณฑ์
  const look = useMyLookSection("packing");
  const { me: myLook, setMe: setMyLook } = useMyLook();
  const lookFlash = useMemo(() => flashColors(look), [look]);
  useEffect(() => { setPackMasterVolume(settings.soundVolume * (Number(look.volume ?? 100) / 100)); }, [settings.soundVolume, look.volume]);
  // พื้นมืด: กลับสีทั้งหน้า (รูป/วิดีโอ/สีตอนยิงกลับคืน) — เฉพาะตอนอยู่หน้าแพ็ค
  useEffect(() => {
    if (!look.dark) return;
    const root = document.documentElement;
    root.setAttribute("data-pk-dark", "");
    return () => root.removeAttribute("data-pk-dark");
  }, [look.dark]);
  const [pulse, setPulse] = useState<FlashPulse | null>(null);        // ไฟเต็มจอ (ข้อเสนอ 4 รอบมือถือ)
  const [lastScanAt, setLastScanAt] = useState<number | null>(null); // แถบสถานะ: เครื่องสแกนยิงล่าสุดเมื่อไหร่
  const [manualOpen, setManualOpen] = useState(false);               // มือถือ: ช่องพิมพ์เลขซ่อนหลังปุ่ม "พิมพ์เอง" (ไม่เด้งคีย์บอร์ด)
  const manualRef = useRef<HTMLInputElement>(null);
  const [manualFor, setManualFor] = useState<string | null>(null);
  // ✋ การ์ดติ๊กมือ (*PK-MANUAL · 2026-12-17 แบบ B): ยิงครั้งที่ 1 = เลือกบรรทัดนี้ (ไฮไลต์) · ยิงซ้ำ = ติ๊ก 1 ชิ้น "ไม่มีสติกเกอร์บาร์โค้ด"
  const [pickKey, setPickKey] = useState<string | null>(null);
  const pickRef = useRef<string | null>(null);
  pickRef.current = pickKey;
  const manualTickRef = useRef<(key: string, reason: string) => void>(() => {});   // ป๊อปเลือกเหตุผลติ๊กมือ (รอบ 6) — key บรรทัด
  useEffect(() => { if (manualOpen) manualRef.current?.focus(); }, [manualOpen]);
  // PC: เปิดหน้า/กลับมาแท็บสถานี = เคอร์เซอร์อยู่ช่องยิงบาร์โค้ดเลย (เจ้าของขอ 2026-12-01 "ไม่ต้องมากดแล้วค่อยยิง")
  //   ย้ายไปของกลาง useScanFocus (ใช้ร่วมกับสแกนรับคืน/นับสต๊อก/POS/หน้าสแกน) · มือถือไม่ทำ (กันคีย์บอร์ดเด้ง) · Esc = ล้างช่อง
  const scanFocus = useScanFocus(manualRef, { enabled: (!isPhone || halfPc) && tab === "station", phoneQuery: halfPc ? "(max-width: 639px)" : "(max-width: 1023px)", onEscape: () => setTyped("") });
  // ⚠️ ผู้ซื้อเสี่ยง (2026-12-03 ข้อเสนอ 3): เปิดออเดอร์ของคนในรายชื่อ = แถบเตือนเด่น + เสียงเตือน 1 ครั้งต่อออเดอร์ (ของกลาง components/risky-buyer)
  const activeOrderId = active?.data.order.id ?? null;
  const orderRisks = useOrderRisks([activeOrderId]);
  const activeRisk = activeOrderId ? orderRisks.get(activeOrderId) ?? null : null;
  const riskWarned = useRef<string | null>(null);
  const awake = useWakeLock(settings.wakeLock && tab === "station"); // จอไม่ดับระหว่างแพ็ค
  // 📱 แบบการใช้มือถือ 3 แบบ (2026-12-16 เจ้าของเลือก A+B+C ข้อเสนอ 1-8): gun = มือถือ+เครื่องยิง · pair = ยิงให้คอม · camera = กล้องมือถือ (ไม่มีคลิป)
  const [phoneMode, setPhoneModeState] = useState<PhoneMode>("");
  const [modeSheet, setModeSheet] = useState(false);
  const [phonePair, setPhonePair] = useState<string | null>(null);     // มือถือ: ห้องที่จับคู่กับคอม
  const [pcPair, setPcPair] = useState<string | null>(null);           // คอม: ห้องที่เปิดให้มือถือจับคู่
  const [pairModal, setPairModal] = useState(false);
  const [gunTestDay, setGunTestDay] = useState<string | null>(null);
  useEffect(() => {
    const m = lsGet(LS_MODE);
    if (isPhoneMode(m)) setPhoneModeState(m);
    setPcPair(readPair(lsGet(LS_PAIR_PC)));
    setPhonePair(readPair(lsGet(LS_PAIR_PHONE)));
    setGunTestDay(lsGet(LS_GUN_TEST));
    // ลิงก์จาก QR (/packing?pair=…) = มือถือจับคู่ทันที
    const url = new URL(window.location.href);
    const p = url.searchParams.get("pair");
    if (p && /^[a-f0-9]{32}$/i.test(p)) {
      setPhonePair(p.toLowerCase()); lsSet(LS_PAIR_PHONE, writePair(p.toLowerCase()));
      setPhoneModeState("pair"); lsSet(LS_MODE, "pair");
      url.searchParams.delete("pair"); window.history.replaceState(null, "", url.toString());
    }
  }, []);
  // 📱 กำลังแพ็คบนมือถือจอเล็ก = จอเดียวจบ: ซ่อนหัวแอป+แท็บ เหลือแต่ออเดอร์ · กล้องเป็นจอเล็กมุมขวาบน แตะขยาย (เจ้าของเลือกแบบ A 2027-01-01)
  const focus = tabbed && tab === "station" && phoneTab === "pack" && !!active && phoneMode !== "pair";
  useHideAppHead(focus);
  usePageWantsFullFrame(focus);
  const [headMenu, setHeadMenu] = useState(false);
  const [orderMenu, setOrderMenu] = useState(false);
  const [camBig, setCamBig] = useState<boolean | null>(null);            // null = ตามโหมด (ใช้กล้องยิงบาร์โค้ด = จอใหญ่ จะได้เล็งถูก)
  const scrollToMe = useCallback((el: HTMLDivElement | null) => { if (el && window.matchMedia("(max-width: 639px)").matches) el.scrollIntoView({ block: "center" }); }, []);
  usePageOwnsBottomBar(tabbed || (isPhone && tab === "station" && (!!active || (phoneMode === "pair" && !!phonePair))));   // มือถือ: แถบปุ่มจบของหน้านี้อยู่ล่างจอ แทนแถบเมนูแอป

  const setAct = useCallback((a: Active | null) => { activeRef.current = a; setActive(a); }, []);
  // เสียง + ไฟเต็มจอ + สั่น (ตั้งปิดแยกกันได้ในตั้งค่าสถานี)
  const sound = useCallback((k: PackSound) => {
    if (settings.screenFlash) setPulse({ kind: k, at: Date.now() });
    if (settings.vibrate) vibrateFor(k);
    if (settings.sound) playPackSound(k);
  }, [settings.sound, settings.screenFlash, settings.vibrate]);
  const say = useCallback((tone: Flash["tone"], text: string, snd?: PackSound) => {
    setFlash({ tone, text, at: Date.now() });
    if (snd) sound(snd);
  }, [sound]);
  useEffect(() => {   // ผู้ซื้อเสี่ยง: เตือน + เสียง ครั้งเดียวต่อออเดอร์
    if (!activeRisk || riskWarned.current === activeRisk.order_id) return;
    riskWarned.current = activeRisk.order_id;
    say("warn", riskWarnText(activeRisk.level, activeRisk.reason), "warn");
  }, [activeRisk, say]);

  // ความยาวคลิป = ค่ากลาง (หัวหน้าตั้งในตั้งค่าสถานี · สเปก 6 ธ.ค. ข้อ 4.2) · ครบเวลา = หยุดอัด แพ็คต่อได้ (เจ้าของเลือก)
  const clipConf = usePackClipConfig();
  const clipSec = clipConf.maxSec;
  const [clipsQuery, setClipsQuery] = useState<string | undefined>(undefined);
  const pm: PhoneMode = isPhone ? phoneMode : "";          // แบบมือถือใช้เฉพาะจอเล็ก · คอมใช้แบบเดิม
  const remotePhone = pm === "pair";                         // มือถือแบบ A = จอเครื่องยิงของคอม (ไม่แพ็คเอง)
  const rec = useClipRecorder({
    maxSec: clipSec,
    deviceId: settings.deviceId || undefined,
    // แบบ B: เปิดกล้องไว้อ่านบาร์โค้ดอย่างเดียว (ไม่อัด) · แบบ A ฝั่งมือถือ: ไม่เปิดกล้องตัวนี้ (จอเครื่องยิงใช้กล้องของ ScanInput)
    enabled: (settings.record || settings.camScan) && tab === "station" && !remotePhone,
    readBarcodes: settings.camScan,
    onBarcode: (code) => { setLastScanAt(Date.now()); void handleScanRef.current(code); },
    onAutoStop: () => {
      void rec.stop().then((clip) => { autoClipRef.current = clip; });
      say("warn", tr(`ครบ ${clipMinLabel(clipSec / 60)} — หยุดอัดแล้ว (แพ็คต่อได้ ยิงจบตามปกติ)`, `${clipMinLabel(clipSec / 60, "en")} reached — recording stopped (keep packing, finish as usual)`), "warn");
    },
  });
  const recRef = useRef(rec);
  useEffect(() => { recRef.current = rec; });
  const camOk = settings.record && rec.status === "on";
  const camScanOnly = !settings.record && settings.camScan;   // แบบ B: ภาพกล้องไว้เล็งบาร์โค้ด ไม่มีคลิป

  // 📱 ฝั่งคอมแบบ A: มือถือที่จับคู่ส่งรหัส/คำสั่งปุ่มเข้ามา → คอมทำเหมือนยิงเอง (บันทึกด้วยสิทธิ์ของคอม)
  const remoteCmdRef = useRef<(c: RemoteCmd) => void>(() => {});
  const remoteState = useMemo<RemoteState | null>(() => {
    if (!pcPair) return null;
    const a = active;
    const p = a ? checkProgress(a.lines) : { done: 0, total: 0 };
    return {
      station: settings.station, order_no: a?.data.order.order_no ?? null, box: a ? a.boxUsed ?? a.data.box?.name ?? null : null,
      lines: a ? a.lines.slice(0, 40).map((l) => ({ code: l.info.sku_code ?? l.info.shop_code ?? "", name: l.info.name.slice(0, 60), n: itemCount(l), qty: l.qty })) : [],
      done: p.done, total: p.total, flash: flash ? { tone: flash.tone, text: flash.text } : null, at: flash?.at ?? Date.now(),
    };
  }, [pcPair, active, flash, settings.station]);
  const remotePc = useRemotePc(isPhone ? null : pcPair, {
    onScan: (code) => { setLastScanAt(Date.now()); void handleScanRef.current(code); },
    onCmd: (c) => remoteCmdRef.current(c),
    state: remoteState,
  });
  // บันทึกว่าแพ็คแบบไหน (ไปกับชื่อโต๊ะใน packing_sessions.station · ไม่ต้องเพิ่มช่องในฐานข้อมูล)
  const stationLabel = useMemo(() => {
    const base = settings.station;
    const tag = !isPhone && remotePc.phone && Date.now() - remotePc.phone.at < 60_000 ? `ยิงจากมือถือ${remotePc.phone.name ? ` ${remotePc.phone.name}` : ""}`
      : pm === "gun" ? "มือถือ+เครื่องยิง" : pm === "camera" ? "กล้องมือถือ" : "";
    return [base, tag].filter(Boolean).join(" · ").slice(0, 60);
  }, [settings.station, isPhone, remotePc.phone, pm]);

  // ทะเบียนกล่อง + ลบคลิปในเครื่องที่เก่าเกินกำหนด + ขอเบราว์เซอร์อย่าลบที่เก็บเอง
  useEffect(() => {
    packFetch("/api/packing?boxes=1").then((r) => r.json()).then((j: { boxes?: BoxSize[] }) => setBoxes(j.boxes ?? [])).catch(() => {});
    void requestPersist();
    void pruneClips(settings.keepDays).catch(() => {});
    if (settings.clipStore === "folder") void pruneFolder(settings.keepDays).catch(() => {});
  }, [settings.keepDays, settings.clipStore]);

  useEffect(() => { if (flash) { const t = window.setTimeout(() => setFlash((f) => (f?.at === flash.at ? null : f)), 4500); return () => window.clearTimeout(t); } }, [flash]);

  // คลิป: บรรทัดงานพิเศษ (ยังไม่รับทราบ / รับทราบเวลา·ใคร) ฝังในภาพ ตรวจย้อนหลังได้ (สเปกข้อ 3)
  const overlayFor = useCallback((d: Lookup, ack?: { at: string; by: string | null } | null) => {
    const sp = specialOf(d);
    const extra = sp.length ? `${tr("งานพิเศษ", "Special")}: ${specialSummary(sp, 60, getLang())} · ${ack ? `${tr("รับทราบ", "Ack")} ${hhmm(ack.at)} ${ack.by ?? ""}`.trim() : tr("ยังไม่รับทราบ", "not acknowledged")}` : undefined;
    return { order: d.order.order_no ?? "-", tracking: d.order.tracking_no ?? d.order.package_no ?? "", packer: packerName, station: stationLabel, extra };
  }, [packerName, stationLabel]);

  // ── ค้นออเดอร์ (รหัสที่ยิง หรือ id จากคิว) ──
  const lookup = useCallback(async (q: { code?: string; orderId?: string }): Promise<{ data?: Lookup; notFound?: boolean; error?: string }> => {
    try {
      const qs = q.orderId ? `order_id=${encodeURIComponent(q.orderId)}` : `code=${encodeURIComponent(q.code ?? "")}`;
      const r = await packFetch(`/api/packing?${qs}`);
      const j = await r.json().catch(() => ({}));
      if (r.status === 404 && j.not_found) return { notFound: true, error: j.error };
      if (!r.ok) return { error: j.error || tr("ค้นออเดอร์ไม่สำเร็จ ลองใหม่", "Couldn't find the order — try again") };
      return { data: j as Lookup };
    } catch { return { error: tr("เน็ตหลุด — ค้นออเดอร์ไม่ได้ ลองใหม่", "Connection lost — couldn't search orders, try again") }; }
  }, []);

  // ── เริ่มแพ็คออเดอร์ (restore = เปิดกลับมาจากปุ่มย้อนกลับ: คืนผลเช็กของ/กล่องเดิม) ──
  const startPacking = useCallback(async (d: Lookup, restore?: Pick<Active, "lines" | "history" | "boxUsed" | "checkedAt"> & { gifts?: GiftLine[] }) => {
    setPending(null); setBlocked(null);
    let sessionId: string | null = null;
    try {
      const r = await jpost({ action: "start", order_id: d.order.id, followup_id: d.followup?.id ?? undefined, scanned_code: d.scanned_code, station: stationLabel });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { say("error", j.error || tr("เริ่มแพ็คไม่สำเร็จ", "Couldn't start packing"), "error"); return; }
      sessionId = j.session?.id ?? null;
    } catch { say("error", tr("เน็ตหลุด — เริ่มแพ็คไม่ได้ ลองใหม่", "Connection lost — couldn't start packing, try again"), "error"); return; }
    setAct({ sessionId, data: d, lines: restore?.lines ?? toLines(d.items), gifts: restore?.gifts ?? toGiftLines(d.gifts), history: restore?.history ?? [], boxUsed: restore?.boxUsed ?? null, wrongScans: [], overScans: 0, checkedAt: restore?.checkedAt ?? null, ackAt: null, ackBy: null, defects: [] });
    setPhoneTab("pack");
    // ของเสียที่เคยแจ้งไว้ของออเดอร์นี้ (เปิดกลับมาแพ็ค = ยังบล็อกอยู่ถ้ายังไม่เลือกทางไปต่อ)
    void packFetch(`/api/packing/defects?order_id=${encodeURIComponent(d.order.id)}`).then((r) => r.json()).then((j) => {
      const cur = activeRef.current;
      if (cur && cur.data.order.id === d.order.id && Array.isArray(j.cases) && j.cases.length) setAct({ ...cur, defects: j.cases as DefectCase[] });
    }).catch(() => {});
    autoClipRef.current = null;
    const started = settings.record ? recRef.current.start(overlayFor(d)) : false;
    const sp = specialOf(d);
    const gp = (d.gifts ?? []).reduce((n, g) => n + g.qty, 0);
    if (settings.record && !started) say("warn", tr(`เปิดออเดอร์ ${d.order.order_no ?? ""} · กล้องไม่พร้อม — ออเดอร์นี้ไม่มีคลิป`, `Opened order ${d.order.order_no ?? ""} · camera not ready — no clip for this order`), sp.length ? "special" : "warn");
    else if (d.followup) say("warn", tr(`ส่งของเพิ่ม ${d.followup.case_no ?? ""} (ออเดอร์ ${d.order.order_no ?? ""}) — แพ็คเฉพาะของที่ต้องส่งตาม`, `Follow-up ${d.followup.case_no ?? ""} (order ${d.order.order_no ?? ""}) — pack only the follow-up items`), "warn");
    else if (sp.length) say("warn", tr(`ออเดอร์ ${d.order.order_no ?? ""} มีงานพิเศษ ${sp.length} อย่าง — อ่านแล้วยิงการ์ด "รับทราบ"`, `Order ${d.order.order_no ?? ""} has ${sp.length} special task(s) — read, then scan the "Acknowledged" card`), "special");
    else if (gp) say("warn", tr(`ออเดอร์ ${d.order.order_no ?? ""} มีของแถม ${gp} ชิ้น — อย่าลืมใส่ (กล่องสีส้ม)`, `Order ${d.order.order_no ?? ""} has ${gp} free gift(s) — don't forget (orange box)`), "warn");
    else say("ok", tr(`เปิดออเดอร์ ${d.order.order_no ?? ""}`, `Opened order ${d.order.order_no ?? ""}`), "ok");
  }, [overlayFor, say, setAct, settings.record, stationLabel]);

  // ── จบออเดอร์ (หยุดกล้องก่อน แล้วบันทึกเบื้องหลัง ไม่ให้ออเดอร์ถัดไปรอ) ──
  const reopenRef = useRef<(a: Active, sessionId: string) => void>(() => {});
  // แพ็คเสร็จ → พร้อมส่ง (ตั้งค่าในเครื่อง · 2026-11-30): รอพ้นเวลาย้อนกลับ 10 วิ แล้วค่อยนัด · กดย้อนกลับ = ยกเลิกการนัด
  const arrangeTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const finish = useCallback(async (status: PackFinishStatus, method: FinishMethod | null, problem?: string, note?: string) => {
    const a = activeRef.current;
    if (!a) return;
    setAct(null); setProblemOpen(false); setProblemNote(""); doneConfirmAt.current = 0;
    setPhoneTab("queue");
    const r = recRef.current;
    let clip: RecordedClip | null = null;
    if (status === "abandoned") { await r.stop({ discard: true }); }
    else if (r.recording) { clip = await r.stop({ snapshot: true }); }
    else if (autoClipRef.current) { clip = { ...autoClipRef.current, snapshot: await r.snapshot() }; }
    autoClipRef.current = null;
    r.setOverlay(null);

    setSavingCount((n) => n + 1);
    void (async () => {
      let clipMeta: Record<string, unknown> | null = null;
      try {
        if (clip) {
          const sha = await sha256Hex(clip.blob);
          const id = `${a.sessionId ?? a.data.order.id}-${Date.now()}`;
          await (isPackTrial() ? trialClipStore.saveClip : saveClip)({   // 🧪 ซ้อม = เก็บในหน่วยความจำ (ไม่ลง IndexedDB)
            id, session_id: a.sessionId, order_id: a.data.order.id, order_no: a.data.order.order_no, tracking_no: a.data.order.tracking_no,
            packer: packerName, station: settings.station || null, status, created_at: new Date().toISOString(),
            mime: clip.mime, size: clip.blob.size, duration_sec: clip.duration_sec, sha256: sha, video: clip.blob, snapshot: clip.snapshot,
          });
          clipMeta = { store: "local", local_id: id, size: clip.blob.size, duration_sec: clip.duration_sec, mime: clip.mime, sha256: sha, snapshot: !!clip.snapshot };
          // ข้อเสนอ 1 (2026-12-06): เก็บสำเนาเป็นไฟล์ลงโฟลเดอร์/ไดรฟ์ NAS ที่ตั้งไว้ (ไม่มีสิทธิ์/หลุด = เตือน แต่คลิปในเบราว์เซอร์ยังอยู่)
          if (settings.clipStore === "folder" && !isPackTrial()) {
            const name = clipFileName({ order_no: a.data.order.order_no, created_at: new Date().toISOString(), mime: clip.mime });
            const ok = await writeToFolder(name, clip.blob).catch(() => false);
            if (!ok) toast.warning(tr("เก็บสำเนาลงโฟลเดอร์ไม่ได้ (ไดรฟ์หลุด/ต้องอนุญาตอีกครั้ง) — คลิปยังอยู่ในเครื่องนี้ · ไปที่ ตั้งค่าสถานี › ที่เก็บคลิป", "Couldn't copy to the folder (drive disconnected / needs permission again) — the clip is still on this device · go to Station settings › Clip storage"));
          }
        }
      } catch {
        toast.error(tr("เก็บคลิปในเครื่องไม่สำเร็จ (ที่เก็บเต็ม?) — การแพ็คยังบันทึกอยู่", "Couldn't save the clip on this device (storage full?) — packing is still recorded"));
      }
      if (a.sessionId) {
        try {
          const res = await jpost({
            action: "finish", session_id: a.sessionId, status, finish_method: method, problem, problem_note: note,
            box_used: a.boxUsed ?? a.data.box?.name ?? null, box_suggested: a.data.box?.name ?? null, checked_at: a.checkedAt,
            checks: { lines: a.lines.map((l) => ({ id: l.key, qty: l.qty, scanned: l.scanned, manual: l.manual, reason: l.reason })), wrong_scans: a.wrongScans, over_scans: a.overScans },
            clip: clipMeta,
            packaging: status === "done" ? packagingSummary(a.lines).map((p) => ({ sku_id: p.id, code: p.code, name: p.name, qty: p.qty })) : undefined,
            gifts: a.gifts.length ? a.gifts.map((g) => {
              const o = g.gift.options?.find((x) => x.sku_id === g.pick);
              return { rule_id: g.gift.rule_id, rule_name: g.gift.rule_name, tier_min: g.gift.tier_min, basis: g.gift.basis, amount: g.gift.amount, estimated: g.gift.estimated,
                sku_id: g.pick, code: o?.code ?? g.gift.code, name: o?.name ?? g.gift.name, qty: g.qty, given: !g.skipped && itemCount(g) >= g.qty, reason: g.skipped ? g.reason : g.manual > 0 ? "manual" : null };
            }) : undefined,
          });
          const j = await res.json().catch(() => ({}));
          // 🔒 เซิร์ฟเวอร์ไม่ให้จบ (งานพิเศษเพิ่ง/ยังไม่เสร็จ) → เปิดออเดอร์เดิมกลับมา พร้อมผลเช็กและคลิปเดิม
          if (!res.ok && j.special_locked && !activeRef.current && isTrialId(a.sessionId) === isPackTrial()) {
            autoClipRef.current = clip;
            setAct({ ...a, data: { ...a.data, ...spPatch(j), special_lock: true } });
            setPhoneTab("pack");
            say("error", j.error, "error");
          } else if (!res.ok) toast.error(j.error || tr(`บันทึกออเดอร์ ${a.data.order.order_no ?? ""} ไม่สำเร็จ`, `Couldn't save order ${a.data.order.order_no ?? ""}`));
          else if (status !== "abandoned") {
            // ข้อเสนอ 1: ย้อนออเดอร์ที่เพิ่งจบได้ 10 วิ (เปิดกลับมาแพ็คต่อ พร้อมผลเช็กของเดิม)
            const sid = a.sessionId;
            toast.action(`${status === "done" ? tr("แพ็คเสร็จ", "Packed") : tr("บันทึกมีปัญหา", "Saved as problem")} · ${a.data.followup?.case_no ?? a.data.order.order_no ?? ""}`, tr("ย้อนกลับ", "Undo"), () => reopenRef.current(a, sid), { variant: status === "done" ? "success" : "warning", ms: 10_000 });
            // 📦 ข้อเสนอ 5: ข้ามของแถมแล้วจบ → ระบบเปิดงานส่งตามรอไว้ (หน้า รอของ & ซ่อม › ส่งของเพิ่ม)
            if (j.followup_id) toast.info(tr(`ข้ามของแถม — เปิดงาน "ส่งของเพิ่ม" รอไว้ให้แล้ว (ออเดอร์ ${a.data.order.order_no ?? ""})`, `Gift skipped — a "follow-up shipment" job was opened (order ${a.data.order.order_no ?? ""})`));
            if (a.data.followup) { /* งานส่งตาม: ไม่นัดส่งกับร้าน (ออเดอร์เดิมส่งไปแล้ว) */ }
            else if (status === "done" && settings.arrangeOnFinish && sid && isPackTrial()) toast.info(tr("โหมดทดลอง — ไม่นัดส่งกับร้าน", "Trial mode — shipping isn't arranged with the shop"));
            else if (status === "done" && settings.arrangeOnFinish && sid) {
              const o = a.data.order;
              arrangeTimers.current.set(sid, setTimeout(() => { arrangeTimers.current.delete(sid); void arrangeAfterPack({ id: o.id, order_no: o.order_no, source: o.source ?? null, status: o.status, platform_status: o.platform_status }, toast); }, 10_500));
            }
          }
        } catch { toast.error(tr(`เน็ตหลุด — บันทึกออเดอร์ ${a.data.order.order_no ?? ""} ไม่สำเร็จ`, `Connection lost — couldn't save order ${a.data.order.order_no ?? ""}`)); }
      }
      setSavingCount((n) => Math.max(0, n - 1));
      bump();
    })();
  }, [bump, packerName, say, setAct, settings.arrangeOnFinish, settings.clipStore, settings.station, toast]);

  // ── ตรวจก่อนเปิด: ห้ามแพ็ค / เตือน / มีคนอื่นกำลังแพ็คอยู่ (ข้อเสนอ 4) ──
  const openOrder = useCallback(async (d: Lookup, confirmed = false) => {
    // มือถือ: แผงห้ามแพ็ค/ถามก่อนแพ็ค อยู่แท็บ "แพ็ค" → สลับไปให้เห็นปุ่มทันที
    if (d.gate.level === "block") { setPending(null); setBlocked({ order_no: d.order.order_no, reasons: d.gate.reasons }); setPhoneTab("pack"); say("error", d.gate.reasons[0] ?? tr("ห้ามแพ็ค", "Do not pack"), packAlertSound(d.order, false, true) ?? "error"); return; }
    const other = (d.sessions ?? []).find((s) => s.status === "packing" && s.packer_id !== packerId && isFreshLock(s.started_at));
    const reasons = [...(other ? [tr(`${other.packer_name ?? "มีคน"} กำลังแพ็คออเดอร์นี้อยู่ — แพ็คแทน?`, `${other.packer_name ?? "Someone"} is packing this order — pack it instead?`)] : []), ...d.gate.reasons];
    if (reasons.length && !confirmed) { setBlocked(null); setPending({ ...d, gate: { level: "warn", reasons } }); setPhoneTab("pack"); say("warn", reasons[0], packAlertSound(d.order, !!other, false) ?? "warn"); return; }
    await startPacking(d);
  }, [packerId, say, startPacking]);

  // ย้อนกลับจากแจ้งเตือน: ยกเลิกบันทึกเดิม (voided · เก็บประวัติ) แล้วเปิดออเดอร์เดิมพร้อมผลเช็กของ
  reopenRef.current = (a: Active, sessionId: string) => {
    if (isTrialId(sessionId) !== isPackTrial()) { toast.warning(tr("ย้อนกลับไม่ได้ — สลับโหมดทดลองไปแล้ว", "Can't undo — trial mode was switched")); return; }
    if (activeRef.current) { toast.warning(tr("จบหรือปิดออเดอร์ที่กำลังแพ็คก่อน แล้วค่อยกดแพ็คใหม่จาก \"แพ็คแล้ววันนี้\"", "Finish or close the current order first, then re-pack from \"Packed today\"")); return; }
    const t = arrangeTimers.current.get(sessionId);
    if (t) { clearTimeout(t); arrangeTimers.current.delete(sessionId); }   // ย้อนกลับก่อนครบ 10 วิ = ไม่นัดส่ง
    void (async () => {
      const r = await jpost({ action: "reopen", session_id: sessionId, reason: "ย้อนกลับจากแจ้งเตือน" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || tr("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); return; }
      bump();
      await startPacking({ ...a.data, gate: { level: "ok", reasons: [] } }, { lines: a.lines, gifts: a.gifts, history: a.history, boxUsed: a.boxUsed, checkedAt: a.checkedAt });
    })();
  };

  // แพ็คใหม่จาก "แพ็คแล้ววันนี้" (ข้อเสนอ 2)
  const repack = useCallback(async (s: TodaySession) => {
    if (activeRef.current) { toast.warning(tr("จบหรือปิดออเดอร์ที่กำลังแพ็คก่อน", "Finish or close the current order first")); return; }
    const r = await jpost({ action: "reopen", session_id: s.id, reason: "แพ็คใหม่จากรายการวันนี้" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast.error(j.error || tr("เปิดกลับมาแพ็คไม่สำเร็จ", "Couldn't reopen for packing")); return; }
    bump();
    const res = await lookup({ orderId: s.followup_id ? followupQueueId(s.followup_id) : s.order_id });
    if (res.data) await openOrder(res.data, true);
    else toast.error(res.error ?? tr("เปิดออเดอร์ไม่สำเร็จ", "Couldn't open the order"));
  }, [bump, lookup, openOrder, toast]);

  // เลือกจากคิว (แทนการยิงใบปะหน้า)
  const pickFromQueue = useCallback(async (row: QueueRow) => {
    const a = activeRef.current;
    if (a) {
      if ((a.data.followup ? followupQueueId(a.data.followup.id) : a.data.order.id) === row.id) { setPhoneTab("pack"); return; }
      toast.warning(tr(`กำลังแพ็ค ${a.data.order.order_no ?? ""} อยู่ — กด "แพ็คเสร็จ" หรือ "ปิดออเดอร์นี้" ก่อน`, `Still packing ${a.data.order.order_no ?? ""} — press "Done packing" or "Close this order" first`)); return;
    }
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true);
    try {
      const res = await lookup({ orderId: row.id });
      if (res.data) await openOrder(res.data);
      else say("error", res.error ?? tr("เปิดออเดอร์ไม่สำเร็จ", "Couldn't open the order"), "error");
    } finally { busyRef.current = false; setBusy(false); }
  }, [lookup, openOrder, say, toast]);

  // ── จบแบบ "เสร็จ" (เช็กไม่ครบต้องกดซ้ำยืนยัน → บันทึกเป็นมีปัญหา: ของขาด) ──
  const requestDone = useCallback((method: FinishMethod) => {
    const a = activeRef.current;
    if (!a) return;
    if (needsAck(a)) { say("error", ackBlockText(), "error"); return; }   // บล็อก: ยังไม่รับทราบงานพิเศษ จบไม่ได้
    if (blockingDefects(a.defects).length) { say("error", defectBlockText(), "error"); return; }   // 🧯 บล็อก: ของเสียยังไม่เลือกทางไปต่อ
    if (defectDraftRef.current) { say("warn", tr("ยังเปิดแผงแจ้งของเสียอยู่ — บันทึกหรือยกเลิกก่อน", "The defect form is still open — save or cancel it first"), "warn"); return; }
    const gl = giftsLeft(a);
    const sl = specialBlock(a);
    if (sl.length) { say("error", specialBlockText(sl, getLang()), "error"); return; }   // 🔒 บล็อก: งานพิเศษยังไม่ติ๊กเสร็จ (ต้องจบเพราะเหตุอื่น = ปุ่ม "มีปัญหา")
    if (gl.length) { say("error", giftBlockText(gl.length), "error"); return; }   // 🎁 บล็อก: ของแถมยังไม่ใส่/ไม่ข้าม (ไม่มีทางลัดกดซ้ำ)
    if (allChecked(a.lines)) { sound("done"); void finish("done", method); return; }
    const now = Date.now();
    if (now - doneConfirmAt.current < 4000) { sound("warn"); void finish("problem", method, "missing", "จบทั้งที่เช็กไม่ครบ"); return; }
    doneConfirmAt.current = now;
    const p = checkProgress(a.lines);
    say("warn", tr(`ยังเช็กไม่ครบ (${p.done}/${p.total}) — กดจบอีกครั้งใน 4 วิ = บันทึกเป็น "มีปัญหา: ของขาด" · หรือติ๊กมือที่รายการ`, `Not all checked (${p.done}/${p.total}) — press finish again within 4 s = save as "Problem: missing item" · or tick by hand on the list`), "warn");
  }, [finish, say, sound]);

  // ── 🎁 รับทราบงานพิเศษ (การ์ด *PK-ACK · ปุ่ม · Space/Enter/แป้นเหยียบ) — ครั้งเดียวต่อออเดอร์ ──
  //    ไม่มีงานพิเศษ/รับทราบไปแล้ว = เสียง "ผิด" (กันรับทราบล่วงหน้า) · บันทึกล้มเหลว = แพ็คต่อได้ แต่เตือน
  const ackSpecial = useCallback((method: "card" | "button" | "key") => {
    const a = activeRef.current;
    if (!needsAck(a) || !a) { say("error", a?.ackAt ? tr("รับทราบงานพิเศษไปแล้ว", "Special work already acknowledged") : tr("ไม่มีงานพิเศษให้รับทราบ", "No special work to acknowledge"), "error"); return; }
    const items = specialOf(a.data);
    const at = new Date().toISOString();
    setAct({ ...a, ackAt: at, ackBy: packerName });
    recRef.current.setOverlay(overlayFor(a.data, { at, by: packerName }));
    say("ok", tr("รับทราบงานพิเศษแล้ว — ยิงสินค้าต่อได้", "Special work acknowledged — keep scanning items"), "ok");
    if (!a.sessionId) return;
    void jpost({ action: "ack", session_id: a.sessionId, method, items: items.map((i) => (i.text ? `${i.label}: ${i.text}` : i.label)) })
      .then(async (r) => { if (!r.ok) { const j = await r.json().catch(() => ({})); toast.error(j.error || tr("บันทึกการรับทราบไม่สำเร็จ — แพ็คต่อได้ แต่ประวัติอาจไม่ครบ", "Couldn't save the acknowledgement — you can keep packing, but the history may be incomplete")); } })
      .catch(() => toast.error(tr("เน็ตหลุด — บันทึกการรับทราบไม่สำเร็จ (แพ็คต่อได้)", "Connection lost — acknowledgement not saved (you can keep packing)")));
  }, [overlayFor, packerName, say, setAct, toast]);

  // ── 🔒 ติ๊กงานพิเศษทีละงาน (แตะ · การ์ด *PK-SPDONE) · หัวหน้าปลดล็อก · เช็กอีกครั้ง — รอเซิร์ฟเวอร์ตอบก่อนค่อยขึ้นว่าเสร็จ ──
  const [spBusy, setSpBusy] = useState(false);
  const spBusyRef = useRef(false);
  const spCall = useCallback(async (body: Record<string, unknown>, after: (cur: Active) => Active): Promise<Active | null> => {
    const a = activeRef.current;
    if (!a?.sessionId || spBusyRef.current) return null;
    spBusyRef.current = true; setSpBusy(true);
    try {
      const r = await jpost({ ...body, session_id: a.sessionId, ...(isPackTrial() ? { base: spState(a.data) } : {}) });
      const j = await r.json().catch(() => ({})) as Record<string, unknown>;
      const cur = activeRef.current;
      if (!cur || cur.sessionId !== a.sessionId) return null;
      const merged = { ...cur, data: { ...cur.data, ...spPatch(j) } };
      if (!r.ok) { setAct(merged); say("error", typeof j.error === "string" ? j.error : tr("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again"), "error"); return null; }
      const next = after(merged);
      setAct(next);
      return next;
    } catch { say("error", tr("เน็ตหลุด — ยังไม่บันทึก ลองใหม่", "Connection lost — not saved, try again"), "error"); return null; }
    finally { spBusyRef.current = false; setSpBusy(false); }
  }, [say, setAct]);
  const tickSpecial = useCallback(async (it: SpecialItem, on: boolean) => {
    if (needsAck(activeRef.current)) { say("error", ackBlockText(), "error"); return; }
    const hk = `special:${it.keys[0]}`;
    const next = await spCall({ action: "special_tick", keys: it.keys, on }, (cur) => {
      if (on) return { ...cur, history: [...cur.history, { key: hk, kind: "manual" }] };
      const i = cur.history.map((h) => h.key).lastIndexOf(hk);
      return i < 0 ? cur : { ...cur, history: cur.history.filter((_, n) => n !== i) };
    });
    if (!next) return;
    const n = specialTodo(specialOf(next.data), spState(next.data)).length;
    if (!on) say("info", tr(`เลิกติ๊ก: ${it.label} — กลับเป็นยังไม่เสร็จ`, `Unticked: ${it.label} — back to not done`), "ok");
    else if (n) say("ok", tr(`${it.label} เสร็จแล้ว · เหลืองานพิเศษอีก ${n}`, `${it.label} done · ${n} special task(s) left`), "ok");
    else if (allChecked(next.lines) && !giftsLeft(next).length) say("ok", tr("งานพิเศษ + สินค้าครบแล้ว — ปิดกล่องแล้วจบได้เลย", "Special work and items done — close the box and finish"), "done");
    else say("ok", tr("งานพิเศษเสร็จครบแล้ว", "All special work done"), "ok");
  }, [say, spCall]);
  const unlockSpecial = useCallback(async (on: boolean) => {
    const a = activeRef.current;
    if (!a) return;
    let reason: string | null = null;
    if (on) {
      const left = specialBlock(a);
      reason = await askText({ title: tr("อนุญาตให้แพ็คก่อนงานพิเศษเสร็จ?", "Allow packing before special work is done?"), required: true, confirmText: tr("อนุญาต", "Allow"),
        message: `${tr("งานที่ยังไม่เสร็จ", "Not done yet")}: ${left.map((i) => (i.text ? `${i.label} (${i.text})` : i.label)).join(" · ")}`, placeholder: tr("เหตุผล เช่น ลูกค้าขอยกเลิกการ์ด", "Reason, e.g. customer cancelled the card") });
      if (reason === null) return;
    }
    const keys = specialTodo(specialOf(a.data), spState(a.data)).flatMap((i) => i.keys);
    const next = await spCall({ action: "special_unlock", on, reason, keys }, (cur) => cur);
    if (next) say(on ? "warn" : "info", on ? tr("ปลดล็อกแล้ว — แพ็คต่อได้ (บันทึกชื่อและเหตุผลไว้)", "Unlocked — you can finish (name and reason recorded)") : tr("ล็อกกลับแล้ว", "Locked again"), on ? "warn" : "ok");
  }, [say, spCall]);
  const recheckSpecial = useCallback(async () => {
    const a = activeRef.current;
    if (!a || spBusyRef.current) return;
    spBusyRef.current = true; setSpBusy(true);
    const res = await lookup({ orderId: a.data.order.id });
    spBusyRef.current = false; setSpBusy(false);
    const cur = activeRef.current;
    if (!cur || cur.sessionId !== a.sessionId) return;
    if (!res.data) { say("error", res.error ?? tr("เช็กไม่สำเร็จ ลองใหม่", "Couldn't check — try again"), "error"); return; }
    const next = { ...cur, data: { ...cur.data, ...spPatch(res.data as unknown as Record<string, unknown>) } };
    setAct(next);
    const n = specialBlock(next).length;
    say(n ? "warn" : "ok", n ? tr(`ยังเหลืองานพิเศษ ${n} อย่าง`, `${n} special task(s) still left`) : tr("งานพิเศษผ่านแล้ว — แพ็คต่อได้", "Special work cleared — you can finish"), n ? "warn" : "ok");
  }, [lookup, say, setAct]);

  // ── ย้อนการยิงล่าสุด (ข้อเสนอ 3: ปุ่ม · การ์ด *PK-UNDO · Ctrl+Z) ──
  const undoLast = useCallback(() => {
    const a = activeRef.current;
    if (!a) return;
    // ✋ กำลังเลือกบรรทัดจากการ์ดติ๊กมือ → ย้อน = ยกเลิกการเลือก (ยังไม่ลบการยิง · ข้อเสนอ 1)
    if (pickRef.current) { setPickKey(null); say("info", tr("ยกเลิกการเลือกติ๊กมือแล้ว", "Hand-tick selection cancelled")); return; }
    const last = a.history[a.history.length - 1];
    if (!last) { say("info", tr("ยังไม่มีการยิงให้ย้อน", "No scan to undo yet")); return; }
    if (last.key.startsWith("special:")) {   // 🔒 ย้อนการติ๊กงานพิเศษ
      const it = specialOf(a.data).find((i) => `special:${i.keys[0]}` === last.key);
      if (it) void tickSpecial(it, false); else setAct({ ...a, history: a.history.slice(0, -1) });
      return;
    }
    if (last.key.startsWith("gift:")) {   // 🎁 ย้อนของแถม
      const gifts = undoItemScan(a.gifts, last.key, last.kind).map((g) => (g.key === last.key && itemCount(g) === 0 && g.gift.options ? { ...g, pick: null } : g));
      setAct({ ...a, gifts, history: a.history.slice(0, -1) });
      say("info", `${tr("ย้อนแล้ว", "Undone")}: ${tr("ของแถม", "gift")} ${a.gifts.find((g) => g.key === last.key)?.gift.code ?? ""} −1`, "ok");
      return;
    }
    const lines = undoItemScan(a.lines, last.key, last.kind);
    setAct({ ...a, lines, history: a.history.slice(0, -1), checkedAt: allChecked(lines) ? a.checkedAt : null });
    const l = a.lines.find((x) => x.key === last.key);
    say("info", `${tr("ย้อนแล้ว", "Undone")}: ${l?.info.sku_code ?? l?.info.name ?? ""} −1`, "ok");
  }, [say, setAct, tickSpecial]);

  const minusLine = (key: string) => {
    const a = activeRef.current;
    if (!a) return;
    const lines = undoItemScan(a.lines, key, "scan");
    const idx = a.history.map((h) => h.key).lastIndexOf(key);
    setAct({ ...a, lines, history: idx >= 0 ? [...a.history.slice(0, idx), ...a.history.slice(idx + 1)] : a.history, checkedAt: allChecked(lines) ? a.checkedAt : null });
  };

  // ── 🧯 ของเสีย: เปิดแผง · บันทึก · เลือกทางไปต่อของออเดอร์ ──
  const openDefect = useCallback((sku = "") => {
    const a = activeRef.current;
    if (defectDraftRef.current) { say("info", tr("แผงแจ้งของเสียเปิดอยู่แล้ว — ยิงสินค้าที่เสีย", "The defect form is already open — scan the defective item")); return; }
    setProblemOpen(false);
    setDefectDraft(newDefectDraft(a ? "packing" : "warehouse", sku));
    setPhoneTab("pack");
    say("warn", tr("แจ้งของเสีย — ยิงสินค้าที่เสีย แล้วยิงการ์ดรหัส D…", "Report defect — scan the defective item, then a D-code card"), "warn");
  }, [say, setDefectDraft]);

  const saveDefect = useCallback(async () => {
    const d = defectDraftRef.current;
    if (!d || defectSaving) return;
    const err = validateDefectInput({ sku: d.sku, qty: d.qty, defect_code: d.code, found_at: d.found_at }, getLang());
    if (err) { say("error", err, "error"); return; }
    const a = activeRef.current;
    setDefectSaving(true);
    try {
      const r = await packFetch("/api/packing/defects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        action: "create", sku: d.sku, qty: d.qty, defect_code: d.code, found_at: d.found_at, images: d.images, note: d.note,
        platform_order_id: d.found_at === "packing" && a ? a.data.order.id : null, packing_session_id: d.found_at === "packing" && a ? a.sessionId : null, station: settings.station,
      }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.case) { say("error", j.error || tr("บันทึกของเสียไม่สำเร็จ", "Couldn't save the defect"), "error"); return; }
      const c = j.case as DefectCase;
      setDefectDraft(null);
      const cur = activeRef.current;
      if (cur && c.platform_order_id === cur.data.order.id) setAct({ ...cur, defects: [...cur.defects, c] });
      setDefectsCount((n) => (n == null ? n : n + 1));
      say("warn", tr(`บันทึกของเสีย ${c.case_no ?? ""} แล้ว — แจ้งทีมผลิต/QC แล้ว`, `Defect ${c.case_no ?? ""} saved — production/QC notified`), "warn");
      toast.action(tr(`บันทึกของเสีย ${c.case_no ?? ""}`, `Defect ${c.case_no ?? ""} saved`), tr("ย้อนกลับ", "Undo"), () => {
        void packFetch("/api/packing/defects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id: c.id }) }).then((rr) => {
          if (!rr.ok) { toast.error(tr("ย้อนกลับไม่สำเร็จ", "Couldn't undo")); return; }
          const now = activeRef.current;
          if (now) setAct({ ...now, defects: now.defects.filter((x) => x.id !== c.id) });
          setDefectsCount((n) => (n == null ? n : Math.max(0, n - 1)));
          toast.success(tr("ย้ายเคสลงถังขยะแล้ว", "Case moved to trash"));
        });
      }, { variant: "warning", ms: 10_000 });
    } catch { say("error", tr("เน็ตหลุด — บันทึกของเสียไม่สำเร็จ ลองใหม่", "Connection lost — defect not saved, try again"), "error"); }
    finally { setDefectSaving(false); }
  }, [defectSaving, say, setAct, setDefectDraft, settings.station, toast]);
  const saveDefectRef = useRef(saveDefect);
  useEffect(() => { saveDefectRef.current = saveDefect; }, [saveDefect]);

  const defectOrderAction = useCallback(async (c: DefectCase, oa: DefectOrderAction) => {
    setDefectBusy(true);
    try {
      const r = await packFetch("/api/packing/defects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "order_action", id: c.id, order_action: oa }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.case) { say("error", j.error || tr("บันทึกไม่สำเร็จ", "Couldn't save"), "error"); return; }
      const cur = activeRef.current;
      if (cur) setAct({ ...cur, defects: cur.defects.map((x) => (x.id === c.id ? (j.case as DefectCase) : x)) });
      if (oa === "replace") say("ok", tr("ส่งชิ้นใหม่แทน — หยิบชิ้นใหม่มาแพ็คต่อได้เลย", "Replacing — grab a new piece and keep packing"), "ok");
      else {
        say("warn", tr("เข้ารายการรอของแล้ว — ปิดออเดอร์นี้ไว้ก่อน (บันทึกเป็น \"มีปัญหา: ของเสีย\")", "Added to the wait list — closing this order for now (saved as \"Problem: damaged\")"), "warn");
        const still = activeRef.current;
        if (still && !blockingDefects(still.defects).length) void finish("problem", "button", "damaged", `ของเสีย ${c.case_no ?? ""} · รอของ`);
      }
    } catch { say("error", tr("เน็ตหลุด ลองใหม่", "Connection lost, try again"), "error"); }
    finally { setDefectBusy(false); }
  }, [finish, say, setAct]);

  // ── ตัวรับรหัสทุกทาง (เครื่องยิง / กล้อง / พิมพ์) ──
  const handleScan = useCallback(async (raw: string) => {
    const code = raw.trim();
    if (!code || busyRef.current) return;
    const cmd = parsePackCommand(code);
    const a = activeRef.current;
    // 🧯 แผงแจ้งของเสียเปิดอยู่: ของที่ยิง (ไม่ใช่การ์ดคำสั่ง) = สินค้าที่เสีย
    const dd = defectDraftRef.current;
    if (dd && !cmd) {
      const line = a?.lines.find((l) => l.codes.some((c) => c.toUpperCase() === code.toUpperCase()));
      const sku = line?.info.sku_code ?? line?.info.shop_code ?? code;
      setDefectDraft({ ...dd, sku }); say("ok", tr(`ของเสีย: ${sku} — ยิงการ์ดรหัส D… ต่อ`, `Defect: ${sku} — now scan a D-code card`), "ok"); return;
    }
    if (cmd) {
      if (cmd.kind === "ack") { ackSpecial("card"); return; }
      if (cmd.kind === "defect") { openDefect(); return; }
      if (cmd.kind === "defect_code") {
        const opt = defectCodes.codes.find((c) => c.code === cmd.code);
        if (!opt) { say("error", tr(`ไม่รู้จักรหัส ${cmd.code}`, `Unknown code ${cmd.code}`), "error"); return; }
        const base = defectDraftRef.current ?? newDefectDraft(a ? "packing" : "warehouse");
        setDefectDraft({ ...base, code: opt.code }); say("ok", `${opt.code} ${opt.name}${base.sku ? tr(" — ยิงการ์ด \"บันทึก\"", " — scan the \"Save\" card") : tr(" — ยิงสินค้าที่เสีย", " — scan the defective item")}`, "ok"); return;
      }
      if (cmd.kind === "save") {
        if (!defectDraftRef.current) { say("info", tr("การ์ด \"บันทึก\" ใช้ตอนแจ้งของเสีย — ยิงการ์ด \"ของเสีย\" ก่อน", "The \"Save\" card is for defect reports — scan the \"Defect\" card first")); return; }
        void saveDefectRef.current(); return;
      }
      if (cmd.kind === "box") {
        if (!a) { say("info", tr(`การ์ดกล่อง ${cmd.box} — เปิดออเดอร์ก่อน`, `Box card ${cmd.box} — open an order first`)); return; }
        setAct({ ...a, boxUsed: cmd.box }); say("ok", tr(`ใช้กล่อง ${cmd.box}`, `Using box ${cmd.box}`), "ok"); return;
      }
      if (!a) {
        if (cmd.kind === "done" && pendingRef.current) { await openOrder(pendingRef.current, true); return; }
        say("info", tr("ยังไม่มีออเดอร์ที่กำลังแพ็ค — ยิงใบปะหน้าหรือเลือกจากคิวก่อน", "No order being packed — scan a shipping label or pick from the queue first")); return;
      }
      if (cmd.kind === "special_done") {   // 🔒 ยิง 1 ครั้ง = ติ๊กงานที่ยังไม่เสร็จงานแรก (กำลังบันทึกอยู่ = ไม่นับ กันยิงรัว)
        if (needsAck(a)) { say("error", ackBlockText(), "error"); return; }
        if (spBusyRef.current) return;
        const it = a.data.followup ? undefined : specialOf(a.data).find((i) => !specialDone(i, spState(a.data)));
        if (!it) { say("info", tr("ไม่มีงานพิเศษที่ค้างอยู่", "No unfinished special work")); return; }
        await tickSpecial(it, true); return;
      }
      if (cmd.kind === "manual") {
        if (needsAck(a)) { say("error", ackBlockText(), "error"); return; }
        const cur = pickRef.current ? a.lines.find((l) => l.key === pickRef.current && itemCount(l) < l.qty) : undefined;
        if (cur) {   // ยิงซ้ำ = ติ๊ก 1 ชิ้น
          setPickKey(null);
          manualTickRef.current(cur.key, MANUAL_REASONS[0]);
          const n = itemCount(cur) + 1;
          say("ok", tr(`ติ๊กแล้ว ${cur.info.sku_code ?? cur.info.name} (ไม่มีสติกเกอร์บาร์โค้ด) ${n}/${cur.qty}`, `Ticked ${cur.info.sku_code ?? cur.info.name} (no barcode sticker) ${n}/${cur.qty}`));
          return;
        }
        const k = firstUnfinishedKey(a.lines);
        if (!k) { setPickKey(null); say("info", tr("สินค้าครบแล้ว — ไม่มีรายการให้ติ๊ก", "All items done — nothing to tick")); return; }
        const l = a.lines.find((x) => x.key === k);
        setPickKey(k);
        say("info", tr(`เลือก ${l?.info.sku_code ?? l?.info.name ?? ""} — ยิงการ์ด "ติ๊กมือ" อีกครั้ง = ติ๊ก 1 ชิ้น (แตะรายการอื่นเพื่อเปลี่ยนได้)`, `Selected ${l?.info.sku_code ?? l?.info.name ?? ""} — scan "Hand Tick" again to tick 1 piece (tap another item to change)`), "ok");
        return;
      }
      if (cmd.kind === "done") requestDone("card");
      else if (cmd.kind === "undo") undoLast();
      else if (cmd.kind === "problem") { setProblemOpen(true); sound("warn"); }
      else if (cmd.kind === "skip") { void finish("abandoned", "card"); say("info", tr("ปิดออเดอร์นี้แล้ว (ไม่บันทึกว่าแพ็ค)", "Order closed (not saved as packed)")); }
      else if (cmd.kind === "redo") {
        await recRef.current.stop({ discard: true });
        autoClipRef.current = null;
        const ok = settings.record && recRef.current.start(overlayFor(a.data, a.ackAt ? { at: a.ackAt, by: a.ackBy } : null));
        say(ok ? "ok" : "warn", ok ? tr("เริ่มอัดคลิปใหม่", "Recording a new clip") : tr("กล้องไม่พร้อม", "Camera not ready"), ok ? "ok" : "warn");
      }
      return;
    }

    // กำลังแพ็คอยู่ → ลองนับเป็นสินค้าก่อน
    if (a) {
      if (pickRef.current) setPickKey(null);   // ✋ ยิงสินค้าจริงระหว่างเลือกติ๊กมือ = ยกเลิกการเลือก แล้วนับตามปกติ (ข้อเสนอ 2)
      const r = applyItemScan(a.lines, code);
      // 🎁 ไม่ใช่สินค้า / สินค้าตัวนี้ครบแล้ว → ลองนับเป็นของแถม (ของแถมเป็น SKU เดียวกับที่ลูกค้าซื้อได้)
      const gs = r.result.kind !== "ok" && a.gifts.length ? applyItemScan(a.gifts, code) : null;
      if (gs && (gs.result.kind === "ok" || (gs.result.kind === "over" && r.result.kind === "not_in_order"))) {
        if (needsAck(a)) { say("error", ackBlockText(), "error"); return; }
        if (gs.result.kind === "over") { setAct({ ...a, overScans: a.overScans + 1 }); say("error", tr("ของแถมชิ้นนี้ใส่ครบแล้ว — เอาชิ้นที่เกินออก", "This gift is already added — take the extra one out"), "over"); return; }
        const key = gs.result.key;
        const gifts = (gs.items as GiftLine[]).map((x) => (x.key === key ? { ...x, skipped: false, reason: null, pick: x.pick ?? pickByCode(x.gift, code) } : x));
        setAct({ ...a, gifts, history: [...a.history, { key, kind: "scan" }] });
        const left = giftsLeft({ gifts }).length;
        if (!left && allChecked(a.lines) && specialBlock(a).length) say("warn", spLeftText(specialBlock(a).length), "warn");
        else if (!left && allChecked(a.lines)) say("ok", tr("ของแถม + สินค้าครบแล้ว — ปิดกล่องแล้วจบได้เลย", "Gifts and items done — close the box and finish"), "done");
        else say("ok", left ? tr(`ใส่ของแถมแล้ว · เหลืออีก ${left} อย่าง`, `Gift added · ${left} left`) : tr("ใส่ของแถมครบแล้ว", "All gifts added"), "ok");
        return;
      }
      if ((r.result.kind === "ok" || r.result.kind === "over") && needsAck(a)) { say("error", ackBlockText(), "error"); return; }   // บล็อก
      if (r.result.kind === "ok") {
        const lines = r.items as Line[];
        const all = allChecked(lines);
        setAct({ ...a, lines, history: [...a.history, { key: r.result.key, kind: "scan" }], checkedAt: all ? a.checkedAt ?? new Date().toISOString() : a.checkedAt });
        if (all && giftsLeft(a).length) say("warn", tr("สินค้าครบแล้ว — เหลือใส่ของแถม (กล่องสีส้ม)", "All items checked — now add the free gift (orange box)"), "warn");
        else if (all && specialBlock(a).length) say("warn", spLeftText(specialBlock(a).length), "warn");
        else if (all) say("ok", tr("ของครบแล้ว — ปิดกล่องแล้วจบได้เลย", "All items checked — close the box and finish"), "done"); else sound("ok");
        return;
      }
      if (r.result.kind === "over") {
        setAct({ ...a, overScans: a.overScans + 1, overFlash: { key: r.result.key, at: Date.now() } });
        say("error", tr("เกินจำนวนที่สั่ง — เอาชิ้นที่เกินออก", "More than ordered — take the extra item out"), "over"); return;
      }
    }

    // 🔁 ยิงตัวเดิมของบรรทัดที่เปลี่ยนสินค้าแล้ว = ผิดชิ้น บอกตัวที่ต้องหยิบ
    const swapped = a?.lines.find((l) => l.info.swap_from_codes?.some((c) => c.trim().toUpperCase() === code.trim().toUpperCase()));
    if (a && swapped) {
      setAct({ ...a, wrongScans: [...a.wrongScans, code].slice(-50) });
      say("error", tr(`ตัวเดิม — ออเดอร์นี้เปลี่ยนสินค้าแล้ว ให้หยิบ ${swapped.info.sku_code ?? "ตัวใหม่"}`, `Old item — this order was changed, pick ${swapped.info.sku_code ?? "the new item"}`), "error"); return;
    }

    // ไม่ใช่สินค้าในออเดอร์ → ลองค้นเป็นใบปะหน้า
    busyRef.current = true; setBusy(true);
    try {
      const res = await lookup({ code });
      if (res.data) {
        const d = res.data;
        if (a && d.order.id === a.data.order.id) { say("info", tr("ออเดอร์นี้กำลังแพ็คอยู่", "This order is already being packed")); return; }
        const p = pendingRef.current;
        if (!a && p && p.order.id === d.order.id) { await openOrder(d, true); return; }   // ยิงใบเดิมซ้ำ = ยืนยันแพ็คต่อ
        if (a) {
          if (blockingDefects(a.defects).length) { say("error", defectBlockText(), "error"); return; }
          if (specialBlock(a).length) { say("error", specialBlockText(specialBlock(a), getLang()), "error"); return; }   // 🔒 ยิงใบถัดไปไม่ได้จนกว่างานพิเศษเสร็จ
          if (giftsLeft(a).length) { say("error", giftBlockText(giftsLeft(a).length), "error"); return; }   // 🎁 ยิงใบถัดไปไม่ได้จนกว่าจะใส่/ข้ามของแถม
          if (allChecked(a.lines)) { sound("done"); await finish("done", "next_label"); }
          else { await finish("problem", "next_label", "missing", "ยิงใบถัดไปทั้งที่เช็กไม่ครบ"); toast.warning(tr(`ออเดอร์ ${a.data.order.order_no ?? ""} ยังเช็กไม่ครบ — บันทึกเป็น "มีปัญหา: ของขาด" (แก้ได้ใน "แพ็คแล้ววันนี้")`, `Order ${a.data.order.order_no ?? ""} wasn't fully checked — saved as "Problem: missing item" (edit in "Packed today")`)); }
        }
        await openOrder(d);
        return;
      }
      if (a) {
        setAct({ ...a, wrongScans: [...a.wrongScans, code].slice(-50) });
        say("error", tr(`สินค้านี้ไม่อยู่ในออเดอร์ (${code})`, `This item isn't in the order (${code})`), "error"); return;
      }
      if (res.notFound) { say("error", res.error ?? tr("ไม่พบออเดอร์", "Order not found"), "error"); return; }
      say("error", res.error ?? tr("ค้นไม่สำเร็จ", "Search failed"), "error");
    } finally { busyRef.current = false; setBusy(false); }
  }, [ackSpecial, defectCodes.codes, finish, lookup, openOrder, openDefect, overlayFor, requestDone, say, setAct, setDefectDraft, settings.record, sound, tickSpecial, toast, undoLast]);
  const handleScanRef = useRef(handleScan);
  useEffect(() => { handleScanRef.current = handleScan; }, [handleScan]);

  // 📱 แบบ C: ทดสอบเครื่องยิงวันละครั้ง (ยิงแรกของวันไม่นับเป็นออเดอร์) · กันคีย์บอร์ดบนจอเด้ง (เอาเคอร์เซอร์ออกจากช่องพิมพ์หลังยิง)
  const gunTestPending = pm === "gun" && needsGunTest(gunTestDay);
  useScanGun((code) => {
    setLastScanAt(Date.now()); setTyped("");
    if (pm === "gun") {
      const el = document.activeElement as HTMLElement | null;
      if (el && el !== manualRef.current && /^(INPUT|TEXTAREA)$/.test(el.tagName)) el.blur();
      if (gunTestPending) { const d = bkkToday(); lsSet(LS_GUN_TEST, d); setGunTestDay(d); say("ok", tr(`เครื่องยิงใช้ได้ (${code}) — เริ่มแพ็คได้เลย`, `Scanner works (${code}) — start packing`), "ok"); return; }
    }
    void handleScan(code);
  }, { enabled: tab === "station" && !remotePhone, allowIn: manualRef });   // allowIn: เคอร์เซอร์รออยู่ช่องยิงก็ยังอ่านแป้นไทยถูก
  // คำสั่งปุ่มจากมือถือแบบ A → ทำที่คอม
  useEffect(() => {
    remoteCmdRef.current = (c) => {
      if (c === "done") requestDone("button");
      else if (c === "undo") undoLast();
      else if (c === "defect") openDefect();
      else if (c === "problem") { if (activeRef.current) { setProblemOpen(true); sound("warn"); } }
    };
  }, [openDefect, requestDone, sound, undoLast]);
  const pickPhoneMode = (m: PhoneMode) => {
    if (m === "pair" && activeRef.current) { toast.warning(tr("จบหรือปิดออเดอร์ที่กำลังแพ็คก่อน แล้วค่อยสลับเป็น \"ยิงให้คอม\"", "Finish or close the current order before switching to \"Scanner for computer\"")); return; }
    setModeSheet(false); setPhoneModeState(m); lsSet(LS_MODE, m || null);
    const cam = modeCamera(m);
    if (cam) updateSettings({ ...settings, ...cam });
  };
  const newPcPair = () => { const ch = newChannelId(); remotePc.bye(); setPcPair(ch); lsSet(LS_PAIR_PC, writePair(ch)); };
  const openPairModal = () => { if (!pcPair) newPcPair(); setPairModal(true); };
  const unpairPc = () => { remotePc.bye(); setPcPair(null); lsSet(LS_PAIR_PC, null); setPairModal(false); toast.success(tr("ยกเลิกการจับคู่มือถือแล้ว", "Phone unpaired")); };
  const unpairPhone = () => { setPhonePair(null); lsSet(LS_PAIR_PHONE, null); };
  // มือถือเปิดหน้าแพ็คครั้งแรก (ยังไม่เลือกแบบ) → ถามครั้งเดียว (ข้อเสนอ 4)
  const modeAsked = useRef(false);
  useEffect(() => { if (!modeAsked.current && isPhone && tab === "station" && !phoneMode && !lsGet(LS_MODE)) { modeAsked.current = true; setModeSheet(true); } }, [isPhone, tab, phoneMode]);

  // แป้นเหยียบ / Spacebar / F9 = จบ · Ctrl+Z = ย้อนการยิงล่าสุด (ไม่นับตอนพิมพ์ในช่อง หรือเป็นส่วนหนึ่งของการยิงรัว)
  useEffect(() => {
    if (tab !== "station") return;
    let lastKey = 0;
    const h = (e: KeyboardEvent) => {
      const now = performance.now();
      const gap = now - lastKey;
      lastKey = now;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName))) return;
      if (document.querySelector("[data-erp-modal]")) return;
      if ((e.ctrlKey || e.metaKey) && shortcutKey(e) === "z" && activeRef.current) { e.preventDefault(); undoLast(); return; }
      // 🎁 รอรับทราบงานพิเศษ: Space / Enter / แป้นเหยียบ = รับทราบ (ไม่นับตอนเครื่องยิงพิมพ์รัว)
      if (["Space", "Enter", "NumpadEnter", "F9"].includes(e.code) && gap > 150 && !e.repeat && needsAck(activeRef.current)) { e.preventDefault(); ackSpecial("key"); return; }
      if ((e.code === "Space" || e.code === "F9") && gap > 150 && !e.repeat) {
        if (!activeRef.current && !pendingRef.current) return;
        if (defectDraftRef.current) return;   // 🧯 แผงของเสียเปิดอยู่ — Space ไม่จบออเดอร์
        e.preventDefault();
        if (activeRef.current) requestDone(e.code === "F9" ? "pedal" : "button");
        else if (pendingRef.current) void openOrder(pendingRef.current, true);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [ackSpecial, openOrder, requestDone, tab, undoLast]);

  // 🎁 เสียง "งานพิเศษ" ดังซ้ำทุก 5 วิ จนกว่าจะรับทราบ (ข้อเสนอ 2 · กันคนไม่ได้มองจอ)
  const ackPending = needsAck(active);
  useEffect(() => {
    if (!ackPending || tab !== "station" || !settings.sound) return;
    const t = window.setInterval(() => playPackSound("special"), 5000);
    return () => window.clearInterval(t);
  }, [ackPending, tab, settings.sound]);
  // ช่องยิงบาร์โค้ดมีเคอร์เซอร์อยู่ (PC) → Space ในช่องว่าง = รับทราบ (เว้นตอนเครื่องยิงพิมพ์รัว)
  const inputKeyAt = useRef(0);

  // กันปิดแท็บตอนกำลังบันทึก/แพ็คอยู่
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (activeRef.current || savingCount > 0) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [savingCount]);

  const manualTick = (key: string, reason: string) => {
    const a = activeRef.current;
    if (!a) return;
    if (needsAck(a)) { say("error", ackBlockText(), "error"); return; }
    const lines = a.lines.map((l) => (l.key === key && itemCount(l) < l.qty ? { ...l, manual: l.manual + 1, reason } : l));
    const all = allChecked(lines);
    setAct({ ...a, lines, history: [...a.history, { key, kind: "manual" }], checkedAt: all ? a.checkedAt ?? new Date().toISOString() : a.checkedAt });
    if (all && specialBlock(a).length) say("warn", spLeftText(specialBlock(a).length), "warn"); else sound(all ? "done" : "ok");
  };
  manualTickRef.current = manualTick;
  // 🎁 ของแถม: แตะ "ใส่แล้ว" (ทีละชิ้น) · ข้าม (ของหมด) · ยกเลิกข้าม — ย้อนได้ด้วย "ย้อนการยิงล่าสุด"
  const giftTick = (key: string, pick: string | null) => {
    const a = activeRef.current;
    if (!a) return;
    if (needsAck(a)) { say("error", ackBlockText(), "error"); return; }
    const gifts = a.gifts.map((g) => (g.key === key && itemCount(g) < g.qty ? { ...g, manual: g.manual + 1, pick: pick ?? g.pick, skipped: false, reason: null } : g));
    setAct({ ...a, gifts, history: [...a.history, { key, kind: "manual" }] });
    sound(!giftsLeft({ gifts }).length && allChecked(a.lines) ? "done" : "ok");
  };
  const giftSkip = (key: string, reason: string) => {
    const a = activeRef.current;
    if (!a) return;
    setAct({ ...a, gifts: a.gifts.map((g) => (g.key === key ? { ...g, skipped: true, reason } : g)) });
    say("warn", tr("ข้ามของแถมแล้ว — จดไว้ว่าของหมด (กด \"ยกเลิกข้าม\" ได้)", "Gift skipped — logged as out of stock (tap \"Undo skip\" to revert)"), "warn");
  };
  const giftUnskip = (key: string) => { const a = activeRef.current; if (a) setAct({ ...a, gifts: a.gifts.map((g) => (g.key === key ? { ...g, skipped: false, reason: null } : g)) }); };
  const setBox = (name: string) => { const a = activeRef.current; if (a) setAct({ ...a, boxUsed: name }); };

  const updateSettings = (v: StationSettingsValue) => { setSettings(v); if (!isPackTrial()) saveSettings(v); };   // 🧪 ซ้อม = ไม่จำลงเครื่อง (ออกแล้วคืนค่าเดิม)

  // ── 🧪 โหมดทดลอง: เข้า · เริ่มใหม่ · ออก ──
  const resetStationView = () => {
    if (recRef.current.recording) void recRef.current.stop({ discard: true });
    autoClipRef.current = null; recRef.current.setOverlay(null);
    setAct(null); setPending(null); setBlocked(null); setDefectDraft(null); setProblemOpen(false); setProblemNote(""); setFlash(null); setManualFor(null); setPickKey(null);
    doneConfirmAt.current = 0; setPhoneTab("queue");
  };
  const enterTrial = async () => {
    if (activeRef.current || pendingRef.current) { toast.warning(tr("จบหรือปิดออเดอร์ที่กำลังแพ็คก่อน แล้วค่อยเข้าโหมดทดลอง", "Finish or close the current order before entering trial mode")); return; }
    if (savingCount > 0) { toast.warning(tr("รอบันทึกออเดอร์ก่อนหน้าให้เสร็จก่อน", "Wait for the previous order to finish saving")); return; }
    setTrialBusy(true);
    try {
      // ข้อเสนอ 4: ยืมสินค้าจริงจากคิว (อ่านอย่างเดียว) ใส่ออเดอร์ตัวอย่าง → ยิงบาร์โค้ดบนของจริงได้ · คิวว่าง = สินค้าจำลอง
      const borrowed: TrialItem[] = [];
      try {
        const q = await packFetch("/api/packing?queue=1").then((r) => r.json()) as { queue?: { id: string }[] };
        for (const row of (q.queue ?? []).slice(0, 4)) {
          const d = await packFetch(`/api/packing?order_id=${encodeURIComponent(row.id)}`).then((r) => (r.ok ? r.json() : null)) as Lookup | null;
          if (d?.items) borrowed.push(...(d.items.filter((i) => i.codes.length) as unknown as TrialItem[]));
          if (borrowed.length >= 3) break;
        }
      } catch { /* ไม่มีสินค้าจริงก็ซ้อมได้ (สินค้าจำลอง) */ }
      const samples = buildTrialSamples(borrowed, boxes, Date.now(), getLang());
      settingsBeforeTrial.current = settings;
      enterPackTrial({ id: packerId, name: packerName }, samples);
      try { localStorage.setItem(TRIAL_LABELS_KEY, JSON.stringify(trialLabels(samples))); } catch { /* พิมพ์ใบปะหน้าตัวอย่างไม่ได้ แต่ซ้อมได้ */ }
      resetStationView(); setTab("station"); bump();
      toast.success(tr("เข้าโหมดทดลองแล้ว — ลองแพ็คได้เลย ไม่มีอะไรบันทึกจริง", "Trial mode on — pack away, nothing is saved for real"));
    } finally { setTrialBusy(false); }
  };
  const restartTrial = () => {
    setAskTrialRestart(false);
    resetStationView(); restartPackTrial(); bump();
    toast.success(tr("เริ่มซ้อมใหม่แล้ว — ล้างผลเดิมหมด", "Trial restarted — previous results cleared"));
  };
  const exitTrial = () => {
    if (savingCount > 0) { toast.warning(tr("รอบันทึกให้เสร็จก่อน แล้วค่อยออก", "Wait for saving to finish, then exit")); return; }
    setAskTrialExit(false);
    resetStationView(); exitPackTrial();
    if (settingsBeforeTrial.current) { setSettings(settingsBeforeTrial.current); settingsBeforeTrial.current = null; }
    setClipsQuery(undefined); setTab("station"); bump();
    toast.success(tr("ออกจากโหมดทดลองแล้ว — กลับมาบันทึกจริง", "Trial mode off — back to saving for real"));
  };
  const trialSum = trial.state ? trialSummary(trial.state) : null;
  const trialPacked = trial.state ? trialPackedCount(trial.state) : 0;
  const trialWrong = (trialSum?.wrongScans ?? 0) + (active?.wrongScans.length ?? 0);
  const show = (pt: PhoneTab) => !tabbed || phoneTab === pt;   // มือถือ: แยกแท็บ · PC/ครึ่งจอ: เห็นหมด
  const queueActiveId = active ? (active.data.followup ? followupQueueId(active.data.followup.id) : active.data.order.id) : null;

  const camShown = (camOk || (camScanOnly && rec.status === "on") || ((settings.record || camScanOnly) && rec.status === "starting")) && look.showCam !== false;
  const camPip = focus && camShown && !(camBig ?? settings.camScan);     // จอเล็ก: ย้ายด้วยคลาสเท่านั้น (ห้ามสร้าง canvas ใหม่ คลิปจะขาด)
  // ── กล้อง: มีกล้อง = ภาพสด · ไม่ใช้/เสีย = แถบเหลืองเล็ก แพ็คต่อได้ (ข้อเสนอ 5) ──
  const camera = (
    <>
      <div className={`relative overflow-hidden rounded-xl border border-slate-200 bg-slate-900 ${camOk || (camScanOnly && rec.status === "on") || ((settings.record || camScanOnly) && rec.status === "starting") ? "" : "hidden"} ${look.showCam === false ? "pointer-events-none fixed -left-[9999px] top-0 w-72 opacity-0" : camPip ? "!fixed right-[4.25rem] top-[calc(env(safe-area-inset-top)+0.5rem)] z-[33] w-[88px] !rounded-lg" : ""}`}>
        <video ref={rec.videoRef} className="hidden" muted playsInline />
        <canvas ref={rec.canvasRef} className="block aspect-video max-h-[28vh] w-full object-contain lg:max-h-none" />
        {rec.status === "starting" && <div className="absolute inset-0 grid place-items-center text-sm text-slate-200">{t("กำลังเปิดกล้อง…", "Starting camera…")}</div>}
        {rec.recording && (
          <div className={`absolute rounded-lg font-bold tabular-nums text-white ${camPip ? "right-0.5 top-0.5 px-1 text-[11px]" : "right-2 top-2 px-2.5 py-1 text-lg"} ${clipSec - rec.elapsed <= 15 ? "bg-orange-500" : "bg-red-600"}`}>
            ● {mmss(Math.max(0, clipSec - rec.elapsed))}
          </div>
        )}
        {focus && camShown && (
          <button type="button" onClick={(e) => { e.currentTarget.blur(); setCamBig(camPip); }} aria-label={camPip ? t("ขยายกล้อง", "Enlarge camera") : t("ย่อกล้อง", "Shrink camera")} className="absolute inset-0">
            {!camPip && <span className="absolute bottom-2 right-2 rounded-lg bg-black/60 px-2.5 py-1 text-xs text-white">{t("แตะเพื่อย่อ", "Tap to shrink")}</span>}
          </button>
        )}
      </div>
      {(!focus || camBig) && !settings.record && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Icon name="warning" className="mt-0.5" />
          <div className="min-w-0 flex-1">{camScanOnly
            ? <><b>{t("ไม่มีคลิป", "No clip")}</b> — {t("กล้องอ่านบาร์โค้ดอย่างเดียว ออเดอร์จะไม่มีคลิปหลักฐาน", "the camera only reads barcodes; orders won't have a proof clip")}</>
            : <><b>{t("ไม่ใช้กล้อง", "Camera off")}</b> — {t("แพ็คได้ปกติ แต่ออเดอร์จะไม่มีคลิป", "you can pack as usual, but orders won't have a clip")}</>}
            <button type="button" onClick={() => updateSettings({ ...settings, record: true })} className="ml-2 text-xs text-amber-800 underline">{t("เปิดกล้อง", "Turn camera on")}</button>
          </div>
        </div>
      )}
      {(!focus || camBig) && settings.record && rec.status === "error" && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <Icon name="warning" className="mt-0.5" />
          <div className="min-w-0 flex-1">
            <b>{t("กล้องใช้ไม่ได้", "Camera not working")}</b> — {t("แพ็คต่อได้ แต่ออเดอร์จะไม่มีคลิป", "you can keep packing, but orders won't have a clip")}
            <p className="text-xs text-amber-800">{rec.error}</p>
            <div className="mt-1 flex flex-wrap gap-3 text-xs">
              <button type="button" onClick={() => void rec.retry()} className="underline">{t("ลองเปิดอีกครั้ง", "Try again")}</button>
              <button type="button" onClick={() => updateSettings({ ...settings, record: false })} className="underline">{t("ไม่ใช้กล้องที่เครื่องนี้", "Don't use a camera on this device")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ── 📱 เมนู ⋮ บนมือถือ: ปุ่มที่ใช้ไม่บ่อย (หัวหน้า) + คำสั่งของออเดอร์ที่กำลังแพ็ค ──
  const SECTION_LABEL: Record<string, string> = { defects: t("ของเสียรอจัดการ", "Defects"), clips: t("คลิปในเครื่องนี้", "Clips on this device"), packaging: t("บรรจุภัณฑ์", "Packaging"), settings: t("ตั้งค่าสถานี", "Station settings"), summary: t("สรุปการทำงาน", "Work summary") };
  const openSection = (k: typeof tab) => { setTab(k); if (k === "clips") setClipsQuery(undefined); window.scrollTo(0, 0); };
  const goPhoneTab = (k: PhoneTab) => { setTab("station"); setPhoneTab(k); setManualOpen(false); window.scrollTo(0, 0); };
  const headItems: PhoneMenuItem[] = !tabbed ? [] : [
    { key: "mode", icon: "i:device-mobile", label: t("แบบการใช้มือถือ", "Phone mode"), hint: modeLabel(phoneMode, t), onSelect: () => { setTab("station"); setModeSheet(true); } },
    { key: "defects", icon: "i:alert-triangle", label: SECTION_LABEL.defects, hint: defectsCount || undefined, onSelect: () => openSection("defects") },
    { key: "clips", icon: "i:camera", label: SECTION_LABEL.clips, onSelect: () => openSection("clips") },
    { key: "packaging", icon: "i:box", label: SECTION_LABEL.packaging, onSelect: () => openSection("packaging") },
    { key: "summary", icon: "i:chart-bar", label: SECTION_LABEL.summary, onSelect: () => openSection("summary") },
    { key: "settings", icon: "i:settings", label: SECTION_LABEL.settings, onSelect: () => openSection("settings") },
    { key: "look", icon: "i:palette", label: t("หน้าตาของฉัน", "My look"), onSelect: () => openMyLook("app") },
    { key: "cards", icon: "i:printer", label: t("พิมพ์การ์ดคำสั่ง", "Print command cards"), href: "/print/packing-cards" },
    ...(trial.on ? [
      { key: "labels", icon: "i:printer", label: t("พิมพ์ใบปะหน้าตัวอย่าง", "Print sample labels"), href: "/print/packing-cards?trial=1" },
      { key: "restart", icon: "i:refresh", label: t("เริ่มซ้อมใหม่", "Restart trial"), onSelect: () => setAskTrialRestart(true) },
    ] : [{ key: "trial", icon: "i:flask", label: trialBusy ? t("กำลังเตรียมออเดอร์ตัวอย่าง…", "Preparing sample orders…") : t("เข้าโหมดทดลอง", "Enter trial mode"), disabled: trialBusy, onSelect: () => void enterTrial() }]),
  ];
  const orderItems: PhoneMenuItem[] = !focus || !active ? [] : [
    { key: "undo", icon: "i:arrow-back-up", label: t("ย้อนการยิงล่าสุด", "Undo last scan"), disabled: !active.history.length, onSelect: undoLast },
    { key: "type", icon: "i:keyboard", label: t("พิมพ์รหัสเอง", "Type a code"), onSelect: () => setManualOpen(true) },
    ...(active.lines.some((l) => l.info.packaging?.length) ? [{ key: "pack", icon: "i:box", label: look.showPack ? t("ซ่อนบรรจุภัณฑ์", "Hide packaging") : t("แสดงบรรจุภัณฑ์", "Show packaging"), onSelect: () => setMyLook(setSectionField(myLook, "packing", "showPack", !look.showPack)) }] : []),
    { key: "queue", icon: "i:list-check", label: t("ไปที่คิว (ออเดอร์นี้ยังเปิดอยู่)", "Go to queue (this order stays open)"), onSelect: () => goPhoneTab("queue") },
    { key: "done", icon: "i:circle-check", label: t("ดูที่แพ็คแล้ววันนี้", "See packed today"), onSelect: () => goPhoneTab("done") },
    { key: "close", icon: "i:x", label: t("ปิดออเดอร์นี้ (ไม่บันทึก)", "Close this order (don't save)"), danger: true, onSelect: () => void handleScan("*PK-SKIP") },
  ];

  return (
    <div className="flex flex-col gap-3 pb-28 lg:pb-4">
      {tabbed && !focus && <PhoneHead title={tab === "station" ? t("แพ็คสินค้า", "Pack orders") : SECTION_LABEL[tab] ?? ""} onBack={tab === "station" ? undefined : () => goPhoneTab(phoneTab)} onMenu={tab === "station" && remotePhone ? () => setHeadMenu(true) : undefined} />}
      {tabbed && <PhoneMenuSheet open={headMenu} onClose={() => setHeadMenu(false)} title={t("เมนูแพ็คสินค้า", "Packing menu")} items={headItems} top={<><PackLowStockChip /><LangToggle className="bg-white" /></>} />}
      {tabbed && <PhoneMenuSheet open={orderMenu && focus} onClose={() => setOrderMenu(false)} title={active?.data.order.order_no ?? ""} items={orderItems} />}
      {tabbed && !focus && !(tab === "station" && remotePhone) && <PhoneTabBar value={tab === "station" ? phoneTab : null} packing={!!active} packed={trial.on ? `${t("แพ็คแล้ว", "Packed")} ${trialPacked}` : t("แพ็คแล้ว", "Packed")} onPick={goPhoneTab} onMenu={() => setHeadMenu(true)} />}
      {tabbed && trial.on && !focus && (
        <div role="status" className="sticky top-12 z-20 flex items-center gap-2 rounded-xl bg-violet-600 py-1.5 pl-3 pr-1.5 text-sm text-white">
          <Icon name="test" /><b className="min-w-0 flex-1 truncate">{t("ทดลอง · ไม่บันทึกจริง", "Trial · nothing is saved")}</b>
          <button type="button" onClick={() => setAskTrialExit(true)} className="min-h-[36px] rounded-lg bg-white px-3 text-xs font-semibold text-violet-800">{t("ออก", "Exit")}</button>
        </div>
      )}
      {/* 🪟 ครึ่งจอ: แถบบางแถบเดียวแทนหัวหน้า+แถบทดลอง+แท็บ+ป้ายสถานะ (กด เมนู = กาง/ซ่อน) */}
      {half && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm">
          <span className="shrink-0 font-bold text-slate-900">{t("แพ็คสินค้า", "Pack orders")}</span>
          {trial.on && <span className="shrink-0 rounded-full bg-violet-600 px-2 py-0.5 text-xs font-medium text-white">{t(`ทดลอง · แพ็คแล้ว ${trialPacked}`, `Trial · packed ${trialPacked}`)}</span>}
          <div className="min-w-0 flex-1 overflow-hidden">
            {folded && tab === "station" && !remotePhone && <StationStatus lastScanAt={lastScanAt} record={settings.record} camStatus={rec.status} recording={rec.recording} elapsed={rec.elapsed} awake={awake} station={settings.station} />}
          </div>
          <button type="button" onClick={() => setHeadOpen((v) => !v)} aria-expanded={headOpen} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50">
            <Icon value={headOpen ? "i:chevron-up" : "i:chevron-down"} /> {headOpen ? t("ซ่อนเมนู", "Hide menu") : t("เมนู", "Menu")}
          </button>
        </div>
      )}
      {/* 🧪 แถบม่วงโหมดทดลอง — ติดบนจอตลอด ทุกแท็บ (ครึ่งจอที่พับ = ป้ายม่วงเล็กในแถบด้านบนแทน) */}
      {trial.on && !folded && !tabbed && (
        <div role="status" className="sticky top-0 z-30 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-violet-600 px-3 py-2 text-sm text-white shadow-md">
          <span className="inline-flex items-center gap-1.5 font-bold"><Icon name="test" /> {t("โหมดทดลอง · ไม่บันทึกจริง", "Trial mode · nothing is saved")}</span>
          <span className="text-violet-100">{t(`แพ็คแล้ว ${trialPacked} · ยิงผิด ${trialWrong}`, `Packed ${trialPacked} · Wrong scans ${trialWrong}`)}</span>
          <span className="flex-1" />
          <Link href="/print/packing-cards?trial=1" target="_blank" className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs hover:bg-white/25"><Icon name="print" /> {t("พิมพ์ใบปะหน้าตัวอย่าง", "Print sample labels")}</Link>
          <button type="button" onClick={() => setAskTrialRestart(true)} className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-xs hover:bg-white/25"><Icon name="refresh" /> {t("เริ่มใหม่", "Restart")}</button>
          <button type="button" onClick={() => setAskTrialExit(true)} className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-violet-800 hover:bg-violet-50">{t("ออกจากโหมด", "Exit trial")}</button>
        </div>
      )}
      <ConfirmDialog open={askTrialRestart} onClose={() => setAskTrialRestart(false)} onConfirm={restartTrial} title={t("เริ่มซ้อมใหม่?", "Restart the trial?")}
        message={t("ล้างออเดอร์ที่ซ้อมไป คลิปซ้อม และของเสียที่แจ้งในโหมดนี้ทั้งหมด (ยังอยู่ในโหมดทดลอง)", "Clears every practice order, practice clip and defect from this session (you stay in trial mode)")} confirmText={t("เริ่มใหม่", "Restart")} />
      <ConfirmDialog open={askTrialExit} onClose={() => setAskTrialExit(false)} onConfirm={exitTrial} title={t("ออกจากโหมดทดลอง?", "Exit trial mode?")} confirmText={t("ออกจากโหมด", "Exit trial")}
        message={(
          <div className="space-y-2 text-sm">
            <p>{t("สรุปผลการซ้อม (ไม่บันทึกที่ไหน — อยากเก็บไว้ให้แคปหน้าจอ)", "Practice summary (not saved anywhere — take a screenshot to keep it)")}</p>
            {trialSum && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {([
                  [t("ออเดอร์ที่แพ็ค", "Orders packed"), trialSum.orders], [t("แพ็คเสร็จ", "Done"), trialSum.done], [t("มีปัญหา", "Problem"), trialSum.problem],
                  [t("ยิงผิดชิ้น", "Wrong scans"), trialSum.wrongScans], [t("ยิงเกินจำนวน", "Over scans"), trialSum.overScans], [t("เวลาเฉลี่ย/ออเดอร์", "Avg time/order"), trialSum.avgSec == null ? "—" : mmss(trialSum.avgSec)],
                ] as [string, string | number][]).map(([k, v]) => (
                  <div key={k} className="rounded-lg bg-slate-100 px-2 py-1.5"><p className="text-xs text-slate-500">{k}</p><p className="text-lg font-bold tabular-nums text-slate-900">{v}</p></div>
                ))}
              </div>
            )}
            <p className="text-slate-600">{t("ออกแล้ว: ล้างทุกอย่างกลับเหมือนก่อนเข้า (คลิปซ้อมถูกลบ · ตั้งค่าที่ลองเปลี่ยนคืนค่าเดิม)", "After exit: everything resets to how it was (practice clips deleted · settings you changed go back)")}</p>
          </div>
        )} />
      <div className={`${folded || tabbed ? "hidden" : "flex"} flex-wrap items-center gap-2`}>
        <ScrollTabs activeKey={tab} className="min-w-0 flex-1">
          {([["station", t("สถานีแพ็ค", "Packing station")], ["defects", `${t("ของเสียรอจัดการ", "Defects")}${defectsCount ? ` (${defectsCount})` : ""}`], ["clips", t("คลิปในเครื่องนี้", "Clips on this device")], ["packaging", t("บรรจุภัณฑ์", "Packaging")], ["settings", t("ตั้งค่าสถานี", "Station settings")], ["summary", t("สรุปการทำงาน", "Work summary")]] as [Tab, string][]).map(([k, label]) => (
            <button key={k} data-tab-key={k} type="button" onClick={() => { setTab(k); if (k === "clips") setClipsQuery(undefined); }}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>{label}</button>
          ))}
        </ScrollTabs>
        {!trial.on && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">{t("ช่วงทดลอง · คลิปเก็บในเครื่องนี้", "Trial · clips stay on this device")}</span>}
        {!trial.on && (
          <button type="button" onClick={() => void enterTrial()} disabled={trialBusy} className="inline-flex items-center gap-1 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-1.5 text-xs font-medium text-violet-800 hover:bg-violet-100 disabled:opacity-50">
            <Icon name="test" /> {trialBusy ? t("กำลังเตรียมออเดอร์ตัวอย่าง…", "Preparing sample orders…") : t("เข้าโหมดทดลอง", "Enter trial mode")}
          </button>
        )}
        <button type="button" onClick={() => openMyLook("app")} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50" title={t("แต่งหน้าแพ็คของฉัน: สีตอนยิง เสียง ขนาดรูป พื้นมืด", "My packing look: scan colours, sound, image size, dark")}>
          <Icon value="i:palette" /> {t("หน้าตาของฉัน", "My look")}
        </button>
        <Link href="/print/packing-cards" target="_blank" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50">
          <Icon name="print" /> {t("พิมพ์การ์ดคำสั่ง", "Print command cards")}
        </Link>
        {/* 📱 คอม: จับคู่มือถือให้เป็นเครื่องยิง (แบบ A) */}
        {!isPhone && <PcPairBadge phone={pcPair ? remotePc.phone : null} onOpen={openPairModal} />}
      </div>
      {!isPhone && pcPair && (
        <PairPcModal open={pairModal} onClose={() => setPairModal(false)} origin={typeof window === "undefined" ? "" : window.location.origin} ch={pcPair} station={settings.station}
          phone={remotePc.phone} onUnpair={unpairPc} onNewCode={newPcPair} />
      )}
      <PhoneModeSheet open={modeSheet} value={phoneMode} onPick={pickPhoneMode} onClose={() => setModeSheet(false)} />
      {tab === "station" && half && phoneMode && <ModeChip mode={phoneMode} onChange={() => setModeSheet(true)} />}
      {tab === "station" && remotePhone && (
        <RemotePhone ch={phonePair} packerName={packerName} onPair={(ch) => { setPhonePair(ch); lsSet(LS_PAIR_PHONE, writePair(ch)); }} onUnpair={unpairPhone} onSwitch={pickPhoneMode} />
      )}
      {tab === "station" && pm === "gun" && (!tabbed || (show("pack") && !active)) && (gunTestPending ? <GunTestCard onSkip={() => { const d = bkkToday(); lsSet(LS_GUN_TEST, d); setGunTestDay(d); }} /> : <GunBadge lastScanAt={lastScanAt} />)}

      {tab === "clips" && trial.on && <p className="rounded-lg bg-violet-50 px-3 py-2 text-sm text-violet-800">{t(`คลิปซ้อม — เก็บในหน่วยความจำ ${TRIAL_CLIP_LIMIT} คลิปล่าสุด ออกจากโหมดแล้วหายทั้งหมด (คลิปจริงยังอยู่ ไม่ถูกแตะ)`, `Practice clips — kept in memory (latest ${TRIAL_CLIP_LIMIT}); all gone when you exit (real clips are untouched)`)}</p>}
      {tab === "clips" && <LocalClipsPanel key={`${trial.on ? "trial" : "real"}:${clipsQuery ?? ""}`} keepDays={settings.keepDays} initialQuery={clipsQuery} store={trial.on ? trialClipStore : undefined} />}
      {tab === "packaging" && <PackagingTab />}
      {tab === "defects" && <DefectsTab onCount={setDefectsCount} initialCaseId={deepCase} onOpenClip={(orderNo) => { setClipsQuery(orderNo); setTab("clips"); }} />}
      {tab === "settings" && <StationSettings value={settings} onChange={updateSettings} devices={rec.devices} canDetect={rec.canDetect} mime={rec.mime} soundBank={soundBank}
        clipCfg={clipConf.config} canManage={clipConf.canManage} onClipCfg={clipConf.save} onOpenClips={() => { setClipsQuery(undefined); setTab("clips"); }} />}
      {tab === "summary" && <PackSummaryTab onOpenClip={(orderNo) => { setClipsQuery(orderNo); setTab("clips"); }} />}

      {tab === "station" && !remotePhone && !folded && (!tabbed || (show("pack") && !active && pm !== "gun")) && <StationStatus lastScanAt={lastScanAt} record={settings.record} camStatus={rec.status} recording={rec.recording} elapsed={rec.elapsed} awake={awake} station={settings.station} />}
      {tab === "station" && <ScreenFlash pulse={pulse} colors={lookFlash} />}
      {/* 📷 มือถือ: ปุ่มลอยยิงด้วยกล้อง (2026-12-16 ข้อเสนอ 1) — ใช้กล้องตัวที่อัดคลิป · ไม่โชว์ตอนเปิดช่องพิมพ์ */}
      {/*   แบบ C (เครื่องยิง) / แบบ A (จอเครื่องยิง) ไม่ต้องใช้ปุ่มนี้ · แบบ B = เปิด/ปิดการอ่านอย่างเดียว ไม่เปิดอัดคลิป */}
      {tab === "station" && isPhone && !manualOpen && (pm === "" || pm === "camera") && (
        <CamScanFab on={pm === "camera" ? settings.camScan : settings.camScan && settings.record} starting={rec.status === "starting"} canDetect={rec.canDetect} raised={!!active && show("pack")}
          onToggle={() => updateSettings(pm === "camera" ? { ...settings, camScan: !settings.camScan, record: false } : { ...settings, camScan: !(settings.camScan && settings.record), record: true })}
          onUnsupported={() => toast.warning(t("เครื่องนี้อ่านบาร์โค้ดจากกล้องไม่ได้ (iPhone) — ใช้เครื่องยิง หรือกด \"พิมพ์เอง\"", "This device can't read barcodes with the camera (iPhone) — use a scanner or tap \"Type it\""))} />
      )}


      {tab === "station" && !remotePhone && (
        // ครึ่งจอ: 2 คอลัมน์ (กล้อง 44% | ข้อมูลออเดอร์) แล้วที่เหลือเต็มกว้าง — คอลัมน์ซ้าย/ขวาเป็น contents ให้ลูกวางลงตารางเดียวกัน
        //   (กล้องห้ามย้ายไปอยู่ในตัวแม่อื่น ไม่งั้น canvas ที่อัดคลิปจะถูกสร้างใหม่)
        <div className={half ? "grid grid-cols-[minmax(0,44%)_minmax(0,1fr)] gap-x-3 gap-y-2" : `grid ${focus ? "gap-0" : "gap-3"} lg:grid-cols-[minmax(320px,0.9fr)_1.4fr]`}>
          {/* ซ้าย: กล้อง + ช่องยิง + คิวรอแพ็ค */}
          <div className={half ? "contents [&>*]:col-span-2" : "flex min-w-0 flex-col gap-3"}>
            <div className={show("pack") ? `flex flex-col gap-3 ${focus && !camPip && (camShown || camBig) ? "pb-6" : ""} ${half ? "!col-span-1 !col-start-1 !row-start-1" : ""}` : "hidden"}>{camera}</div>
            <form onSubmit={(e) => { e.preventDefault(); const v = typed; setTyped(""); if (!v.trim() && needsAck(activeRef.current)) { ackSpecial("key"); return; } if (tabbed) { setManualOpen(false); manualRef.current?.blur(); } void handleScan(v); }} className={`gap-2 ${half ? "!row-start-2" : ""} ${focus ? "fixed inset-x-0 top-0 z-[37] border-b border-slate-200 bg-white px-3 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] shadow-lg [&_button]:min-h-[44px] [&_input]:!text-base" : ""} ${(show("queue") || show("pack")) && (!tabbed || manualOpen) ? "flex" : "hidden"}`}>
              <input ref={manualRef} value={typed} onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => { const now = performance.now(); const gap = now - inputKeyAt.current; inputKeyAt.current = now; if (e.key === " " && !typed && gap > 150 && !e.repeat && needsAck(activeRef.current)) { e.preventDefault(); ackSpecial("key"); } }} placeholder={t("ยิงบาร์โค้ด หรือพิมพ์เลขออเดอร์/เลขพัสดุ แล้วกด Enter", "Scan a barcode or type the order / tracking no., then press Enter")}
                className={`min-w-0 flex-1 rounded-lg border border-slate-300 ${half ? "border-2 border-sky-400 px-4 py-3 text-lg" : "px-3 py-2 text-sm"}`} inputMode="text" autoComplete="off" />
              <button type="submit" disabled={busy} className={`rounded-lg bg-slate-900 text-white disabled:opacity-50 ${half ? "px-5 py-3 text-lg font-semibold" : "px-3 py-2 text-sm"}`}>{busy ? t("กำลังค้น…", "Searching…") : t("ค้น", "Find")}</button>
              {tabbed && <button type="button" onClick={() => { setManualOpen(false); setTyped(""); }} aria-label={t("ปิดช่องพิมพ์", "Close input")} className="rounded-lg border border-slate-200 px-3 text-sm text-slate-500">×</button>}
            </form>
            {(show("queue") || show("pack")) && <ScanReadyBadge state={scanFocus} className="-mt-2 self-start" />}
            {tabbed && !manualOpen && show("queue") && (
              <button type="button" onClick={() => setManualOpen(true)} className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white py-2 text-sm text-slate-600"><Icon name="edit" /> {t("พิมพ์เลขออเดอร์ / เลขพัสดุเอง", "Type order / tracking no.")}</button>
            )}
            {show("queue") && !half && <PackQueue refreshKey={refreshKey} activeOrderId={queueActiveId} meId={packerId} onPick={(r) => void pickFromQueue(r)} phone={isPhone} />}
          </div>

          {/* ขวา: ออเดอร์ + แพ็คแล้ววันนี้ */}
          <div className={half ? "contents [&>*]:col-span-2" : "flex min-w-0 flex-col gap-3"}>
            {/* 🔒 งานพิเศษยังไม่ครบ: คงแถบข้อความไว้ตลอด — ไม่งั้นข้อความมา/หายแล้วปุ่มติ๊กขยับ แตะโดนผิดงาน */}
            {!flash && specialBlock(active).length > 0 && !needsAck(active) && (
              <div className="rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-800">{t(`เหลืองานพิเศษ ${specialBlock(active).length} อย่าง — ทำเสร็จแล้วแตะติ๊กด้านล่าง`, `${specialBlock(active).length} special task(s) left — tap below once done`)}</div>
            )}
            {flash && (
              // มือถือตอนแพ็ค: ลอยเหนือปุ่มล่าง — ข้อความมา/หายแล้วรายการไม่ขยับ (กันแตะผิดชิ้น)
              <div role="status" className={`rounded-xl px-4 py-3 text-base font-semibold ${focus ? `pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+6.25rem)] left-3 z-[34] shadow-lg ${pm === "gun" ? "right-3" : "right-20"}` : ""} ${flash.tone === "ok" ? "bg-emerald-50 text-emerald-800" : flash.tone === "error" ? "bg-red-600 text-white" : flash.tone === "warn" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-700"}`}>
                {flash.text}
              </div>
            )}

            {show("pack") && (
              <>
                {blocked && !active && (
                  <div className="rounded-xl bg-red-600 p-6 text-center text-white">
                    <p className="text-3xl font-bold">{t("ห้ามแพ็ค · Do not pack", "Do not pack · ห้ามแพ็ค")}</p>
                    <p className="mt-1 text-lg">{blocked.order_no}</p>
                    {blocked.reasons.map((r) => <p key={r} className="mt-2">{r}</p>)}
                    <button type="button" onClick={() => setBlocked(null)} className="mt-4 rounded-lg bg-white/20 px-4 py-2 text-sm">{t("ปิด", "Close")}</button>
                  </div>
                )}

                {pending && !active && (
                  <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4">
                    <p className="text-lg font-bold text-amber-900">{t("ตรวจสอบก่อนแพ็ค", "Check before packing")} · {pending.order.order_no}</p>
                    {pending.gate.reasons.map((r) => <p key={r} className="mt-1 text-amber-900">{r}</p>)}
                    <p className="mt-2 text-sm text-amber-800">{t("ยิงใบปะหน้าใบเดิมซ้ำ / การ์ด \"แพ็คเสร็จ\" / กด Space = แพ็คต่อ", "Scan the same label again / the \"Packing Done\" card / press Space = pack anyway")}</p>
                    <div className="mt-3 flex gap-2">
                      <button type="button" onClick={() => void openOrder(pending, true)} className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-white">{t("แพ็คต่อ", "Pack anyway")}</button>
                      <button type="button" onClick={() => setPending(null)} className="rounded-lg border border-amber-300 px-4 py-2 text-amber-900">{t("ไม่แพ็ค", "Don't pack")}</button>
                    </div>
                  </div>
                )}

                {!active && !pending && !blocked && (
                  <div className={`grid place-items-center rounded-xl border-2 border-dashed border-slate-300 bg-white text-center ${half ? "!col-span-1 !col-start-2 !row-start-1 p-3" : "min-h-[180px] p-6"}`}>
                    <div>
                      <Icon name="package" className="text-5xl text-slate-300" />
                      <p className="mt-2 text-xl font-semibold text-slate-700">{t("ยิงใบปะหน้า หรือกดเลือกจากคิว", "Scan a shipping label or pick from the queue")}</p>
                      {trial.on && <p className="mt-1 text-sm text-violet-700">{t(`โหมดทดลอง: เลือกออเดอร์ตัวอย่าง TRIAL-… บนสุดของคิว หรือยิงใบปะหน้าจริง (อ่านอย่างเดียว) · ซ้อมยิงผิดชิ้น = ยิง ${TRIAL_WRONG_CODE}`, `Trial mode: pick a TRIAL-… sample at the top of the queue or scan a real label (read only) · practise a wrong scan = scan ${TRIAL_WRONG_CODE}`)}</p>}
                      <button type="button" onClick={() => openDefect()} className="mt-3 inline-flex items-center gap-1 rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 text-sm text-orange-800"><Icon name="warning" /> {t("แจ้งของเสีย (เจอในคลัง/ลูกค้าคืน)", "Report a defect (warehouse / customer return)")}</button>
                      <p className="mt-1 text-sm text-slate-500">{camOk ? t(`กล้องจะเริ่มอัดทันที (ไม่เกิน ${clipMinLabel(clipSec / 60)}) · `, `The camera starts recording right away (up to ${clipMinLabel(clipSec / 60, "en")}) · `) : ""}{t("ยิงใบถัดไป = จบใบเดิมอัตโนมัติ · เครื่องยิงเสียก็เลือกจากคิวได้", "Scanning the next label finishes the current one · if the scanner breaks, pick from the queue")}</p>
                      {tabbed && (
                        <div className="mt-3 flex flex-wrap justify-center gap-2">
                          <button type="button" onClick={() => setPhoneTab("queue")} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">{t("ไปที่คิวรอแพ็ค", "Go to queue")}</button>
                          <button type="button" onClick={() => setManualOpen(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"><Icon name="edit" /> {t("พิมพ์เอง", "Type it")}</button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {active && <RiskyBuyerBanner risk={activeRisk} className="text-base" />}
                {active && <OrderPanel half={half} focus={focus} pip={camPip} noClip={focus && !camOk && rec.status !== "starting"} trialOn={trial.on} onMenu={() => setOrderMenu(true)} onNoClip={() => setCamBig((v) => !v)} a={active} special={specialOf(active.data)} station={settings.station} onAck={() => ackSpecial("button")}
                  spUi={{ busy: spBusy, canUnlock: clipConf.canManage, onTick: (it, on) => void tickSpecial(it, on), onUnlock: (on) => void unlockSpecial(on), onRecheck: () => void recheckSpecial() }} boxes={boxes} showPack={!!look.showPack} imgSize={String(look.imgSize ?? "m")} onTogglePack={(v) => setMyLook(setSectionField(myLook, "packing", "showPack", v))} onManual={(key) => setManualFor(key)} pickKey={pickKey} onPick={(key) => { setPickKey(key); const l = active.lines.find((x) => x.key === key); say("info", tr(`เลือก ${l?.info.sku_code ?? l?.info.name ?? ""} — ยิงการ์ด "ติ๊กมือ" = ติ๊ก 1 ชิ้น`, `Selected ${l?.info.sku_code ?? l?.info.name ?? ""} — scan "Hand Tick" to tick 1 piece`)); }} onMinus={minusLine} onBox={setBox} onUndoLast={undoLast} onClose={() => void handleScan("*PK-SKIP")} onGiftTick={giftTick} onGiftSkip={giftSkip} onGiftUnskip={giftUnskip} />}
                {defectDraft && (
                  <div ref={scrollToMe}><DefectReportPanel draft={defectDraft} onChange={setDefectDraft} codes={defectCodes.codes} orderNo={defectDraft.found_at === "packing" ? active?.data.order.order_no ?? null : null}
                    items={active ? active.lines.filter((l) => l.info.sku_code || l.info.shop_code).map((l) => ({ sku: (l.info.sku_code ?? l.info.shop_code)!, name: l.info.name, image_key: l.info.image_key })) : []}
                    saving={defectSaving} onSave={() => void saveDefect()} onCancel={() => setDefectDraft(null)} snap={camOk ? () => recRef.current.snapshot() : undefined} /></div>
                )}
                {active && <OrderDefectBlock cases={blockingDefects(active.defects)} busy={defectBusy} onAction={(c, oa) => void defectOrderAction(c, oa)} />}

                {active && problemOpen && (
                  <div ref={scrollToMe} className="rounded-xl border-2 border-red-300 bg-red-50 p-4">
                    <p className="font-semibold text-red-800">{t("มีปัญหาอะไร? (กดเลือก = จบออเดอร์นี้ · แก้ทีหลังได้ใน \"แพ็คแล้ววันนี้\")", "What's the problem? (choosing one finishes this order · edit later in \"Packed today\")")}</p>
                    <input value={problemNote} onChange={(e) => setProblemNote(e.target.value)} placeholder={t("หมายเหตุ (ถ้ามี)", "Note (optional)")} className="mt-2 w-full rounded-lg border border-red-200 px-3 py-2 text-sm" />
                    {/* 2026-12-16: ปุ่มไอคอนใหญ่แบบเดียวกับป๊อปติ๊กมือ (big-choice.tsx) · กดเลข 1-4 ได้ */}
                    <div className="mt-2">
                      <BigChoiceGrid tone="danger" options={PACK_PROBLEMS.map((p) => ({ key: p.key, label: lang === "en" ? p.en : p.label, icon: PROBLEM_ICON[p.key] ?? "help" }))}
                        onPick={(k) => { sound("warn"); void finish("problem", "button", k, problemNote.trim() || undefined); }} />
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="hidden text-xs text-red-700 sm:inline">{t("กดเลข 1-4 บนคีย์บอร์ดเลือกได้เลย", "Press 1-4 on the keyboard to choose")}</span>
                      <button type="button" onClick={() => setProblemOpen(false)} className="rounded-lg border border-red-200 bg-white px-4 py-2 text-sm text-red-700">{t("ยกเลิก", "Cancel")}</button>
                    </div>
                  </div>
                )}

                {active && (
                  // z-[35] = ทับแถบเมนูล่างของแอป (z-30) ตอนกำลังแพ็ค — เดิมเมนูทับปุ่ม "แพ็คเสร็จ" บนจอแคบ กดแล้วหลุดออกจากหน้า (เจอตอนทดสอบ 2026-11-19)
                  <div className="fixed inset-x-0 bottom-0 z-[35] flex gap-2 border-t border-slate-200 bg-white p-3 shadow-lg lg:static lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none" style={isPhone ? { paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" } : undefined}>
                    {/* มือถือ (2026-12-16 ข้อเสนอ 2): ปุ่มสูง 64px กดด้วยนิ้วโป้ง · ปุ่มแพ็คเสร็จบอกจำนวนที่เช็กแล้ว · ของเสีย/มีปัญหา มีไอคอน */}
                    <button type="button" onClick={() => requestDone("button")} className={`flex-1 rounded-xl py-4 text-xl font-bold text-white ${isPhone ? "min-h-[64px]" : ""} ${specialBlock(active).length ? "bg-red-700/80" : allChecked(active.lines) && !giftsLeft(active).length ? "bg-emerald-600 hover:bg-emerald-700" : "bg-emerald-600/70"}`}>
                      {specialBlock(active).length ? <span className={isPhone ? "text-base" : ""}><Icon name="lock" /> {t(`แพ็คไม่ได้ · เหลืองานพิเศษ ${specialBlock(active).length}`, `Locked · ${specialBlock(active).length} special left`)}</span> : t("แพ็คเสร็จ", "Done packing")}
                      {specialBlock(active).length ? null : isPhone ? <span className="ml-1.5 text-base font-semibold tabular-nums opacity-90">{checkProgress(active.lines).done}/{checkProgress(active.lines).total}</span>
                        : <span className="hidden text-sm font-normal lg:inline"> {t("(Space / แป้นเหยียบ / การ์ด)", "(Space / pedal / card)")}</span>}
                    </button>
                    <button type="button" onClick={() => openDefect()} className={`rounded-xl border-2 border-orange-300 text-sm font-semibold text-orange-700 ${isPhone ? "flex min-h-[64px] w-[72px] flex-col items-center justify-center gap-0.5" : "px-3"}`}>{isPhone && <Icon name="warning" className="text-lg" />}{t("ของเสีย", "Defect")}</button>
                    <button type="button" onClick={() => setProblemOpen((v) => !v)} className={`rounded-xl border-2 border-red-300 text-sm font-semibold text-red-700 ${isPhone ? "flex min-h-[64px] w-[72px] flex-col items-center justify-center gap-0.5" : "px-4"}`}>{isPhone && <Icon name="cancel" className="text-lg" />}{t("มีปัญหา", "Problem")}</button>
                  </div>
                )}
              </>
            )}

            {active && manualFor && (() => {
              const l = active.lines.find((x) => x.key === manualFor);
              return l ? <ManualTickModal itemLabel={`${l.info.sku_code ?? l.info.shop_code ?? ""} ${l.info.name}`.trim()} onPick={(reason) => { setManualFor(null); manualTick(l.key, reason); }} onClose={() => setManualFor(null)} /> : null;
            })()}
            {/* ครึ่งจอ: คิว = ช่องค้นหาอย่างเดียว (ต่อจากส่วนแพ็ค) + ปุ่มดูคิวทั้งหมดในลิ้นชัก · แพ็คแล้ววันนี้ = แถบพับได้ (จำรายคน) */}
            {half && <PackQueue searchOnly onShowAll={() => setQueueAllOpen(true)} refreshKey={refreshKey} activeOrderId={queueActiveId} meId={packerId} onPick={(r) => void pickFromQueue(r)} phone={isPhone} />}
            {half ? (
              <CollapsibleSections layout={doneLayout} toolbar={false} sections={[{ id: "done", title: t("แพ็คแล้ววันนี้", "Packed today"), icon: "i:check", bare: true,
                children: <TodayPacked refreshKey={refreshKey} boxes={boxes} onRepack={(s) => void repack(s)} onChanged={bump} /> }]} />
            ) : show("done") && <TodayPacked refreshKey={refreshKey} boxes={boxes} onRepack={(s) => void repack(s)} onChanged={bump} />}
            {savingCount > 0 && <p className="text-xs text-slate-400">{t(`กำลังบันทึก ${savingCount} ออเดอร์…`, `Saving ${savingCount} order(s)…`)}</p>}
          </div>
        </div>
      )}
      {/* ครึ่งจอ: "ดูคิวทั้งหมด" = คิวเต็มในลิ้นชักด้านข้าง (ของกลาง Drawer) · เลือกออเดอร์แล้วปิดเอง */}
      {half && (
        <Drawer open={queueAllOpen} onClose={() => setQueueAllOpen(false)} title={t("คิวรอแพ็คทั้งหมด", "All orders waiting to pack")}>
          <PackQueue refreshKey={refreshKey} activeOrderId={queueActiveId} meId={packerId} onPick={(r) => { setQueueAllOpen(false); void pickFromQueue(r); }} phone={isPhone} />
        </Drawer>
      )}
    </div>
  );
}

/** ⭕ วงกลมความคืบหน้าต่อแถว (เช็กของ แบบ B · 2026-12-17) — เติมตามที่ยิง · ครบ = ติ๊กในวงเขียว · ยิงเกิน = แดง */
function CheckRing({ n, qty, over }: { n: number; qty: number; over: boolean }) {
  const r = 20, size = 52, c = 2 * Math.PI * r, pct = qty ? Math.min(1, n / qty) : 0, done = n >= qty;
  const col = over ? "#dc2626" : done ? "#059669" : "#d97706";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${n}/${qty}`} className="shrink-0">
      <circle cx={size / 2} cy={size / 2} r={r} fill={done && !over ? "#ecfdf5" : over ? "#fef2f2" : "none"} stroke="#e2e8f0" strokeWidth={6} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={col} strokeWidth={6} strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} className="transition-all" />
      <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={done && !over ? 22 : qty >= 10 ? 12 : 15} fontWeight={700} fill={col}>{done && !over ? "✓" : `${n}/${qty}`}</text>
    </svg>
  );
}

// ── แผงออเดอร์ที่กำลังแพ็ค ──
function OrderPanel({ half = false, focus = false, pip = false, noClip = false, trialOn = false, onMenu, onNoClip, a, special, spUi, station, onAck, boxes, showPack, imgSize, onTogglePack, onManual, pickKey = null, onPick, onMinus, onBox, onUndoLast, onClose, onGiftTick, onGiftSkip, onGiftUnskip }: {
  /** 🪟 ครึ่งจอ: ข้อมูลออเดอร์+กล่องย่อไปวางข้างกล้อง · หมายเหตุว่าง = ไม่โชว์ · เช็กของติดเหนือปุ่มแพ็คเสร็จ */
  half?: boolean;
  /** 📱 มือถือจอเดียวจบ: หัวออเดอร์ติดบนจอ + กล่อง/หมายเหตุย่อ + รูปใหญ่ ปุ่มใหญ่ · pip = เว้นที่ให้กล้องจอเล็ก */
  focus?: boolean; pip?: boolean; noClip?: boolean; trialOn?: boolean; onMenu?: () => void; onNoClip?: () => void;
  a: Active; special: SpecialItem[]; station: string;
  /** 🔒 ติ๊กงานพิเศษ / ปลดล็อก (special-alert.tsx) */
  spUi: { busy: boolean; canUnlock: boolean; onTick: (it: SpecialItem, on: boolean) => void; onUnlock: (on: boolean) => void; onRecheck: () => void }; onAck: () => void; boxes: BoxSize[]; showPack: boolean; imgSize: string; onTogglePack: (v: boolean) => void; onManual: (key: string) => void; onMinus: (key: string) => void;
  /** ✋ บรรทัดที่การ์ดติ๊กมือเลือกอยู่ · แตะบรรทัดอื่น (ที่ยังไม่ครบ) = ย้ายการเลือก (ข้อเสนอ 3) */
  pickKey?: string | null; onPick?: (key: string) => void; onBox: (name: string) => void; onUndoLast: () => void; onClose: () => void;
  onGiftTick: (key: string, pick: string | null) => void; onGiftSkip: (key: string, reason: string) => void; onGiftUnskip: (key: string) => void;
}) {
  const t = useT();
  const { lang } = useLang();
  const o = a.data.order;
  const p = checkProgress(a.lines);
  const boxName = a.boxUsed ?? a.data.box?.name ?? null;
  const boxInfo = useMemo(() => boxes.find((b) => b.name === boxName) ?? a.data.box, [boxes, boxName, a.data.box]);
  const [boxOpen, setBoxOpen] = useState(false);
  const canEditSet = usePermission("sku_sets.edit");
  const [editSet, setEditSet] = useState<string | null>(null);   // 🎁 รหัสชุดที่กำลังแก้ (ปุ่ม "แก้ชุดนี้")
  const hasPack = a.lines.some((l) => l.info.packaging?.length);
  const packSum = useMemo(() => packagingSummary(a.lines), [a.lines]);
  const allDone = p.total > 0 && p.done >= p.total;
  // แถวที่ยังขาดอยู่บน แถวครบลงล่าง (ลำดับเดิมในกลุ่มไม่เปลี่ยน · ข้อเสนอ 4)
  const sortedLines = useMemo(() => [...a.lines].sort((x, y) => Number(itemCount(x) >= x.qty) - Number(itemCount(y) >= y.qty)), [a.lines]);
  // ยิงเกิน → แถวนั้นกระพริบแดง 2.5 วิ (ข้อเสนอ 3)
  const [overKey, setOverKey] = useState<string | null>(null);
  useEffect(() => {
    if (!a.overFlash) return;
    setOverKey(a.overFlash.key);
    const tm = window.setTimeout(() => setOverKey(null), 2500);
    return () => window.clearTimeout(tm);
  }, [a.overFlash]);
  const hasNotes = a.data.notes.length > 0 || !!o.buyer_note;
  const boxPicker = boxOpen && (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {boxes.map((b) => (
        <button key={b.name} type="button" onClick={() => { onBox(b.name); setBoxOpen(false); }} className={`rounded-lg border px-2 py-1 text-xs ${b.name === boxName ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200"}`}>{b.name}</button>
      ))}
    </div>
  );
  const notesList = (
    <>
      {a.data.notes.map((n) => (
        <div key={n.parent} className="mt-1 text-sm text-amber-900">
          {n.flags.map((f) => <span key={f} className="mr-1 rounded bg-amber-200 px-1.5 py-0.5 text-xs font-medium">{f}</span>)}
          {n.text} <span className="text-xs text-amber-700">({n.parent})</span>
        </div>
      ))}
      {o.buyer_note && <p className="mt-1 text-sm font-medium text-amber-900">{t("ลูกค้าเขียน", "Customer note")}: “{o.buyer_note}”</p>}
    </>
  );
  return (
    <div className={half ? "contents [&>*]:col-span-2" : "flex flex-col gap-3"}>
      {half && (
        // 🪟 ครึ่งจอ: ข้อมูลออเดอร์ย่อ วางขวาของกล้อง
        <div className="!col-span-1 !col-start-2 !row-start-1 min-w-0 rounded-xl border border-slate-200 bg-white p-2.5">
          <div className="flex min-w-0 items-center gap-1.5"><p className="truncate text-lg font-bold text-slate-900">{o.order_no}</p>{o.order_no && <CopyButton value={o.order_no} label={t("คัดลอก", "Copy")} doneLabel={t("คัดลอกแล้ว", "Copied")} title={t(`คัดลอกเลขออเดอร์ ${o.order_no}`, `Copy order no. ${o.order_no}`)} className="!px-2 !py-0.5" />}</div>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">{[o.platform, o.carrier].filter(Boolean).join(" · ")}<OrderTimeCell orderedAt={o.ordered_at ?? null} carrier={o.carrier} /></p>
          <p className="truncate text-xs text-slate-500">{o.customer_name ?? ""}{o.tracking_no ? ` · ${t("พัสดุ", "Tracking")} ${o.tracking_no}` : ""}
            {o.cod_amount > 0 && <span className="ml-1 rounded bg-amber-100 px-1.5 text-amber-800">{t("เก็บปลายทาง", "COD")} ฿{o.cod_amount.toLocaleString()}</span>}</p>
          {a.data.followup && <p className="mt-1 truncate rounded bg-violet-50 px-1.5 py-0.5 text-xs font-semibold text-violet-800"><Icon name="truck" /> {t("ส่งของเพิ่ม", "Follow-up shipment")} {a.data.followup.case_no ?? ""}</p>}
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-1.5">
            <span className="text-xs text-slate-500">{t("กล่อง", "Box")}</span>
            {boxName ? <span className="text-2xl font-bold text-slate-900">{boxName}</span> : <span className="text-sm font-semibold text-amber-700">{t("ยังไม่ได้ตั้งกล่อง", "No box set")}</span>}
            {boxName && <span className="text-xs text-slate-500">{boxSizeText(boxInfo, lang)}</span>}
            <button type="button" onClick={() => setBoxOpen((v) => !v)} className="text-xs text-sky-700 underline">{t("เปลี่ยน", "Change")}</button>
          </div>
          {boxPicker}
          {hasNotes && <div className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1"><p className="text-xs font-semibold text-amber-800">{t("หมายเหตุพิเศษ", "Special notes")}</p>{notesList}</div>}
        </div>
      )}
      {focus && (
        <div className="sticky top-0 z-[32] -mx-3 -mt-3 border-b border-slate-200 bg-white px-3 pb-2" style={{ paddingTop: "calc(env(safe-area-inset-top) + 0.5rem)" }}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="break-all text-lg font-bold leading-tight text-slate-900">{o.order_no}</p>
              <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">{[o.platform, o.carrier].filter(Boolean).join(" · ")}</p>
            </div>
            {pip && <span aria-hidden className="h-[50px] w-[88px] shrink-0" />}
            <button type="button" onClick={onMenu} aria-haspopup="dialog" aria-label={t("เมนูออเดอร์", "Order menu")} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 active:bg-slate-100"><Icon value="i:dots-vertical" /></button>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
            {trialOn && <span className="rounded-full bg-violet-600 px-2 py-0.5 font-medium text-white">{t("ทดลอง", "Trial")}</span>}
            {noClip && <button type="button" onClick={onNoClip} className="inline-flex min-h-[28px] items-center gap-1 rounded-full bg-amber-100 px-2.5 text-amber-900"><Icon name="camera" /> {t("ไม่มีคลิป", "No clip")}</button>}
            {o.cod_amount > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{t("เก็บปลายทาง", "COD")} ฿{o.cod_amount.toLocaleString()}</span>}
            <span className="min-w-0 flex-1 truncate text-slate-500">{o.customer_name ?? ""}{o.tracking_no ? ` · ${o.tracking_no}` : ""}</span>
            <OrderTimeCell orderedAt={o.ordered_at ?? null} carrier={o.carrier} />
          </div>
        </div>
      )}
      {focus && a.data.followup && (
        <div className="rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-2 text-sm text-violet-900">
          <p className="font-semibold"><Icon name="truck" /> {t("ส่งของเพิ่ม", "Follow-up shipment")} {a.data.followup.case_no ?? ""} <span className="font-normal">· {followupReasonLabel(a.data.followup.topic, getLang())}</span></p>
          <p className="text-xs">{t("แพ็คเฉพาะของในรายการนี้ · ออเดอร์เดิมแพ็ค/ส่งไปแล้ว", "Pack only the items listed here · the original order was already packed/shipped")}</p>
          {a.data.followup.address && <p className="mt-1 whitespace-pre-line text-xs text-violet-800">{t("ส่งไปที่", "Ship to")}: {a.data.followup.address}</p>}
        </div>
      )}
      {!half && !focus && <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2"><p className="text-xl font-bold text-slate-900">{o.order_no}</p>{o.order_no && <CopyButton value={o.order_no} label={t("คัดลอก", "Copy")} doneLabel={t("คัดลอกแล้ว", "Copied")} title={t(`คัดลอกเลขออเดอร์ ${o.order_no}`, `Copy order no. ${o.order_no}`)} />}</div>
          <span className="flex items-center gap-2 text-sm text-slate-500">{[o.platform, o.carrier].filter(Boolean).join(" · ")}<OrderTimeCell orderedAt={o.ordered_at ?? null} carrier={o.carrier} /></span>
        </div>
        <p className="mt-0.5 text-sm text-slate-600">
          {o.customer_name ?? ""}{o.tracking_no ? ` · ${t("พัสดุ", "Tracking")} ${o.tracking_no}` : o.package_no ? ` · ${t("แพ็กเกจ", "Package")} ${o.package_no}` : ""}
          {o.cod_amount > 0 && <span className="ml-1 rounded bg-amber-100 px-1.5 text-amber-800">{t("เก็บปลายทาง", "COD")} ฿{o.cod_amount.toLocaleString()}</span>}
        </p>
        {a.data.followup && (
          // 📦 งานส่งของเพิ่ม — ใบปะหน้าใหม่ใช้ที่อยู่นี้ (ไม่ใช่ใบปะหน้าออเดอร์เดิม)
          <div className="mt-2 rounded-lg border border-violet-300 bg-violet-50 px-2.5 py-2 text-sm text-violet-900">
            <p className="flex flex-wrap items-center gap-1.5 font-semibold"><Icon name="truck" /> {t("ส่งของเพิ่ม", "Follow-up shipment")} {a.data.followup.case_no ?? ""}
              <span className="font-normal text-violet-700">· {followupReasonLabel(a.data.followup.topic, getLang())}</span></p>
            <p className="text-xs">{t("แพ็คเฉพาะของในรายการนี้ · ออเดอร์เดิมแพ็ค/ส่งไปแล้ว", "Pack only the items listed here · the original order was already packed/shipped")}</p>
            {a.data.followup.address && <p className="mt-1 whitespace-pre-line text-xs text-violet-800">{t("ส่งไปที่", "Ship to")}: {a.data.followup.address}</p>}
          </div>
        )}
      </div>}

      {!!a.data.swap_problems?.length && <div role="alert" className="mb-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800"><Icon name="warning" className="mr-1" />{t("เปลี่ยนสินค้า แต่ข้อมูลยังไม่ชัด — ถามหัวหน้าก่อนแพ็ค", "Item change isn't clear — ask your lead before packing")}: <b className="font-mono">{a.data.swap_problems.join(" · ")}</b></div>}
      {special.length > 0 && <SpecialAlert items={special} state={spState(a.data)} lock={spLock(a.data)} {...spUi} ackAt={a.ackAt} ackBy={a.ackBy} station={station} onAck={onAck}
        cardHref={(a.data.gift_cards?.length || (a.data.card_wanted && !a.data.wrap_only)) ? (a.data.gift_cards?.[0] ? `/order-ops/gift-cards/edit?id=${a.data.gift_cards[0].id}` : `/order-ops/gift-cards/edit?order=${a.data.order.id}`) : null} />}

      {a.gifts.length > 0 && <GiftAlert lines={a.gifts.map((g) => ({ key: g.key, gift: g.gift, qty: g.qty, count: itemCount(g), skipped: g.skipped, reason: g.reason, pick: g.pick }))}
        locked={special.length > 0 && !a.ackAt} onTick={onGiftTick} onSkip={onGiftSkip} onUnskip={onGiftUnskip} />}

      {focus && (
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">
          <div className="flex items-center gap-2">
            <Icon value="i:box" className="shrink-0 text-xl text-slate-500" />
            <p className="min-w-0 flex-1">{boxName ? <><b className="text-xl text-slate-900">{boxName}</b> <span className="text-sm text-slate-500">{boxSizeText(boxInfo, lang)}</span></> : <span className="text-sm font-semibold text-amber-700">{t("ยังไม่ได้ตั้งกล่อง — เลือกกล่องที่ใช้จริง", "No box set — pick the box you actually use")}</span>}
              {a.data.missing_box && boxName && <span className="block text-xs text-amber-700">{t("บางรายการยังไม่ได้ตั้งกล่อง", "Some items have no box set")}</span>}</p>
            <button type="button" onClick={() => setBoxOpen((v) => !v)} aria-expanded={boxOpen} className="min-h-[40px] shrink-0 rounded-lg border border-slate-200 px-3 text-sm text-slate-700">{t("เปลี่ยน", "Change")}</button>
          </div>
          {boxPicker}
        </div>
      )}
      {focus && hasNotes && <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2"><p className="text-xs font-semibold text-amber-800">{t("หมายเหตุพิเศษ", "Special notes")}</p>{notesList}</div>}

      {!half && !focus && <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-2 sm:grid-cols-2 sm:gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-500">{t("กล่องที่ใช้", "Box to use")} {a.boxUsed && a.boxUsed !== a.data.box?.name ? t("(เปลี่ยนเอง)", "(changed)") : t("(แนะนำ)", "(suggested)")}</p>
          {boxName ? (
            <p className="text-3xl font-bold text-slate-900">{boxName} <span className="block text-sm font-normal text-slate-500 sm:inline">{boxSizeText(boxInfo, lang)}</span></p>
          ) : <p className="text-lg font-semibold text-amber-700">{t("ยังไม่ได้ตั้งกล่อง — เลือกกล่องที่ใช้จริง", "No box set — pick the box you actually use")}</p>}
          {a.data.missing_box && boxName && <p className="text-xs text-amber-700">{t("บางรายการยังไม่ได้ตั้งกล่อง", "Some items have no box set")}</p>}
          <button type="button" onClick={() => setBoxOpen((v) => !v)} className="mt-1 text-xs text-sky-700 underline">{t("เปลี่ยนกล่อง", "Change box")}</button>
          {boxPicker}
        </div>
        <div className={`rounded-xl border p-3 ${a.data.notes.length || o.buyer_note ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
          <p className="text-xs text-slate-500">{t("หมายเหตุพิเศษ", "Special notes")}</p>
          {!a.data.notes.length && !o.buyer_note && <p className="text-sm text-slate-400">{t("ไม่มี", "None")}</p>}
          {notesList}
        </div>
      </div>}

      {/* ✅ เช็กของ (2026-12-17 เจ้าของเลือกแบบ B + ข้อเสนอ 1-5): หัวตัวโต+แถบคืบหน้า · วงกลมต่อแถว · แถวขาด=ขอบส้ม · ยิงเกิน=กระพริบแดง · แถวครบลงล่าง · ครบทั้งหมด=กรอบเขียวหนา */}
      <div className={`relative rounded-xl bg-white ${allDone ? "border-2 border-emerald-500" : "border border-slate-200"} ${half ? "sticky bottom-[96px] z-10 shadow-md" : ""}`}>
        {allDone && <span aria-hidden className="absolute -right-2 -top-2 grid h-9 w-9 place-items-center rounded-full bg-emerald-600 text-xl font-bold text-white shadow">✓</span>}
        <div className="h-2.5 overflow-hidden rounded-t-xl bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.done} aria-label={t("ความคืบหน้าการเช็กของ", "Item check progress")}>
          <div className="h-full bg-emerald-500 transition-all" style={{ width: `${p.total ? (p.done / p.total) * 100 : 0}%` }} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
          <p className={`text-xl font-bold lg:text-2xl ${allDone ? "text-emerald-700" : "text-slate-900"}`}>{t(`เช็กแล้ว ${p.done} / ${p.total} ชิ้น`, `Checked ${p.done} / ${p.total} pcs`)}
            <span className={`ml-2 text-sm font-semibold ${allDone ? "text-emerald-700" : "text-amber-700"}`}>{allDone ? t("ครบแล้ว ปิดกล่องได้", "All here — close the box") : t(`ขาดอีก ${p.total - p.done}`, `${p.total - p.done} to go`)}</span></p>
          <div className={focus ? "hidden" : "flex flex-wrap items-center gap-1.5"}>
            {hasPack && <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={showPack} onChange={(e) => { onTogglePack(e.target.checked); e.target.blur(); }} /> {t("แสดงบรรจุภัณฑ์", "Show packaging")}</label>}
            <button type="button" onClick={onUndoLast} disabled={!a.history.length} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs disabled:opacity-40" title={t("Ctrl+Z หรือการ์ด ย้อนการยิง", "Ctrl+Z or the Undo Scan card")}>
              <Icon name="back" /> {t("ย้อนการยิงล่าสุด", "Undo last scan")}
            </button>
            <button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600">{t("ปิดออเดอร์นี้ (ไม่บันทึก)", "Close this order (don't save)")}</button>
          </div>
        </div>
        {showPack && packSum.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-violet-50/40 px-3 py-2 text-xs">
            <span className="font-medium text-slate-700">{t("บรรจุภัณฑ์ที่ต้องใส่:", "Packaging to add:")}</span>
            {packSum.map((s) => <PackagingChip key={s.id} name={`${s.name} ×${s.qty}`} imageKey={s.image_key} />)}
          </div>
        )}
        {special.length > 0 && !a.ackAt && (
          <p className="flex items-center gap-1.5 border-b border-pink-100 bg-pink-50 px-3 py-2 text-sm font-semibold text-pink-800"><Icon name="lock" /> {t("ล็อกอยู่ — รับทราบงานพิเศษด้านบนก่อน ถึงจะยิงสินค้าได้", "Locked — acknowledge the special work above before scanning items")}</p>
        )}
        <ul className={`divide-y divide-slate-100 ${half ? "max-h-[42vh] overflow-y-auto" : ""} ${special.length > 0 && !a.ackAt ? "pointer-events-none opacity-40" : ""}`}>
          {sortedLines.map((l) => {
            const n = itemCount(l), done = n >= l.qty, over = overKey === l.key, picked = pickKey === l.key && !done;
            const img = r2ImageUrl(l.info.image_key, 160);
            return (
              <li key={l.key} onClick={(e) => { if (pickKey && !done && !picked && onPick && !(e.target as HTMLElement).closest("button, a, input")) onPick(l.key); }}
                className={`flex items-center gap-3 border-l-4 px-3 py-2 ${over ? "animate-pulse border-l-red-600 bg-red-50" : picked ? "border-l-sky-600 bg-sky-50 ring-2 ring-inset ring-sky-500" : done ? "border-l-transparent bg-emerald-50" : "border-l-amber-500"} ${pickKey && !done && !picked ? "cursor-pointer" : ""}`}>
                <HoverImage url={img ? r2ImageUrl(l.info.image_key, 480) : null} size={imgSize === "s" ? (focus ? 56 : 40) : imgSize === "l" ? (focus ? 96 : 84) : focus ? 76 : 56} previewSize={imgSize === "l" ? 360 : 300} rounded="rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className={`${focus ? "line-clamp-2" : "truncate"} text-sm font-medium text-slate-900`}>{l.info.name}</p>
                  <p className={`${focus ? "break-words" : "truncate"} text-xs text-slate-500`}>
                    {(l.info.guessed ? l.info.shop_code ?? l.info.sku_code : l.info.sku_code ?? l.info.shop_code) ?? "-"}{l.info.color ? ` · ${l.info.color}` : ""}
                    {l.info.guessed && <span className="ml-1 text-slate-500" title={t("ระบบเดาให้ตอนแสดงเท่านั้น ยังไม่ได้บันทึกการจับคู่", "Guessed for display only — the match isn't saved")}>→ {l.info.guess_code ? `${l.info.guess_code} ` : ""}({l.info.guessed === "listing" ? t("เดาจากสินค้าที่จับคู่ในร้าน", "guessed from shop listing") : t("เดาจากรหัส", "guessed from code")})</span>}
                    {l.info.swap_from && <span className="ml-1 inline-flex items-center gap-0.5 rounded bg-rose-50 px-1.5 font-medium text-rose-700" title={t("ออเดอร์พิเศษ: เปลี่ยนสินค้า — ห้ามหยิบตัวเดิม", "Special order: item changed — don't pick the old one")}><Icon value="i:refresh" /> {t("เปลี่ยนจาก", "Changed from")} {l.info.swap_from}</span>}
                    {l.info.from_set && <span className="ml-1 rounded bg-amber-50 px-1.5 text-amber-800" title={t(`ชิ้นในชุด ${l.info.from_set_name ?? l.info.from_set} — ยิงให้ครบทุกชิ้นของชุด`, `Part of set ${l.info.from_set_name ?? l.info.from_set} — scan every piece of the set`)}>{t("จากชุด", "From set")} {l.info.from_set}</span>}
                    {l.info.from_set && canEditSet && sortedLines.find((x) => x.info.from_set === l.info.from_set)?.key === l.key && <button type="button" onClick={(e) => { e.currentTarget.blur(); setEditSet(l.info.from_set!); }} className="ml-1 inline-flex items-center gap-0.5 rounded border border-amber-300 bg-white px-1.5 text-amber-800 hover:bg-amber-50"><Icon name="edit" /> {t("แก้ชุดนี้", "Edit set")}</button>}
                    {(() => { const d = decodeEngraveSku(l.info.from_set ? l.info.sku_code : l.info.shop_code ?? l.info.swap_shop_code ?? l.info.sku_code); return d ? <span className="ml-1 rounded bg-indigo-50 px-1.5 text-indigo-700" title={t("ถอดจากรหัสท้าย SKU", "Read from the SKU suffix")}>{t("สลัก", "Engrave")} {[d.type, d.position].filter(Boolean).join(" · ")}</span> : null; })()}
                    {l.info.level === "parent" && <span className="ml-1 text-amber-700">{t("(รู้แค่รุ่น ไม่รู้สี)", "(model only, colour unknown)")}</span>}
                    {l.info.level === "none" && <span className="ml-1 text-amber-700">{t("(จับคู่สินค้าไม่ได้ — ติ๊กมือ)", "(product not matched — tick by hand)")}</span>}
                  </p>
                  {picked && <p className="text-sm font-bold text-sky-700">{t("เลือกอยู่ — ยิงการ์ด \"ติ๊กมือ\" อีกครั้ง = ติ๊ก 1 ชิ้น", "Selected — scan \"Hand Tick\" again to tick 1 piece")}</p>}
                  {over && <p className="text-sm font-bold text-red-700">{t("ยิงเกิน! เอาออก 1 ชิ้น", "Too many! Take 1 out")}</p>}
                  {l.manual > 0 && <p className="text-xs text-slate-500">{t("ติ๊กมือ", "Ticked by hand")} {l.manual} · {l.reason ? manualReasonLabel(l.reason, lang) : ""}</p>}
                  {showPack && !!l.info.packaging?.length && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {l.info.pack_set && <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[11px] font-medium text-white">{l.info.pack_set.name}</span>}
                      {l.info.packaging.map((pk) => <PackagingChip key={pk.id} name={pk.name} imageKey={pk.image_key} qty={pk.qty} />)}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <div className="flex items-center gap-1.5">
                    <button type="button" onClick={() => onMinus(l.key)} disabled={n === 0} aria-label={t("ลดจำนวน 1 ชิ้น", "Remove 1 piece")} className={`${focus ? `h-10 w-10 ${n === 0 ? "hidden" : ""}` : "h-7 w-7"} rounded-lg border border-slate-200 text-sm disabled:opacity-30`}>−</button>
                    <CheckRing n={n} qty={l.qty} over={over} />
                  </div>
                  {!done && <span className="text-xs font-semibold text-amber-700">{t(`ขาดอีก ${l.qty - n}`, `${l.qty - n} to go`)}</span>}
                  {!done && (
                    <button type="button" onClick={(e) => { e.currentTarget.blur(); onManual(l.key); }} className={`rounded-lg border border-slate-200 text-slate-600 hover:border-slate-400 ${focus ? "min-h-[40px] px-3 text-sm" : "px-2.5 py-1 text-xs"}`}>{t("ติ๊กมือ", "Tick by hand")}</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {(a.wrongScans.length > 0 || a.overScans > 0) && (
          <p className="border-t border-slate-100 px-3 py-2 text-xs text-red-600">{t(`ยิงผิด ${a.wrongScans.length} ครั้ง`, `Wrong scans: ${a.wrongScans.length}`)}{a.overScans ? t(` · ยิงเกิน ${a.overScans} ครั้ง`, ` · over-scans: ${a.overScans}`) : ""}</p>
        )}
      </div>
      {editSet && <SetEditModal code={editSet} onClose={() => setEditSet(null)}
        note={t("สูตรใหม่ใช้กับออเดอร์ที่ยิงหลังจากบันทึก — ออเดอร์ที่เปิดอยู่นี้ยังเป็นสูตรเดิม ให้กด “ปิดออเดอร์นี้” แล้วยิงใบปะหน้าใหม่", "The new recipe applies to orders scanned after saving — this open order keeps the old one. Press “Close this order” and scan its label again")} />}
    </div>
  );
}

// ── แถบสถานะบนสุด (รอบมือถือ 2026-11-19): เครื่องสแกนยิงล่าสุด · กล้อง/อัดคลิป · จอไม่ดับ · ชื่อโต๊ะ ──
function StationStatus({ lastScanAt, record, camStatus, recording, elapsed, awake, station }: {
  lastScanAt: number | null; record: boolean; camStatus: string; recording: boolean; elapsed: number; awake: boolean; station: string;
}) {
  const tt = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 5000); return () => window.clearInterval(t); }, []);
  const ago = lastScanAt == null ? null : Math.max(0, Math.round((Math.max(now, lastScanAt) - lastScanAt) / 1000));
  const agoText = ago == null ? tt("ยังไม่ได้สแกน", "No scan yet") : ago < 5 ? tt("สแกนเมื่อกี้", "Just scanned") : ago < 60 ? tt(`สแกนล่าสุด ${ago} วิที่แล้ว`, `Last scan ${ago}s ago`) : tt(`สแกนล่าสุด ${Math.round(ago / 60)} นาทีที่แล้ว`, `Last scan ${Math.round(ago / 60)} min ago`);
  const pill = "inline-flex items-center gap-1 rounded-full px-2 py-0.5";
  const cam = !record ? { t: tt("ไม่ใช้กล้อง", "Camera off"), c: "bg-slate-100 text-slate-500" }
    : recording ? { t: tt(`● อัด ${elapsed} วิ`, `● Rec ${elapsed}s`), c: "bg-red-50 text-red-700" }
    : camStatus === "on" ? { t: tt("กล้องพร้อม", "Camera ready"), c: "bg-emerald-50 text-emerald-700" }
    : camStatus === "error" ? { t: tt("กล้องใช้ไม่ได้", "Camera not working"), c: "bg-amber-50 text-amber-800" }
    : { t: tt("กำลังเปิดกล้อง", "Starting camera"), c: "bg-slate-100 text-slate-500" };
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className={`${pill} ${ago != null && ago < 600 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}><Icon value="i:scan" /> {agoText}</span>
      <span className={`${pill} ${cam.c}`}><Icon name="camera" /> {cam.t}</span>
      {awake && <span className={`${pill} bg-sky-50 text-sky-700`}>{tt("จอไม่ดับ", "Screen stays on")}</span>}
      {station && <span className="ml-auto text-slate-400">{station}</span>}
    </div>
  );
}

/** สรุปบรรจุภัณฑ์ทั้งออเดอร์ (Set + SKU เสริม × จำนวนชิ้น) — ใช้ทั้งโชว์และเก็บตอนแพ็คเสร็จ (รายงานการใช้) */
function packagingSummary(lines: Line[]) {
  return summarizePackaging(lines.map((l) => ({ qty: l.qty, packaging: l.info.packaging ?? [] })));
}

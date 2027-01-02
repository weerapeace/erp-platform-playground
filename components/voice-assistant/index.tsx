"use client";

/**
 * ผู้ช่วยเสียง (ของกลาง) — ปุ่มไมค์มุมจอขวาล่างทุกหน้า · กดค้างแล้วพูด → ข้อความ (แก้ได้ก่อนส่ง) → ผู้ช่วยทำตามคำสั่งที่เปิดไว้
 * คู่มือ docs/voice-assistant.md · กติกา lib/voice-assistant · API /api/voice-assistant/{transcribe,command,settings}
 *
 * - โชว์เฉพาะคนที่ศูนย์ AI ให้ใช้ได้ (GET /api/voice-assistant/command → enabled) · ปิดในศูนย์ = ปุ่มหาย
 * - คำสั่งไหนเปิด / ทำได้แค่ไหน (เปิดฟอร์ม หรือ บันทึกหลังกดยืนยัน) / ตัวอย่างคำพูด = หน้าตั้งค่า /admin/voice-assistant
 * - ตัวฟังเสียง = useVoiceInput (ใช้ร่วมกับ "ลองพูดทดสอบ" ในหน้าตั้งค่า)
 * - พูดตอบด้วยเสียงไทยของเบราว์เซอร์ (ฟรี) · ปิดเสียงได้ (จำในเครื่อง)
 * - ไม่บันทึกอะไรโดยไม่มีคนกด:
 *     เพิ่ม SKU  — form = เปิด SkuWizard ของเดิมพร้อมค่า · confirm = การ์ดสรุป (รหัสที่ระบบเสนอ) → "บันทึกเลย" (API เดียวกับ wizard) · ทั้งคู่มีปุ่ม "ย้อนกลับ" (ปิดใช้ SKU)
 *     คำสั่งร้าน (ลงทุกร้าน/ลงร้านอื่น) — เปิด AddToPlatformWizard ของเดิมพร้อมติ๊กร้าน · ลงร้านไหนแล้ว = ตอบอย่างเดียว
 *     ชั้น 1: เปิดเอกสาร (ค้นหารวม) · ค้นในหน้านี้ (ตารางกลางลงชื่อ useVoiceHandler) · สร้างใหม่พร้อมค่า (?new=1 + ฟอร์มกลางเติมค่า)
 *     ปุ่มลัด "คำสั่งของหน้านี้" = pageCommandsFor (ทะเบียน lib/voice-assistant)
 *     รายละเอียดสินค้า — หาสินค้าแม่ → เปิดหน้า Parent SKU + ป๊อป "แทรก" ที่ขั้นจุดเด่น (AI ดูรูป) · confirm = AI ร่างให้เลย คนกด "แทรกและบันทึก"
 * PC = แผงลอยขวาล่าง · มือถือ = แผ่นเลื่อนขึ้นจากล่างเต็มกว้าง
 */
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { announceParams } from "@/lib/open-param";
import { announcePostIntent } from "@/lib/voice-post";
import {
  matchChoiceLocally, pageCommandsFor, VOICE_COMMAND_INFO, VOICE_COMMANDS, VOICE_LIMITS,
  type VoiceAction, type VoiceChoice, type VoiceCommandKey, type VoiceReply, type VoiceSkuDraft, type VoiceTurn,
} from "@/lib/voice-assistant";
import { useVoiceInput } from "./use-voice-input";
import { snapVoiceFab, useVoiceFabDevice, useVoiceFabPref, useVoiceStatus, type VoiceCommands } from "./fab";
import { cornerStyle, useCornerDrag } from "@/lib/use-corner-drag";
import { runVoiceHandler, stashVoicePrefill, useVoiceHandlerKeys } from "./page-handlers";
import { loadShopInfo, matchShop, type VoiceShopInfo } from "./platform-actions";
import type { SkuWizardResult } from "@/app/master/skus/sku-wizard";
import type { VoiceLinkPayload } from "@/lib/voice-link-token";
import type { AddWizardParent, CopySourceRef } from "@/components/platform-listing/add-to-platform-wizard";
import { tr } from "@/lib/lang";

// ตัวเพิ่ม SKU / ตัวช่วยลงสินค้า หนัก → โหลดเมื่อใช้จริงเท่านั้น (ไม่ถ่วงทุกหน้า)
const SkuWizard = dynamic(() => import("@/app/master/skus/sku-wizard").then((m) => m.SkuWizard), { ssr: false });
const AddToPlatformWizard = dynamic(() => import("@/components/platform-listing/add-to-platform-wizard").then((m) => m.AddToPlatformWizard), { ssr: false });

type Commands = VoiceCommands;
type Msg = { id: number; role: "user" | "assistant"; text: string };
/** ตัวเลือกที่ค้าง: ประเภทสินค้า (เพิ่ม SKU) · สินค้าแม่ (ทำรายละเอียด/คำสั่งร้าน) · เอกสาร (เปิดเอกสาร) */
type ChoiceKind = "tag" | "parent" | "record" | "remember";
/** คำสั่งที่ทำต่อหลังเลือกสินค้าแม่ */
type ParentAction = Extract<VoiceAction, "product_detail" | "list_all_shops" | "shop_status" | "copy_to_shop">;
type PlatformWizardState = { parents: AddWizardParent[]; brandId: string | null; codes: string[]; sources?: Record<string, CopySourceRef> };
const RECORD_SKIP = new Set(["page", "guide", "command"]);
/** การ์ดยืนยันก่อนบันทึก SKU (โหมด confirm) */
type SkuConfirm = { tagId: string; tagLabel: string; values: Record<string, string | number> };

const MUTE_KEY = "voice-assistant-muted";
/** หน้าที่ทำรายละเอียดสินค้า (MasterCRUD moduleKey parent-skus-v2 — มีแท็บ AI ดูรูปในป๊อปแทรก) */
const PARENT_SKU_PAGE = "/master/parent-skus";
export function VoiceAssistant() {
  const status = useVoiceStatus();
  const [fab] = useVoiceFabPref();
  const pathname = usePathname();
  // ลิงก์ "ทำต่อใน ERP" จากแชต LINE (?va=<โทเคน>) — อ่านจาก URL ตรง ๆ (ไม่ใช้ useSearchParams กันหน้า static ต้องมี Suspense)
  const [linkToken, setLinkToken] = useState<string | null>(null);
  useEffect(() => { try { setLinkToken(new URLSearchParams(window.location.search).get("va")); } catch { setLinkToken(null); } }, [pathname]);
  // ซ่อนปุ่มในโปรไฟล์ (หรือปุ่มตาในหัวแผง) = ไม่โชว์ทั้งปุ่มและแผง · ยกเว้นเปิดจากลิงก์ LINE (ยังเปิดฟอร์มให้ได้)
  if (!status?.enabled || (!fab.enabled && !linkToken)) return null;
  return <VoiceAssistantPanel listenAvailable={status.listen} commands={status.commands} canManage={status.canManage} linkToken={linkToken} />;
}

/** ความสูงสัมพัทธ์ของแท่งคลื่น (ตรงกลางสูง) */
const VOICE_BARS = [0.35, 0.55, 0.8, 1, 0.7, 0.95, 0.6, 0.9, 1, 0.75, 0.5, 0.3];
const VOICE_KEYFRAMES = "@keyframes voiceRipple{0%{transform:scale(1);opacity:.6}100%{transform:scale(1.7);opacity:0}}@keyframes voiceBar{0%,100%{height:4px}50%{height:20px}}";

function VoiceAssistantPanel({ listenAvailable, commands, canManage, linkToken }: { listenAvailable: boolean; commands: Commands; canManage: boolean; linkToken?: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  // ปุ่มลอยลากย้ายได้ → จำต่อคน แยกคอม/มือถือ · ปล่อยแล้วเกาะขอบ (fab.tsx)
  const [fabPref, setFabPref] = useVoiceFabPref();
  const fabDevice = useVoiceFabDevice();
  const fabAnchor = fabPref[fabDevice];
  const fabDrag = useCornerDrag((a) => setFabPref({ ...fabPref, [fabDevice]: snapVoiceFab(a, fabDevice) }));
  const hideFab = () => {
    const before = fabPref;
    setOpen(false);
    setFabPref({ ...fabPref, enabled: false });
    toast.undo("ซ่อนปุ่มผู้ช่วยเสียงแล้ว — เปิดคืนได้ที่เมนูโปรไฟล์", () => setFabPref(before));
  };
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [showHelp, setShowHelp] = useState(false);   // ปุ่ม ? = ตัวอย่างคำสั่ง (ไม่โชว์ค้างตลอด)
  const [thinking, setThinking] = useState(false);
  const [choices, setChoices] = useState<VoiceChoice[]>([]);
  const [choiceKind, setChoiceKind] = useState<ChoiceKind>("tag");
  const [wizard, setWizard] = useState<{ prefill: Record<string, unknown>; tagId: string | null } | null>(null);
  const [confirm, setConfirm] = useState<SkuConfirm | null>(null);
  const [saving, setSaving] = useState(false);
  const [muted, setMuted] = useState(false);
  const [platformWizard, setPlatformWizard] = useState<PlatformWizardState | null>(null);
  const [shopCard, setShopCard] = useState<VoiceShopInfo | null>(null);
  const pendingSku = useRef<VoiceSkuDraft>({});
  const parentAction = useRef<{ action: ParentAction; target?: string }>({ action: "product_detail" });
  const recordLinks = useRef<Record<string, string>>({});
  const rememberText = useRef("");
  const handlerKeys = useVoiceHandlerKeys();
  const pageCmds = pageCommandsFor(pathname ?? "", { commands }, handlerKeys);
  const idRef = useRef(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const enabledCmds = VOICE_COMMANDS.filter((k) => commands[k]?.enabled);
  const examples = enabledCmds.map((k) => commands[k].examples[0]).filter(Boolean).slice(0, 3);

  const voice = useVoiceInput({
    listenAvailable, disabled: thinking,
    onText: (t) => { setDraft(t); setTimeout(() => inputRef.current?.focus(), 0); },
    onInterim: setDraft,
  });

  useEffect(() => { try { setMuted(localStorage.getItem(MUTE_KEY) === "1"); } catch { /* ไม่มีที่เก็บ = เปิดเสียง */ } }, []);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }); }, [msgs, choices, confirm]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const push = (role: Msg["role"], text: string) => setMsgs((m) => [...m, { id: ++idRef.current, role, text }].slice(-40));
  const speak = useCallback((text: string) => {
    if (muted || typeof window === "undefined" || !("speechSynthesis" in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "th-TH";
      const v = window.speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith("th"));
      if (v) u.voice = v;
      window.speechSynthesis.speak(u);
    } catch { /* เบราว์เซอร์พูดไม่ได้ = ข้าม */ }
  }, [muted]);
  const say = (text: string) => { push("assistant", text); speak(text); };
  const toggleMute = () => {
    setMuted((m) => { const n = !m; try { localStorage.setItem(MUTE_KEY, n ? "1" : "0"); } catch { /* ignore */ } if (n) window.speechSynthesis?.cancel(); return n; });
  };
  const offer = (list: VoiceChoice[], kind: ChoiceKind) => { setChoiceKind(kind); setChoices(list); };

  // ── เพิ่ม SKU ──
  const skuPrefill = (): Record<string, string> =>
    Object.fromEntries(Object.entries(pendingSku.current).map(([k, v]) => [k, typeof v === "number" ? String(v) : String(v ?? "")]).filter(([, v]) => v));
  const openWizard = (tagId: string | null) => {
    setChoices([]); setConfirm(null);
    setWizard({ prefill: skuPrefill(), tagId });   // ช่องในฟอร์มเก็บเป็นข้อความ
  };
  const undoSkus = (skus: { id: string; code: string }[]) => {
    const codes = skus.map((s) => s.code).join(", ");
    toast.action(`เพิ่ม SKU ${codes} แล้ว`, "ย้อนกลับ", async () => {
      // ย้อนกลับ = ปิดใช้ (เก็บไว้ ไม่ลบถาวร) ผ่าน API กลาง master-v2 (สิทธิ์ + ประวัติ)
      const res = await Promise.all(skus.map((s) => apiFetch(`/api/master-v2/skus-v2/${encodeURIComponent(s.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ is_active: false }),
      }).then((x) => x.ok).catch(() => false)));
      if (res.every(Boolean)) toast.success(`ปิดใช้ ${codes} แล้ว (เปิดกลับได้ที่หน้า SKU)`);
      else toast.error("ย้อนกลับไม่สำเร็จบางรายการ — ไปปิดใช้ที่หน้า SKU แทน");
    }, { ms: 15000 });
  };
  const onCreated = (r?: SkuWizardResult) => {
    setWizard(null);
    const skus = r?.skus ?? [];
    if (!skus.length) return;
    say(`เพิ่ม SKU ${skus.map((s) => s.code).join(", ")} แล้วครับ`);
    undoSkus(skus);
  };
  /** เลือกประเภทแล้ว: โหมด form = เปิดฟอร์ม · confirm = ขอรหัสที่ระบบเสนอ แล้วโชว์การ์ดให้กดยืนยัน */
  const afterTag = async (tag: VoiceChoice | null) => {
    setChoices([]);
    if (!tag || commands.add_sku.mode !== "confirm") {
      say(tag ? `เลือก ${tag.label} แล้ว เปิดฟอร์มให้ตรวจก่อนบันทึกครับ` : "เปิดฟอร์มให้ เลือกประเภทในฟอร์มได้เลยครับ");
      openWizard(tag?.id ?? null);
      return;
    }
    try {
      const j = await apiFetch(`/api/skus/code-suggest?family_tag_id=${encodeURIComponent(tag.id)}`).then((r) => r.json()) as { this_suggested?: string };
      const code = pendingSku.current.code || j.this_suggested || "";
      if (!code) { say("ยังเสนอรหัสให้ไม่ได้ เปิดฟอร์มให้กรอกรหัสเองครับ"); openWizard(tag.id); return; }
      const values: Record<string, string | number> = { ...skuPrefill(), code };
      if (!values.name_th) { say("ยังไม่ได้ยินชื่อสินค้า เปิดฟอร์มให้กรอกต่อครับ"); openWizard(tag.id); return; }
      setConfirm({ tagId: tag.id, tagLabel: tag.label, values });
      say(`เตรียม SKU ${code} ให้แล้ว ตรวจแล้วกดบันทึกได้เลยครับ`);
    } catch { openWizard(tag.id); }
  };
  const saveConfirmed = async () => {
    if (!confirm || saving) return;
    setSaving(true);
    try {
      // API เดียวกับตัวเพิ่ม SKU (สิทธิ์ products.create + ประวัติ) — ไม่มีทางลัด
      const res = await apiFetch("/api/skus/wizard-create", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: [{ values: confirm.values, family_tag_ids: [confirm.tagId] }] }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      setConfirm(null);
      const skus = (j.skus ?? []) as { id: string; code: string }[];
      say(`บันทึก SKU ${skus.map((s) => s.code).join(", ") || String(confirm.values.code)} แล้วครับ`);
      if (skus.length) undoSkus(skus);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally { setSaving(false); }
  };
  // ตัวเลือกประเภทจากข้อมูลจริง (ตัวเดาแท็กกลาง — ไม่ใช้ AI) · ไม่มีคำแนะนำ = เปิดฟอร์มเลย
  const offerCategories = async (sku: VoiceSkuDraft) => {
    pendingSku.current = sku;
    try {
      const qs = new URLSearchParams({ name: sku.name_th ?? "", code: sku.code ?? "" });
      const j = await apiFetch(`/api/product-tags/suggest/new?${qs}`).then((r) => r.json());
      const list = ((j.data ?? []) as { tagId: string; name: string }[]).slice(0, 5).map((s) => ({ id: s.tagId, label: s.name }));
      if (list.length) { offer(list, "tag"); return; }
    } catch { /* เดาไม่ได้ = เปิดฟอร์มให้เลือกเอง */ }
    openWizard(null);
  };

  // ── ทำรายละเอียดสินค้า: หาสินค้าแม่ → เปิดหน้า + ป๊อปแทรกที่ขั้นจุดเด่น ──
  const openDetail = (p: VoiceChoice) => {
    setChoices([]);
    const auto = commands.product_detail.mode === "confirm";
    const href = `${PARENT_SKU_PAGE}?open=${encodeURIComponent(p.id)}&insert=ai${auto ? "&insert_auto=1" : ""}`;
    say(auto ? `เปิด ${p.label} แล้ว AI กำลังร่างจุดเด่น ตรวจแล้วกดแทรกและบันทึกครับ` : `เปิด ${p.label} ที่ตัวช่วยเขียนรายละเอียดแล้วครับ`);
    router.push(href);
    announceParams(href);
  };
  /** หาสินค้าแม่ แล้วทำคำสั่งต่อ (ทำรายละเอียด / คำสั่งร้าน) · เจอหลายตัว = ให้เลือก */
  const findParents = async (query: string, action: ParentAction, target?: string) => {
    parentAction.current = { action, target };
    try {
      const qs = new URLSearchParams({ search: query, limit: "6" });
      const j = await apiFetch(`/api/master-v2/parent-skus?${qs}`).then((r) => r.json());
      const list = ((j.data ?? []) as { id: string; code?: string; name_th?: string; name_en?: string }[])
        .map((r) => ({ id: String(r.id), label: [r.code, r.name_th || r.name_en].filter(Boolean).join(" · ").slice(0, 80) }));
      if (!list.length) { say(`ไม่เจอสินค้า "${query}" ลองพูดรหัสหรือชื่อให้ชัดขึ้นครับ`); return; }
      if (list.length === 1) { void onParent(list[0]); return; }
      say(`เจอ ${list.length} ตัว เลือกตัวที่ต้องการครับ`);
      offer(list, "parent");
    } catch { say("ค้นหาสินค้าไม่สำเร็จ ลองใหม่อีกครั้งครับ"); }
  };

  // ── คำสั่งร้าน (ชั้น 3): สถานะร้าน → เปิดตัวช่วยลงสินค้าของเดิม (คนกดลงเอง) ──
  const openPlatformWizard = (info: VoiceShopInfo, codes: string[], sources?: Record<string, CopySourceRef>) => {
    setChoices([]); setShopCard(null);
    setPlatformWizard({ parents: [{ id: info.parent.id, code: info.parent.code, name: info.parent.name }], brandId: info.parent.brandId, codes, sources });
  };
  const onParent = async (p: VoiceChoice) => {
    const { action, target } = parentAction.current;
    if (action === "product_detail") { openDetail(p); return; }
    setChoices([]);
    let info: VoiceShopInfo;
    try {
      const code = p.label.split(" · ")[0] ?? "";
      info = await loadShopInfo(p.id, { code, name: p.label.split(" · ")[1] ?? null });
    } catch (e) { say(e instanceof Error ? e.message : "โหลดสถานะร้านไม่สำเร็จ"); return; }
    const names = (l: { name: string }[]) => l.map((x) => x.name).join(", ");
    const who = info.parent.code || p.label;
    if (action === "shop_status") {
      say(info.listed.length
        ? `${who} ลงแล้ว ${info.listed.length} ร้าน คือ ${names(info.listed)}${info.notListed.length ? ` ยังไม่ลง ${names(info.notListed)}` : " ครบทุกร้านที่เชื่อมแล้ว"} ครับ`
        : `${who} ยังไม่ได้ลงร้านไหนเลยครับ${info.notListed.length ? ` ร้านที่เชื่อมไว้มี ${names(info.notListed)}` : ""}`);
      setShopCard(info);
      return;
    }
    if (action === "list_all_shops") {
      if (!info.addable.length) { say(info.notListed.length ? `ร้านที่ยังไม่ลง (${names(info.notListed)}) ยังลงผ่านระบบไม่ได้ ต้องลงที่หลังร้านครับ` : `${who} ลงครบทุกร้านที่เชื่อมแล้วครับ`); return; }
      say(`เปิดตัวช่วยลงสินค้า ${who} ติ๊ก ${names(info.addable)} ไว้ให้ ตรวจแล้วกดลงเองครับ`);
      openPlatformWizard(info, info.addable.map((x) => x.code));
      return;
    }
    // copy_to_shop: ต้นแบบ = ร้านแรกที่ลงแล้วและมีรายการบนร้าน
    const src = info.listed.find((x) => x.listingId);
    if (!src?.listingId) { say(`${who} ยังไม่มีร้านไหนที่ใช้เป็นต้นแบบได้ ลองสั่ง "ลงสินค้าทุกร้าน" แทนครับ`); return; }
    const dest = target ? matchShop(target, info.addable) : null;
    if (target && !dest) { say(`ร้าน "${target}" ยังไม่เชื่อม หรือ ${who} ลงไว้แล้ว / ระบบยังลงให้ไม่ได้ครับ`); return; }
    const codes = dest ? [dest.code] : info.addable.map((x) => x.code);
    if (!codes.length) { say(`${who} ลงครบทุกร้านที่ระบบลงให้ได้แล้วครับ`); return; }
    say(`ใช้รายการบน ${src.name} เป็นต้นแบบ เปิดตัวช่วยลง ${dest ? dest.name : "ร้านที่ยังไม่ลง"} ให้แล้ว ตรวจแล้วกดลงเองครับ`);
    openPlatformWizard(info, codes, { [info.parent.id]: { listing_id: src.listingId, platform_code: src.code, platform_name: src.name } });
  };

  // ── ชั้น 1: เปิดเอกสาร (ค้นหารวม · ของกลางเดียวกับช่องค้นหาบนสุด) ──
  const goHref = (href: string) => { router.push(href); announceParams(href); announcePostIntent(href); };
  const openRecord = async (query: string) => {
    try {
      const j = await apiFetch(`/api/global-search?q=${encodeURIComponent(query)}`).then((r) => r.json());
      const hits = ((j.data ?? []) as { entity_type: string; id: string; label: string; sublabel: string | null; link_url: string }[])
        .filter((h) => !RECORD_SKIP.has(h.entity_type) && h.link_url).slice(0, 6);
      if (!hits.length) { say(`ไม่เจอ "${query}" ลองพูดเลขเอกสารหรือชื่อให้ชัดขึ้นครับ`); return; }
      if (hits.length === 1) { say(`เปิด ${hits[0].label} ให้แล้วครับ`); goHref(hits[0].link_url); return; }
      recordLinks.current = Object.fromEntries(hits.map((h) => [`${h.entity_type}:${h.id}`, h.link_url]));
      say(`เจอ ${hits.length} รายการ เลือกตัวที่ต้องการครับ`);
      offer(hits.map((h) => ({ id: `${h.entity_type}:${h.id}`, label: [h.label, h.sublabel].filter(Boolean).join(" · ").slice(0, 80) })), "record");
    } catch { say("ค้นหาไม่สำเร็จ ลองใหม่อีกครั้งครับ"); }
  };
  /** ชั้น 1: สร้างใหม่พร้อมค่า — ฝากค่าที่พูดไว้ แล้วเปิด ?new=1 ของหน้านั้น (ฟอร์มกลางหยิบไปเติมเอง) */
  const createNew = (href: string, values: Record<string, string>) => {
    const path = href.split("?")[0];
    if (Object.keys(values).length) stashVoicePrefill(path, values);
    goHref(`${href}${href.includes("?") ? "&" : "?"}new=1`);
  };

  // ── ลิงก์จากแชต LINE (?va=) → เปิดฟอร์ม/ตัวช่วยเดิมพร้อมค่า (ไม่บันทึกเอง · โทเคนผูกกับคนสั่ง ตรวจที่เซิร์ฟเวอร์) ──
  const linkDone = useRef<string | null>(null);
  useEffect(() => {
    if (!linkToken || linkDone.current === linkToken) return;
    linkDone.current = linkToken;
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("va"); u.searchParams.delete("openExternalBrowser");
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    } catch { /* แก้ URL ไม่ได้ก็ไม่เป็นไร */ }
    void (async () => {
      try {
        const r = await apiFetch(`/api/voice-assistant/link?t=${encodeURIComponent(linkToken)}`);
        const j = (await r.json().catch(() => ({}))) as { data?: VoiceLinkPayload; error?: string };
        if (!r.ok || !j.data) { toast.error(j.error || "เปิดลิงก์จากไลน์ไม่สำเร็จ"); return; }
        const p = j.data;
        if (p.k === "sku") { pendingSku.current = p.sku ?? {}; openWizard(p.tagId); toast.success("เปิดฟอร์ม SKU ที่กรอกไว้จากไลน์ — ตรวจแล้วกดบันทึก"); }
        else if (p.k === "new") createNew(p.href, p.values ?? {});
        else if (p.k === "shops") setPlatformWizard({ parents: [{ id: p.parent.id, code: p.parent.code, name: p.parent.name }], brandId: p.parent.brandId, codes: p.codes, sources: p.source ? { [p.parent.id]: p.source } : undefined });
      } catch { toast.error("เปิดลิงก์จากไลน์ไม่สำเร็จ ลองใหม่อีกครั้ง"); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkToken]);

  // จำไว้ (ความจำกลาง /api/assistant/memories · ใช้ร่วมกับ Claude และ LINE) — กดยืนยันแล้วค่อยจด · ย้อนได้จากแจ้งผล
  const saveMemory = async (yes: boolean) => {
    setChoices([]);
    if (!yes) { say("ไม่จำแล้วครับ"); return; }
    try {
      const res = await apiFetch("/api/assistant/memories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: rememberText.current, source: "mic" }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { say(j.error || "จำไม่สำเร็จ ลองใหม่อีกครั้งครับ"); return; }
      const id = String(j.data?.id ?? "");
      say("จำไว้แล้วครับ");
      if (id) toast.undo("จำไว้แล้ว (ดูที่ ผู้ช่วยของฉัน)", async () => {
        await apiFetch(`/api/assistant/memories/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ op: "undo_add", source: "mic" }) });
      });
    } catch { say("จำไม่สำเร็จ ลองใหม่อีกครั้งครับ"); }
  };
  const pick = (c: VoiceChoice | null) => {
    if (choiceKind === "remember") { void saveMemory(!!c); return; }
    if (choiceKind === "parent") { if (c) void onParent(c); else { setChoices([]); say("ยกเลิกแล้วครับ"); } return; }
    if (choiceKind === "record") {
      setChoices([]);
      if (c && recordLinks.current[c.id]) { say(`เปิด ${c.label} ให้แล้วครับ`); goHref(recordLinks.current[c.id]); } else say("ยกเลิกแล้วครับ");
      return;
    }
    void afterTag(c);
  };
  /** ปุ่มลัด "คำสั่งของหน้านี้" — คำสั่งที่ไม่ต้องพูดค่าอะไร = ทำเลย · ที่เหลือใส่ตัวอย่างให้แก้แล้วส่ง */
  const onChip = (k: VoiceCommandKey) => {
    if (k === "cross_check") { void send(commands.cross_check.examples[0] || "เปิดหน้าตรวจข้ามร้าน"); return; }
    if (k === "posted_today") { void send(commands.posted_today.examples[0] || "วันนี้ลงอะไรไปแล้วบ้าง"); return; }
    setDraft(commands[k].examples[0] ?? VOICE_COMMAND_INFO[k].label);
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  // ── ส่งคำสั่ง ──
  const send = async (raw: string) => {
    const text = raw.replace(/\s+/g, " ").trim().slice(0, VOICE_LIMITS.textChars);
    if (!text || thinking) return;
    setDraft("");
    push("user", text);
    // มีตัวเลือกค้าง → จับคู่ในเครื่องก่อน (ไม่เสียค่า AI)
    if (choices.length) {
      const hit = matchChoiceLocally(text, choices);
      if (hit === "skip") { pick(null); return; }
      if (hit) { pick(hit); return; }
    }
    setThinking(true);
    try {
      const history: VoiceTurn[] = msgs.slice(-VOICE_LIMITS.historyTurns).map((m) => ({ role: m.role, text: m.text }));
      const res = await apiFetch("/api/voice-assistant/command", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, history, choices, path: pathname, page_caps: handlerKeys }),
      });
      const j = (await res.json().catch(() => ({}))) as VoiceReply & { error?: string };
      if (!res.ok) { push("assistant", j.error || "ผู้ช่วยตอบไม่ได้ตอนนี้ ลองใหม่อีกครั้ง"); return; }
      say(j.say);
      setShopCard(null);
      if ((j.action === "open_page" || j.action === "cross_check" || j.action === "my_tasks") && j.page) { setChoices([]); router.push(j.page.href); }
      else if (j.action === "add_sku") await offerCategories(j.sku ?? {});
      else if ((j.action === "product_detail" || j.action === "list_all_shops" || j.action === "shop_status" || j.action === "copy_to_shop") && j.query) await findParents(j.query, j.action, j.target);
      else if (j.action === "post_social" && j.posts?.length) {
        // สั่งโพสต์: เจอ 1 = เปิดป๊อปยืนยันเลย · หลายอัน = ให้เลือก (คนกดโพสต์เองในป๊อป · ไม่โพสต์จากผู้ช่วย)
        if (j.posts.length === 1) { setChoices([]); goHref(j.posts[0].href); }
        else { recordLinks.current = Object.fromEntries(j.posts.map((p) => [`post:${p.id}`, p.href])); offer(j.posts.map((p) => ({ id: `post:${p.id}`, label: `${p.label} · ${p.sub}`.slice(0, 80) })), "record"); }
      }
      else if (j.action === "open_record" && j.query) await openRecord(j.query);
      else if (j.action === "search_here" && j.query) { if (!runVoiceHandler("search_here", j.query)) push("assistant", "หน้านี้ไม่มีตารางให้ค้นแล้ว ลองเปิดหน้ารายการก่อนครับ"); }
      else if (j.action === "create_new" && j.page) createNew(j.page.href, j.values ?? {});
      else if (j.action === "remember" && j.query) { rememberText.current = j.query; offer([{ id: "remember:yes", label: "ใช่ จำไว้" }], "remember"); }
      else if (j.action === "choose" && j.choiceId) { const c = choices.find((x) => x.id === j.choiceId); if (c) pick(c); }
      else if (j.pageChoices?.length) {
        // หาหน้าไม่เจอแต่มีหน้าที่เสียงคล้าย → ให้กดเลือก (ใช้ทางเดียวกับเลือกเอกสาร: กดแล้วเปิดลิงก์)
        recordLinks.current = Object.fromEntries(j.pageChoices.map((p) => [`page:${p.id}`, p.href]));
        offer(j.pageChoices.map((p) => ({ id: `page:${p.id}`, label: p.label })), "record");
      }
    } catch {
      push("assistant", tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Could not connect. Please try again"));
    } finally {
      setThinking(false);
    }
  };

  const phase = thinking ? "thinking" : voice.phase;
  const busy = phase === "transcribing" || phase === "thinking";
  const micLabel = phase === "starting" ? "กำลังเปิดไมค์… รอสีแดงแล้วค่อยพูด" : phase === "recording" ? (voice.latched ? "กำลังฟัง… แตะอีกครั้งเพื่อส่ง" : "กำลังฟัง… ปล่อยเพื่อส่ง") : phase === "transcribing" ? "กำลังแปลงเสียง…" : phase === "thinking" ? "กำลังคิด…"
    : voice.listenMode === "none" ? "เบราว์เซอร์นี้ฟังเสียงไม่ได้ — พิมพ์แทน" : "แตะเพื่อพูด (หรือกดค้าง)";
  const listening = phase === "recording";
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const hasFeed = msgs.length > 0 || choices.length > 0 || !!shopCard || !!confirm || phase === "thinking" || showHelp;
  const FIELD_LABEL: Record<string, string> = { code: "รหัส", name_th: "ชื่อ", color: "สี", standard_price: "ราคาซื้อ", rmb_cost: "ราคาหยวน" };

  return (
    <>
      {!open && !wizard && !platformWizard && (
        <button type="button" onClick={() => { if (!fabDrag.consumeClick()) setOpen(true); }} onPointerDown={fabDrag.onPointerDown}
          title="ผู้ช่วยเสียง (ลากเพื่อย้ายที่)" aria-label="เปิดผู้ช่วยเสียง"
          style={{ touchAction: "none", ...(fabDrag.liveStyle ?? (fabAnchor ? cornerStyle(fabAnchor, { w: 48, h: 48 }) : { right: "1rem", bottom: "calc(env(safe-area-inset-bottom) + var(--voice-fab-gap, 1rem))" })) }}
          className={`fixed z-[55] [--voice-fab-gap:var(--voice-fab-base,4.25rem)] xl:[--voice-fab-gap:1rem] h-12 w-12 rounded-full bg-blue-600 text-white shadow-lg hover:bg-blue-700 flex items-center justify-center select-none print:hidden ${fabDrag.dragging ? "cursor-grabbing" : "cursor-grab"}`}>
          <Icon name="microphone" size={22} />
        </button>
      )}

      {open && !wizard && !platformWizard && (
        <div role="dialog" aria-label="ผู้ช่วยเสียง"
          className="fixed z-[56] inset-x-0 bottom-0 sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-[360px] max-h-[75vh] sm:max-h-[70vh] flex flex-col bg-white border border-slate-200 shadow-2xl rounded-t-2xl sm:rounded-2xl print:hidden">
          <style>{VOICE_KEYFRAMES}</style>
          <div className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300" />
          <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-100">
            <Icon name="sparkles" size={16} className="text-blue-600" />
            <span className="text-sm font-medium text-slate-800 flex-1">ผู้ช่วยเสียง</span>
            <button type="button" onClick={() => setShowHelp((v) => !v)} title="ตัวอย่างคำสั่ง" aria-label="ตัวอย่างคำสั่ง" aria-pressed={showHelp}
              className={`h-8 w-8 rounded-lg flex items-center justify-center hover:bg-slate-100 ${showHelp ? "text-blue-600 bg-blue-50" : "text-slate-500"}`}><Icon name="help-circle" size={16} /></button>
            <button type="button" onClick={hideFab} title="ซ่อนปุ่มผู้ช่วยเสียง (เปิดคืนที่เมนูโปรไฟล์)" aria-label="ซ่อนปุ่มผู้ช่วยเสียง"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"><Icon name="eye-off" size={16} /></button>
            {canManage && (
              <Link href="/admin/voice-assistant" onClick={() => setOpen(false)} title="ตั้งค่าผู้ช่วยเสียง" aria-label="ตั้งค่าผู้ช่วยเสียง"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"><Icon name="settings" size={16} /></Link>
            )}
            <button type="button" onClick={toggleMute} title={muted ? "เปิดเสียงตอบ" : "ปิดเสียงตอบ"} aria-label={muted ? "เปิดเสียงตอบ" : "ปิดเสียงตอบ"}
              className={`h-8 w-8 rounded-lg flex items-center justify-center hover:bg-slate-100 ${muted ? "text-slate-300" : "text-slate-600"}`}>
              <Icon name="volume" size={16} />
            </button>
            <button type="button" onClick={() => setOpen(false)} aria-label={tr("ปิด", "Close")} className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100">
              <Icon name="x" size={16} />
            </button>
          </div>

          {hasFeed && <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-3 py-3 flex flex-col gap-2 border-b border-slate-100">
            {showHelp && pageCmds.length > 0 && (
              <div>
                <p className="text-[11px] text-slate-400 mb-1">คำสั่งของหน้านี้</p>
                <div className="flex flex-wrap gap-1.5">
                  {pageCmds.map((k) => (
                    <button key={k} type="button" onClick={() => onChip(k)} title={VOICE_COMMAND_INFO[k].desc}
                      className="text-xs px-2.5 py-1 rounded-full border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100">{VOICE_COMMAND_INFO[k].label}</button>
                  ))}
                </div>
              </div>
            )}
            {showHelp && (
              <div className="text-[13px] text-slate-500 leading-relaxed">
                {enabledCmds.length
                  ? <>ตอนนี้ช่วยได้: {enabledCmds.map((k, i) => <span key={k}>{i ? " · " : ""}<b className="font-medium text-slate-700">{VOICE_COMMAND_INFO[k].label}</b></span>)} — ลองพูดหรือกดตัวอย่าง</>
                  : "ผู้ดูแลยังไม่ได้เปิดคำสั่งไหนไว้"}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {examples.map((x) => (
                    <button key={x} type="button" onClick={() => { setDraft(x); setShowHelp(false); }} className="text-xs px-2.5 py-1 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50">{x}</button>
                  ))}
                </div>
              </div>
            )}
            {msgs.map((m) => (
              <div key={m.id} className={`max-w-[88%] px-3 py-2 rounded-2xl text-[13px] leading-relaxed whitespace-pre-wrap ${m.role === "user" ? "self-end bg-slate-100 text-slate-800" : "self-start bg-white border border-slate-200 text-slate-800"}`}>{m.text}</div>
            ))}
            {phase === "thinking" && <div className="self-start text-xs text-slate-400 px-1">กำลังคิด…</div>}
            {choices.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {choices.map((c) => (
                  <button key={c.id} type="button" onClick={() => { push("user", c.label); pick(c); }}
                    className="text-xs px-3 py-1.5 rounded-full border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100 text-left">{c.label}</button>
                ))}
                <button type="button" onClick={() => { push("user", choiceKind === "tag" ? "เลือกเองในฟอร์ม" : tr("ยกเลิก", "Cancel")); pick(null); }}
                  className="text-xs px-3 py-1.5 rounded-full border border-slate-200 text-slate-600 hover:bg-slate-50">{choiceKind === "tag" ? "เลือกเองในฟอร์ม" : tr("ยกเลิก", "Cancel")}</button>
              </div>
            )}
            {shopCard && (
              <div className="self-stretch rounded-xl border border-slate-200 bg-white p-3 text-[13px]">
                <p className="font-medium text-slate-800 mb-1.5">{shopCard.parent.code} · สถานะร้าน</p>
                <div className="flex flex-wrap gap-1">
                  {shopCard.listed.map((x) => <span key={x.code} className="rounded-full bg-emerald-50 text-emerald-700 px-2 py-0.5 text-[11px]">{x.name} ลงแล้ว</span>)}
                  {shopCard.notListed.map((x) => <span key={x.code} className="rounded-full bg-slate-100 text-slate-500 px-2 py-0.5 text-[11px]">{x.name} ยังไม่ลง</span>)}
                  {!shopCard.listed.length && !shopCard.notListed.length && <span className="text-[12px] text-slate-400">แบรนด์นี้ยังไม่ได้เชื่อมร้าน</span>}
                </div>
                {shopCard.addable.length > 0 && (
                  <button type="button" onClick={() => openPlatformWizard(shopCard, shopCard.addable.map((x) => x.code))}
                    className="mt-2.5 h-8 px-3 rounded-lg bg-blue-600 text-white text-[13px] hover:bg-blue-700">ลงร้านที่เหลือ ({shopCard.addable.length})</button>
                )}
              </div>
            )}
            {confirm && (
              <div className="self-stretch rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-[13px]">
                <p className="font-medium text-emerald-900 mb-1.5">ตรวจก่อนบันทึก SKU ใหม่</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-slate-700">
                  <dt className="text-slate-500">ประเภท</dt><dd>{confirm.tagLabel}</dd>
                  {Object.entries(confirm.values).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{FIELD_LABEL[k] ?? k}</dt><dd className="break-words">{String(v)}</dd></div>)}
                </dl>
                <div className="flex gap-2 mt-2.5">
                  <button type="button" onClick={() => void saveConfirmed()} disabled={saving}
                    className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-[13px] hover:bg-emerald-700 disabled:opacity-50">{saving ? tr("กำลังบันทึก…", "Saving…") : "บันทึกเลย"}</button>
                  <button type="button" onClick={() => openWizard(confirm.tagId)} className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-[13px] hover:bg-slate-50">แก้ในฟอร์ม</button>
                  <button type="button" onClick={() => { setConfirm(null); say("ยกเลิกแล้วครับ"); }} className="h-8 px-2 rounded-lg text-[13px] text-slate-500 hover:bg-white">{tr("ยกเลิก", "Cancel")}</button>
                </div>
              </div>
            )}
          </div>}

          {/* ปุ่มไมค์กลมใหญ่ (คอม + มือถือ) · กำลังฟัง = วงกระเพื่อม + แท่งคลื่นตามเสียงจริง + ตัวนับเวลา */}
          <div className="shrink-0 flex flex-col items-center pt-5 pb-2 px-4">
            <button type="button" disabled={busy || voice.listenMode === "none"} {...voice.holdProps} aria-label={micLabel}
              className={`relative select-none touch-none h-24 w-24 rounded-full flex items-center justify-center text-white shadow-lg transition-colors disabled:opacity-50 ${listening ? "bg-red-500" : phase === "starting" ? "bg-slate-400" : "bg-blue-600 hover:bg-blue-700 active:bg-blue-700"}`}>
              {listening && <>
                <span aria-hidden className="absolute inset-0 rounded-full border-2 border-red-400 animate-[voiceRipple_1.6s_ease-out_infinite]" />
                <span aria-hidden className="absolute inset-0 rounded-full border-2 border-red-400 animate-[voiceRipple_1.6s_ease-out_0.8s_infinite]" />
              </>}
              <Icon name={listening ? "square" : "microphone"} size={listening ? 32 : 40} />
            </button>
            <div aria-hidden className="flex items-center justify-center gap-[3px] h-6 mt-3">
              {VOICE_BARS.map((w, i) => {
                const lv = voice.level;
                const h = !listening ? 4 : lv == null ? undefined : 4 + Math.round(lv * 20 * w);
                return <span key={i} style={h != null ? { height: h } : { animationDelay: `${i * 70}ms` }}
                  className={`w-1 rounded-full transition-[height] duration-100 ${listening ? "bg-red-400" : "bg-slate-200"} ${listening && lv == null ? "h-3 animate-[voiceBar_0.9s_ease-in-out_infinite]" : ""}`} />;
              })}
            </div>
            <span className={`text-[13px] mt-1 text-center ${listening ? "text-red-600" : "text-slate-500"}`}>{micLabel}</span>
            <span className="text-[12px] text-slate-400 h-[18px] tabular-nums">
              {listening ? (voice.latched ? `${mmss(voice.elapsed)} / ${mmss(voice.maxSeconds)}` : mmss(voice.elapsed)) : ""}
            </span>
            {voice.listenMode === "browser" && <span className="text-[11px] text-slate-400">ใช้ตัวฟังฟรีของเบราว์เซอร์อยู่ (แม่นน้อยกว่า)</span>}
          </div>

          <div className="shrink-0 px-3 pt-1 pb-3 flex flex-col gap-2" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 0.75rem)" }}>
            <textarea ref={inputRef} value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={VOICE_LIMITS.textChars}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(draft); } }}
              placeholder={listening ? "กำลังฟัง…" : "คำที่ฟังได้จะขึ้นตรงนี้ แก้ได้ก่อนส่ง"}
              className="w-full resize-none min-h-[88px] max-h-40 rounded-xl border border-slate-200 px-3 py-2.5 text-[15px] leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-200" />
            <button type="button" onClick={() => void send(draft)} disabled={!draft.trim() || busy} aria-label="ส่งคำสั่ง"
              className="h-11 w-full rounded-xl bg-blue-600 text-white text-[15px] hover:bg-blue-700 disabled:opacity-40 flex items-center justify-center gap-1.5">
              <Icon name="send" size={16} /> ส่ง
            </button>
          </div>
        </div>
      )}

      {wizard && (
        <SkuWizard open onClose={() => { setWizard(null); setOpen(true); }} onCreated={(r) => { onCreated(r); setOpen(true); }}
          prefill={wizard.prefill} initialTagId={wizard.tagId} />
      )}
      {platformWizard && (
        <AddToPlatformWizard open parents={platformWizard.parents} brandId={platformWizard.brandId}
          initialPlatformCodes={platformWizard.codes} sources={platformWizard.sources}
          onClose={() => { setPlatformWizard(null); setOpen(true); }}
          onDone={() => say("ตัวช่วยลงสินค้าทำงานเสร็จแล้วครับ ดูผลในตัวช่วยได้เลย")} />
      )}
    </>
  );
}

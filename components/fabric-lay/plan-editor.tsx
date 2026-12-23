"use client";
/**
 * ✂️ กระดานวางชิ้นบนผ้า (/master/fabric-lay/plans/<id>)
 *   ผ้าจริง (รูปดัดตรง + ขนาดจริง) เป็นพื้น · หน่วยบนกระดาน = ซม. → ขนาดชิ้นเป๊ะเท่าของจริง
 *   กระเป๋าหลายใบต่อผืน (แบบตัดต่อสินค้า) · บอกใบไหนวางครบ/ขาดชิ้น · ล้นผ้า/ทับกัน/ทับส่วนที่ตัดไปแล้ว = เตือน
 *   ย้าย (ลาก/ลูกศร) · หมุน (90° / ทีละ 1° / ใส่องศา) · พลิก · ชิ้นคู่พลิกให้เอง · โน้ตต่อชิ้น
 *   หน้าตาตามดีไซน์ "รูป 1" (2026-12-08): เต็มจอ · แถบบน 4 ปุ่ม · ซ้าย 232px · แผงตั้งค่าชิ้นเป็นกล่องลอยลากย้ายได้ · แถบ ChatGPT ล่างพับได้
 *   ล็อกชิ้น (item.locked) · เต็มจอ FullscreenStage · ย้อนกลับ/ทำซ้ำ · R/M/Delete/ลูกศร · บันทึก Ctrl+S
 *   พื้นที่ผ้า = ของกลาง WorkStage (2026-12-14): ผ้าอยู่กับที่ · ซูม/เลื่อน/แผนที่ย่อ/ขนาดจริง 1:1 · ทั้งหน้าสูงพอดีจอ (useFillHeight) แผงซ้ายเลื่อนในตัวเอง
 *   JPEG สรุป (components/fabric-lay/summary-image) · คำสั่ง ChatGPT · พิมพ์ใบตัดผ้า · กด t("ตัดแล้ว", "Cut") = หักพื้นที่ออกจากผ้า (ยกเลิกได้)
 */
import { useSaveShortcut } from "@/components/save-bar/use-save-shortcut";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import Link from "next/link";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { ErrorState, LoadingState } from "@/components/state-views";

import { FullscreenStage, useFullscreenStage } from "@/components/fullscreen-stage";
import { WorkStage, useFillHeight, useWorkStage, type WorkStageState } from "@/components/work-stage";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  BAG_COLORS, MAX_RESULTS, type LayResult, DEFAULT_AI_STYLE, aiPrompt, withAutoNames, materialSummary, fillOf, hardwareOf, plainLetterMap, type LayFill, bagLetters, bagPieces, layPieces, joinNotes, isLining, isPlain, layerNotes, suggestSplit, applyM, flattenSewBox, resolvePins, resolveRegions, viewsOf, bagStatus, sizeName, sizeTabs, findFreeSpot, layIssues, newId, newItem, normRot, partLabel, partLabelEn, pieceLocal, pieceNameEn, piecesEn, placeAll, polyBoxOf, sizeLabel,
  type LayBag, type LayGroup, type LayItem, type LayPiece, type LaySettings, type LaySplit, type Placed,
} from "@/lib/fabric-lay";
import { SplitModal } from "./split-modal";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { PieceThumb } from "./piece-thumb";
import { Light3dPanel } from "./bag-3d";
import { ScrollTabs } from "@/components/scroll-tabs";
import { polyD, type Pt } from "@/lib/pattern-shape";

import { canvasToJpeg, downloadBlob, renderAiPages, renderBagSummary, stackCanvases } from "./summary-image";
import { useAsk } from "./ask-modal";
import { useLang, useT } from "@/components/i18n";
import { useUserPref } from "@/lib/use-user-pref";
import { BagColorSummary, BagStyleModal, GptResults } from "./bag-extras";
import { HardwareEditor } from "./fill-editor";
import { AiCopyModal } from "./ai-copy-modal";
import { MockupModal, type MockPage } from "./mockup-modal";
import { Bag3dModal, type Bag3dBuild } from "./bag3d-modal";
import { CustomerHardwarePicker, ModelPanel, ModelPickPanel, type ModelPick } from "./customer-panels";
import { BagMaterials, MadeFrom } from "./material-panel";
import { BagCards, bagLines } from "./new-plan-modal";
import { readRecent } from "./tone";
import { materialLabel, meshGroupKeys } from "@/lib/fabric-lay-materials";
import { BagStrip, useBagShots } from "./bag-strip";
import { buildRealBag3d, loadFabric3d, placedTexture } from "./bag3d-real";

import { renderMockup, type MockFill } from "./mockup";
import { loadMockExtra } from "./mockup-layers";
import { avgImageColor, useColorNames } from "./fill-editor";
import { loadImageEl } from "@/components/image-crop-picker";
import { API, HOME, api, bagImgUrl, imgUrl, shrinkToJpeg, noteExpired, uploadImage, patternHref, printHref, sizeText, thaiDate, useLeaveGuard, type Pattern, type PatternRow, type PlanFull } from "./shared";
import { getLang } from "@/lib/lang";
import { layErrorText } from "@/lib/fabric-lay-errors";

type Doc = { name: string; note: string; bags: LayBag[]; items: LayItem[]; settings: LaySettings };
const docKey = (d: Doc) => JSON.stringify(d);
const r2 = (n: number) => Math.round(n * 100) / 100;

/** โหมดลูกค้า (/lay/<slug>): API ของลิงก์ · ไม่มีพิมพ์/ตัดแล้ว/ลิงก์ไปหน้า ERP · วางชิ้นให้เองตอนเปิดครั้งแรก */
export type PlanCustomerMode = { apiBase: string; uploadUrl: string; onBack: () => void; autoPlace?: boolean;
  /** ป้ายปุ่มย้อนกลับ = ชื่อหน้าที่จะกลับไป (เช่น อัลบั้มผ้า / แผนวาง) */ backLabel?: string;
  /** ปุ่มเสริมมุมขวาแถบบน (วิธีใช้ · สลับภาษา) */ tools?: ReactNode };

export function PlanEditor({ id, customer }: { id: string; customer?: PlanCustomerMode }) {
  const base = customer?.apiBase ?? API;
  const t = useT();
  const toast = useToast();
  const colorNames = useColorNames();
  const [styleKey, setStyleKey] = useState<string | null>(null);              // ป๊อป ผ้า·สี·อะไหล่ ของใบไหน
  const [eyedrop, setEyedrop] = useState<{ bag: string; piece: string } | null>(null);   // กำลังจิ้มสีจากผ้า
  useEffect(() => { if (!eyedrop) return; const on = (e: KeyboardEvent) => { if (e.key === "Escape") { setStyleKey(eyedrop.bag); setEyedrop(null); } }; window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, [eyedrop]);
  const [ask, askNode] = useAsk();
  /** ส่วนท้ายคำสั่งให้ AI ที่แก้เองได้ (พื้นหลัง/แสง/มุมกล้อง) · จำต่อคน */
  const [aiStyle, setAiStyle] = useUserPref<string>("fabric_lay_ai_style", DEFAULT_AI_STYLE, (r) => (typeof r === "string" ? r.slice(0, 600) : null));
  const permEdit = usePermission("fabric_lay.edit");
  const canEdit = customer ? true : permEdit;
  const [plan, setPlan] = useState<PlanFull | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [patternsRaw, setPatterns] = useState<Record<string, Pattern>>({});
  // ลูกค้าภาษาอังกฤษ = ชื่อชิ้น/กลุ่มวัสดุเป็นอังกฤษ (เฉพาะที่โชว์ — ของที่บันทึกอ้างด้วยรหัส)
  const { lang } = useLang();
  const isCustomer = !!customer;
  const patterns = useMemo(() => (!isCustomer || lang !== "en" ? patternsRaw : Object.fromEntries(Object.entries(patternsRaw).map(([k, p]) => [k, { ...p, pieces: piecesEn(p.pieces ?? []), ...(p.defaults?.groups ? { defaults: { ...p.defaults, groups: p.defaults.groups.map((g) => ({ ...g, name: pieceNameEn(g.name) })) } } : {}) }]))), [patternsRaw, isCustomer, lang]);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [saved, setSaved] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [splitPop, setSplitPop] = useState<{ bag: string; piece: string } | null>(null);   // ตัดต่อชิ้น (เฉพาะแผน)
  const [layerTab, setLayerTab] = useState<"all" | "shell" | "lining">("all");   // แท็บ ผ้าลาย(ตัวนอก) / ผ้าซับ บนกระดาน
  const [showLining, setShowLining] = useUserPref<boolean>("fabric_lay_show_lining", true, (r) => (typeof r === "boolean" ? r : null));   // 3D โชว์ชั้นซับ
  const [busy, setBusy] = useState<string | null>(null);
  const [aiPop, setAiPop] = useState<{ start: number } | null>(null);   // ป๊อปให้ AI (เริ่มที่ใบไหน)
  const [mockPop, setMockPop] = useState<{ start: number } | null>(null);
  const [pop3d, setPop3d] = useState<{ start: number } | null>(null);   // ป๊อปกระเป๋า 3D (ผ้าจริง · รอบ 2)   // ป๊อปภาพจำลอง (ผ้าจริงบนรูปกระเป๋า)
  const [aiq, setAiq] = useState<{ left: number; reason: string } | null>(null);   // โหมดลูกค้า: รูป AI ในเว็บเหลือกี่รูป
  const [addBag, setAddBag] = useState(false);
  const [cutAsk, setCutAsk] = useState<"do" | "undo" | null>(null);
  const [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null);
  const past = useRef<Doc[]>([]), future = useRef<Doc[]>([]);
  const [, force] = useState(0);
  /** รูปผ้าบนกระดาน: รอ · ได้รูปย่อแล้ว · ได้รูปคมแล้ว · โหลดไม่ได้ */
  const [fabImg, setFabImg] = useState<"wait" | "small" | "ok" | "bad">("wait");

  const load = useCallback(async () => {
    setErr(null);
    try {
      const p = await api<PlanFull>(`${base}/plans/${id}`);
      const d: Doc = { name: p.name, note: p.note ?? "", bags: p.bags ?? [], items: p.items ?? [], settings: { showAllow: p.settings?.showAllow !== false, snap: p.settings?.snap ?? 0 } };
      setPlan(p); setPatterns(Object.fromEntries((p.patterns ?? []).map((x) => [x.id, { ...x, pieces: withAutoNames(x.pieces ?? []) }])));
      setDoc(d); setSaved(docKey(d)); past.current = []; future.current = [];
    } catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [id, base]);
  useEffect(() => { void load(); }, [load]);

  const dirty = !!doc && docKey(doc) !== saved;
  useLeaveGuard(dirty);
  // ลูกค้า: ปัดย้อน/ปุ่มย้อนของมือถือ = กลับหน้าก่อนหน้า (ไม่หลุดออกจากเว็บ) · มีที่ยังไม่บันทึก → ถามก่อน (ป๊อปยืนยันกลาง)
  const [leaveAsk, setLeaveAsk] = useState(false);
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;
  const leavingRef = useRef(false);
  const custBackRef = useRef(customer?.onBack); custBackRef.current = customer?.onBack;
  useEffect(() => {
    if (!isCustomer) return;
    const mark = () => window.history.pushState({ ...(window.history.state || {}), layPlan: id }, "");
    if (!window.history.state?.layPlan) mark();
    const onPop = () => {
      if (leavingRef.current || !dirtyRef.current) { custBackRef.current?.(); return; }
      mark(); setLeaveAsk(true);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [isCustomer, id]);
  const leaveNow = () => { leavingRef.current = true; setLeaveAsk(false); if (window.history.state?.layPlan) window.history.back(); else custBackRef.current?.(); };
  const cutDone = !!plan?.cut_done_at;
  const editable = canEdit && !cutDone;

  // แก้จากฉบับล่าสุดเสมอ — งานที่รอ (อัปรูป · AI · โหลดแบบ) เสร็จทีหลัง ไม่ทับสิ่งที่แก้ระหว่างรอ
  const docRef = useRef(doc); docRef.current = doc;
  const put = (d: Doc) => { docRef.current = d; setDoc(d); };
  const apply = (fn: (d: Doc) => Doc) => {
    const cur = docRef.current;
    if (!cur || !editable) return;
    past.current.push(cur); if (past.current.length > 150) past.current.shift();
    future.current = [];
    put(fn(cur));
  };
  const undo = () => { const cur = docRef.current, p = cur ? past.current.pop() : null; if (!p || !cur) return; future.current.push(cur); put(p); force((n) => n + 1); };
  const redo = () => { const cur = docRef.current, f = cur ? future.current.pop() : null; if (!f || !cur) return; past.current.push(cur); put(f); force((n) => n + 1); };
  const sizeCm = (w: number, h: number) => sizeLabel(w, h).replace("ซม.", t("ซม.", "cm"));

  // ── ผ้า + ชิ้นที่วาง ──
  const fabric = plan?.fabric ?? null;
  const W = Number(fabric?.width_cm) || 100, H = Number(fabric?.height_cm) || 100;
  const showAllow = doc?.settings.showAllow !== false;
  const items = useMemo(() => (doc?.items ?? []).map((it) => (live && live.id === it.id ? { ...it, x: live.x, y: live.y } : it)), [doc?.items, live]);
  // ชิ้นที่เปลี่ยนเป็นสีพื้นแล้ว = ไม่อยู่บนผ้า (ไม่นับทับกัน/พื้นที่) · ตำแหน่งเดิมยังเก็บไว้ เปลี่ยนกลับเป็นผ้าลาย = กลับที่เดิม
  const placed = useMemo(() => (doc ? placeAll(items, doc.bags, patterns, true).filter((p) => !isPlain(p.bag, p.piece, patterns[p.bag.pattern_id]?.defaults?.groups)) : []), [items, doc, patterns]);
  const cutZones = useMemo(() => (plan?.cut_plans ?? []).flatMap((cp) => placeAll(cp.items ?? [], cp.bags ?? [], patterns, true).map((p) => p.cut)), [plan?.cut_plans, patterns]);
  const issues = useMemo(() => layIssues(placed, W, H, cutZones), [placed, W, H, cutZones]);
  const bad = useMemo(() => new Set([...issues.outside, ...issues.onCut, ...issues.overlaps.flat()]), [issues]);
  const status = useMemo(() => (doc ? bagStatus(doc.bags, doc.items, patterns) : []), [doc, patterns]);
  const letters = useMemo(() => {
    const m = new Map<string, string>();
    for (const b of doc?.bags ?? []) for (const [k, v] of bagLetters(placed, b.key, layPieces(b, patterns))) m.set(k, v);
    return m;
  }, [placed, doc?.bags, patterns]);
  const usedArea = placed.reduce((s, p) => s + p.area, 0);
  const usePct = Math.round((usedArea / (W * H)) * 100);
  const selPlaced = placed.find((p) => p.item.id === sel) ?? null;

  // ── แก้ชิ้น ──
  const setItem = (iid: string, patch: Partial<LayItem>) => apply((d) => ({ ...d, items: d.items.map((i) => (i.id === iid ? { ...i, ...patch } : i)) }));
  const lockedId = (iid: string) => !!doc?.items.find((i) => i.id === iid)?.locked;
  const removeItem = (iid: string) => {
    if (lockedId(iid)) { toast.info(t("ชิ้นนี้ล็อกอยู่ — ปลดล็อกก่อน", "This piece is locked — unlock it first")); return; }
    apply((d) => ({ ...d, items: d.items.filter((i) => i.id !== iid) })); setSel(null); toast.undo(t("เอาชิ้นออกจากผ้าแล้ว", "Piece removed from the fabric"), () => keyRef.current.undo());
  };
  /** เอาชิ้นที่วางไว้ออกจากผ้า ทั้งหมด หรือเฉพาะใบ (เจ้าของเลือก 2026-12-23 แบบ A + ข้อ 1, 2) — ชิ้นที่ล็อกอยู่ต่อ · ย้อนกลับได้ทีเดียว */
  const clearPlaced = (b?: LayBag) => {
    const mine = placed.filter((p) => !b || p.bag.key === b.key), keep = mine.filter((p) => p.item.locked).length, n = mine.length - keep;
    if (!n) { toast.info(t("ชิ้นที่วางอยู่ล็อกไว้ทั้งหมด — ปลดล็อกก่อน", "Every placed piece is locked — unlock them first")); return; }
    apply((d) => ({ ...d, items: d.items.filter((i) => i.locked || (b && i.bag !== b.key)) })); setSel(null);
    toast.undo(t(`เอาออกจากผ้าแล้ว ${n} ชิ้น${keep ? ` · ชิ้นที่ล็อก ${keep} ชิ้นยังอยู่` : ""}`, `Removed ${n} pieces${keep ? ` · ${keep} locked kept` : ""}`), () => keyRef.current.undo());
  };
  const free = selPlaced && !selPlaced.item.locked ? selPlaced : null;   // ชิ้นที่เลือกและไม่ได้ล็อก
  const rotate = (deg: number) => { if (free) setItem(free.item.id, { rot: normRot(free.item.rot + deg) }); };
  const flip = () => { if (free) setItem(free.item.id, { flip: !free.item.flip }); };
  const nudge = (dx: number, dy: number) => { if (free) setItem(free.item.id, { x: r2(free.item.x + dx), y: r2(free.item.y + dy) }); };
  const toggleLock = () => { if (selPlaced) setItem(selPlaced.item.id, { locked: selPlaced.item.locked ? undefined : true }); };

  // ── ตัดต่อชิ้น (เฉพาะแผนนี้ · แบบตัดจริงไม่เปลี่ยน) ──
  /** จุดกลางของชิ้น to บนผ้า ถ้าวางต่อจากชิ้น/ส่วน a (ใช้พิกัดรูปเดียวกัน) */
  const centerFrom = (a: Placed, to: LayPiece): Pt => {
    const A = flattenSewBox(a.piece), B = flattenSewBox(to);
    return applyM(a.m, [B.x + B.w / 2 - A.x, B.y + B.h / 2 - A.y]);
  };
  const setPieceSplit = (bagKey: string, pid: string, split: LaySplit | null) => {
    const b = doc?.bags.find((x) => x.key === bagKey); if (!b) return;
    const orig = bagPieces(b, patterns).find((x) => x.id === pid); if (!orig) return;
    const old = placed.filter((x) => x.bag.key === bagKey && (x.piece.id === pid || x.piece.joinOf === pid));
    if (old.some((x) => x.item.locked)) { toast.info(t("มีส่วนของชิ้นนี้ล็อกอยู่ — ปลดล็อกก่อน", "Part of this piece is locked — unlock it first")); return; }
    const splits = { ...(b.splits ?? {}) };
    if (split) splits[pid] = split; else delete splits[pid];
    const next = layPieces({ ...b, splits }, patterns).filter((x) => x.id === pid || x.joinOf === pid);
    const anchor = new Map<number, Placed>();
    for (const x of [...old].sort((p, q) => (p.piece.joinIdx ?? 0) - (q.piece.joinIdx ?? 0))) if (!anchor.has(x.item.copy)) anchor.set(x.item.copy, x);
    const add: LayItem[] = [];
    for (const [copy, a] of anchor) for (const np of next) {
      const c = centerFrom(a, np);
      add.push({ id: newId("i"), bag: bagKey, piece: np.id, copy, x: r2(c[0]), y: r2(c[1]), rot: a.item.rot, flip: a.item.flip });
    }
    const gone = new Set(old.map((x) => x.item.id));
    apply((d) => ({ ...d, bags: d.bags.map((x) => (x.key === bagKey ? { ...x, splits: Object.keys(splits).length ? splits : undefined } : x)), items: [...d.items.filter((i) => !gone.has(i.id)), ...add] }));
    setSel(add[0]?.id ?? null); setSplitPop(null);
    toast.undo(split ? t(`ตัด “${orig.name}” เป็น ${next.length} ส่วนแล้ว — ลากวางแยกกันได้ (แบบตัดจริงไม่เปลี่ยน)`, `Split “${orig.name}” into ${next.length} parts — drag them apart (the pattern is unchanged)`)
      : t(`รวม “${orig.name}” กลับเป็นชิ้นเดียวแล้ว`, `Merged “${orig.name}” back into one piece`), () => keyRef.current.undo());
  };
  /** มีชิ้นซับที่ต้องวางบนผ้านี้ไหม (ไม่มี = ไม่โชว์แท็บชั้น) */
  const hasLining = useMemo(() => (doc?.bags ?? []).some((b) => layPieces(b, patterns).some((p) => isLining(p) && !p.skip && fillOf(b, p, patterns[b.pattern_id]?.defaults?.groups ?? []).kind !== "plain")), [doc?.bags, patterns]);
  /** แบบตัดของแผนนี้มีชิ้นซับไหม (รวมซับสีพื้น) → ปุ่มโชว์ซับใน 3D */
  const bagsHaveLining = (doc?.bags ?? []).some((b) => bagPieces(b, patterns).some(isLining));
  const liningBtn = (
    <button type="button" aria-pressed={showLining} onClick={() => setShowLining(!showLining)} title={t("โชว์/ซ่อน ชั้นซับในโมเดล 3D", "Show/hide the lining in 3D")}
      className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm ${showLining ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600"}`}><Icon value="i:stack" size={14} />{showLining ? t("โชว์ซับ", "Lining on") : t("ซ่อนซับ", "Lining off")}</button>
  );
  const inLayer = (p: LayPiece) => !hasLining || layerTab === "all" || isLining(p) === (layerTab === "lining");
  /** ชิ้นผ้าลายที่ยาวเกินผ้า (ยังไม่ได้ตัดต่อ) → แนะนำตัดต่อ */
  const tooBig = useMemo(() => {
    const m = new Map<string, LayPiece[]>();
    for (const b of doc?.bags ?? []) m.set(b.key, bagPieces(b, patterns).filter((p) => !p.skip && !b.splits?.[p.id] && fillOf(b, p, patterns[b.pattern_id]?.defaults?.groups ?? []).kind !== "plain" && !!suggestSplit(p, W, H)));
    return m;
  }, [doc?.bags, patterns, W, H]);

  /** วางชิ้นที่ขาด 1 ชิ้น ณ จุดที่ปล่อย (ลากจากรายการ "ยังไม่วาง" ตอนเต็มจอ) · จุด = กลางชิ้น */
  const placeAt = (bag: LayBag, m: { piece: LayPiece; copy: number }, c: Pt) => {
    if (!doc) return;
    const L = pieceLocal(m.piece, true);
    const it = newItem(bag.key, m.piece, m.copy, [Math.min(Math.max(0, c[0] - L.w / 2), Math.max(0, W - L.w)), Math.min(Math.max(0, c[1] - L.h / 2), Math.max(0, H - L.h))]);
    apply((d) => ({ ...d, items: [...d.items, it] }));
    setSel(it.id);
  };
  /** วางชิ้นที่ยังขาดของใบนี้ (หรือชิ้นเดียว) ลงที่ว่างบนผ้า */
  const placeMissing = (bag: LayBag, only?: { piece: LayPiece; copy: number }) => {
    if (!doc) return;
    const st = status.find((s) => s.bag.key === bag.key); if (!st) return;
    const todo = only ? [only] : st.missing;
    if (!todo.length) return;
    const taken: Pt[][] = [...placed.map((p) => p.cut), ...cutZones];
    const add: LayItem[] = [];
    for (const m of todo) {
      const L = pieceLocal(m.piece, true);
      const at = findFreeSpot(L, W, H, taken, Math.max(1, Math.min(W, H) / 60));
      const it = newItem(bag.key, m.piece, m.copy, at);
      add.push(it);
      const one = placeAll([it], [bag], patterns, true)[0];
      if (one) taken.push(one.cut);
    }
    apply((d) => ({ ...d, items: [...d.items, ...add] }));
    setSel(add[add.length - 1]?.id ?? null);
  };

  /** วางชิ้นที่ขาดของทุกใบลงที่ว่าง (ทีเดียว ย้อนกลับได้) */
  const placeAllMissing = (): number => {
    if (!doc) return 0;
    const taken: Pt[][] = [...placed.map((p) => p.cut), ...cutZones];
    const add: LayItem[] = [];
    for (const st of status) for (const m of st.missing) {
      const L = pieceLocal(m.piece, true);
      const it = newItem(st.bag.key, m.piece, m.copy, findFreeSpot(L, W, H, taken, Math.max(1, Math.min(W, H) / 60)));
      add.push(it);
      const one = placeAll([it], [st.bag], patterns, true)[0];
      if (one) taken.push(one.cut);
    }
    if (add.length) apply((d) => ({ ...d, items: [...d.items, ...add] }));
    return add.length;
  };
  /** พนักงานเพิ่งสร้างแผน (?new=1) = วางชิ้นให้เองเหมือนหน้าลูกค้า */
  const [fresh] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("new") === "1");
  const autoDone = useRef(false);
  useEffect(() => {
    if (!(customer ? customer.autoPlace : fresh) || autoDone.current || !doc || !plan || doc.items.length || !doc.bags.length || !Object.keys(patterns).length) return;
    autoDone.current = true;
    if (fresh) { const u = new URL(window.location.href); u.searchParams.delete("new"); window.history.replaceState(window.history.state, "", u); }   // รีเฟรชหลังเอาออกทั้งหมด = ไม่วางกลับเอง
    const n = placeAllMissing();
    if (n) { toast.success(t(`วางให้แล้ว ${n} ชิ้น — ลากปรับได้ แล้วกดบันทึก`, `Placed ${n} pieces — drag to adjust, then save`)); setTimeout(() => { void keyRef.current.save(); }, 400); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, plan, patterns]);

  const addBags = async (rows: { row: PatternRow; size: string }[]) => {
    if (!doc || !rows.length) return;
    try {
      const need = [...new Set(rows.filter((r) => !patterns[r.row.id]).map((r) => r.row.id))];
      let more: Pattern[] = [];
      if (need.length) more = await api<Pattern[]>(`${base}/patterns?ids=${need.join(",")}&full=1`);
      const next = { ...patterns, ...Object.fromEntries(more.map((p) => [p.id, { ...p, pieces: withAutoNames(p.pieces ?? []) }])) };
      setPatterns((cur) => ({ ...cur, ...Object.fromEntries(more.map((p) => [p.id, next[p.id]])) }));
      const free = MAX_BAGS - doc.bags.length;
      if (free <= 0) { toast.warning(t(`แผนหนึ่งใส่ได้ไม่เกิน ${MAX_BAGS} ใบ`, `A plan holds up to ${MAX_BAGS} bags`)); return; }
      const add = rows.slice(0, free), firstKey = newId("b");
      apply((d) => {
        const bags = [...d.bags];
        for (const [i, r] of add.entries()) {
          const multi = (r.row.sizes?.length ?? 0) > 1;
          const bag: LayBag = { key: i ? newId("b") : firstKey, pattern_id: r.row.id, label: `${t("ใบที่", "Bag")} ${nextBagNo(bags)}${multi ? ` · ${sizeName(r.row.sizes, r.size)}` : ""}`, color: BAG_COLORS[bags.length % BAG_COLORS.length] };
          if (r.size) bag.size = r.size;
          bags.push(bag);
        }
        return { ...d, bags };
      });
      setSel(null); setModelPick(null); setCurBag(firstKey);
      toast.undo(t(`เพิ่ม ${add.length} ใบแล้ว — กด “วางที่ขาดทั้งหมด” ให้ระบบวางลงที่ว่าง`, `Added ${add.length} — press “Place all missing” to lay the pieces`), () => keyRef.current.undo());
      if (add.length < rows.length) toast.warning(t(`แผนหนึ่งใส่ได้ไม่เกิน ${MAX_BAGS} ใบ — เพิ่มให้ ${add.length} ใบ`, `A plan holds up to ${MAX_BAGS} bags — added ${add.length}`));
    } catch (e) { toast.error(e instanceof Error ? e.message : t("เพิ่มไม่สำเร็จ", "Failed to add")); }
  };
  /** ทำซ้ำใบ: แบบ ไซส์ สี อะไหล่ เดิม · ชิ้นยังไม่วาง · ไม่เอารูป AI/รูปถ่ายของใบเดิมมา */
  const duplicateBag = (key: string) => {
    const src = doc?.bags.find((x) => x.key === key); if (!doc || !src) return;
    if (doc.bags.length >= MAX_BAGS) { toast.warning(t(`แผนหนึ่งใส่ได้ไม่เกิน ${MAX_BAGS} ใบ`, `A plan holds up to ${MAX_BAGS} bags`)); return; }
    const p = patterns[src.pattern_id], multi = (p?.sizes?.length ?? 0) > 1;
    const { results: _r, print_ai: _a, print3d: _p, snap3d: _s, ...rest } = structuredClone(src);
    const bag: LayBag = { ...rest, key: newId("b"), label: `${t("ใบที่", "Bag")} ${nextBagNo(doc.bags)}${multi ? ` · ${sizeName(p?.sizes, src.size)}` : ""}`, color: BAG_COLORS[doc.bags.length % BAG_COLORS.length] };
    apply((d) => ({ ...d, bags: [...d.bags, bag] }));
    setSel(null); setModelPick(null); setCurBag(bag.key);
    toast.undo(t(`ทำซ้ำ ${src.label} เป็น ${bag.label} แล้ว`, `Copied ${src.label} to ${bag.label}`), () => keyRef.current.undo());
  };
  /** เปลี่ยนไซส์ของใบ → ชิ้นที่วางไว้ของไซส์เดิมเอาออก (ย้อนกลับได้) · ป้ายท้ายชื่อเปลี่ยนตาม */
  const changeBagSize = (b: LayBag, size: string) => {
    const p = patterns[b.pattern_id];
    if (!p || (b.size ?? "") === size) return;
    const oldName = sizeName(p.sizes, b.size), newName = sizeName(p.sizes, size);
    const n = doc?.items.filter((i) => i.bag === b.key).length ?? 0;
    apply((d) => ({
      ...d,
      bags: d.bags.map((x) => {
        if (x.key !== b.key) return x;
        const label = x.label.endsWith(` · ${oldName}`) ? `${x.label.slice(0, -oldName.length)}${newName}` : x.label;
        const nx: LayBag = { ...x, label };
        if (size) nx.size = size; else delete nx.size;
        return nx;
      }),
      items: d.items.filter((i) => i.bag !== b.key),
    }));
    if (n) toast.undo(t(`เปลี่ยน ${b.label} เป็นไซส์ ${newName} — เอาชิ้นที่วางไว้ ${n} ชิ้นออกแล้ว`, `${b.label} is now size ${newName} — removed ${n} placed pieces`), () => keyRef.current.undo());
  };
  const removeBag = (b: LayBag) => {
    apply((d) => ({ ...d, bags: d.bags.filter((x) => x.key !== b.key), items: d.items.filter((i) => i.bag !== b.key) }));
    toast.undo(t(`เอา ${b.label} ออกจากแผนแล้ว`, `Removed ${b.label} from the plan`), () => keyRef.current.undo());
  };

  const save = async (): Promise<boolean> => {
    if (!doc || !plan || !editable) return false;
    if (!doc.name.trim()) { toast.warning(t("ใส่ชื่อแผน", "Enter a plan name")); return false; }
    setBusy(t("กำลังบันทึก…", "Saving…"));
    try {
      await api(`${base}/plans/${plan.id}`, { method: "PATCH", json: { name: doc.name.trim(), note: doc.note.trim() || null, bags: doc.bags, items: doc.items, settings: doc.settings } });
      setSaved(docKey(doc)); toast.success(t("บันทึกแผนแล้ว", "Plan saved")); setBusy(null); return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); setBusy(null); return false; }
  };
  const setCut = async (done: boolean) => {
    if (!plan) return;
    if (done && dirty && !(await save())) return;
    setBusy(done ? t("กำลังบันทึกว่าตัดแล้ว…", "Marking as cut…") : t("กำลังยกเลิก…", "Undoing…"));
    try {
      const myArea = usedArea;
      await api(`${API}/plans/${plan.id}`, { method: "PATCH", json: done ? { cut_done: true, cut_area_cm2: Math.round(myArea * 100) / 100 } : { cut_done: false } });
      toast.success(done ? t("บันทึกว่าตัดแล้ว — หักพื้นที่ออกจากผ้าแล้ว", "Marked as cut — area deducted from the fabric") : t("ยกเลิก “ตัดแล้ว” แล้ว — แก้แผนได้อีกครั้ง", "Undone — you can edit the plan again"));
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ไม่สำเร็จ", "Failed")); }
    setBusy(null); setCutAsk(null);
  };

  // ── JPEG / ChatGPT ──
  const fabricFull = imgUrl(fabric?.image_key) ?? "";
  const bagInfo = (b: LayBag) => {
    const p = patterns[b.pattern_id], raw = bagPieces(b, patterns), pieces = layPieces(b, patterns);
    const views = viewsOf(p).map((v) => ({ label: v.label, image: bagImgUrl(v.image, 1200), pins: resolvePins(v.pins, raw) }));
    return { key: b.key, label: b.label, color: b.color, name: p?.name ?? t("(แบบตัดถูกลบ)", "(pattern deleted)"), image: bagImgUrl(p?.bag_image, 900), note: p?.note ?? null, pieces, views, materials: [...materialSummary(b, raw, p?.defaults?.groups), ...layerNotes(b, raw, p?.defaults?.groups), ...joinNotes(b, raw)] };
  };
  /** คำสั่งสร้างรูปของใบนี้ (ตัวอักษรตามชิ้นที่วางจริง) */
  /** ชิ้นชื่อนี้ของใบนี้เป็นสีพื้นไหม (ชิ้นสีพื้นที่เคยวางไว้บนผ้า ไม่นับเป็นผ้าลาย) */
  /** กลุ่มวัสดุของแบบตัดของใบนี้ */
  const gOf = (b: LayBag) => patterns[b.pattern_id]?.defaults?.groups ?? [];
  /** กลุ่มที่โมเดล 3D ของใบนี้ใช้ */
  const meshOf = (b: LayBag) => meshGroupKeys(patterns[b.pattern_id]?.defaults?.model3d);
  const isPlainOf = (b: LayBag, name: string) => bagPieces(b, patterns).some((pc) => pc.name === name && fillOf(b, pc, gOf(b)).kind === "plain");
  // โหมดลูกค้า รอบ 3: AI สร้างรูปในเว็บ (โควตาต่อลิงก์ · เพดานรวมต่อวัน) — รูปต่อท้าย "รูปที่ GPT สร้าง" ของใบนั้น
  useEffect(() => {
    if (!customer || !aiPop) return;
    void api<{ left: number; reason: string }>(`${base}/plans/${id}/ai`).then(setAiq, () => setAiq(null));
  }, [customer, aiPop, base, id]);
  const genAi = async (b: LayBag, pngs: Blob[], prompt: string): Promise<string | null> => {
    if (dirty && !(await keyRef.current.save())) return null;   // ใบนี้ต้องอยู่ในแผนที่บันทึกแล้ว
    const fd = new FormData();
    fd.append("bag_key", b.key); fd.append("prompt", prompt);
    for (const [i, p] of pngs.slice(0, 6).entries()) { const s = await shrinkToJpeg(p, 1536, 0.86); fd.append("images", s.blob, `view-${i + 1}.jpg`); }
    const r = await fetch(`${base}/plans/${id}/ai`, { method: "POST", body: fd, credentials: "same-origin" }).catch(() => null);
    const j = r ? await r.json().catch(() => null) as { data?: { result: LayResult; left: number; reason: string } | null; error?: string; reason?: string } | null : null;
    if (r) noteExpired(`${base}/plans/${id}/ai`, r.status);
    if (!r?.ok || !j?.data) {
      toast.error(j?.error ? layErrorText(j.error, getLang()) : t("สร้างรูปไม่สำเร็จ กรุณาลองใหม่", "Couldn't create the image — please try again"));
      if (j?.reason) setAiq({ left: 0, reason: j.reason });
      return null;
    }
    const res = j.data.result;
    setAiq({ left: j.data.left, reason: j.data.reason });
    apply((d) => ({ ...d, bags: d.bags.map((x) => (x.key === b.key ? { ...x, results: [...(x.results ?? []).filter((y) => y.key !== res.key), res].slice(0, MAX_RESULTS) } : x)) }));
    setTimeout(() => { void keyRef.current.save(); }, 300);
    toast.success(t("ได้รูปแล้ว — อยู่ในช่อง “รูปที่ GPT สร้าง” ของใบนี้", "Done — the image is in this bag's “GPT images”"));
    return res.image;
  };
  /** ผ้าของชิ้นจากที่วางจริง (ของกลาง bag3d-real) */
  const texOf = (b: LayBag, p: LayPiece, copy: number, mine: Placed[], fab: HTMLImageElement, tex: Map<string, HTMLCanvasElement>, maxPx: number) => placedTexture(b, p, copy, mine, fab, W, H, tex, maxPx);
  /** ภาพจำลองของใบนี้: ทุกด้านที่ตั้งพื้นที่ผ้าไว้ · ผ้าของชิ้นที่วางจริง / สีพื้น · ชิ้นที่ยังไม่วาง = ข้าม (บอกในภาพ) */
  const mockupsOf = async (b: LayBag): Promise<MockPage[]> => {
    if (!fabric || !fabricFull) return [];
    const pieces = bagPieces(b, patterns);
    const views = viewsOf(patterns[b.pattern_id]).filter((v) => v.regions?.length);
    if (!views.length) return [];
    const fab = await loadImageEl(fabricFull);
    const mine = placed.filter((x) => x.bag.key === b.key);
    const tex = new Map<string, HTMLCanvasElement>();
    const out: MockPage[] = [];
    for (const v of views) {
      const src = bagImgUrl(v.image, 1400); if (!src) continue;
      const photo = await loadImageEl(src).catch(() => null); if (!photo) continue;
      const rs = resolveRegions(v.regions, pieces);
      const missing = new Set<string>();
      const fills = new Map<string, MockFill>(rs.map((r) => {
        const f = fillOf(b, r.hit, gOf(b));
        if (f.kind === "plain") return [r.id, { color: f.color }];
        const tx = texOf(b, r.hit, 0, mine, fab, tex, 900);
        if (!tx) { missing.add(r.hit.name); return [r.id, null]; }
        return [r.id, { texture: tx }];
      }));
      out.push({ label: v.label, canvas: renderMockup(photo, rs, (id) => fills.get(id) ?? null, 1400, await loadMockExtra(v)), missing: [...missing], ids: rs.map((r) => r.hit.id) });
    }
    return out;
  };
  /** กระเป๋า 3D ของใบนี้: โมเดล CLO ของแบบตัด หรือทรงกล่องอัตโนมัติ · ผ้าของชิ้นที่วางจริง (ชิ้นที่ 2 = copy 1) · สีพื้น = สี */
  const build3d = async (b: LayBag, hot: string | null = null, open = false): Promise<Bag3dBuild> => {
    // 3D ใช้รูปผ้าที่ย่อแล้ว (เท่ากระดาน) — รูปต้นฉบับใหญ่มาก ย่อทีเดียวเป็น 1024 = ลายเพี้ยน
    const fab = await loadFabric3d(imgUrl(fabric?.image_key, 2400) ?? null, fabricFull || null);
    return buildRealBag3d({ bag: b, patterns, placed, fab, W, H, hot, lining: showLining, th: t, open });
  };
  const save3d = async (b: LayBag, blob: Blob, auto: boolean) => {
    try {
      const key = await uploadImage(blob, "fabric-lay-3d.jpg", customer?.uploadUrl);
      updateBag(b.key, { snap3d: key }, auto ? undefined : t("เก็บรูป 3D ของใบนี้แล้ว (ภาพย่อในรายการแผน + ใช้ให้ AI)", "3D image saved (plan list thumbnail + AI reference)"));
      setTimeout(() => { void keyRef.current.save(); }, 300);
    } catch (e) { if (!auto) toast.error(e instanceof Error ? e.message : t("เก็บรูปไม่สำเร็จ", "Couldn't save the image")); }
  };
  const updateBag = (key: string, patch: Partial<LayBag>, msg?: string) => {
    apply((d) => ({ ...d, bags: d.bags.map((x) => {
      if (x.key !== key) return x;
      const n: LayBag = { ...x, ...patch };
      for (const k of Object.keys(patch) as (keyof LayBag)[]) if (patch[k] === undefined) delete n[k];
      return n;
    }) }));
    if (msg) toast.action(msg, t("ย้อนกลับ", "Undo"), () => keyRef.current.undo());
  };
  const uploadResult = async (f: File) => {
    try { const s = await shrinkToJpeg(f, 2000); return await uploadImage(s.blob, "fabric-lay-gpt.jpg", customer?.uploadUrl); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("อัปรูปไม่สำเร็จ", "Upload failed")); return null; }
  };
  /** จิ้มสีจากผ้า: กดบนกระดาน → สีเฉลี่ยวงเล็ก ๆ ~2 ซม. รอบจุด → เป็นสีพื้นของชิ้นนั้น (ใบนี้) */
  const pickFabricColor = async (e: React.MouseEvent) => {
    const ed = eyedrop; setEyedrop(null);
    const svg = svgRef.current, m = svg?.getScreenCTM();
    if (!ed || !svg || !m || !fabric?.image_key) return;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    const src = imgUrl(fabric.image_key, 1600) ?? "";
    const hex = await (async () => {
      const el = await loadImageEl(src).catch(() => null); if (!el) return null;
      const kx = el.naturalWidth / W, ky = el.naturalHeight / H, r = 1;   // วงกว้าง ~2 ซม.
      return avgImageColor(src, { x: (q.x - r) * kx, y: (q.y - r) * ky, w: 2 * r * kx, h: 2 * r * ky });
    })();
    if (!hex) { toast.error(t("ดูดสีไม่ได้ — ลองใหม่", "Couldn't pick the colour — try again")); setStyleKey(ed.bag); return; }
    const b = doc?.bags.find((x) => x.key === ed.bag); const pc = b ? bagPieces(b, patterns).find((x) => x.id === ed.piece) : null;
    if (b && pc) {
      const cur = fillOf(b, pc, gOf(b));
      const next: LayFill = { ...(cur.kind === "plain" ? cur : {}), kind: "plain", color: hex, th: colorNames.name(hex).th || undefined, en: colorNames.name(hex).en || undefined };
      updateBag(b.key, { fills: { ...(b.fills ?? {}), [pc.id]: next } }, t(`ได้สี ${hex} จากผ้าให้ ${pc.name}`, `Picked ${hex} from the fabric for ${pc.name}`));
    }
    setStyleKey(ed.bag);
  };
  const promptOf = (b: LayBag) => {
    const info = bagInfo(b);
    const mine = placed.filter((p) => p.bag.key === b.key);
    const lines = info.pieces.map((pc) => {
      const its = mine.filter((p) => p.piece.id === pc.id);
      const L = its.map((p) => letters.get(p.item.id) ?? "").filter(Boolean).sort().join(",");
      const s = its[0] ? polyBoxOf(its[0].local.sew) : null;
      return { letters: L, part: pc.part, name: pc.name, size: s ? sizeLabel(s.w, s.h) : "" };
    }).filter((l) => l.letters && !isPlainOf(b, l.name)).sort((x, y) => x.letters.localeCompare(y.letters));
    const pl = plainLetterMap(b, info.pieces, mine.length, gOf(b));
    const plainLines = info.pieces.flatMap((pc) => {
      const f = fillOf(b, pc, gOf(b)); if (f.kind !== "plain") return [];
      const sb = polyBoxOf(pieceLocal(pc).sew);
      return [{ letters: pl.get(pc.id) ?? "", part: pc.part, name: pc.name, size: sizeLabel(sb.w, sb.h), plain: { th: f.th, en: f.en, hex: f.color, material: f.material?.name, group: f.group } }];
    });
    return aiPrompt({ bagName: info.name, fabricName: fabric?.name ?? "", views: info.views.map((v) => v.label), lines: [...lines, ...plainLines], style: aiStyle, hardware: hardwareOf(b, patterns[b.pattern_id]?.defaults), edge: b.edge ?? null });
  };
  const editAiStyle = async () => {
    const r = await ask({ title: t("ตั้งคำสั่งตั้งต้นให้ AI", "Default AI instructions"), description: t("ต่อท้ายคำสั่งทุกครั้ง — เช่น พื้นหลัง แสง มุมกล้อง (ภาษาอังกฤษได้ผลดีกว่า) · จำไว้ใช้ทุกแผน", "Added to every prompt — e.g. background, lighting, camera angle (English works best) · remembered for all plans"), okLabel: t("บันทึก", "Save"),
      fields: [{ key: "style", label: t("คำสั่งตั้งต้น", "Default instructions"), type: "textarea", value: aiStyle }] });
    if (r) { setAiStyle(r.style.slice(0, 600)); toast.success(t("บันทึกคำสั่งตั้งต้นแล้ว", "Default instructions saved")); }
  };
  /** แก้สีจากป๊อปให้ AI → แก้กระเป๋าใบนี้ + บันทึกแผนให้เอง (รอ 0.8 วิ รวมการกดหลายครั้ง) */
  const aiSaveT = useRef<ReturnType<typeof setTimeout> | null>(null);
  const aiColor = (b: LayBag, patch: Partial<LayBag>, label: string) => {
    updateBag(b.key, patch, `${b.label}: ${label} ${t("(ย้อนกลับได้)", "(undo available)")}`);
    if (aiSaveT.current) clearTimeout(aiSaveT.current);
    aiSaveT.current = setTimeout(() => { void keyRef.current.save(); }, 800);
  };
  /** ตัวอักษรของชิ้นสีพื้นของใบนี้ (ต่อจากชิ้นที่วางบนผ้า) */
  const plainLettersOf = (b: LayBag) => plainLetterMap(b, bagPieces(b, patterns), placed.filter((x) => x.bag.key === b.key && fillOf(b, x.piece, gOf(b)).kind !== "plain").length, gOf(b));
  /** รูปให้ AI ของใบนี้: 1 รูป ต่อ 1 ด้านกระเป๋า (ชิ้นรอบกระเป๋า + ลูกศร) */
  const aiPagesOf = async (b: LayBag): Promise<{ label: string; canvas: HTMLCanvasElement }[]> => {
    if (!plan || !fabric) return [];
    const info = bagInfo(b);
    const viewPins = info.views.map((v) => ({ label: v.label, image: v.image, pins: v.pins.map((p) => ({ id: p.id, piece: p.piece.id, x: p.x, y: p.y, px: p.px, py: p.py, label: p.label })) }));
    const pl = plainLettersOf(b);
    const plain = info.pieces.flatMap((pc) => { const f = fillOf(b, pc, gOf(b)); return f.kind === "plain" ? [{ piece: pc, letters: pl.get(pc.id) ?? "", color: f.color, th: f.th, en: f.en, material: f.material?.name ?? materialLabel(f.look)?.[1], texture: f.material?.image ? imgUrl(f.material.image, 600) : null }] : []; });
    const pages = await renderAiPages({ fabricUrl: fabricFull, W, H, fabricName: fabric.name, planName: doc?.name ?? plan.name, bag: info, placed: placed.filter((x) => !(x.bag.key === b.key && fillOf(b, x.piece, gOf(b)).kind === "plain")), mode: "ai", prompt: promptOf(b), viewPins, plain, hardware: hardwareOf(b, patterns[b.pattern_id]?.defaults), edge: b.edge ?? null });
    const withPins = viewPins.filter((v) => v.pins.length);
    const out = pages.map((cv, i) => ({ label: pages.length > 1 ? withPins[i]?.label ?? t(`รูป ${i + 1}`, `Image ${i + 1}`) : t("ทุกด้าน", "All sides"), canvas: cv }));
    // ภาพจำลอง (ถ้าตั้งไว้) แนบเป็นรูปตั้งต้นให้ AI ด้วย — ลายตรงตำแหน่งจริงมากขึ้น · รวมไม่เกิน 6 รูป
    const mocks = await mockupsOf(b).catch(() => [] as MockPage[]);
    for (const m of mocks) if (out.length < 6) out.push({ label: `${t("ภาพจำลอง", "Mockup")} · ${m.label}`, canvas: m.canvas });
    // รูป 3D ที่เก็บไว้ (ป๊อป 3D → เก็บรูปมุมนี้)
    const s3 = b.snap3d ? await loadImageEl(bagImgUrl(b.snap3d) ?? "").catch(() => null) : null;
    if (s3 && out.length < 6) { const c = document.createElement("canvas"); c.width = s3.naturalWidth; c.height = s3.naturalHeight; c.getContext("2d")!.drawImage(s3, 0, 0); out.push({ label: t("กระเป๋า 3D", "3D bag"), canvas: c }); }
    return out;
  };
  const makeJpeg = async (bags: LayBag[], mode: "ai" | "full" = "ai") => {
    if (!plan || !fabric || !bags.length) return;
    setBusy(t("กำลังสร้างภาพ…", "Creating images…"));
    try {
      if (mode === "ai") {
        // ให้ AI: 1 รูป ต่อ 1 ด้านกระเป๋า · โหลดแยกไฟล์ แนบหลายรูปใน ChatGPT ได้
        let n = 0;
        for (const b of bags) {
          const pages = await aiPagesOf(b);
          for (const [i, pg] of pages.entries()) {
            const blob = await canvasToJpeg(pg.canvas);
            downloadBlob(blob, `${plan.code}-${b.label}-AI${pages.length > 1 ? `-${i + 1}-${pg.label}` : ""}.jpg`);
            n++;
            await new Promise((r) => setTimeout(r, 350));   // เบราว์เซอร์บางตัวกันโหลดหลายไฟล์พร้อมกัน
          }
        }
        if (n > 1) toast.success(t(`โหลดแล้ว ${n} รูป (1 รูปต่อ 1 ด้านกระเป๋า) — ถ้าเบราว์เซอร์ถาม ให้กด "อนุญาต" ให้โหลดหลายไฟล์`, `Downloaded ${n} images (one per side) — if the browser asks, allow multiple downloads`));
        setBusy(null); return;
      }
      const cvs = [];
      for (const b of bags) cvs.push(await renderBagSummary({ fabricUrl: fabricFull, W, H, fabricName: fabric.name, planName: doc?.name ?? plan.name, bag: bagInfo(b), placed, mode }));
      const blob = await canvasToJpeg(cvs.length > 1 ? stackCanvases(cvs) : cvs[0]);
      downloadBlob(blob, `${plan.code}-${bags.length > 1 ? t("ทุกใบ", "all bags") : bags[0].label}-ใบตัด.jpg`);
    } catch (e) { toast.error(`${t("สร้างภาพไม่สำเร็จ", "Failed to create image")}${e instanceof Error ? `: ${e.message}` : ""}`); }
    setBusy(null);
  };

  // ── ลากบนกระดาน ──
  const svgRef = useRef<SVGSVGElement>(null);
  // ลูกค้า: เปิดแผน = กระดานเต็มจอเลย (เจ้าของขอ 2026-12-22) · จำแยกจากพนักงาน
  const fsStage = useFullscreenStage(customer ? "fabric_lay_cust_board_fullscreen" : "fabric_lay_board_fullscreen", { phoneAlways: false, defaultOn: !!customer });
  /** เต็มจอ (แบบ A · เจ้าของเลือก 2026-12-16): 3D ซ้าย (เปิด/ปิด จำต่อคน) · รายการ "ยังไม่วาง" + แผงชิ้น ติดขวา */
  // เต็มจอ (เจ้าของเลือก 2026-12-22 รอบ 2): โชว์ 3D / ผ้า / คู่กัน · ลากปรับกว้าง · พับแผงขวา · แสงเปิดที่แผงขวา · ชี้ชิ้นยังไม่วาง = ไฮไลต์บน 3D
  const [fsView, setFsView] = useUserPref<"both" | "3d" | "fab">("fabric_lay_fs_view", "both", (r) => (r === "both" || r === "3d" || r === "fab" ? r : null));
  const [rFold, setRFold] = useUserPref<boolean>("fabric_lay_fs_rfold", false, (r) => (typeof r === "boolean" ? r : null));
  const [lightOpen, setLightOpen] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const peekTm = useRef<ReturnType<typeof setTimeout> | null>(null);
  const peekOn = (id: string | null) => { if (peekTm.current) clearTimeout(peekTm.current); peekTm.current = setTimeout(() => setPeek(id), id ? 250 : 120); };
  const leftW = useSplitWidth("fabric_lay_fs_3d_w", { min: 220, reserve: 420, side: "left", cssVar: "--m3w" });
  const rightW = useSplitWidth("fabric_lay_fs_right_w", { min: 220, max: 680, reserve: 480, cssVar: "--rpw" });
  const rowRef = useCallback((el: HTMLDivElement | null) => { (leftW.containerRef as { current: HTMLDivElement | null }).current = el; (rightW.containerRef as { current: HTMLDivElement | null }).current = el; }, [leftW.containerRef, rightW.containerRef]);
  /** แถบคีย์ลัด: โชว์ครั้งแรก กด × แล้วย่อเป็นปุ่ม ? (จำต่อคน) */
  const [hintOpen, setHintOpen] = useUserPref<boolean>("fabric_lay_hint_open", true, (r) => (typeof r === "boolean" ? r : null));
  /** ลากชิ้นจากรายการ "ยังไม่วาง" ลงผ้า (ตอนเต็มจอ) */
  const [trayDrag, setTrayDrag] = useState<{ x: number; y: number; label: string } | null>(null);
  const startTrayDrag = (bag: LayBag, m: { piece: LayPiece; copy: number }, label: string) => (e: React.PointerEvent) => {
    if (!editable || e.button !== 0) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY; let moved = false;
    const move = (ev: PointerEvent) => { if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 5) return; moved = true; setTrayDrag({ x: ev.clientX, y: ev.clientY, label }); };
    const up = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      setTrayDrag(null);
      if (!moved) { placeMissing(bag, m); return; }   // กดเฉย ๆ = วางที่ว่างให้เอง
      const svg = svgRef.current, ctm = svg?.getScreenCTM(), box = svg?.getBoundingClientRect();
      if (!svg || !ctm || !box || ev.clientX < box.left || ev.clientX > box.right || ev.clientY < box.top || ev.clientY > box.bottom) return;
      const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
      const q = p.matrixTransform(ctm.inverse());
      placeAt(bag, m, [q.x, q.y]);
    };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  const miniPlaced = useDeferredValue(placed);   // ภาพย่อในแผนที่ย่อ — วาดทีหลังกระดานหลัก ไม่หน่วงตอนลาก
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const toCm = (e: React.PointerEvent): Pt | null => {
    const svg = svgRef.current; const m = svg?.getScreenCTM(); if (!svg || !m) return null;
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(m.inverse()); return [q.x, q.y];
  };
  const onPieceDown = (iid: string) => (e: React.PointerEvent) => {
    e.stopPropagation();
    setSel(iid);
    if (!editable) return;
    const it = doc?.items.find((i) => i.id === iid); const p = toCm(e); if (!it || !p || it.locked) return;
    drag.current = { id: iid, dx: p[0] - it.x, dy: p[1] - it.y, moved: false };
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* ไม่รองรับ */ }
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return;
    const p = toCm(e); if (!p) return;
    const snap = doc?.settings.snap || 0;
    let x = p[0] - d.dx, y = p[1] - d.dy;
    if (snap) { x = Math.round(x / snap) * snap; y = Math.round(y / snap) * snap; }
    d.moved = true;
    setLive({ id: d.id, x: r2(x), y: r2(y) });
  };
  const onUp = () => {
    const d = drag.current; drag.current = null;
    if (d?.moved && live) setItem(d.id, { x: live.x, y: live.y });
    setLive(null);
  };

  const keyRef = useRef({ undo, redo, save, rotate, flip, nudge, removeItem, sel });
  keyRef.current = { undo, redo, save, rotate, flip, nudge, removeItem, sel };
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const k = keyRef.current, c = e.code;
      if (e.ctrlKey || e.metaKey) {
        if (c === "KeyZ" && !e.shiftKey) { e.preventDefault(); k.undo(); }
        else if (c === "KeyY" || (c === "KeyZ" && e.shiftKey)) { e.preventDefault(); k.redo(); }
        return;
      }
      if (!k.sel) return;
      const st = e.shiftKey ? 1 : 0.1;
      if (c === "ArrowLeft") { e.preventDefault(); k.nudge(-st, 0); }
      else if (c === "ArrowRight") { e.preventDefault(); k.nudge(st, 0); }
      else if (c === "ArrowUp") { e.preventDefault(); k.nudge(0, -st); }
      else if (c === "ArrowDown") { e.preventDefault(); k.nudge(0, st); }
      else if (c === "KeyR" && !e.altKey) { e.preventDefault(); k.rotate(90); }   // e.code = ใช้ได้ทั้งแป้นไทย/อังกฤษ
      else if (c === "KeyM" && !e.altKey) { e.preventDefault(); k.flip(); }
      else if (c === "Delete" || c === "Backspace") { e.preventDefault(); k.removeItem(k.sel); }
      else if (c === "Escape") setSel(null);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  // Ctrl+S = บันทึก (ของกลาง useSaveShortcut · พิมพ์อยู่ในช่องก็กดได้ · มีป๊อปเปิดทับ = ป๊อปได้บันทึกก่อน)
  useSaveShortcut(() => { void keyRef.current.save(); }, { enabled: dirty && !busy, active: canEdit });

  // ── จัดหน้าเต็มจอ (แบบ A ของ WorkStage): ทั้งชุดสูง = จอ − ส่วนหัวของเชลล์ (หักแถบที่ลอยติดล่างจอให้เอง) · แผงซ้ายเลื่อนในตัวเอง ──
  //   มือถือ (< md) = ไหลตามหน้าเหมือนเดิม (กระดานสูงขั้นต่ำ 360px) · เปิดเมื่อกระดานโผล่แล้ว (หลังโหลด) ให้วัดตำแหน่งได้จริง
  const rootRef = useRef<HTMLDivElement>(null);
  const wide = useMediaQuery("(min-width: 768px)");
  const fillH = useFillHeight(rootRef, { min: 560, gap: 0, enabled: wide && !err && !!doc && !!plan?.fabric?.image_key });
  // แผงตั้งค่าชิ้น: กล่องลอย ลากย้ายได้ (ระยะจากขวา/บนของพื้นที่ผ้า)
  const areaRef = useRef<HTMLDivElement>(null);
  const [panelPos, setPanelPos] = useState({ r: 14, t: 14 });
  const dragPanel = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, r0 = panelPos.r, t0 = panelPos.t;
    const area = areaRef.current?.getBoundingClientRect();
    const maxR = area ? Math.max(0, area.width - 236) : 9999, maxT = area ? Math.max(0, area.height - 60) : 9999;
    const move = (ev: PointerEvent) => setPanelPos({ r: Math.min(maxR, Math.max(0, r0 - (ev.clientX - sx))), t: Math.min(maxT, Math.max(0, t0 + (ev.clientY - sy))) });
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  };
  /** แถบ t("ภาพสรุป / ChatGPT", "Summary / ChatGPT") เปิด/พับ · จำต่อคน */
  const [gptOpen, setGptOpen] = useUserPref<boolean>("fabric_lay_gpt_open", true, (r) => (typeof r === "boolean" ? r : null));
  // ── โหมดลูกค้า: 2 จอ (โมเดลซ้าย · กระดานขวา) · มือถือ = 3 แท็บ (เจ้าของขอ 2026-12-12) ──
  const [curBag, setCurBag] = useState<string | null>(null);
  const [ctab, setCtab] = useState<"model" | "board" | "plain">("board");
  // พนักงานใช้แบบ 2 จอได้ด้วย (เจ้าของขอ 2026-12-14) · ปิด = แบบเดิม · จำต่อคน
  const [staffTwo, setStaffTwo] = useUserPref<boolean>("fabric_lay_two_panel", true, (r) => (typeof r === "boolean" ? r : null));
  const two = !!customer || staffTwo;
  const selBag0 = selPlaced?.bag.key ?? null;
  /** กดชิ้นบนโมเดล 3D ที่ยังไม่วาง / ไม่ใช่ผ้าลาย / อะไหล่ → แผงจัดการ (2026-12-18) */
  const [modelPick, setModelPick] = useState<ModelPick | null>(null);
  /** สีระหว่างลากในแผงกดชิ้นบน 3D (ยังไม่บันทึก) — โชว์บนโมเดลของใบนั้นเท่านั้น */
  const [pvPatch, setPvPatch] = useState<{ bag: string; patch: Partial<LayBag> } | null>(null);
  useEffect(() => { if (sel) setModelPick(null); }, [sel]);
  useEffect(() => { if (selBag0) setCurBag(selBag0); }, [selBag0]);

  /** จอกว้าง = 3D ซ้าย · ผ้ากลาง · แผงขวา — ทั้งเต็มจอและไม่เต็มจอ หน้าตาเดียวกัน (เจ้าของเลือก 2026-12-22 แบบ A) */
  const fsDock = wide && (fsStage.on || two);
  /** กดแถว "ซับใน" → เปิดกระเป๋าใน 3D */
  const [openReq, setOpenReq] = useState(0);
  useEffect(() => { setOpenReq(0); }, [curBag]);
  const trayItems = (status ?? []).flatMap((st) => st.missing.filter((m) => inLayer(m.piece)).map((m) => ({ bag: st.bag, m, label: `${m.piece.name}${m.piece.count > 1 ? ` ${m.copy + 1}` : ""}` })));
  /** แถวรูปกระเป๋า (2026-12-22): รูปเล็กสีจริงจาก 3D · อยู่ใต้โมเดล · เต็มจอแบบเห็นผ้าอย่างเดียว/มือถือ = อยู่เหนือผ้า */
  const showStrip = two || fsStage.on;
  const shotItems = useMemo(() => (showStrip ? (doc?.bags ?? []).map((b) => ({ bag: b, sig: JSON.stringify([placed.filter((x) => x.bag.key === b.key).map((x) => [x.item.piece, x.item.copy, x.m]), b.fills, b.groups, b.hardware, b.size, b.splits, !!patterns[b.pattern_id]]) })) : []), [showStrip, doc?.bags, placed, patterns]);
  const shots = useBagShots(shotItems, (b) => build3d(b), showStrip && !!fabric);
  const bagStrip = (dark = false, className = "") => (
    <BagStrip dark={dark} className={className} current={(doc?.bags.find((x) => x.key === curBag) ?? doc?.bags[0])?.key ?? null}
      items={status.map((s) => ({ key: s.bag.key, label: s.bag.label, color: s.bag.color, need: s.need, placed: s.placed, image: shots[s.bag.key] ?? (bagImgUrl(patterns[s.bag.pattern_id]?.bag_image, 160) || null) }))}
      onPick={(k) => { setSel(null); setModelPick(null); setCurBag(k); }}
      onAdd={editable ? () => setAddBag(true) : undefined} onDuplicate={editable ? duplicateBag : undefined}
      onRemove={editable ? (k) => { const b = doc?.bags.find((x) => x.key === k); if (b) removeBag(b); } : undefined} />
  );
  /** ส่วนเสริมของแผงชิ้น: ตัดต่อ + ชิ้นนี้ทำจาก (เปลี่ยนแล้วย้อนกลับได้ด้วยปุ่มย้อนของหน้า) */
  const panelExtra = (sp: NonNullable<typeof selPlaced>) => {
    const pid = sp.piece.joinOf ?? sp.piece.id;
    const base0 = bagPieces(sp.bag, patterns).find((x) => x.id === pid) ?? sp.piece;
    return {
      tooBig: !!tooBig.get(sp.bag.key)?.some((x) => x.id === sp.piece.id),
      onSplit: () => setSplitPop({ bag: sp.bag.key, piece: pid }),
      fill: fillOf(sp.bag, base0, gOf(sp.bag)),
      onFill: (f: LayFill) => updateBag(sp.bag.key, { fills: { ...(sp.bag.fills ?? {}), [pid]: f } }, f.kind === "plain" ? t(`${base0.name} = สีพื้น (ไม่ต้องวางบนผ้า)`, `${base0.name} = plain colour (not laid on fabric)`) : t(`เปลี่ยนวัสดุของ ${base0.name} แล้ว`, `Changed ${base0.name}'s material`)),
    };
  };

  if (err) return <div className="p-6"><ErrorState title={err} onRetry={() => void load()} /></div>;
  if (!plan || !doc) return <div className="p-6"><LoadingState /></div>;
  if (!fabric || !fabric.image_key) return <div className="p-6"><ErrorState title={t("ผ้าของแผนนี้ไม่มีรูป/ยังไม่ตั้งสเกล — แก้ผ้าในอัลบั้มก่อน", "This plan's fabric has no photo/size yet — fix the fabric first")} /></div>;

  const selBagKey = selPlaced?.bag.key ?? null;
  const topBtn = "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-sm font-medium";
  const styleBag = doc.bags.find((x) => x.key === styleKey) ?? null;
  const curB = doc.bags.find((x) => x.key === curBag) ?? doc.bags[0] ?? null;
  /** ปุ่มเอาออกทั้งหมด + เฉพาะใบที่เลือก (มีหลายใบบนผ้า) · ไม่มีชิ้นบนผ้า/แก้ไม่ได้ = ไม่โชว์ */
  const clearCls = "inline-flex min-h-8 min-w-0 max-w-full flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-red-200 hover:bg-red-50 hover:text-red-700";
  const clearBtns = editable && placed.length > 0 ? (
    <div className="flex flex-wrap gap-1.5">
      <button type="button" onClick={() => clearPlaced()} title={t("เอาทุกชิ้นออกจากผ้า (ชิ้นที่ล็อกยังอยู่) · ย้อนกลับได้", "Take every piece off the fabric (locked pieces stay) · undo available")} className={clearCls}><Icon value="i:eraser" size={13} />{t("เอาออกทั้งหมด", "Remove all")}</button>
      {curB && new Set(placed.map((p) => p.bag.key)).size > 1 && placed.some((p) => p.bag.key === curB.key) && (
        <button type="button" onClick={() => clearPlaced(curB)} title={t(`เอาเฉพาะชิ้นของ ${curB.label} ออก`, `Remove only the pieces of ${curB.label}`)} className={clearCls}><span className="h-2 w-2 shrink-0 rounded-sm" style={{ background: curB.color }} /><span className="truncate">{t(`เฉพาะ ${curB.label}`, `Only ${curB.label}`)}</span></button>
      )}
    </div>
  ) : null;
  /** ใบที่เลือก + สีที่กำลังลากดู — ใช้กับจอโมเดลเท่านั้น (บันทึกจริงผ่าน updateBag) */
  const curView = curB && pvPatch && pvPatch.bag === curB.key ? { ...curB, ...pvPatch.patch } : curB;
  const curSt = curB ? status.find((s) => s.bag.key === curB.key) ?? null : null;
  const hotId = selPlaced && curB && selPlaced.bag.key === curB.key ? (selPlaced.piece.joinOf ?? selPlaced.piece.id) : null;
  const curSig = curB ? JSON.stringify([placed.filter((x) => x.bag.key === curB.key).map((x) => [x.item.id, x.m]), curView?.fills ?? null, curView?.groups ?? null, curB.hardware ?? null, curB.size ?? null, showLining]) : "";
  const curP = curB ? patterns[curB.pattern_id] : undefined;
  const mesh = curB ? meshOf(curB) : new Set<string>();
  /** กดชิ้นบนโมเดล 3D: แท็บสีพื้น = เลือกชิ้น/ถามเปลี่ยนเป็นสีพื้น · แท็บวางผ้า = เลือกชิ้นนั้นบนผ้า (กรอบเหลือง) */
  const pickOnModel = (pieceId: string, copy: number) => {
    if (!curB) return;
    const pc = bagPieces(curB, patterns).find((x) => x.id === pieceId); if (!pc) return;
    const isPlain = fillOf(curB, pc, gOf(curB)).kind === "plain";
    const mine = isPlain ? [] : placed.filter((x) => x.bag.key === curB.key && (x.piece.id === pieceId || x.piece.joinOf === pieceId));
    const hit = mine.find((x) => x.item.copy === copy) ?? mine[0];
    // ยังไม่วาง / สีพื้น-กลุ่มวัสดุ = แผงจัดการชิ้น (วางเลย · ทำจาก · ตั้งกลุ่ม) + กรอบแดงที่รายการ "ยังไม่วาง"
    if (!hit) { setSel(null); setModelPick({ bag: curB.key, kind: "piece", id: pieceId, copy }); return; }
    setSel(hit.item.id);
    if (!wide) toast.info(t(`เลือก “${pc.name}” แล้ว — ดูที่แท็บวางผ้า`, `Selected “${pc.name}” — see the Fabric tab`));
  };
  const pickHardware = () => { if (!curB) return; setSel(null); setModelPick({ bag: curB.key, kind: "hw" }); };
  const pickBag = modelPick ? doc.bags.find((x) => x.key === modelPick.bag) ?? null : null;
  const isPickMiss = (bagKey: string, id: string, copy: number) => !!modelPick && modelPick.kind === "piece" && modelPick.bag === bagKey && modelPick.id === id && modelPick.copy === copy;
  const pickPanel = modelPick && pickBag ? (() => {
    const pcs = bagPieces(pickBag, patterns);
    const mp = modelPick;
    const isPlaced = mp.kind === "piece" && placed.some((x) => x.bag.key === pickBag.key && (x.piece.id === mp.id || x.piece.joinOf === mp.id) && x.item.copy === mp.copy);
    return (
      <ModelPickPanel mesh={meshOf(pickBag)} key={`${mp.bag}:${mp.kind === "piece" ? `${mp.id}#${mp.copy}` : "hw"}`} pick={mp} bag={pickBag} pieces={pcs} groups={gOf(pickBag)} defaults={patterns[pickBag.pattern_id]?.defaults} editable={editable} placed={isPlaced}
        fabricKey={fabric?.image_key ?? null} onPreview={(patch) => setPvPatch(patch ? { bag: pickBag.key, patch } : null)}
        onClose={() => { setPvPatch(null); setModelPick(null); }}
        onPlace={() => { if (mp.kind !== "piece") return; const st = status.find((s) => s.bag.key === pickBag.key); const m = st?.missing.find((x) => x.piece.id === mp.id && x.copy === mp.copy) ?? st?.missing.find((x) => x.piece.id === mp.id); if (m) placeMissing(pickBag, m); }}
        onFill={(f, msg) => { if (mp.kind !== "piece") return; const pc = pcs.find((x) => x.id === mp.id); updateBag(pickBag.key, { fills: { ...(pickBag.fills ?? {}), [mp.id]: f } }, msg != null ? msg : f.kind === "fabric" ? t(`${pc?.name ?? ""} = ผ้าลาย`, `${pc?.name ?? ""} = patterned fabric`) : t(`เปลี่ยนวัสดุของ ${pc?.name ?? ""} แล้ว`, `Changed ${pc?.name ?? ""}'s material`)); }}
        onGroup={(key, v, msg) => updateBag(pickBag.key, { groups: { ...(pickBag.groups ?? {}), [key]: v } }, msg ?? t("ปรับกลุ่มวัสดุของใบนี้แล้ว", "Updated this bag's material group"))}
        onBag={(patch) => updateBag(pickBag.key, patch, "")} customer={!!customer}
        onHardware={(h) => updateBag(pickBag.key, { hardware: h }, customer ? "" : t(`อะไหล่${h.th}`, `Hardware ${h.en}`))} />
    );
  })() : null;
  const m3cur = curP?.defaults?.model3d, closedKeys = meshGroupKeys(m3cur ? { meshes: m3cur.meshes } : null);
  const bagMaterials = curB ? (
    <BagMaterials key={curB.key} bag={curB} pieces={bagPieces(curB, patterns)} groups={gOf(curB)} defaults={curP?.defaults} mesh={mesh} openOnly={new Set([...mesh].filter((k) => !closedKeys.has(k)))} ro={!editable}
      canOpen={!!curP?.defaults?.model3d?.open} onOpenBag={() => { setShowLining(true); setOpenReq((n) => n + 1); }}
      onChange={(patch, msg) => updateBag(curB.key, patch, msg)} onPreview={(patch) => setPvPatch(patch ? { bag: curB.key, patch } : null)}
      hardware={customer ? <CustomerHardwarePicker value={hardwareOf(curB, curP?.defaults)} ro={!editable} onChange={(h) => updateBag(curB.key, { hardware: h }, "")} />
        : <HardwareEditor value={hardwareOf(curB, curP?.defaults)} ro={!editable} inherited={!curB.hardware} onChange={(h) => updateBag(curB.key, { hardware: h ?? undefined }, "")} />} />
  ) : null;
  const ctabBtn = (k: "model" | "board" | "plain", th: string, en: string, icon: string) => (
    <button key={k} type="button" onClick={() => setCtab(k)} aria-pressed={ctab === k}
      className={`inline-flex items-center justify-center gap-1.5 border-b-2 px-3 py-1.5 text-xs ${ctab === k ? "border-indigo-500 font-semibold text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}><Icon value={icon} size={14} /> {t(th, en)}</button>
  );

  return (
    <div ref={rootRef} tabIndex={-1} className="flex flex-col bg-slate-50 text-[13px] text-slate-800 outline-none md:min-h-[560px]" style={{ height: fillH ?? undefined }}>
      {/* ── แถบบน ── */}
      <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 bg-white px-4 py-2">
        {customer
          ? <>
            <button type="button" onClick={() => { if (dirty) setLeaveAsk(true); else leaveNow(); }} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 font-medium text-slate-700 hover:bg-slate-50"><Icon value="i:arrow-left" /> {customer.backLabel || t("แผนของฉัน", "My plans")}</button>
            <ConfirmDialog open={leaveAsk} onClose={() => setLeaveAsk(false)} onConfirm={leaveNow} variant="danger"
              title={t("มีที่ยังไม่บันทึก", "You have unsaved changes")} message={t("ต้องการออกโดยไม่บันทึกหรือไม่?", "Leave without saving?")}
              confirmText={t("ออกโดยไม่บันทึก", "Leave without saving")} cancelText={t("อยู่ต่อ", "Stay")} />
          </>
          : <Link href={HOME} className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900"><Icon value="i:arrow-left" /> {t("แผนทั้งหมด", "All plans")}</Link>}
        <span className="font-mono text-xs text-slate-500">{plan.code}</span>
        <input disabled={!editable} value={doc.name} onChange={(e) => apply((d) => ({ ...d, name: e.target.value }))} aria-label={t("ชื่อแผน", "Plan name")}
          className="h-9 w-[12rem] min-w-[10rem] rounded-lg border border-slate-300 px-2.5 text-base font-semibold text-slate-900 focus:border-indigo-400 focus:outline-none disabled:bg-white sm:w-[14rem]" />
        <span className="text-slate-500">{t("ผ้า", "Fabric")} {fabric.name} · {sizeText(W, H)} · {t("ใช้ผ้า", "uses")} ~{usePct}%</span>
        {cutDone && <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700" title={t("หักพื้นที่ออกจากผ้าแล้ว · แผนล็อกไม่ให้แก้ (กดยกเลิกตัดแล้วเพื่อแก้)", "Area deducted from the fabric · plan locked (undo cut to edit)")}>{t("ตัดแล้ว", "Cut")} {thaiDate(plan.cut_done_at)}</span>}
        {busy && <span className="text-xs text-indigo-600" role="status">{busy}</span>}
        <span className="flex-1" />
        {customer?.tools}
        {!customer && <button type="button" onClick={() => setStaffTwo(!staffTwo)} aria-pressed={staffTwo} title={t("สลับแบบจอ: โมเดล 3D ซ้าย + กระดานขวา / แบบเดิม", "Switch layout: 3D model left + board right / classic")}
          className={`${topBtn} border ${staffTwo ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon value="i:cube" size={16} /> {staffTwo ? t("จอโมเดล: เปิด", "Model view: on") : t("จอโมเดล: ปิด", "Model view: off")}</button>}
        {!customer && <button type="button" onClick={() => setAiPop({ start: 0 })} disabled={!doc.bags.length || !!busy} title={t("ป๊อปให้ AI: คัดลอกรูปทีละด้าน + คำสั่ง + สีที่ส่ง (โหลด JPEG ทั้งหมดได้ในป๊อป)", "AI helper: copy each side's image + the prompt + colours (download all JPEGs in the popup)")}
          className={`${topBtn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40`}><Icon value="i:photo" size={16} /> {t("JPEG ให้ AI ทุกใบ", "AI images for all bags")}</button>}
        {!customer && <Link href={printHref(plan.id)} onClick={(e) => { if (dirty) { e.preventDefault(); toast.warning(t("บันทึกแผนก่อนพิมพ์", "Save the plan before printing")); } }}
          className={`${topBtn} border border-slate-300 bg-white text-slate-700 hover:bg-slate-50`}><Icon value="i:printer" size={16} /> {t("พิมพ์ใบตัดผ้า", "Print cutting sheet")}</Link>}
        {canEdit && !customer && (cutDone
          ? <button type="button" onClick={() => setCutAsk("undo")} disabled={!!busy} className={`${topBtn} border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 disabled:opacity-40`}><Icon value="i:scissors" size={16} /> {t("ยกเลิกตัดแล้ว (กลับมาแก้แผน)", "Undo cut (edit plan again)")}</button>
          : <button type="button" onClick={() => setCutAsk("do")} disabled={!placed.length || !!busy} title={t("กดเมื่อตัดผ้าจริงแล้ว ระบบหักพื้นที่ออกจากผ้าในอัลบั้ม", "Press after cutting — the area is deducted from the fabric")}
              className={`${topBtn} bg-green-600 font-semibold text-white hover:bg-green-700 disabled:opacity-40`}><Icon value="i:scissors" size={16} /> {t("ตัดผ้าจริง · ตัดตามแผนนี้แล้ว", "Fabric cut · mark this plan as cut")}</button>)}
        {editable && <button type="button" onClick={() => void save()} disabled={!dirty || !!busy}
          className={`${topBtn} bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700 disabled:cursor-default ${busy ? "opacity-60" : ""}`}><Icon value="i:check" size={16} /> {dirty ? t("บันทึก (Ctrl+S)", "Save (Ctrl+S)") : t("บันทึกแล้ว", "Saved")}</button>}
      </div>

      {two && (
        <div className="flex flex-col gap-1.5 border-b border-slate-200 bg-white px-3 py-2">
          {/* มือถือ: แถวรูปกระเป๋าอยู่บน (ใช้ได้ทุกแท็บ) · จอกว้าง: อยู่ใต้โมเดล */}
          {!wide && bagStrip()}
          {curB && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <input disabled={!editable} value={curB.label} onChange={(e) => apply((d) => ({ ...d, bags: d.bags.map((x) => (x.key === curB.key ? { ...x, label: e.target.value.slice(0, 60) } : x)) }))} aria-label={t("ชื่อใบ", "Bag name")}
                className="h-7 w-32 rounded-md border border-slate-200 px-1.5 text-xs font-medium focus:border-indigo-400 focus:outline-none" />
              {(curP?.sizes?.length ?? 0) > 1 && (
                <select disabled={!editable} value={curB.size ?? ""} onChange={(e) => changeBagSize(curB, e.target.value)} aria-label={t("ไซส์ของใบนี้", "Size of this bag")} className="h-7 rounded-md border border-slate-200 bg-white px-1 text-xs">
                  {sizeTabs(curP?.sizes).map((sz) => <option key={sz.key || "_"} value={sz.key}>{sz.label}</option>)}
                </select>
              )}
              {customer || !curP ? <span className="text-slate-500">{curP?.name ?? t("แบบนี้ถูกปิดแล้ว", "Pattern removed")}</span>
                : <Link href={patternHref(curP.id)} className="text-slate-500 hover:underline">{curP.code} · {curP.name}</Link>}
              <button type="button" onClick={() => setStyleKey(curB.key)} title={t("ผ้า · สี · อะไหล่ แบบละเอียด (ทีละชิ้น · วัตถุดิบ · สีเพ้นท์ขอบ)", "Fabric · colour · hardware in detail (each piece · materials · edge paint)")}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-slate-600 hover:bg-slate-50"><Icon value="i:palette" size={14} /> {t("ละเอียด", "Details")}</button>
              {bagsHaveLining && <button type="button" aria-pressed={showLining} onClick={() => setShowLining(!showLining)} title={t("โชว์/ซ่อน ชั้นซับในโมเดล 3D", "Show/hide the lining in 3D")} className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 ${showLining ? "border-amber-300 bg-amber-50 text-amber-800" : "border-slate-200 bg-white text-slate-600"}`}><Icon value="i:stack" size={14} />{showLining ? t("โชว์ซับ", "Lining on") : t("ซ่อนซับ", "Lining off")}</button>}
              {!wide && curSt && curSt.missing.length > 0 && editable && <>
                <span className="ml-1 text-orange-700">{t("ยังไม่วาง:", "Not placed:")}</span>
                {curSt.missing.filter((m) => inLayer(m.piece)).slice(0, 10).map((m) => (
                  <button key={`${m.piece.id}#${m.copy}`} type="button" onClick={() => placeMissing(curB, m)} title={t("วางชิ้นนี้ลงที่ว่าง", "Place this piece in a free spot")} className={`rounded-md border px-1.5 py-0.5 ${isPickMiss(curB.key, m.piece.id, m.copy) ? "border-2 border-rose-500 bg-rose-50" : "border-slate-300 bg-white hover:bg-slate-50"}`}>{m.piece.name}{m.piece.count > 1 ? ` ${m.copy + 1}` : ""}</button>
                ))}
                <button type="button" onClick={() => placeMissing(curB)} className="rounded-md px-2 py-0.5 font-semibold" style={{ background: `${curB.color}1f`, color: curB.color }}>{t("วางที่ขาดทั้งหมด", "Place all missing")}</button>
              </>}
              {!wide && clearBtns}
              <input disabled={!editable} value={doc.note} onChange={(e) => apply((d) => ({ ...d, note: e.target.value }))} aria-label={t("โน้ตแผน", "Plan note")} placeholder={t("โน้ตแผน…", "Plan note…")}
                className="ml-auto h-7 min-w-[8rem] flex-1 rounded-md border border-slate-200 px-1.5 text-xs placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none md:max-w-[16rem]" />
            </div>
          )}
          <div className="grid grid-cols-3 border-t border-slate-100 md:hidden">
            {ctabBtn("model", "โมเดล", "Model", "i:cube")}{ctabBtn("board", "วางผ้า", "Fabric", "i:layout-board")}{ctabBtn("plain", "วัสดุ · สี", "Materials", "i:palette")}
          </div>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* ── ซ้าย: กระเป๋าในผืนนี้ + โน้ตแผน ── */}
        <aside className={`${two ? "hidden" : "order-2 flex md:order-1"} shrink-0 flex-col gap-2 overflow-auto overscroll-contain border-t border-slate-200 bg-white p-3 md:w-[232px] md:border-r md:border-t-0`}>
          <div className="flex justify-between text-xs text-slate-500"><span>{t("กระเป๋าในผืนนี้", "Bags on this fabric")}</span><span>{doc.bags.length}/{MAX_BAGS} {t("ใบ", "bags")}</span></div>
          {!doc.bags.length && <div className="rounded-[10px] border border-dashed border-slate-300 p-2.5 text-xs text-slate-500">{t("ยังไม่มีกระเป๋า — กด “เพิ่มกระเป๋า” แล้วเลือกแบบตัดของสินค้า", "No bags yet — press “Add bag” and choose a bag pattern")}</div>}
          {status.map((st) => {
            const b = st.bag, p = patterns[b.pattern_id];
            const done = st.need > 0 && !st.missing.length;
            const on = selBagKey === b.key;
            const ps = bagPieces(b, patterns), nPlain = ps.filter((pc) => fillOf(b, pc, gOf(b)).kind === "plain").length, hw = hardwareOf(b, p?.defaults);
            return (
              <div key={b.key} className={`flex flex-col gap-1 rounded-[10px] p-2 ${on ? "border-2 border-indigo-600" : "border"}`} style={on ? undefined : { borderColor: `${b.color}66` }}>
                <div className="flex items-center gap-1.5">
                  <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: b.color }} />
                  <input disabled={!editable} value={b.label} onChange={(e) => apply((d) => ({ ...d, bags: d.bags.map((x) => (x.key === b.key ? { ...x, label: e.target.value.slice(0, 60) } : x)) }))}
                    aria-label={t("ชื่อใบ", "Bag name")} className="h-6 min-w-0 flex-1 rounded border border-transparent bg-transparent px-0.5 font-bold hover:border-slate-200 focus:border-slate-300 focus:outline-none" style={{ color: b.color }} />
                  {(p?.sizes?.length ?? 0) > 1 && (
                    <select disabled={!editable} value={b.size ?? ""} onChange={(e) => changeBagSize(b, e.target.value)} aria-label={t("ไซส์ของใบนี้", "Size of this bag")} className="h-6 max-w-[4.5rem] rounded border border-slate-200 bg-white px-0.5 text-[11px]">
                      {sizeTabs(p?.sizes).map((sz) => <option key={sz.key || "_"} value={sz.key}>{sz.label}</option>)}
                    </select>
                  )}
                  <button type="button" onClick={() => setStyleKey(b.key)} title={`${t("ผ้า · สี · อะไหล่", "Fabric · colour · hardware")} — ${nPlain ? t(`สีพื้น ${nPlain} ชิ้น`, `${nPlain} plain pieces`) : t("ผ้าลายทั้งหมด", "all patterned fabric")}${hw ? ` · ${t(`อะไหล่${hw.th}`, `${hw.en} hardware`)}` : ""}`} aria-label={t("ผ้า · สี · อะไหล่", "Fabric · colour · hardware")}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Icon value="i:palette" /></button>
                  {editable && <button type="button" onClick={() => removeBag(b)} aria-label={t("เอาใบนี้ออก", "Remove this bag")} className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600"><Icon value="i:x" /></button>}
                </div>
                {customer ? <span className="truncate text-[11px] text-slate-500">{p ? p.name : t("แบบนี้ถูกปิดแล้ว", "Pattern removed")}</span>
                  : <Link href={p ? patternHref(p.id) : "#"} className="truncate text-[11px] text-slate-500 hover:underline">{p ? `${p.code} · ${p.name}` : t("แบบตัดถูกลบ", "Pattern deleted")}</Link>}
                <div className={`text-xs ${done ? "font-medium text-green-700" : st.need ? "text-orange-700" : "text-slate-500"}`}>
                  {!st.need ? (ps.length ? t("ทุกชิ้นเป็นสีพื้น — ไม่ต้องวางบนผ้า", "All pieces are plain colour — nothing to place") : t("แบบตัดนี้ยังไม่มีชิ้น — เปิดแบบตัดแล้วเพิ่มชิ้น", "This pattern has no pieces yet")) : done ? t(`ครบ ${st.need} ชิ้นผ้าลาย`, `All ${st.need} pieces placed`) : t(`วางแล้ว ${st.placed}/${st.need} ชิ้น`, `Placed ${st.placed}/${st.need} pieces`)}
                </div>
                {editable && (tooBig.get(b.key)?.length ?? 0) > 0 && (tooBig.get(b.key) ?? []).map((pc) => (
                  <button key={`big${pc.id}`} type="button" onClick={() => setSplitPop({ bag: b.key, piece: pc.id })} title={t("ชิ้นนี้ยาวเกินผ้า — แบ่งเป็นส่วน ๆ แล้วเย็บต่อ (เฉพาะแผนนี้)", "This piece is longer than the fabric — split it and sew the parts together (this plan only)")}
                    className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-1 text-left text-[11px] text-amber-800 hover:bg-amber-100"><Icon value="i:scissors" size={12} />{t(`“${pc.name}” ยาวเกินผ้า · ตัดต่อ?`, `“${pc.name}” too long · split?`)}</button>
                ))}
                {st.missing.length > 0 && editable && <>
                  <div className="flex flex-wrap gap-1">
                    {st.missing.filter((m) => inLayer(m.piece)).slice(0, 12).map((m) => (
                      <button key={`${m.piece.id}#${m.copy}`} type="button" onClick={() => placeMissing(b, m)} title={t("วางชิ้นนี้ลงที่ว่าง", "Place this piece in a free spot")}
                        className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] hover:bg-slate-50">{m.piece.name}{m.piece.count > 1 ? ` ${m.copy + 1}` : ""}</button>
                    ))}
                  </div>
                  <button type="button" onClick={() => placeMissing(b)} className="rounded-md py-1.5 text-center text-xs font-semibold hover:opacity-90" style={{ background: `${b.color}1f`, color: b.color }}>{t("วางชิ้นที่ขาดทั้งหมด", "Place all missing pieces")}</button>
                </>}
              </div>
            );
          })}
          {clearBtns}
          {editable && <button type="button" onClick={() => setAddBag(true)} className="min-h-10 rounded-[10px] border border-dashed border-slate-400 bg-white p-2 text-slate-700 hover:bg-slate-50">{t("+ เพิ่มกระเป๋า (แบบตัด)", "+ Add bag")}</button>}
          <label className="mt-1 flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-500"><Icon value="i:notes" size={14} /> {t("โน้ตแผน", "Plan note")}</span>
            <textarea disabled={!editable} value={doc.note} onChange={(e) => apply((d) => ({ ...d, note: e.target.value }))} rows={3}
              placeholder={t("เช่น ตัดใบที่ 1 ก่อน เผื่อเย็บ 1 ซม. เช็กลายกวางให้ตรงกัน…", "e.g. cut bag 1 first, check the motif lines up…")} className="min-h-16 w-full rounded-lg border border-slate-300 p-2 text-xs leading-relaxed placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none" />
          </label>
        </aside>
        {/* มือถือ: โมเดล + แผงของชิ้นที่กด / วัสดุ-สี ของใบ (จอกว้าง = อยู่ในกรอบเดียวกับผ้าด้านล่าง) */}
        {two && !wide && ctab !== "board" && (
          <div className="order-1 flex shrink-0 flex-col bg-white p-2">
            <div className={ctab === "plain" || pickPanel ? "h-[45vh]" : "h-[70vh]"}><ModelPanel openReq={openReq} bag={curView} sig={curSig} hot={hotId} buildMock={mockupsOf} build3d={build3d} onPickPiece={pickOnModel} onPickHardware={pickHardware} /></div>
            {pickPanel ? <div className="mt-2 rounded-lg border border-slate-200">{pickPanel}</div> : ctab === "plain" && <div className="mt-2">{bagMaterials}</div>}
          </div>
        )}

        {/* ── กลาง/ขวา: ผ้า ── */}
        <section className={`${two && !wide && ctab !== "board" ? "hidden" : "flex"} order-1 min-w-0 flex-1 flex-col bg-slate-900 md:order-2`}>
          <FullscreenStage fs={fsStage} className={`flex min-h-0 flex-1 flex-col`}>
            <div className="flex min-h-0 flex-1 flex-col bg-slate-900">
              {/* แถบเครื่องมือ */}
              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-3 py-1.5 text-xs text-slate-300">
                {fsStage.on && customer && <button type="button" onClick={() => { if (dirty) setLeaveAsk(true); else leaveNow(); }} className="inline-flex items-center gap-1 rounded-md border border-slate-600 px-2 py-0.5 font-medium text-white hover:bg-white/10"><Icon value="i:arrow-left" size={14} /> {customer.backLabel || t("แผนของฉัน", "My plans")}</button>}
                <label className="flex items-center gap-1"><input type="checkbox" disabled={!editable} checked={showAllow} onChange={(e) => apply((d) => ({ ...d, settings: { ...d.settings, showAllow: e.target.checked } }))} /> {t("โชว์เส้นเย็บ", "Show seam lines")}</label>
                <span className="flex items-center gap-1" role="group" aria-label={t("ดูดตำแหน่ง", "Snap")}>{t("ดูด:", "Snap:")}
                  {[0, 0.5, 1, 5].map((v, i) => (
                    <span key={v} className="flex items-center gap-1">{i > 0 && <span className="text-slate-500">·</span>}
                      <button type="button" disabled={!editable} aria-pressed={(doc.settings.snap ?? 0) === v} onClick={() => apply((d) => ({ ...d, settings: { ...d.settings, snap: v } }))}
                        className={(doc.settings.snap ?? 0) === v ? "font-semibold text-white underline underline-offset-2" : "hover:text-white disabled:hover:text-slate-300"}>{v === 0 ? t("อิสระ", "Free") : v}</button>
                    </span>
                  ))} {t("ซม.", "cm")}</span>
                <span className="inline-flex items-center gap-2.5">
                  <button type="button" onClick={undo} disabled={!editable || !past.current.length} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} className="inline-flex items-center gap-1 hover:text-white disabled:opacity-40"><Icon value="i:arrow-back-up" size={16} /> {t("ย้อนกลับ", "Undo")}</button>
                  <button type="button" onClick={redo} disabled={!editable || !future.current.length} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} className="inline-flex items-center gap-1 hover:text-white disabled:opacity-40"><Icon value="i:arrow-forward-up" size={16} /> {t("ทำซ้ำ", "Redo")}</button>
                </span>
                {/* ซูม/พอดีจอ/ขนาดจริง/มือจับ = แถบของพื้นที่งานกลาง (มุมซ้ายล่างของผ้า) */}
                <span className="ml-auto flex items-center gap-1.5">
                  {fsStage.on && editable && <button type="button" onClick={() => void save()} disabled={!dirty || !!busy} className="mr-1 inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-0.5 font-semibold text-white hover:bg-indigo-500 disabled:cursor-default disabled:bg-transparent disabled:font-normal disabled:text-slate-400"><Icon value="i:check" size={14} /> {dirty ? t("บันทึก", "Save") : t("บันทึกแล้ว", "Saved")}</button>}
                  {fsDock && (
                    <span role="group" aria-label={t("เลือกสิ่งที่โชว์", "What to show")} className="inline-flex overflow-hidden rounded-md border border-slate-600">
                      {([["3d", "i:cube", t("3D", "3D")], ["fab", "i:layout-board", t("ผ้า", "Fabric")], ["both", "i:columns", t("คู่กัน", "Both")]] as const).map(([k, ic, lb]) => (
                        <button key={k} type="button" onClick={() => setFsView(k)} aria-pressed={fsView === k} className={`inline-flex items-center gap-1 px-2 py-0.5 ${fsView === k ? "bg-indigo-600 text-white" : "hover:text-white"}`}><Icon value={ic} size={14} /> {lb}</button>
                      ))}
                    </span>
                  )}
                  <button type="button" onClick={fsStage.toggle} className="hover:text-white">{fsStage.on ? t("ออกจากเต็มจอ", "Exit full screen") : t("เต็มจอ", "Full screen")}</button>
                </span>
              </div>

              {fsStage.on && (!fsDock || fsView === "fab") && bagStrip(true, "mx-2")}
              {hasLining && (
                <div className="mx-3 mt-2 md:mx-10">
                  <ScrollTabs activeKey={layerTab} onChange={(k) => setLayerTab(k as typeof layerTab)} ariaLabel={t("ชั้นของชิ้น", "Piece layer")} items={[
                    { key: "all", label: t("ทุกชั้น", "All layers"), count: placed.length },
                    { key: "shell", label: t("ผ้าลาย (ตัวนอก)", "Outer"), count: placed.filter((p) => !isLining(p.piece)).length },
                    { key: "lining", label: t("ผ้าซับ", "Lining"), count: placed.filter((p) => isLining(p.piece)).length, title: t("ชิ้นซับที่ตัดจากผ้าผืนนี้ · ซับสีพื้น/กลุ่มวัสดุไม่ต้องวาง", "Lining pieces cut from this fabric · plain/group linings aren't laid") },
                  ]} />
                </div>
              )}
              <div ref={fsDock ? rowRef : undefined} className="flex min-h-0 flex-1" style={fsDock ? { ...leftW.style("30%"), ...rightW.style(pickPanel && !selPlaced ? "min(520px,45%)" : "300px") } as React.CSSProperties : undefined}>
              {fsDock && fsView !== "fab" && (
                <div className={`mb-4 ml-3 mt-2 flex ${fsView === "3d" ? "min-w-0 flex-1" : "w-[var(--m3w)] shrink-0"} flex-col overflow-hidden rounded-lg bg-white`}>
                  <div className="min-h-0 flex-1"><ModelPanel openReq={openReq} bag={curView} sig={curSig} hot={hotId} peek={peek} buildMock={mockupsOf} build3d={build3d} onPickPiece={pickOnModel} onPickHardware={pickHardware}
                    onLight={() => { setLightOpen((x) => !x); setRFold(false); }} lightOn={lightOpen} /></div>
                  {bagStrip(false, "border-t border-slate-100")}
                </div>
              )}
              {fsDock && fsView === "both" && <SplitHandle split={leftW} className="flex w-[14px] shrink-0" label={t("ปรับความกว้างโมเดล 3D", "Resize the 3D model")} title={t("ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = ค่าเริ่ม", "Drag to resize · double-click = default")} />}
              {/* พื้นที่ผ้า (ขอบเว้นรอบ) */}
              <div ref={areaRef} className={`relative mb-4 mt-2 min-h-[360px] min-w-0 flex-1 overflow-hidden rounded-lg ${fsDock ? (fsView === "3d" ? "hidden" : "mx-1") : "mx-3 md:mx-10 md:mb-7"}`}>
                {eyedrop && (
                  <div className="absolute inset-0 z-30 cursor-crosshair rounded-lg ring-4 ring-rose-400/70" onClick={(e) => void pickFabricColor(e)} role="button" aria-label={t("กดบนผ้าเพื่อดูดสี", "Tap the fabric to pick a colour")}>
                    <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-lg bg-rose-600 px-3 py-1 text-xs text-white shadow">{t("กดบนผ้าตรงสีที่ต้องการ · Esc = ยกเลิก", "Tap the fabric on the colour you want · Esc = cancel")}</div>
                  </div>
                )}
                {/* ป้ายเตือนลอยบนกระดาน (ไม่ดันกระดาน = ไม่กระตุกตอนลาก) · กดทะลุได้ */}
                {(usePct > 100 || issues.outside.length > 0 || issues.overlaps.length > 0 || issues.onCut.length > 0) && (
                  <div className="pointer-events-none absolute left-1/2 top-3 z-20 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 rounded-lg border border-amber-300 bg-amber-50/95 px-3 py-1 text-center text-xs text-amber-900 shadow-md" role="status">
                    {usePct > 100 && <div className="font-semibold">{t("ผ้าผืนนี้เล็กเกินไปสำหรับกระเป๋าที่เลือก — ให้บางชิ้นเป็นสีพื้น เอาใบออก หรือใช้ผ้าผืนใหญ่กว่า", "This fabric is too small for these bags — make some pieces plain, remove a bag, or use a larger fabric")}</div>}
                    {issues.outside.length > 0 && <div>{t(`มี ${issues.outside.length} ชิ้นล้นขอบผ้า (เส้นแดง)`, `${issues.outside.length} pieces go past the fabric edge (red)`)}</div>}
                    {issues.overlaps.length > 0 && <div>{t(`มี ${issues.overlaps.length} คู่ที่ชิ้นทับกัน (เส้นแดง) — ตัดจริงไม่ได้`, `${issues.overlaps.length} pairs overlap (red) — can't be cut`)}</div>}
                    {issues.onCut.length > 0 && <div>{t(`มี ${issues.onCut.length} ชิ้นทับส่วนผ้าที่ตัดไปแล้ว (ลายขีด)`, `${issues.onCut.length} pieces sit on fabric already cut (hatched)`)}</div>}
                  </div>
                )}
                {/* พื้นที่งานกลาง: ผ้าอยู่กับที่ · Ctrl+ลูกกลิ้ง/ถ่างนิ้ว ซูม · Space ค้าง/ปุ่มกลางเมาส์ ลากเลื่อน · Ctrl+0 พอดี · Ctrl+1 ขนาดจริง · แผนที่ย่อตอนล้นจอ */}
                <div className="absolute inset-0">
                <LayStage className="h-full" viewportClassName="scrollbar-hide bg-slate-900"
                  opts={{ prefKey: "fabric-lay-plan", content: { w: W + 4, h: H + 4 }, pad: 8, realScale: 96 / 2.54, scopeRef: rootRef, wheel: fsStage.on || wide ? "zoom" : "ctrl" }}
                  viewportProps={{ onPointerDown: () => setSel(null) }}
                  minimap={(
                    <svg viewBox={`-2 -2 ${W + 4} ${H + 4}`} preserveAspectRatio="none" className="block h-full w-full">
                      <rect x={-2} y={-2} width={W + 4} height={H + 4} fill="#0f172a" />
                      <image href={imgUrl(fabric.image_key, 400) ?? ""} x={0} y={0} width={W} height={H} preserveAspectRatio="none" />
                      {miniPlaced.map((p) => <path key={p.item.id} d={polyD(p.cut)} fill={p.bag.color} fillOpacity={0.45} stroke={p.bag.color} strokeWidth={Math.max(W, H) / 150} />)}
                    </svg>
                  )}>
                  {(ws) => {
                  const sw = Math.max(W, H) / 700 / Math.max(1, ws.zoom);   // เส้นบางลงตอนซูมเข้า (เหมือนเดิม)
                  return (
                  <svg ref={svgRef} viewBox={`-2 -2 ${W + 4} ${H + 4}`} width={(W + 4) * ws.scale} height={(H + 4) * ws.scale} className="block select-none" style={{ touchAction: editable && sel ? "none" : "pan-x pan-y" }}
                    onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onPointerDown={() => setSel(null)} role="img" aria-label={t(`ผ้า ${fabric.name} ${W}×${H} ซม.`, `Fabric ${fabric.name} ${W}×${H} cm`)}>
                    <defs>
                      <pattern id="fl-hatch" width={2} height={2} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width={2} height={2} fill="rgba(15,23,42,0.45)" /><line x1={0} y1={0} x2={0} y2={2} stroke="#fff" strokeWidth={0.5} /></pattern>
                    </defs>
                    {/* รูปย่อขึ้นก่อน แล้วรูปคมทับทีหลัง — กระดานไม่ว่างระหว่างโหลด */}
                    <image href={imgUrl(fabric.image_key, 400) ?? ""} x={0} y={0} width={W} height={H} preserveAspectRatio="none" onLoad={() => setFabImg((s) => (s === "wait" || s === "bad" ? "small" : s))} />
                    <image href={imgUrl(fabric.image_key, 2400) ?? ""} x={0} y={0} width={W} height={H} preserveAspectRatio="none" onLoad={() => setFabImg("ok")} onError={() => setFabImg((s) => (s === "small" ? s : "bad"))} />
                    <rect x={0} y={0} width={W} height={H} fill="none" stroke="#fff" strokeOpacity={0.6} strokeWidth={sw * 1.5} />
                    {Array.from({ length: Math.floor(W / 10) }, (_, i) => <line key={`gx${i}`} x1={(i + 1) * 10} y1={0} x2={(i + 1) * 10} y2={H} stroke="#fff" strokeOpacity={0.18} strokeWidth={sw} pointerEvents="none" />)}
                    {Array.from({ length: Math.floor(H / 10) }, (_, i) => <line key={`gy${i}`} x1={0} y1={(i + 1) * 10} x2={W} y2={(i + 1) * 10} stroke="#fff" strokeOpacity={0.18} strokeWidth={sw} pointerEvents="none" />)}
                    {cutZones.map((z, i) => <path key={`cz${i}`} d={polyD(z)} fill="url(#fl-hatch)" stroke="#fff" strokeWidth={sw} pointerEvents="none" />)}
                    {placed.map((p) => {
                      const on = p.item.id === sel, isBad = bad.has(p.item.id), c = p.bag.color;
                      const b = p.box, L = letters.get(p.item.id) ?? "";
                      const fs = Math.max(1.2, Math.min(b.w, b.h) / 5);
                      const fin = polyBoxOf(p.local.sew);
                      return (
                        <g key={p.item.id} onPointerDown={onPieceDown(p.item.id)} style={{ cursor: editable && !p.item.locked ? "move" : "pointer", ...(inLayer(p.piece) ? {} : { opacity: 0.22, pointerEvents: "none" as const }) }}>
                          {/* ชิ้นที่เลือก = กรอบเหลือง · ชิ้นอื่น = เส้นประสีของใบ · ล้น/ทับ = แดง */}
                          <path d={polyD(p.cut) + p.holes.map((h) => polyD(h)).join("")} fillRule="evenodd" fill={`rgba(255,255,255,${on ? 0.2 : 0.14})`}
                            stroke={on ? "#facc15" : isBad ? "#ef4444" : c} strokeWidth={sw * (on ? (p.piece.allow > 0 ? 1.1 : 3) : 2)} strokeDasharray={on || isBad ? undefined : `${sw * 5} ${sw * 3}`} />
                          {/* เลือกอยู่ + มีเผื่อเย็บ: กรอบเหลืองหนาที่เส้นเย็บ (ส่วนที่ใช้จริง) · เส้นนอกบาง = ที่พับเย็บ (เจ้าของขอ 2026-12-22) */}
                          {on && p.piece.allow > 0 && <path d={polyD(p.sew)} fill="none" stroke="#facc15" strokeWidth={sw * 3} strokeLinejoin="round" pointerEvents="none" />}
                          {p.inner.map((ln, i) => <polyline key={i} points={ln.map((q) => q.join(",")).join(" ")} fill="none" stroke="#fff" strokeWidth={sw * 1.2} strokeDasharray={`${sw * 6} ${sw * 2} ${sw * 1.5} ${sw * 2}`} pointerEvents="none" />)}
                          {showAllow && p.piece.allow > 0 && <path d={polyD(p.sew)} fill="none" stroke="#fff" strokeOpacity={0.8} strokeWidth={sw} strokeDasharray={`${sw * 4} ${sw * 3}`} pointerEvents="none" />}
                          <text x={b.x + b.w / 2} y={b.y + b.h / 2 - fs * 0.15} fontSize={fs} textAnchor="middle" dominantBaseline="middle" fill="#fff" stroke="rgba(15,23,42,0.55)" strokeWidth={fs / 14} paintOrder="stroke" pointerEvents="none" fontWeight={700}>{L}</text>
                          <text x={b.x + b.w / 2} y={b.y + b.h / 2 + fs * 0.7} fontSize={fs * 0.36} textAnchor="middle" dominantBaseline="middle" fill="#fff" stroke="rgba(15,23,42,0.55)" strokeWidth={fs / 30} paintOrder="stroke" pointerEvents="none" fontWeight={500}>{sizeCm(fin.w, fin.h)}{p.item.locked ? t(" · ล็อก", " · locked") : ""}</text>
                        </g>
                      );
                    })}
                  </svg>
                  );
                  }}
                </LayStage>
                </div>
                {(fabImg === "wait" || fabImg === "bad") && <div className="pointer-events-none absolute inset-x-0 top-1/2 z-10 -translate-y-1/2 text-center text-sm text-slate-200" role="status">{fabImg === "wait" ? t("กำลังโหลดรูปผ้า…", "Loading the fabric photo…") : t("โหลดรูปผ้าไม่ได้ — ลองเปิดแผนใหม่อีกครั้ง", "Couldn't load the fabric photo — try reopening the plan")}</div>}
                {splitPop && (() => { const sb = doc.bags.find((x) => x.key === splitPop.bag); const sp = sb ? bagPieces(sb, patterns).find((x) => x.id === splitPop.piece) ?? null : null;
                  return <SplitModal open piece={sp} current={sb?.splits?.[splitPop.piece] ?? null} W={W} H={H} onClose={() => setSplitPop(null)}
                    onApply={(s2) => setPieceSplit(splitPop.bag, splitPop.piece, s2)} onMerge={() => setPieceSplit(splitPop.bag, splitPop.piece, null)} />; })()}
                {/* แผงตั้งค่าชิ้น — กล่องลอย ลากย้ายได้ (เต็มจอ = ติดขวาแทน) */}
                {selPlaced && !fsDock && (
                  <PiecePanel key={selPlaced.item.id} p={selPlaced} letter={letters.get(selPlaced.item.id) ?? ""} editable={editable} W={W} H={H} pos={panelPos} onDragStart={dragPanel}
                    onClose={() => setSel(null)} onSetRot={(r) => setItem(selPlaced.item.id, { rot: normRot(r) })} onRotate={rotate} onFlip={flip} onLock={toggleLock}
                    onPos={(x, y) => setItem(selPlaced.item.id, { x, y })} onNote={(n) => setItem(selPlaced.item.id, { note: n || undefined })}
                    canUndo={past.current.length > 0} onUndo={undo} onRemove={() => removeItem(selPlaced.item.id)}
                    {...panelExtra(selPlaced)} />
                )}
                {/* คำแนะนำ — อยู่เหนือแถบซูมของพื้นที่งาน (มุมซ้ายล่าง) */}
                {hintOpen ? (
                  <div className="absolute bottom-12 left-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-md bg-slate-900/60 px-2 py-1 text-[11px] text-white">
                    <span className="hidden md:inline">{fsStage.on || wide ? t("R หมุน 90° · M พลิก · Delete เอาออก · ลูกกลิ้ง ซูม · Space ค้าง/ปุ่มกลางเมาส์ ลากเลื่อน", "R rotate 90° · M flip · Delete remove · wheel zoom · hold Space / middle mouse to pan") : t("R หมุน 90° · M พลิก · Delete เอาออก · Ctrl+ลูกกลิ้ง ซูม · Space ค้าง/ปุ่มกลางเมาส์ ลากเลื่อน", "R rotate 90° · M flip · Delete remove · Ctrl+wheel zoom · hold Space / middle mouse to pan")}</span>
                    <span className="md:hidden">{t("แตะชิ้นเพื่อเลือก แล้วลากด้วยนิ้ว · ถ่าง 2 นิ้ว = ซูม/เลื่อน", "Tap a piece, then drag · pinch to zoom/pan")}</span>
                    <button type="button" onClick={() => setHintOpen(false)} aria-label={t("ซ่อนคำแนะนำ", "Hide tips")} className="rounded px-1 hover:bg-white/20">×</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setHintOpen(true)} aria-label={t("คีย์ลัด", "Shortcuts")} title={t("คีย์ลัด", "Shortcuts")} className="absolute bottom-12 left-3 z-10 h-6 w-6 rounded-full bg-slate-900/60 text-xs text-white hover:bg-slate-900/80">?</button>
                )}
              </div>
              {fsDock && fsView !== "3d" && !(rFold && !selPlaced && !pickPanel && !lightOpen) && <SplitHandle split={rightW} className="flex w-[14px] shrink-0" label={t("ปรับความกว้างแผงขวา", "Resize the right panel")} title={t("ลากเพื่อปรับความกว้าง · ดับเบิลคลิก = ค่าเริ่ม", "Drag to resize · double-click = default")} />}
              {fsDock && (rFold && !selPlaced && !pickPanel && !lightOpen ? (
                <div className="mb-4 mr-3 mt-2 flex w-9 shrink-0 flex-col items-center gap-2 rounded-lg bg-white py-2 text-slate-600">
                  <button type="button" onClick={() => setRFold(false)} title={t("กางแผงขวา", "Expand the right panel")} aria-label={t("กางแผงขวา", "Expand the right panel")} className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-slate-100"><span className="inline-flex rotate-180"><Icon value="i:chevron-right" /></span></button>
                  {editable && <span className="text-xs [writing-mode:vertical-rl]">{t("ยังไม่วาง", "Not placed")} {trayItems.length}</span>}
                </div>
              ) : (
                <div className={`mb-4 mr-3 mt-2 flex ${fsView === "3d" ? "w-[min(420px,40%)]" : "w-[var(--rpw)]"} scrollbar-hide shrink-0 flex-col gap-2 overflow-y-auto`}>
                  {editable && (
                    <div className="rounded-lg bg-white p-2 text-slate-800">
                      <div className="flex items-center gap-1 text-xs font-semibold">{t("ยังไม่วาง", "Not placed")} <span className="text-slate-400">{trayItems.length}</span>
                        <button type="button" onClick={() => { setRFold(true); setSel(null); setLightOpen(false); }} title={t("พับแผงขวา", "Collapse the right panel")} aria-label={t("พับแผงขวา", "Collapse the right panel")} className="ml-auto inline-flex h-6 w-6 items-center justify-center rounded-md font-normal text-slate-500 hover:bg-slate-100"><Icon value="i:chevron-right" /></button>
                      </div>
                      {trayItems.length === 0
                        ? <div className="mt-1 text-[11px] text-emerald-700">{t("วางครบทุกชิ้นแล้ว", "Every piece is placed")}</div>
                        : <>
                            {/* รูปชิ้น + ชื่อข้างล่าง (ลากลงผ้า หรือกดให้วางที่ว่าง) · ชี้ = ไฮไลต์บน 3D */}
                            <div className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5">
                              {trayItems.slice(0, 60).map(({ bag, m, label }) => (
                                <button key={`${bag.key}:${m.piece.id}#${m.copy}`} type="button" onPointerDown={startTrayDrag(bag, m, label)} title={t("ลากลงผ้า หรือกดให้วางที่ว่าง", "Drag onto the fabric, or tap to place in a free spot")}
                                  ref={isPickMiss(bag.key, m.piece.id, m.copy) ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
                                  onPointerEnter={() => peekOn(curB && bag.key === curB.key ? (m.piece.joinOf ?? m.piece.id) : null)} onPointerLeave={() => peekOn(null)}
                                  className={`flex cursor-grab touch-none flex-col items-center gap-1 rounded-md border p-1 text-center text-[11px] leading-tight active:cursor-grabbing ${isPickMiss(bag.key, m.piece.id, m.copy) ? "border-2 border-rose-500 bg-rose-50" : "border-dashed border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/50"}`}>
                                  <PieceThumb piece={m.piece} size={52} color={bag.color} />
                                  <span className="line-clamp-2 w-full break-words">{label}</span>
                                  {doc.bags.length > 1 && <span className="inline-flex items-center gap-1 text-[10px] text-slate-400"><span className="h-2 w-2 rounded-sm" style={{ background: bag.color }} />{bag.label}</span>}
                                </button>
                              ))}
                            </div>
                            <button type="button" onClick={() => { const n = placeAllMissing(); if (n) toast.success(t(`วางให้แล้ว ${n} ชิ้น`, `Placed ${n} pieces`)); }} className="mt-1.5 w-full rounded-md bg-indigo-50 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">{t("วางที่ขาดทั้งหมด", "Place all missing")}</button>
                          </>}
                      {clearBtns && <div className="mt-1.5">{clearBtns}</div>}
                    </div>
                  )}
                  {lightOpen && (
                    <div className="rounded-lg bg-white p-2 text-slate-800">
                      <div className="flex items-center gap-1.5 px-1 text-sm font-semibold"><Icon value="i:sun" className="text-amber-500" /> {t("แสง · โทนสี", "Light · tone")}
                        <button type="button" onClick={() => setLightOpen(false)} aria-label={t("ปิด", "Close")} title={t("ปิด", "Close")} className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-md font-normal text-slate-500 hover:bg-slate-100"><Icon name="x" /></button>
                      </div>
                      <Light3dPanel />
                    </div>
                  )}
                  {selPlaced
                    ? <PiecePanel key={selPlaced.item.id} docked p={selPlaced} letter={letters.get(selPlaced.item.id) ?? ""} editable={editable} W={W} H={H} pos={panelPos} onDragStart={dragPanel}
                        onClose={() => setSel(null)} onSetRot={(r) => setItem(selPlaced.item.id, { rot: normRot(r) })} onRotate={rotate} onFlip={flip} onLock={toggleLock}
                        onPos={(x, y) => setItem(selPlaced.item.id, { x, y })} onNote={(n) => setItem(selPlaced.item.id, { note: n || undefined })}
                        canUndo={past.current.length > 0} onUndo={undo} onRemove={() => removeItem(selPlaced.item.id)}
                        {...panelExtra(selPlaced)} />
                    : pickPanel ?? <>
                      {bagMaterials && <div className="rounded-lg bg-white p-2 text-slate-800">{bagMaterials}</div>}
                      <div className="rounded-lg bg-white/10 p-2 text-[11px] text-slate-300">{t("กดชิ้นบนผ้าหรือบนโมเดล 3D เพื่อตั้งค่าทีละชิ้น", "Tap a piece on the fabric or the 3D model to edit it on its own")}</div></>}
                </div>
              ))}
              </div>
              {trayDrag && <div className="pointer-events-none fixed z-[100] -translate-x-1/2 -translate-y-1/2 rounded-md border border-indigo-400 bg-white px-2 py-1 text-xs text-slate-800 shadow-lg" style={{ left: trayDrag.x, top: trayDrag.y }}>{trayDrag.label}</div>}
            </div>
          </FullscreenStage>

          {/* ── ภาพสรุป / ChatGPT (พับได้) · หน้าลูกค้าไม่มี ── */}
          {!customer && (
          <div className="mx-3 mb-3.5 flex flex-col gap-2 rounded-[10px] bg-white px-3 py-2 md:mx-10">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-[13px]">{t("ภาพสรุป / ChatGPT", "Summary / ChatGPT")}</b>
              <span className="text-xs text-slate-500">{t("โหลดรูป → กด “คำสั่ง” → วางใน ChatGPT → วางรูปที่ได้กลับมา", "Copy images → copy the prompt → paste in ChatGPT → bring the result back here")}</span>
              <button type="button" onClick={() => void editAiStyle()} className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs hover:bg-slate-50"><Icon value="i:sparkles" size={16} /> {t("ตั้งคำสั่งตั้งต้นให้ AI", "Default AI instructions")}</button>
              <button type="button" onClick={() => setGptOpen(!gptOpen)} aria-expanded={gptOpen} className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs hover:bg-slate-50">{gptOpen ? t("พับเก็บ", "Collapse") : t("ขยาย", "Expand")}</button>
            </div>
            {gptOpen && (
              <div className="flex max-h-[30vh] flex-wrap gap-3 overflow-auto">
                {!doc.bags.length && <p className="text-xs text-slate-400">{t("เพิ่มกระเป๋าก่อน แล้วโหลดรูปให้ AI ได้ที่นี่", "Add a bag first, then get AI images here")}</p>}
                {doc.bags.map((b) => (
                  <div key={b.key} className="flex min-w-0 flex-[1_1_300px] items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5">
                    <span className="h-3 w-3 shrink-0 rounded-[3px]" style={{ background: b.color }} />
                    <b className="max-w-[7rem] shrink-0 truncate">{b.label}</b>
                    <GptResults compact bag={b} editable={editable} upload={uploadResult} onChange={(r, msg) => updateBag(b.key, { results: r }, msg)} />
                    <button type="button" onClick={() => setAiPop({ start: doc.bags.findIndex((x) => x.key === b.key) })} disabled={!!busy} title={t("ป๊อปให้ AI: คัดลอกรูปทีละด้าน + คัดลอกคำสั่ง + สีที่ส่ง", "AI helper: copy each side's image + prompt + colours")} className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40">{t("ให้ AI", "AI helper")}</button>
                    {viewsOf(patterns[b.pattern_id]).some((v) => v.regions?.length) && <button type="button" onClick={() => setMockPop({ start: doc.bags.findIndex((x) => x.key === b.key) })} title={t("ภาพจำลอง: ผ้าที่วางจริงบนรูปกระเป๋า (ฟรี)", "Mockup: your placed fabric on the bag photo (free)")} className="shrink-0 rounded-md border border-fuchsia-200 bg-fuchsia-50 px-2 py-1 text-xs text-fuchsia-700 hover:bg-fuchsia-100">{t("ภาพจำลอง", "Mockup")}</button>}
                    <button type="button" onClick={() => setPop3d({ start: doc.bags.findIndex((x) => x.key === b.key) })} title={t("กระเป๋า 3D หมุนได้ ด้วยผ้าที่วางจริง (ฟรี)", "Spinnable 3D bag with your placed fabric (free)")} className="shrink-0 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs text-indigo-700 hover:bg-indigo-100">3D</button>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
        </section>
      </div>

      {askNode}
      <MockupModal open={!!mockPop} bags={doc.bags} start={mockPop?.start ?? 0} customer={!!customer} onClose={() => setMockPop(null)} build={mockupsOf}
        sigOf={(b) => JSON.stringify([placed.filter((x) => x.bag.key === b.key).map((x) => [x.item.id, x.m]), b.fills ?? null, b.groups ?? null])} />
      <Bag3dModal open={!!pop3d} bags={doc.bags} start={pop3d?.start ?? 0} onClose={() => setPop3d(null)} build={build3d} onSave={editable ? save3d : undefined}
        sigOf={(b) => JSON.stringify([placed.filter((x) => x.bag.key === b.key).map((x) => [x.item.id, x.m]), b.fills ?? null, b.groups ?? null, b.hardware ?? null, patterns[b.pattern_id]?.defaults?.model3d?.file ?? null, patterns[b.pattern_id]?.defaults?.model3d?.drape ?? null, patterns[b.pattern_id]?.defaults?.model3d?.close ?? null, showLining])}
        extra={bagsHaveLining ? liningBtn : null} />
      <AiCopyModal guide={!!customer} gen={customer ? { left: aiq?.left ?? null, reason: aiq?.reason ?? null, run: genAi } : undefined} open={!!aiPop} bags={doc.bags} start={aiPop?.start ?? 0} onClose={() => setAiPop(null)}
        build={aiPagesOf} promptOf={promptOf} onDownload={(bs) => void makeJpeg(bs, "ai")}
        sigOf={(b) => JSON.stringify([b.fills ?? null, b.groups ?? null, hardwareOf(b, patterns[b.pattern_id]?.defaults), b.edge ?? null, aiStyle, b.snap3d ?? null])}
        colors={(b) => (
          <div className="space-y-2">
            <BagColorSummary bag={b} pieces={bagPieces(b, patterns)} defaults={patterns[b.pattern_id]?.defaults} groups={gOf(b)} letters={plainLettersOf(b)} />
            {editable && (
              <div className="space-y-1.5 border-t border-slate-200 pt-2">
                <div className="flex flex-wrap items-center gap-2"><span className="w-24 shrink-0 text-xs text-slate-600">{t("อะไหล่", "Hardware")}</span>
                  <HardwareEditor value={hardwareOf(b, patterns[b.pattern_id]?.defaults)} inherited={!b.hardware} onChange={(h) => aiColor(b, { hardware: h ?? undefined }, t(`สีอะไหล่ ${h?.th ?? "ตามแบบตัด"}`, `Hardware ${h?.en ?? "as in the pattern"}`))} /></div>
                <div className="flex flex-wrap items-center gap-2"><span className="w-24 shrink-0 text-xs text-slate-600">{t("สีเพ้นท์ขอบ", "Edge paint")}</span>
                  <HardwareEditor value={b.edge ?? null} set="edge" fallbackEn="edge paint" onChange={(h) => aiColor(b, { edge: h ?? undefined }, h ? t(`สีเพ้นท์ขอบ ${h.th}`, `Edge paint ${h.en}`) : t("ไม่ระบุสีเพ้นท์ขอบ", "No edge paint"))} /></div>
                <p className="text-[11px] text-slate-400">{t("แก้สี = บันทึกลงแผนให้เอง · รูปและคำสั่งสร้างใหม่ตามสี · พลาดกด “ย้อนกลับ”", "Colour changes save to the plan · images and prompt update · press “Undo” if needed")}</p>
              </div>
            )}
          </div>
        )} />
      <BagStyleModal mesh={styleBag ? meshOf(styleBag) : new Set()} noMaterial={!!customer} bag={styleBag} open={!!styleKey && !eyedrop} ro={!editable}
        pieces={styleBag ? bagPieces(styleBag, patterns) : []} defaults={styleBag ? patterns[styleBag.pattern_id]?.defaults : null} groups={styleBag ? gOf(styleBag) : []}
        onClose={() => setStyleKey(null)} onChange={(patch) => styleKey && updateBag(styleKey, patch)}
        onEyedrop={(pid) => { if (styleKey) { setEyedrop({ bag: styleKey, piece: pid }); toast.info(t("กดบนผ้าตรงสีที่ต้องการ", "Tap the fabric on the colour you want")); } }} />
      <AddBagModal base={base} customer={!!customer} open={addBag} onClose={() => setAddBag(false)} onPick={(rows) => { setAddBag(false); void addBags(rows); }} />
      <ConfirmDialog open={cutAsk === "do"} onClose={() => setCutAsk(null)} onConfirm={() => void setCut(true)}
        title={t("ตัดผ้าตามแผนนี้แล้ว?", "Fabric cut with this plan?")} message={<>บันทึกว่าตัดแล้ว {placed.length} ชิ้น ({Math.round(usedArea).toLocaleString("th-TH")} ตร.ซม.) — หักออกจากผ้า “{fabric.name}” · แผนนี้จะล็อกไม่ให้แก้ (ยกเลิกได้ภายหลัง){issues.overlaps.length || issues.outside.length ? <><br /><b className="text-red-600">ยังมีชิ้นทับกัน/ล้นผ้าอยู่</b></> : null}</>} confirmText={t("ตัดแล้ว", "Cut")} />
      <ConfirmDialog open={cutAsk === "undo"} onClose={() => setCutAsk(null)} onConfirm={() => void setCut(false)}
        title={t("ยกเลิก “ตัดแล้ว”?", "Undo “cut”?")} message={t("คืนพื้นที่ผ้าในอัลบั้ม และเปิดให้แก้แผนได้อีกครั้ง", "Returns the fabric area and unlocks the plan")} confirmText={t("ยกเลิกตัดแล้ว", "Undo cut")} />
    </div>
  );
}

/** พื้นที่งานกลาง (WorkStage) ของกระดานผ้า — แยกเป็นลูก เพราะ useWorkStage วัดกล่องตอน mount และกระดานโผล่หลังโหลดแผนเสร็จ */
function LayStage({ opts, children, ...rest }: { opts: Parameters<typeof useWorkStage>[0]; children: (ws: WorkStageState) => ReactNode } & Omit<ComponentProps<typeof WorkStage>, "ws" | "children">) {
  const ws = useWorkStage(opts);
  return <WorkStage ws={ws} {...rest}>{children(ws)}</WorkStage>;
}

/** แผงตั้งค่าชิ้นที่เลือก — กล่องลอยบนผ้า ลากหัวแผงเพื่อย้าย (ตามดีไซน์รูป 1) */
function PiecePanel({ p, letter, editable, W, H, pos, onDragStart, onClose, onSetRot, onRotate, onFlip, onLock, onPos, onNote, canUndo, onUndo, onRemove, tooBig, onSplit, docked, fill, onFill }: {
  /** ติดในแถบขวา (เต็มจอ) แทนกล่องลอย */ docked?: boolean;
  /** ชิ้นนี้ทำจาก (ผ้าลาย / วัสดุ) */ fill?: LayFill; onFill?: (f: LayFill) => void;
  p: ReturnType<typeof placeAll>[number]; letter: string; editable: boolean; W: number; H: number; pos: { r: number; t: number };
  onDragStart: (e: React.PointerEvent) => void; onClose: () => void; onSetRot: (r: number) => void; onRotate: (d: number) => void; onFlip: () => void; onLock: () => void;
  onPos: (x: number, y: number) => void; onNote: (n: string) => void; canUndo: boolean; onUndo: () => void; onRemove: () => void;
  /** ชิ้นยาวเกินผ้า → แนะนำตัดต่อ */ tooBig?: boolean; onSplit?: () => void;
}) {
  const t = useT();
  const { name: colorName } = useColorNames();
  const [note, setNote] = useState(p.item.note ?? "");
  const [rot, setRot] = useState(String(p.item.rot));
  const [fine, setFine] = useState(false);
  const [more, setMore] = useState(!!p.item.note || !!p.piece.joinOf);   // ปุ่มที่ใช้น้อย พับไว้ (มีโน้ต/ตัดต่อแล้ว = เปิดให้เห็น)
  useEffect(() => setRot(String(p.item.rot)), [p.item.rot]);
  const sew = polyBoxOf(p.local.sew);
  const sizeCm = (w: number, h: number) => sizeLabel(w, h).replace("ซม.", t("ซม.", "cm"));
  const locked = !!p.item.locked, can = editable && !locked;
  const btn = "rounded-md border border-slate-300 bg-white py-1.5 text-xs hover:bg-slate-50 disabled:opacity-40";
  const onBtn = "rounded-md border border-indigo-600 bg-indigo-50 py-1.5 text-xs font-semibold text-indigo-600 disabled:opacity-40";
  const iconSm = "inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40";
  return (
    <div className={docked ? "flex flex-col gap-2 rounded-lg bg-white p-2.5 text-slate-800" : "absolute z-20 flex w-[236px] max-w-[calc(100%-1rem)] flex-col gap-2 rounded-xl bg-white p-2.5 text-slate-800 shadow-[0_8px_24px_rgba(15,23,42,0.35)]"}
      style={docked ? undefined : { right: pos.r, top: pos.t }} onPointerDown={(e) => e.stopPropagation()}>
      <div onPointerDown={docked ? undefined : onDragStart} title={docked ? undefined : t("ลากเพื่อย้ายแผง", "Drag to move")} className={`flex select-none items-center gap-1.5 ${docked ? "" : "cursor-grab touch-none active:cursor-grabbing"}`}>
        {!docked && <Icon value="i:grip-vertical" size={14} className="text-slate-400" />}
        <b className="text-sm">{t("ชิ้น", "Piece")} {letter}</b>
        <span className="min-w-0 truncate text-xs text-slate-500" title={`${p.bag.label} · ${t(partLabel(p.piece.part), partLabelEn(p.piece.part))}${p.piece.count > 1 ? ` · ${t("ชิ้นที่", "piece")} ${p.item.copy + 1}/${p.piece.count}` : ""}`}>{p.piece.name}</span>
        <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500 hover:bg-slate-200">×</button>
      </div>
      <div className="flex flex-col gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs">
        <div className="flex justify-between"><span className="text-slate-500">{t("ขนาดสำเร็จ", "Finished size")}</span><b>{sizeCm(sew.w, sew.h)}</b></div>
        <div className="flex justify-between"><span className="text-slate-500">{t("เผื่อเย็บ", "Seam allowance")}</span><b>{p.piece.allow ? t(`${p.piece.allow} ซม. รอบชิ้น`, `${p.piece.allow} cm all round`) : t("ไม่มี", "None")}</b></div>
        <div className="flex justify-between border-t border-dashed border-slate-300 pt-0.5"><span className="text-slate-500">{t("ขนาดตัดจริง", "Cutting size")}</span><b className="text-indigo-600">{sizeCm(p.local.w, p.local.h)}</b></div>
      </div>
      {editable && <>
        {/* หมุนซ้าย/ขวาทีละ 90° แทนปุ่ม 0·90·180·270 (เจ้าของเลือก 2026-12-22 รอบ 7 ข้อ 1) */}
        <div className="flex items-center gap-1.5">
          <button type="button" disabled={locked} onClick={() => onRotate(-90)} title={t("หมุนซ้าย 90°", "Rotate left 90°")} aria-label={t("หมุนซ้าย 90°", "Rotate left 90°")} className={`${btn} inline-flex items-center gap-1 px-2`}><Icon value="i:ve-rotate-left" size={15} />90°</button>
          <span className="min-w-[2.75rem] text-center text-sm font-semibold tabular-nums" title={t("องศาตอนนี้", "Current angle")}>{Math.round(normRot(p.item.rot) * 10) / 10}°</span>
          <button type="button" disabled={locked} onClick={() => onRotate(90)} title={t("หมุนขวา 90°", "Rotate right 90°")} aria-label={t("หมุนขวา 90°", "Rotate right 90°")} className={`${btn} inline-flex items-center gap-1 px-2`}><Icon value="i:ve-rotate-right" size={15} />90°</button>
          <button type="button" disabled={locked} onClick={onFlip} title={t("พลิก (M)", "Flip (M)")} className={`${p.item.flip ? onBtn : btn} ml-auto px-2.5`}>{t("พลิก", "Flip")}</button>
        </div>
        {tooBig && onSplit && !p.piece.joinOf && (
          <button type="button" disabled={locked} onClick={onSplit} className="inline-flex items-center justify-center gap-1 rounded-md border border-amber-300 bg-amber-50 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-40"><Icon value="i:scissors" size={13} />{t("ยาวเกินผ้า · ตัดต่อ", "Too long · split to join")}</button>
        )}
      </>}
      {fill && onFill && (
        <div className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-500">{t("ชิ้นนี้ทำจาก", "Made from")}</span>
          <MadeFrom value={fill} ro={!editable || locked} color={readRecent()[0] ?? "#1f1f1f"} onFabric={() => onFill({ kind: "fabric" })}
            onMaterial={(look) => { if (fill.kind === "plain") { const { group: _g, ...own } = fill; onFill({ ...own, look }); } else { const c = readRecent()[0] ?? "#1f1f1f", n = colorName(c); onFill({ kind: "plain", color: c, ...(n.th ? { th: n.th } : {}), ...(n.en ? { en: n.en } : {}), look }); } }} />
        </div>
      )}
      <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="text-left text-[11px] text-slate-500 hover:text-slate-800">{more ? "▾" : "▸"} {t("เพิ่มเติม (ล็อก · ตัดต่อ · โน้ต · เอาออก)", "More (lock · split · note · remove)")}</button>
      {more && <>
        {editable && <>
          <button type="button" onClick={onLock} className={locked ? onBtn : btn}>{locked ? t("ปลดล็อก", "Unlock") : t("ล็อกชิ้น", "Lock")}</button>
          {onSplit && (p.piece.joinOf
            ? <button type="button" disabled={locked} onClick={onSplit} className={`${btn} inline-flex items-center justify-center gap-1`}><Icon value="i:scissors" size={13} />{t(`ส่วน ${(p.piece.joinIdx ?? 0) + 1}/${p.piece.joinN} · แก้จุดตัด / รวมกลับ`, `Part ${(p.piece.joinIdx ?? 0) + 1}/${p.piece.joinN} · edit cut / merge`)}</button>
            : !tooBig && <button type="button" disabled={locked} onClick={onSplit} className={`${btn} inline-flex items-center justify-center gap-1`}
                title={t("แบ่งชิ้นไว้วางบนผ้าเฉพาะแผนนี้ (ต่อผ้า) — แบบตัดจริงไม่เปลี่ยน", "Split the piece for this plan only (join fabric) — the pattern is unchanged")}>
                <Icon value="i:scissors" size={13} />{t("ตัดต่อ (เฉพาะแผนนี้)", "Split to join (this plan)")}</button>)}
        </>}
        <input disabled={!editable} value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== (p.item.note ?? "") && onNote(note.trim())} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          placeholder={t("โน้ตชิ้นนี้…", "Note for this piece…")} title={t("โน้ตไปอยู่ในคำอธิบาย JPEG", "The note goes into the JPEG description")} className="h-8 w-full rounded-md border border-slate-300 px-2 text-xs placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none" />
        {editable && <div className="flex gap-1">
          <button type="button" disabled={!canUndo} onClick={onUndo} className={`${btn} flex-1`}>{t("ย้อนกลับ", "Undo")}</button>
          <button type="button" disabled={locked} onClick={onRemove} className="flex-1 rounded-md border border-red-200 bg-red-50 py-1.5 text-xs text-red-700 hover:bg-red-100 disabled:opacity-40">{t("เอาออก", "Remove")}</button>
        </div>}
      </>}
      {editable && <>
        {/* ปรับละเอียด (ของเดิม — พับไว้ ไม่ให้แผงรก) */}
        <button type="button" onClick={() => setFine((v) => !v)} aria-expanded={fine} className="text-left text-[11px] text-slate-500 hover:text-slate-800">{fine ? "▾" : "▸"} {t("ปรับละเอียด", "Fine adjust")}</button>
        {fine && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1">
              <button type="button" disabled={!can} className={iconSm} onClick={() => onRotate(-1)} title={t("หมุนซ้าย 1°", "Rotate left 1°")} aria-label={t("หมุนซ้าย 1°", "Rotate left 1°")}><Icon value="i:ve-rotate-left" size={15} /></button>
              <label className="flex items-center gap-0.5 text-[11px] text-slate-600" title={t("พิมพ์องศา", "Type an angle")}>
                <input disabled={!can} inputMode="decimal" value={rot} onChange={(e) => setRot(e.target.value)} onBlur={() => { const v = Number(rot); if (Number.isFinite(v)) onSetRot(v); else setRot(String(p.item.rot)); }} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} className="h-8 w-14 rounded border border-slate-200 px-1 text-center" />°</label>
              <button type="button" disabled={!can} className={iconSm} onClick={() => onRotate(1)} title={t("หมุนขวา 1°", "Rotate right 1°")} aria-label={t("หมุนขวา 1°", "Rotate right 1°")}><Icon value="i:ve-rotate-right" size={15} /></button>
            </div>
            <div className="flex gap-1">
              {([
                ["i:ve-align-left", t("ชิดซ้าย", "Align left"), () => onPos(Math.round((p.item.x - p.box.x) * 100) / 100, p.item.y)],
                ["i:ve-align-right", t("ชิดขวา", "Align right"), () => onPos(Math.round((W - (p.box.x + p.box.w - p.item.x)) * 100) / 100, p.item.y)],
                ["i:ve-align-top", t("ชิดบน", "Align top"), () => onPos(p.item.x, Math.round((p.item.y - p.box.y) * 100) / 100)],
                ["i:ve-align-bottom", t("ชิดล่าง", "Align bottom"), () => onPos(p.item.x, Math.round((H - (p.box.y + p.box.h - p.item.y)) * 100) / 100)],
              ] as const).map(([ic, lbl, go]) => (
                <button key={ic} type="button" disabled={!can} className={iconSm} onClick={go} title={lbl} aria-label={lbl}><Icon value={ic} size={15} /></button>
              ))}
            </div>
            <div className="text-[11px] text-slate-500">{t("อยู่ที่ แนวนอน", "At: across")} {Math.round(p.box.x * 10) / 10}–{Math.round((p.box.x + p.box.w) * 10) / 10} · {t("แนวตั้ง", "down")} {Math.round(p.box.y * 10) / 10}–{Math.round((p.box.y + p.box.h) * 10) / 10} {t("ซม.", "cm")}</div>
          </div>
        )}
      </>}
    </div>
  );
}

const MAX_BAGS = 12;
/** เลขใบถัดไป (ไม่ซ้ำกับใบที่มี แม้เคยเอาใบกลาง ๆ ออก) */
const nextBagNo = (bags: LayBag[]) => Math.max(bags.length, ...bags.map((b) => Number(/^(?:ใบที่|Bag)\s*(\d+)/.exec(b.label)?.[1] ?? 0))) + 1;

/** เลือกแบบตัด (กระเป๋า) เข้าแผน — แตะรูป = เพิ่ม 1 ใบทันที · กด + ใต้รูป = เลือกหลายใบแล้วเพิ่มทีเดียว (ตัด 2 ใบจากผ้าผืนเดียวได้) */
function AddBagModal({ base, customer, open, onClose, onPick }: { base: string; customer: boolean; open: boolean; onClose: () => void; onPick: (rows: { row: PatternRow; size: string }[]) => void }) {
  const t = useT();
  const [rows, setRows] = useState<PatternRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [qty, setQty] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!open) return;
    setQty({}); setErr(null);
    api<PatternRow[]>(`${base}/patterns`).then(setRows).catch((e) => setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")));
  }, [open, base]);
  const shown = (rows ?? []).filter((r) => !q || `${r.code} ${r.name} ${r.parent_code ?? ""} ${r.design_sheet_code ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const total = Object.values(qty).reduce((s, n) => s + n, 0);
  const lines = bagLines(shown);
  const step = (k: string, d: number) => setQty((m) => ({ ...m, [k]: Math.max(0, Math.min(MAX_BAGS, (m[k] ?? 0) + d)) }));
  const confirm = () => onPick(lines.flatMap((l) => Array.from({ length: qty[l.k] ?? 0 }, () => ({ row: l.row, size: l.size }))));
  return (
    <ERPModal open={open} onClose={onClose} title={t("เพิ่มกระเป๋าเข้าแผน", "Add bags to the plan")} size="lg" defaultExpanded={base.startsWith("/api/lay/") ? false : undefined}
      footer={<div className="flex w-full items-center justify-between gap-2">
        {customer ? <span className="text-xs text-slate-500">{t("ไม่เจอแบบที่ต้องการ? ทักพนักงานทาง LINE", "Can't find a bag? Message our staff on LINE")}</span>
          : <Link href={`${HOME}?tab=patterns`} className="text-xs text-indigo-700 hover:underline">{t("ไม่เจอ? ไปสร้างแบบตัดใหม่", "Not here? Create a new pattern")}</Link>}
        <button type="button" disabled={!total} onClick={confirm} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">{t(`เพิ่ม ${total} ใบ`, `Add ${total}`)}</button>
      </div>}>
      {err ? <ErrorState title={err} /> : rows === null ? <LoadingState /> : (
        <div className="space-y-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={customer ? t("ค้นชื่อกระเป๋า", "Search bags") : t("ค้นชื่อ / Parent SKU", "Search name / Parent SKU")} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm" />
          {!shown.length && <p className="text-sm text-slate-500">{q ? t("ไม่พบกระเป๋าที่ค้นหา", "No matching bags") : customer ? t("ยังไม่มีแบบกระเป๋าให้เลือก — ทักพนักงานทาง LINE", "No bags available yet — message our staff on LINE") : t("ยังไม่มีแบบตัด — สร้างที่แท็บ “แบบตัด”", "No patterns yet")}</p>}
          <BagCards lines={lines} customer={customer} qty={qty} hint={t("แตะเพื่อเพิ่ม 1 ใบ", "Tap to add 1 bag")} onPick={(l) => (total ? step(l.k, 1) : onPick([{ row: l.row, size: l.size }]))} onStep={step} />
        </div>
      )}
    </ERPModal>
  );
}

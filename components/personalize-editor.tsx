"use client";

/**
 * PersonalizeEditor — ตั้งค่า "ปั๊มชื่อ" ของรุ่นในร้านหนึ่ง (แท็บ 🛍 เว็บไซต์ ของ Parent SKU · ป๊อป ตั้งค่าสลักชื่อ ใน components/engrave-look)
 *   หน้าตาเต็มจอ (เจ้าของเลือก 2026-12-13 รอบ 3 · แบบ A): ตรงกลางมีแค่รูปไว้จัดตำแหน่ง · ทุกอย่างอยู่แผงขวา
 *     แผงขวาลากเส้นแบ่งปรับกว้างได้ (SplitHandle · จำต่อคน) · แท็บบนแผง: จัดแต่ง / 📷 รูปสลัก (ScrollTabs)
 *     แถบปุ่มลัดหัวข้อ (SectionJumpNav chips): กด = พับหัวข้ออื่น เปิดแค่หัวข้อนั้น · Alt+1…5 · "เปิดทั้งหมด"
 *     fill = เต็มกรอบที่ห่อ (ป๊อปเต็มจอ ERPModal bodyFlush): รูปสูงเต็มกรอบ แผงขวาเลื่อนแยก · ไม่ส่ง = ไหลตามหน้า (แท็บเว็บไซต์) รูปค้างที่
 *   📷 รูปสลัก — การ์ดทุกสี · อัปโหลด/คลังรูป/กลับไปใช้รูปเว็บ · ใช้กับทุกสี · ปุ่มถัดไป (รุ่นที่ยังไม่ได้ตั้งค่า เปิดหน้านี้ก่อน)
 *   🎚 จัดแต่ง — หัวข้อพับ/กางได้ (จำต่อเครื่อง): 1 สีและแบบ · 2 ตำแหน่ง · 3 เอฟเฟกต์ · 4 ตัวอักษร · 5 ฉากพรีวิว
 *     - สีและแบบ: ข้อความตัวอย่าง · พรีวิว จม/เงิน/ทอง · รายการสี = รูปเล็กพร้อมรอยปั๊มจริง (✓ ตรงค่าหลัก / ⚠ ต่าง · กด = ดูสีนั้น)
 *       · ⭐ รูปค่าหลัก = รูปของสีไหน (กดชิปสี · ย้อนกลับได้) · ฉาก · ตั้งค่าแยกสี/กลับไปใช้ค่าหลัก
 *     - บนรูป: ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y) มุมซ้ายบน · ป้ายบอกว่ากำลังดูอะไร มุมขวาบน (กด = ไปหัวข้อสีและแบบ) · แผงซูมมุมขวาล่าง (ถึง 1200% · ปุ่มตา/แป้น H = ซ่อนกรอบ · Space ค้าง = ดูชั่วคราว)
 *     - รูปใหญ่: Ctrl + ล้อเมาส์ = ซูมตรงเมาส์ · ปุ่มกลางเมาส์ลาก = เลื่อนรูป · มือถือ 2 นิ้ว = ซูม · ซูมแล้วลากพื้นที่ว่าง = เลื่อนรูป
 *       แผงซูมลอยมุมรูป: − % + · พอดี · ไปที่จุดปั๊ม · ซ้อนเทียบ (เงาแดงตำแหน่งค่าหลัก + รูปอ้างอิงจาง ๆ) · ล็อกตำแหน่ง
 *       กรอบปรับข้อความที่เลือก: ลากตัวหนังสือ = ย้าย · มุม = ขนาด · ปุ่มกลมด้านบน = หมุน (Shift = ทีละ 15°)
 *       ลากผ่านกลางรูป = ดูดเข้าเส้นกลาง (เส้นชมพู · กด Alt ค้าง = ไม่ดูด) · ปุ่มลูกศร = ขยับ 0.1% (Shift = 1%)
 *       ระหว่างลากข้อความ รูปเล็กในรายการสีไม่วาดใหม่ (อัปเดตตอนปล่อยเมาส์) — ลากลื่น ไม่กระตุก
 *     - หัวข้ออื่น: ตำแหน่ง (Align · ขนาด · เอียง · มุมมอง) · เอฟเฟกต์ (components/personalize-fx-panel —
 *       ชุดสำเร็จรูป + ⭐ ชุดของฉัน + ชั้นแบบ Photoshop + เงาซ้อน) · ตัวอักษร · ฉากพรีวิว
 *   ค่าแยกตามสี (colorOverrides) · ฉากเพิ่ม (scenes) · รูปสลักรายสี (colorImages) — ข้อมูลชุดเดิมทั้งหมด ไม่มีช่องใหม่ในฐานข้อมูล
 * ของกลาง: lib/website-personalize.ts (ชนิดข้อมูล/ตัวกรอง/ตำแหน่ง) · components/personalize-stamp (วาดรอยปั๊ม ตัวเดียวกับเว็บร้าน/ออเดอร์)
 *   MediaUploadField · useHistory (components/design-library/pin-shortcuts) · shortcutKey (แป้นไทย) · toast.undo
 *   📌 จอคอม (ไม่ fill): คอลัมน์รูปค้างที่ตอนเลื่อนหน้า (sticky — กล่องที่ห่อห้ามมี overflow-hidden ดู memory sticky_overflow_gotcha)
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ScrollTabs } from "@/components/scroll-tabs";
import { SectionJumpNav, type JumpSection } from "@/components/section-jump-nav";
import { SplitHandle, useSplitWidth } from "@/components/split-handle";
import { RangeInput } from "@/components/range-input";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { askConfirm } from "@/components/modal/ask-dialog";
import { PersonalizeStampSvg, PZ_FONT } from "@/components/personalize-stamp";
import { PersonalizeFxPanel } from "@/components/personalize-fx-panel";
import { ColorCompareStrip, ColorPhotoPage, PzSection, pzKeyUrl, type PzColor, type PzCompareTile } from "@/components/personalize-editor-parts";
import { useHistory } from "@/components/design-library/pin-shortcuts";
import { PrintPresetMenu } from "@/components/print-presets";
import { applyPersonalizeSetup, ownColourCount, pickPersonalizeSetup, PZ_SETUP_SETS_TABLE } from "@/lib/personalize-setup-sets";
import { shortcutKey } from "@/lib/shortcut-key";
import {
  PERSONALIZE_ALIGNS,
  PERSONALIZE_ALIGN_OFFSET,
  PERSONALIZE_CHARSETS,
  PERSONALIZE_STYLES,
  PERSONALIZE_MAX_SCENES,
  PERSONALIZE_PERSPECTIVE,
  PERSONALIZE_ROTATE_MAX,
  applyColorOverride,
  cleanPersonalizeText,
  makeColorOverride,
  makeScene,
  personalizeGeo,
  parsePersonalizeSymbols,
  personalizeSplitLast,
  personalizeTextPlacement,
  sameAngleImage,
  type PersonalizeAlign,
  type PersonalizeColorPos,
  type PersonalizeConfig,
  type PersonalizeEmbossFx,
  type PersonalizeFoilFx,
  type PersonalizeFoilStyle,
  type PersonalizePosition,
  type PersonalizeScene,
  type PersonalizeStyle,
} from "@/lib/website-personalize";

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
/** ชุดตัวพิเศษแนะนำ (มีในฟอนต์ทั่วไป) */
const SYMBOL_PRESET = "♥ ★ ✦ ∞ ✿ ☺";
/** ซูมสูงสุด 1200% (เจ้าของขอเพิ่มอีก 3 ระดับจาก 600% · 2026-12-13) — ปุ่ม +/− ทีละ ×1.25 */
const ZOOM_MAX = 12;
/** หัวข้อแผงขวา ตามลำดับปุ่มลัด Alt+1…5 */
const SECTION_KEYS = ["view", "pos", "fx", "chars", "scene"] as const;
const SECTIONS_LS = "erp.pzEditor.sections.v2";   // v2 (2026-12-13 เต็มจอ): เพิ่มหัวข้อ "สีและแบบ" — ค่าเดิมไม่มีหัวข้อนี้ เลยเริ่มใหม่

/** เอฟเฟกต์ตัวอักษรแบบ CSS (ใช้ชั่วคราวก่อนวัดขนาดรูปได้ · เหมือน storefront globals.css .pz-fx-*) */
export const PZ_STYLE: Record<PersonalizeStyle, React.CSSProperties> = {
  emboss: { color: "rgba(20,10,0,0.42)", mixBlendMode: "multiply", textShadow: "1px 1px 0 rgba(255,255,255,0.45), -1px -1px 1px rgba(0,0,0,0.55)" },
  silver: { color: "transparent", backgroundImage: "linear-gradient(180deg,#fdfdfd 0%,#c9ccd1 30%,#8e939a 48%,#eef0f2 58%,#a7abb1 78%,#6f747a 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.6))" },
  gold: { color: "transparent", backgroundImage: "linear-gradient(180deg,#fff1b8 0%,#f0cf6a 20%,#b98a2c 44%,#f9e08f 54%,#d4a640 70%,#8f6519 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.65)) drop-shadow(0 0 1px rgba(255,214,120,0.35))" },
};

/** ป้ายอังกฤษของค่าคงที่ใน lib/website-personalize (ไฟล์นั้นคู่กับเว็บร้าน — แปลที่แผงนี้แทน ไม่ต้องแก้ 2 repo) */
const STYLE_EN: Record<PersonalizeStyle, string> = { emboss: "Debossed", silver: "Silver foil", gold: "Gold foil" };
const ALIGN_EN: Record<PersonalizeAlign, string> = { left: "Left", center: "Center", right: "Right" };
const POSITION_EN: Record<PersonalizePosition["key"], [string, string]> = { center: ["ตรงกลาง", "Center"], right: ["มุมขวาล่าง", "Bottom right"], vertical: ["แนวตั้ง", "Vertical"], horizontal: ["แนวนอน", "Horizontal"] };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const typing = (el: EventTarget | null) => {
  const e = el as HTMLElement | null;
  return !!e && !!e.tagName && (e.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(e.tagName));
};
const geoEq = (a: PersonalizeColorPos, b: PersonalizeColorPos) =>
  a.x === b.x && a.y === b.y && a.size === b.size && a.rotate === b.rotate && a.align === b.align && a.skewX === b.skewX && a.skewY === b.skewY && a.scaleX === b.scaleX && a.scaleY === b.scaleY;
/** ตำแหน่งในฉากเพิ่ม: เห็น = เปิดในค่าหลัก + ติ๊กโชว์ในฉาก */
const scenePositions = (positions: PersonalizePosition[], sc: PersonalizeScene): PersonalizePosition[] =>
  positions.map((p) => {
    const sp = sc.positions.find((x) => x.key === p.key);
    return sp ? { ...p, ...personalizeGeo(sp), enabled: p.enabled && sp.show } : { ...p, enabled: false };
  });

type Gesture =
  | { kind: "move"; key: PersonalizePosition["key"]; x0: number; y0: number; px: number; py: number; w: number; h: number; tw: number; off: number }
  | { kind: "size"; key: PersonalizePosition["key"]; size0: number; d0: number; ax: number; ay: number }
  | { kind: "rotate"; key: PersonalizePosition["key"]; rot0: number; a0: number; cx: number; cy: number }
  | { kind: "pan"; sl: number; st: number; px: number; py: number }
  | { kind: "pinch"; d0: number; z0: number };

export function PersonalizeEditor({
  value,
  onChange,
  imageOptions,
  fallbackImageKey,
  colors = [],
  alwaysEdit = false,
  enabledLabel,
  initialSample,
  initialStyle,
  initialPosition,
  fill = false,
  panelTop,
}: {
  value: PersonalizeConfig;
  onChange: (next: PersonalizeConfig) => void;
  /** รูปให้เลือกเป็นฉาก (key + ป้าย) */
  imageOptions: { key: string; label: string }[];
  /** รูปที่เว็บจะใช้เมื่อไม่ได้เลือก (รูปแรกของสินค้า) */
  fallbackImageKey: string | null;
  /** 🎨 สีของรุ่น (SKU ลูก) — id = คีย์ค่าแยกตามสี · imageKey = รูปที่เว็บใช้ตอนเลือกสีนั้น · images = รูปทั้งหมดของสี (ฉากเพิ่มใช้รูปลำดับเดียวกัน) */
  colors?: PzColor[];
  /** ตั้งตำแหน่ง/เอฟเฟกต์ได้แม้ปิดปั๊มชื่อบนเว็บ (งานพิเศษสลักชื่อ › ตั้งค่าสลัก — ดูรูปจริงภายในโดยไม่เปิดให้ลูกค้าปั๊ม) */
  alwaysEdit?: boolean;
  /** ป้ายสวิตช์เปิด/ปิด (ค่าเริ่ม "ปั๊มชื่อได้ (Personalized)") */
  enabledLabel?: string;
  /** ข้อความตัวอย่างตอนเปิด (เช่น ชื่อที่ลูกค้าสั่ง) */
  initialSample?: string;
  initialStyle?: PersonalizeStyle;
  initialPosition?: PersonalizePosition["key"];
  /** เต็มกรอบที่ห่อ (ต้องมีความสูงแน่นอน เช่น ป๊อป ERPModal bodyFlush): รูปสูงเต็มกรอบ · แผงขวาเลื่อนแยก */
  fill?: boolean;
  /** ปุ่มเพิ่มในแถวบนสุดของแผงขวา (เช่น ปุ่มบันทึก) — อยู่หน้าเมนู "ชุดตั้งค่า" · จอเล็กอยู่ใต้แท็บ */
  panelTop?: ReactNode;
}) {
  const t = useT();
  const toast = useToast();

  // ── ขนาดแผง (จัดหน้าตามความกว้างของตัวเอง — ฝังในลิ้นชักแคบก็เป็นแบบมือถือ) ──
  const [rootW, setRootW] = useState(0);
  const rootRo = useRef<ResizeObserver | null>(null);
  const rootEl = useRef<HTMLDivElement | null>(null);
  const setRoot = useCallback((el: HTMLDivElement | null) => {
    rootEl.current = el;
    rootRo.current?.disconnect();
    rootRo.current = null;
    if (!el) return;
    const ro = new ResizeObserver(() => setRootW(el.clientWidth));
    ro.observe(el);
    rootRo.current = ro;
    setRootW(el.clientWidth);
  }, []);
  const wide = rootW >= 860;
  const uid = useId();
  /** ↔ ความกว้างแผงขวา (ลากเส้นแบ่ง · จำต่อคน) */
  const split = useSplitWidth("pz-editor-panel", { min: 320, max: 680, reserve: 380 });

  // ── ค่า + ย้อนกลับ/ทำซ้ำ (แก้ต่อเนื่องภายใน 0.6 วิ เช่น ลากข้อความ/เลื่อนแถบ = 1 ครั้ง) ──
  const valueRef = useRef(value);
  valueRef.current = value;
  const hist = useHistory<PersonalizeConfig>();
  const commit = (next: PersonalizeConfig) => {
    hist.record(valueRef.current);
    valueRef.current = next;
    onChange(next);
  };
  const set = (p: Partial<PersonalizeConfig>) => commit({ ...valueRef.current, ...p });
  const undo = () => {
    const p = hist.undo(valueRef.current);
    if (!p) return;
    valueRef.current = p;
    onChange(p);
  };
  const redo = () => {
    const n = hist.redo(valueRef.current);
    if (!n) return;
    valueRef.current = n;
    onChange(n);
  };

  const configured = !!(Object.keys(value.colorImages).length || value.scenes.length || Object.keys(value.colorOverrides).length || value.enabled);
  const [page, setPage] = useState<"photos" | "arrange">(() => (colors.length && !configured ? "photos" : "arrange"));
  const [preview, setPreview] = useState<PersonalizeStyle>(initialStyle ?? value.styles[0] ?? "emboss");
  const [active, setActive] = useState<PersonalizePosition["key"]>(initialPosition ?? "center");
  const [sample, setSample] = useState(initialSample?.trim() || "YOUR NAME");
  const [symDraft, setSymDraft] = useState<string | null>(null);
  const [open, setOpen] = useState<string[]>(["view", "pos"]);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(SECTIONS_LS) ?? "null");
      if (Array.isArray(raw)) setOpen(raw.filter((x): x is string => typeof x === "string"));
    } catch { /* ค่าเดิมเสีย = ใช้ค่าเริ่ม */ }
  }, []);
  const saveOpen = (next: string[]) => {
    try { localStorage.setItem(SECTIONS_LS, JSON.stringify(next)); } catch { /* เก็บไม่ได้ก็ไม่เป็นไร */ }
  };
  const toggleSection = (k: string) => setOpen((o) => {
    const next = o.includes(k) ? o.filter((x) => x !== k) : [...o, k];
    saveOpen(next);
    return next;
  });
  /** ปุ่มลัด: พับหัวข้ออื่นทั้งหมด เปิดแค่หัวข้อนี้ แล้วเลื่อนให้เห็น */
  const soloSection = (k: string) => {
    setOpen([k]);
    saveOpen([k]);
    requestAnimationFrame(() => document.getElementById(`${uid}-${k}`)?.scrollIntoView({ block: "nearest" }));
  };
  const openAllSections = () => {
    const all = [...SECTION_KEYS];
    setOpen(all);
    saveOpen(all);
  };
  const soloRef = useRef(soloSection);
  soloRef.current = soloSection;

  // ── รูปใหญ่: กรอบดูรูป (viewport) + รูป (stage) ──
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const roRef = useRef<ResizeObserver | null>(null);
  const setStage = useCallback((el: HTMLDivElement | null) => {
    stageRef.current = el;
    roRef.current?.disconnect();
    roRef.current = null;
    if (!el) return;
    const measure = () => setStageSize({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    roRef.current = ro;
    measure();
  }, []);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  zoomRef.current = zoom;
  const [ratio, setRatio] = useState(0);
  const [viewBox, setViewBox] = useState({ w: 0, h: 0, vh: 800 });
  const viewRef = useRef<HTMLDivElement | null>(null);
  const viewRo = useRef<ResizeObserver | null>(null);
  const wheelFn = useRef<(e: WheelEvent) => void>(() => {});
  const wheelOff = useRef<(() => void) | null>(null);
  const setView = useCallback((el: HTMLDivElement | null) => {
    viewRef.current = el;
    viewRo.current?.disconnect();
    viewRo.current = null;
    wheelOff.current?.();
    wheelOff.current = null;
    if (!el) return;
    const measure = () => setViewBox({ w: el.clientWidth, h: el.clientHeight, vh: window.innerHeight });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    viewRo.current = ro;
    measure();
    // Ctrl + ล้อเมาส์ (และนิ้วบีบบนทัชแพด) = ซูม — ต้องเป็นตัวฟังแบบไม่ passive ถึงกันหน้าเว็บซูมได้
    const onWheel = (e: WheelEvent) => wheelFn.current(e);
    el.addEventListener("wheel", onWheel, { passive: false });
    wheelOff.current = () => el.removeEventListener("wheel", onWheel);
  }, []);
  // fill + จอคอม: รูปเต็มความสูงกรอบ (กลางแนวตั้ง) · จอคอมในหน้า: เกือบเต็มจอ (คอลัมน์ค้างที่) · จอเล็ก: ครึ่งจอ
  const fillCanvas = fill && wide;
  const maxH = Math.round(fillCanvas ? Math.max(200, viewBox.h) : wide ? Math.max(260, Math.min(viewBox.vh * 0.8, viewBox.vh - 180)) : viewBox.vh * 0.5);
  const fitW = ratio && viewBox.w ? Math.min(viewBox.w, maxH / ratio) : 0;
  const fitH = fitW ? Math.round(fitW * ratio) : 0;
  const stageW = fitW ? Math.round(fitW * zoom) : 0;
  const stageTop = fillCanvas && ratio && stageW ? Math.max(0, Math.round((viewBox.h - stageW * ratio) / 2)) : 0;
  const [imgW, setImgW] = useState(600);
  /** อ่านขนาดรูป — รูปที่โหลดเสร็จก่อนหน้าเว็บพร้อม (มาจากแคช) ไม่ยิง onLoad → อ่านตอนรูปโผล่ด้วย */
  const readImg = (el: HTMLImageElement | null) => {
    if (!el || !el.complete || !el.naturalWidth) return;
    const r = el.naturalHeight / el.naturalWidth;
    const w = el.clientWidth;
    setRatio((o) => (Math.abs(o - r) < 1e-6 ? o : r));
    setImgW((o) => (o === w ? o : w));
  };

  // ซูมโดยให้จุดใต้เมาส์อยู่ที่เดิม (fx/fy = สัดส่วนบนรูป · cx/cy = ตำแหน่งในกรอบ)
  const zoomAnchor = useRef<{ fx: number; fy: number; cx: number; cy: number } | null>(null);
  const applyAnchor = () => {
    const a = zoomAnchor.current;
    const v = viewRef.current;
    const st = stageRef.current;
    if (!a || !v || !st) return;
    zoomAnchor.current = null;
    v.scrollLeft = st.offsetLeft + a.fx * st.offsetWidth - a.cx;
    v.scrollTop = st.offsetTop + a.fy * st.offsetHeight - a.cy;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useIsoLayoutEffect(applyAnchor, [zoom, stageW]);
  const zoomAt = (next: number, clientX?: number, clientY?: number) => {
    const z = r1(clamp(next, 1, ZOOM_MAX) * 100) / 100;
    const v = viewRef.current;
    const st = stageRef.current;
    if (v && st) {
      const vr = v.getBoundingClientRect();
      const sr = st.getBoundingClientRect();
      const cx = clientX === undefined ? vr.width / 2 : clientX - vr.left;
      const cy = clientY === undefined ? vr.height / 2 : clientY - vr.top;
      zoomAnchor.current = { fx: clamp((vr.left + cx - sr.left) / (sr.width || 1), 0, 1), fy: clamp((vr.top + cy - sr.top) / (sr.height || 1), 0, 1), cx, cy };
    }
    zoomRef.current = z;
    if (z === zoom) applyAnchor();
    else setZoom(z);
  };
  wheelFn.current = (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    zoomAt(zoomRef.current * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY);
  };

  // ── 🎨 สีที่กำลังแก้: null = ค่าหลัก · ov = ค่าแยกของสีนั้น (ไม่มี = ใช้ค่าหลัก → ล็อกช่อง) · eff = ค่าที่ใช้จริง ──
  const [colorTab, setColorTab] = useState<string | null>(null);
  const tabColor = colors.find((c) => c.id === colorTab) ?? null;
  const ov = tabColor ? value.colorOverrides[tabColor.id] : undefined;
  const locked = !!tabColor && !ov;
  const eff = applyColorOverride(value, ov);
  const cur = () => valueRef.current;
  const setOv = (p: Partial<NonNullable<typeof ov>>) => {
    const v = cur();
    const o = tabColor ? v.colorOverrides[tabColor.id] : undefined;
    if (!tabColor || !o) return;
    set({ colorOverrides: { ...v.colorOverrides, [tabColor.id]: { ...o, ...p } } });
  };
  const effNow = () => applyColorOverride(cur(), tabColor ? cur().colorOverrides[tabColor.id] : undefined);
  const setFx = (p: Partial<PersonalizeEmbossFx>) => {
    if (tabColor) setOv({ embossFx: { ...effNow().embossFx, ...p } });
    else set({ embossFx: { ...cur().embossFx, ...p } });
  };
  const setFoil = (style: PersonalizeFoilStyle, p: Partial<PersonalizeFoilFx>) => {
    const e = effNow();
    const foilFx = { ...e.foilFx, [style]: { ...e.foilFx[style], ...p } };
    if (tabColor) setOv({ foilFx });
    else set({ foilFx });
  };
  const makeOwn = () => {
    if (!tabColor) return;
    set({ colorOverrides: { ...cur().colorOverrides, [tabColor.id]: makeColorOverride(cur()) } });
  };
  const backToMain = () => {
    if (!tabColor) return;
    const next = { ...cur().colorOverrides };
    delete next[tabColor.id];
    const prev = cur();
    set({ colorOverrides: next });
    toast.undo(t(`สี "${tabColor.label}" กลับไปใช้ค่าหลักแล้ว`, `"${tabColor.label}" now follows main settings`), () => commit({ ...cur(), colorOverrides: prev.colorOverrides }));
  };
  const svgStamp = stageSize.w > 0 && stageSize.h > 0;
  const previewFoil = preview === "emboss" ? null : eff.foilFx[preview];

  // ── 🖼 ฉากพรีวิว: null = ฉากหลัก · ฉากเพิ่ม = ตำแหน่งของฉากนั้น (ใช้ร่วมทุกสี) ──
  const [sceneId, setSceneId] = useState<string | null>(null);
  const scene = value.scenes.find((x) => x.id === sceneId) ?? null;
  const sceneNo = scene ? value.scenes.indexOf(scene) + 2 : 1;
  const posLocked = !scene && locked;
  const stagePositions: PersonalizePosition[] = scene ? scenePositions(eff.positions, scene) : eff.positions;
  const setScene = (p: Partial<PersonalizeScene>) => {
    const v = cur();
    if (scene) set({ scenes: v.scenes.map((x) => (x.id === scene.id ? { ...x, ...p } : x)) });
  };
  // 📷 รูปสลักรายสี — ย้อนกลับได้ (ปุ่มในแจ้งผล) · ย้อนเฉพาะรูปสลัก ไม่ทับค่าที่แก้ต่อหลังจากนั้น
  const [photoId, setPhotoId] = useState<string | null>(null);
  const setColorImages = (next: Record<string, string>, msg: string) => {
    const prev = cur().colorImages;
    set({ colorImages: next });
    toast.undo(msg, () => commit({ ...cur(), colorImages: prev }));
  };
  /** รูปสลักที่อัปโหลดเองเป็นตัวเลือกรูปฉากด้วย (อยู่บนสุด) */
  const ownOptions = colors
    .filter((c) => value.colorImages[c.id])
    .map((c) => ({ key: value.colorImages[c.id], label: t(`${c.label} · รูปสลัก (อัปโหลดเอง)`, `${c.label} · own engraving photo`) }))
    .filter((o, i, a) => a.findIndex((x) => x.key === o.key) === i);
  const imgOpts = [...ownOptions, ...imageOptions.filter((o) => !ownOptions.some((x) => x.key === o.key))];
  const addScene = () => {
    const v = cur();
    const used = new Set([v.imageKey ?? fallbackImageKey, ...v.scenes.map((x) => x.imageKey)]);
    const img = imgOpts.find((o) => !used.has(o.key))?.key ?? imgOpts[0]?.key;
    if (!img || v.scenes.length >= PERSONALIZE_MAX_SCENES) return;
    const sc = makeScene(v, img);
    set({ scenes: [...v.scenes, sc] });
    setSceneId(sc.id);
    if (!open.includes("scene")) toggleSection("scene");
  };
  const removeScene = async () => {
    if (!scene) return;
    const name = scene.label || t(`ฉาก ${sceneNo}`, `Scene ${sceneNo}`);
    if (!(await askConfirm({ title: t(`ลบ "${name}"?`, `Delete "${name}"?`), message: t("ตำแหน่งที่ตั้งไว้ในฉากนี้จะหายไป (กดย้อนกลับได้ · มีผลเมื่อกดบันทึก)", "Positions set in this scene will be removed (undo is available · applies on save)"), variant: "danger", confirmText: t("ลบฉาก", "Delete scene") }))) return;
    const prev = cur().scenes;
    set({ scenes: prev.filter((x) => x.id !== scene.id) });
    setSceneId(null);
    toast.undo(t(`ลบ "${name}" แล้ว`, `Deleted "${name}"`), () => commit({ ...cur(), scenes: prev }));
  };

  /** สีที่มีรูปสลักของตัวเอง → ฉากหลักใช้รูปนั้น (แท็บสี · รุ่นสีเดียว) */
  const ownStage = (tabColor && value.colorImages[tabColor.id]) || (colors.length === 1 ? value.colorImages[colors[0].id] : undefined);
  /** ตำแหน่ง: เปิด/ปิด + ชื่อ = ใช้ร่วมทุกสี (ค่าหลัก) · x/y/ขนาด/เอียง/จัดชิด = ของแท็บที่เปิด (สีที่แยกค่า หรือค่าหลัก) */
  const setPos = (key: PersonalizePosition["key"], p: Partial<PersonalizePosition>) => {
    const { enabled, label, ...geo } = p;
    const v = cur();
    if (scene) {
      const sc = v.scenes.find((x) => x.id === scene.id);
      if (sc) setScene({ positions: sc.positions.map((x) => (x.key === key ? { ...x, ...geo, ...(enabled !== undefined ? { show: enabled } : {}) } : x)) });
      return;
    }
    if (enabled !== undefined || label !== undefined) {
      if (tabColor) return;
      set({ positions: v.positions.map((x) => (x.key === key ? { ...x, ...(enabled !== undefined ? { enabled } : {}), ...(label !== undefined ? { label } : {}) } : x)) });
    }
    if (!Object.keys(geo).length || locked) return;
    const v2 = cur();
    const o = tabColor ? v2.colorOverrides[tabColor.id] : undefined;
    if (tabColor && o) setOv({ positions: o.positions.map((x) => (x.key === key ? { ...x, ...geo } : x)) });
    else if (!tabColor) set({ positions: v2.positions.map((x) => (x.key === key ? { ...x, ...geo } : x)) });
  };
  // ฉากเพิ่ม + แท็บสี = รูปลำดับเดียวกันของสีนั้น (เหมือนที่เว็บร้านสลับให้ลูกค้า)
  const imagesOf = (c: PzColor) => ({ images: c.images?.length ? c.images : c.imageKey ? [c.imageKey] : [] });
  const imageKey = scene
    ? scene.colors.length
      ? scene.imageKey
      : sameAngleImage(scene.imageKey, colors.map(imagesOf), tabColor ? imagesOf(tabColor) : null)
    : ownStage || (tabColor?.imageKey ?? value.imageKey ?? fallbackImageKey);
  /** ฉากนี้โชว์กับสีของแท็บที่เปิดไหม (ไม่ได้เลือกสี/ไม่จำกัดสี = โชว์) */
  const sceneForColor = (sc: PersonalizeScene, id: string | null) => !id || !sc.colors.length || sc.colors.includes(id);
  const shown = cleanPersonalizeText(sample, value) ?? "YOUR NAME";
  const [head, last] = personalizeSplitLast(shown);
  /** ชื่อตำแหน่ง: ยังเป็นชื่อเริ่มต้น = แปลตามภาษา · ตั้งชื่อเองแล้ว = ตามที่ตั้ง */
  const posName = (p: PersonalizePosition) => (p.label === POSITION_EN[p.key][0] ? t(POSITION_EN[p.key][0], POSITION_EN[p.key][1]) : p.label);
  const styleName = (s: { value: PersonalizeStyle; label: string }) => t(s.label, STYLE_EN[s.value]);

  // ── ข้อความบนรูป: วัดความกว้าง · จัดชิด ──
  const textRefs = useRef<Partial<Record<PersonalizePosition["key"], HTMLDivElement | null>>>({});
  /** ความกว้างข้อความเป็น % ของรูป (ก่อนหมุน) */
  const textW = (key: PersonalizePosition["key"]) => {
    const el = textRefs.current[key];
    const sw = stageRef.current?.clientWidth ?? 0;
    return el && sw ? (el.offsetWidth / sw) * 100 : 0;
  };
  /** เปลี่ยนการจัด → ขยับจุดยึดให้ข้อความตัวอย่างอยู่ที่เดิม (ไม่กระโดด) */
  const setAlign = (p: PersonalizePosition, align: PersonalizeAlign) => {
    const x = r1(clamp(p.x + (PERSONALIZE_ALIGN_OFFSET[align] - PERSONALIZE_ALIGN_OFFSET[p.align]) * textW(p.key), 0, 100));
    setPos(p.key, { align, x });
  };

  // ── 🔒 ล็อกตำแหน่ง · ซ้อนเทียบ ──
  const [lockPos, setLockPos] = useState(false);
  const canDrag = !posLocked && !lockPos;
  // ── 👁 ซ่อนกรอบ (กรอบเลือก · จุดจับ · จุดยึด) ให้เห็นรอยปั๊มชัด — ยังลากย้ายได้ · ปุ่ม/แป้น H = สลับ · กด Space ค้าง = ดูชั่วคราว ──
  const [hideFrame, setHideFrame] = useState(false);
  const [peek, setPeek] = useState(false);
  const peekRef = useRef(false);
  const frameOff = hideFrame || peek;
  const [overlayPanel, setOverlayPanel] = useState(false);
  const [ghostOn, setGhostOn] = useState(false);
  const [refImg, setRefImg] = useState<string | null>(null);
  const [refOpacity, setRefOpacity] = useState(40);
  const refOptions = [
    { key: value.imageKey ?? fallbackImageKey, label: t("⭐ รูปฉากหลัก (ค่าหลัก)", "⭐ Main scene photo") },
    ...colors.map((c) => ({ key: value.colorImages[c.id] ?? c.imageKey, label: c.label })),
  ].filter((o): o is { key: string; label: string } => !!o.key).filter((o, i, a) => a.findIndex((x) => x.key === o.key) === i);

  // ── จับลาก: ย้าย/ขนาด/หมุนข้อความ · เลื่อนรูป · 2 นิ้วซูม ──
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const [guides, setGuides] = useState({ v: false, h: false });
  const pinchStart = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return;
    gesture.current = { kind: "pinch", d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, z0: zoomRef.current };
    setGuides({ v: false, h: false });
  };
  const onViewDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const v = viewRef.current;
    const st = stageRef.current;
    if (!v || !st) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { v.setPointerCapture(e.pointerId); } catch { /* ตัวชี้หายไปแล้ว */ }
    v.focus({ preventScroll: true });
    if (pointers.current.size === 2) { pinchStart(); return; }
    if (pointers.current.size > 2) return;
    const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-pz]");
    if (hit && e.button === 0) {
      const key = hit.dataset.pzKey as PersonalizePosition["key"];
      const p = stagePositions.find((x) => x.key === key && x.enabled);
      if (p) {
        setActive(key);
        if (!canDrag) return;
        e.preventDefault();
        const sr = st.getBoundingClientRect();
        if (hit.dataset.pz === "size") {
          const ax = sr.left + (sr.width * p.x) / 100;
          const ay = sr.top + (sr.height * p.y) / 100;
          gesture.current = { kind: "size", key, size0: p.size, d0: Math.hypot(e.clientX - ax, e.clientY - ay) || 1, ax, ay };
        } else if (hit.dataset.pz === "rotate") {
          const tr = textRefs.current[key]?.getBoundingClientRect();
          const cx = tr ? tr.left + tr.width / 2 : sr.left + (sr.width * p.x) / 100;
          const cy = tr ? tr.top + tr.height / 2 : sr.top + (sr.height * p.y) / 100;
          gesture.current = { kind: "rotate", key, rot0: p.rotate, a0: Math.atan2(e.clientY - cy, e.clientX - cx), cx, cy };
        } else {
          gesture.current = { kind: "move", key, x0: p.x, y0: p.y, px: e.clientX, py: e.clientY, w: sr.width || 1, h: sr.height || 1, tw: textW(key), off: PERSONALIZE_ALIGN_OFFSET[p.align] };
        }
        return;
      }
    }
    if (e.button === 0 || e.button === 1) {
      e.preventDefault();
      gesture.current = { kind: "pan", sl: v.scrollLeft, st: v.scrollTop, px: e.clientX, py: e.clientY };
    }
  };
  const onViewMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const v = viewRef.current;
    if (!g || !v) return;
    if (g.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      zoomAt((g.z0 * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0, (a.x + b.x) / 2, (a.y + b.y) / 2);
    } else if (g.kind === "pan") {
      v.scrollLeft = g.sl - (e.clientX - g.px);
      v.scrollTop = g.st - (e.clientY - g.py);
    } else if (g.kind === "move") {
      let x = g.x0 + ((e.clientX - g.px) / g.w) * 100;
      let y = g.y0 + ((e.clientY - g.py) / g.h) * 100;
      let sv = false;
      let sh = false;
      if (!e.altKey) {
        // ดูดเข้าเส้นกลาง: กึ่งกลางตัวหนังสือ (ไม่ใช่จุดยึด) ห่างเส้นกลางไม่เกิน 6px
        const shift = (0.5 - g.off) * g.tw;
        if (Math.abs(x + shift - 50) < (6 / g.w) * 100) { x = 50 - shift; sv = true; }
        if (Math.abs(y - 50) < (6 / g.h) * 100) { y = 50; sh = true; }
      }
      setGuides((o) => (o.v === sv && o.h === sh ? o : { v: sv, h: sh }));
      setPos(g.key, { x: r1(clamp(x, 0, 100)), y: r1(clamp(y, 0, 100)) });
    } else if (g.kind === "size") {
      setPos(g.key, { size: r1(clamp((g.size0 * Math.hypot(e.clientX - g.ax, e.clientY - g.ay)) / g.d0, 1, 30)) });
    } else if (g.kind === "rotate") {
      let deg = g.rot0 + ((Math.atan2(e.clientY - g.cy, e.clientX - g.cx) - g.a0) * 180) / Math.PI;
      deg = ((deg + 540) % 360) - 180;
      deg = e.shiftKey ? Math.round(deg / 15) * 15 : Math.abs(deg) < 2 ? 0 : Math.round(deg);
      setPos(g.key, { rotate: clamp(deg, -PERSONALIZE_ROTATE_MAX, PERSONALIZE_ROTATE_MAX) });
    }
  };
  const onViewUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    if (gesture.current?.kind === "pinch" && pointers.current.size === 1) gesture.current = null;
    if (!pointers.current.size) {
      gesture.current = null;
      setGuides({ v: false, h: false });
    }
  };

  /** 🎯 ไปที่จุดปั๊ม: ซูมอย่างน้อย 250% แล้ววางกึ่งกลางตัวหนังสือไว้กลางกรอบ */
  const focusStamp = () => {
    const v = viewRef.current;
    const p = stagePositions.find((x) => x.enabled && x.key === active) ?? stagePositions.find((x) => x.enabled);
    if (!v || !p) return;
    zoomAnchor.current = { fx: clamp((p.x + (0.5 - PERSONALIZE_ALIGN_OFFSET[p.align]) * textW(p.key)) / 100, 0, 1), fy: clamp(p.y / 100, 0, 1), cx: v.clientWidth / 2, cy: v.clientHeight / 2 };
    const z = Math.max(zoomRef.current, 2.5);
    zoomRef.current = z;
    if (z === zoom) applyAnchor();
    else setZoom(z);
  };

  // ── ปุ่มลัด: Ctrl+Z / Ctrl+Y (Ctrl+Shift+Z) · ลูกศร = ขยับข้อความ ──
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (typing(e.target)) return;
    const k = shortcutKey(e.nativeEvent);
    if (e.ctrlKey || e.metaKey) {
      if (e.altKey) return;
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
      return;
    }
    if (page !== "arrange" || e.altKey) return;
    const dir = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[k];
    if (!dir) return;
    const p = stagePositions.find((x) => x.key === active && x.enabled);
    if (!p || !canDrag) return;
    e.preventDefault();
    const step = e.shiftKey ? 1 : 0.1;
    setPos(active, { x: r1(clamp(p.x + dir[0] * step, 0, 100)), y: r1(clamp(p.y + dir[1] * step, 0, 100)) });
  };

  const chip = (on: boolean) => `px-2.5 py-1 rounded-full border text-xs ${on ? "border-orange-500 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:border-slate-400"}`;
  const pillBtn = (on = false) => `flex h-7 w-7 items-center justify-center rounded-full disabled:opacity-30 ${on ? "bg-orange-500 text-white" : "text-slate-600 hover:bg-slate-100"}`;
  const editing = value.enabled || alwaysEdit;
  const hasPhotos = colors.length > 0;
  const ownCount = colors.filter((c) => value.colorImages[c.id]).length;

  // ── แถบเทียบทุกสี ──
  const mainPositions = value.positions.filter((p) => p.enabled);
  const tiles: PzCompareTile[] = colors.length > 1
    ? [
        {
          id: null,
          label: t("ค่าหลัก", "Main"),
          imageKey: scene ? scene.imageKey : value.imageKey ?? fallbackImageKey,
          positions: (scene ? scenePositions(value.positions, scene) : value.positions).filter((p) => p.enabled),
          embossFx: value.embossFx,
          foil: preview === "emboss" ? null : value.foilFx[preview],
          status: scene ? null : "main",
        },
        ...colors.map((c): PzCompareTile => {
          const o = value.colorOverrides[c.id];
          const e = applyColorOverride(value, o);
          const pos = (scene ? scenePositions(e.positions, scene) : e.positions).filter((p) => p.enabled);
          const img = scene
            ? scene.colors.length ? scene.imageKey : sameAngleImage(scene.imageKey, colors.map(imagesOf), imagesOf(c))
            : value.colorImages[c.id] || c.imageKey || value.imageKey || fallbackImageKey;
          const same = !o || mainPositions.every((m) => { const q = e.positions.find((x) => x.key === m.key); return !q || geoEq(personalizeGeo(m), personalizeGeo(q)); });
          return {
            id: c.id,
            label: c.label,
            imageKey: img,
            positions: pos,
            embossFx: e.embossFx,
            foil: preview === "emboss" ? null : e.foilFx[preview],
            status: scene ? null : same ? "same" : "diff",
            hidden: scene ? !sceneForColor(scene, c.id) : false,
          };
        }),
      ]
    : [];

  const pickColor = (id: string | null) => {
    setColorTab(id);
    if (id) setPhotoId(id);
  };
  // ลากลื่น: ระหว่างลาก/ย่อ/หมุนข้อความ รูปเล็กในรายการสีใช้ชุดเดิม (ไม่วาดรอยปั๊มใหม่ทุกครั้งที่ขยับ) — ปล่อยเมาส์แล้วค่อยอัปเดต
  //   ชุดที่ "ขึ้นจอแล้ว" เก็บหลังวาดเสร็จ (layout effect) → ระหว่างลากส่งชุดเดิมเป๊ะ ColorCompareStrip (memo) เลยข้ามการวาด
  const frozen = useRef<{ tiles: PzCompareTile[]; text: string } | null>(null);
  const dragKind = gesture.current?.kind;
  const stripData = frozen.current && (dragKind === "move" || dragKind === "size" || dragKind === "rotate") ? frozen.current : { tiles, text: shown };
  useIsoLayoutEffect(() => { frozen.current = stripData; });
  const pickRef = useRef(pickColor);
  pickRef.current = pickColor;
  const onPickTile = useCallback((id: string | null) => pickRef.current(id), []);

  // ⭐ รูปค่าหลัก = รูปของสีไหน (ตำแหน่งที่ตั้งบนรูปค่าหลักจะตรงกับรูปสีนั้นพอดี)
  const colorPhoto = (c: PzColor) => value.colorImages[c.id] || c.imageKey || null;
  const mainKey = value.imageKey ?? fallbackImageKey;
  const mainFrom = mainKey ? colors.find((c) => colorPhoto(c) === mainKey) ?? null : null;
  const mainLabel = mainFrom
    ? t(`รูปสี "${mainFrom.label}"`, `"${mainFrom.label}" photo`)
    : value.imageKey ? t("รูปอื่น (เลือกในหัวข้อฉาก)", "Other photo (set in Scene)") : t("รูปแรกของสินค้า (อัตโนมัติ)", "Product's first photo (auto)");
  const setMainPhoto = (c: PzColor) => {
    const k = colorPhoto(c);
    if (!k || k === value.imageKey) return;
    const prev = value.imageKey;
    set({ imageKey: k });
    toast.undo(t(`รูปค่าหลักใช้รูปสี "${c.label}" แล้ว`, `Main photo now uses "${c.label}"`), () => commit({ ...valueRef.current, imageKey: prev }));
  };
  /** ป้ายมุมซ้ายล่างของรูป: กำลังดูอะไรอยู่ */
  const viewingLabel = scene
    ? t(`ฉาก: ${scene.label || `ฉาก ${sceneNo}`}`, `Scene: ${scene.label || `Scene ${sceneNo}`}`)
    : tabColor
      ? value.colorOverrides[tabColor.id] ? t(`สี ${tabColor.label} · ตั้งค่าแยก`, `${tabColor.label} · own settings`) : t(`สี ${tabColor.label} · ตามค่าหลัก`, `${tabColor.label} · follows main`)
      : t("⭐ ค่าหลัก (ทุกสี)", "⭐ Main (all colours)");

  /* ───────────── หัว: เปิด/ปิด · จำนวนตัว · แบบที่ให้เลือก ───────────── */
  const header = (
    <div className="flex items-center gap-x-4 gap-y-2 flex-wrap">
      <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
        <button type="button" role="switch" aria-checked={value.enabled} onClick={() => set({ enabled: !value.enabled })} className={`relative w-10 h-6 rounded-full transition-colors ${value.enabled ? "bg-emerald-500" : "bg-slate-300"}`}>
          <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${value.enabled ? "translate-x-4" : ""}`} />
        </button>
        {enabledLabel ?? t("ปั๊มชื่อได้ (Personalized)", "Personalization on")}
      </label>
      <label className="text-xs text-slate-600 flex items-center gap-1.5">
        {t("สูงสุด", "Max")}
        <input type="number" min={1} max={30} value={value.maxChars} onChange={(e) => set({ maxChars: Math.min(30, Math.max(1, Number(e.target.value) || 10)) })} className="w-14 rounded-lg border border-slate-300 px-2 py-1 text-xs text-right" />
        {t("ตัวอักษร", "characters")}
      </label>
      <div className="flex items-center gap-1.5 flex-wrap text-xs text-slate-600">
        {t("แบบที่ให้เลือก:", "Styles offered:")}
        {PERSONALIZE_STYLES.map((s) => {
          const on = value.styles.includes(s.value);
          return (
            <button key={s.value} type="button" onClick={() => set({ styles: on ? value.styles.filter((x) => x !== s.value) : [...value.styles, s.value] })} className={chip(on)}>
              {on ? "✓ " : ""}{styleName(s)}
            </button>
          );
        })}
      </div>
    </div>
  );

  /* ───────────── แท็บบนแผงขวา: จัดแต่ง / รูปสลัก ───────────── */
  const pageTabs = hasPhotos && (
    <ScrollTabs
      items={[
        { key: "arrange", label: t("จัดแต่ง", "Arrange"), icon: "adjustments-horizontal" },
        { key: "photos", label: t("รูปสลัก", "Photos"), icon: "photo", count: `${ownCount}/${colors.length}` },
      ]}
      activeKey={page}
      onChange={(k) => setPage(k === "photos" ? "photos" : "arrange")}
      ariaLabel={t("ขั้นตอนตั้งค่าสลักชื่อ", "Engraving setup steps")}
    />
  );

  /* ───────────── แถบปุ่มลัดหัวข้อ: กด = พับหัวข้ออื่น เปิดแค่หัวข้อนั้น · Alt+1…5 ───────────── */
  const sectionMeta = ([
    { id: "view", label: t("สีและแบบ", "Colours & style"), tone: "amber" },
    { id: "pos", label: t("ตำแหน่ง", "Position"), tone: "blue" },
    { id: "fx", label: t("เอฟเฟกต์", "Effects"), tone: "violet" },
    { id: "chars", label: t("ตัวอักษร", "Characters"), tone: "teal" },
    { id: "scene", label: t("ฉาก", "Scene"), tone: "slate" },
  ] satisfies JumpSection[]).map((s, i) => ({ ...s, kbd: String(i + 1), title: t(`เปิดแค่หัวข้อนี้ (Alt+${i + 1})`, `Open only this section (Alt+${i + 1})`) }));
  // Alt+1…5 ทั้งหน้าต่าง (ไม่ต้องคลิกแผงก่อน) — แผงซ่อนอยู่ / โฟกัสอยู่ในป๊อปอื่นที่ซ้อนบน = ไม่ทำ · e.code = ใช้ได้แม้แป้นไทย
  useEffect(() => {
    if (page !== "arrange" || !editing) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const m = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
      const el = rootEl.current;
      if (!m || !el || !el.isConnected || el.offsetParent === null) return;
      const act = document.activeElement as HTMLElement | null;
      const pop = act?.closest("[data-erp-modal]");
      if (pop && !pop.contains(el)) return;
      e.preventDefault();
      soloRef.current(SECTION_KEYS[Number(m[1]) - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [page, editing]);
  // H = สลับซ่อนกรอบ · Space ค้าง = ซ่อนชั่วคราว (ปล่อยแล้วกลับ) — ทั้งหน้าต่าง · ข้ามตอนพิมพ์ในช่อง / ป๊อปอื่นซ้อนบน · e.code = ใช้ได้แม้แป้นไทย
  useEffect(() => {
    if (page !== "arrange" || !editing) return;
    const mine = (e: KeyboardEvent) => {
      const el = rootEl.current;
      if (!el || !el.isConnected || el.offsetParent === null || typing(e.target)) return false;
      const pop = (document.activeElement as HTMLElement | null)?.closest("[data-erp-modal]");
      return !(pop && !pop.contains(el));
    };
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !mine(e)) return;
      if (e.code === "KeyH" && !e.repeat) { e.preventDefault(); setHideFrame((h) => !h); }
      else if (e.code === "Space") { e.preventDefault(); if (!e.repeat) { peekRef.current = true; setPeek(true); } }
    };
    // ปล่อย Space: กันปุ่มที่โฟกัสค้างอยู่ถูกกด (ปุ่มกดตอนปล่อย Space)
    const onUp = (e: KeyboardEvent) => { if (e.code === "Space" && peekRef.current) { e.preventDefault(); peekRef.current = false; setPeek(false); } };
    const off = () => { peekRef.current = false; setPeek(false); };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", off);
    return () => { window.removeEventListener("keydown", onDown); window.removeEventListener("keyup", onUp); window.removeEventListener("blur", off); off(); };
  }, [page, editing]);
  // 📦 ชุดตั้งค่าทั้งหมด (ตำแหน่ง+เอฟเฟกต์ 3 แบบ+ตัวอักษร) — กดใช้ผ่าน commit = Ctrl+Z ย้อนได้ · ค่าผูกรุ่น (รูป/ค่าแยกสี) ไม่เปลี่ยน
  const applySetup = (cfg: Record<string, unknown>) => {
    const prev = valueRef.current;
    const own = ownColourCount(prev);
    commit(applyPersonalizeSetup(prev, cfg));
    toast.undo(own
      ? t(`ใช้ชุดตั้งค่าแล้ว — ${own} สีที่ตั้งแยกไว้ยังเป็นค่าเดิม · อย่าลืมกดบันทึก`, `Setup set applied — ${own} separately-set colour(s) keep their own values · remember to save`)
      : t("ใช้ชุดตั้งค่าแล้ว · อย่าลืมกดบันทึก", "Setup set applied · remember to save"), () => commit(prev));
  };
  const topRow = (
    <div className="flex flex-wrap items-center gap-2">
      {panelTop}
      <PrintPresetMenu tableId={PZ_SETUP_SETS_TABLE} label={t("ชุดตั้งค่า", "Setup set")} triggerClassName="!h-8 !text-xs"
        placeholder={t("เช่น กระเป๋าบัตร มุมล่างขวา", "e.g. Card wallet, bottom right")}
        emptyHint={t("ยังไม่มีชุด — ตั้งตำแหน่ง/เอฟเฟกต์ให้พอใจ แล้วกด \"บันทึกเป็นแบบใหม่\" ไว้ใช้กับรุ่นอื่น (เก็บตำแหน่ง ขนาด เอฟเฟกต์ทั้ง 3 แบบ และตัวอักษร · ไม่เก็บรูป)", "No sets yet — set positions/effects, then press \"Save as new\" to reuse on other models (keeps positions, size, all 3 effects and characters · not photos)")}
        getConfig={() => pickPersonalizeSetup(valueRef.current)} onApply={applySetup} />
    </div>
  );
  const jumpBar = (
    <div className="flex items-center gap-1.5">
      <SectionJumpNav variant="chips" className="min-w-0 flex-1" sections={sectionMeta} activeId={open.length === 1 ? open[0] : ""} onJump={soloSection} />
      <button type="button" onClick={openAllSections} className="h-7 shrink-0 rounded-full border border-slate-200 bg-white px-2.5 text-xs text-slate-600 hover:border-slate-400" title={t("กางทุกหัวข้อ", "Expand every section")}>
        {t("เปิดทั้งหมด", "Open all")}
      </button>
    </div>
  );

  /* ───────────── หัวข้อ 1 สีและแบบ: ข้อความตัวอย่าง · พรีวิวแบบ · รายการสี · ⭐ รูปค่าหลัก · ฉาก · ตั้งค่าแยกสี ───────────── */
  const viewSection = (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <input value={sample} onChange={(e) => setSample(e.target.value)} aria-label={t("ข้อความตัวอย่าง", "Sample text")} title={t("ข้อความตัวอย่าง", "Sample text")} placeholder={t("ข้อความตัวอย่าง", "Sample text")}
          className="h-8 min-w-[8rem] flex-1 rounded-lg border border-slate-300 px-2 text-xs" style={{ fontFamily: PZ_FONT }} />
        <div className="flex items-center gap-1">
          {PERSONALIZE_STYLES.filter((s) => value.styles.includes(s.value)).map((s) => (
            <button key={s.value} type="button" onClick={() => setPreview(s.value)} className={chip(preview === s.value)}>{styleName(s)}</button>
          ))}
        </div>
      </div>
      {tiles.length > 0 && (
        <ColorCompareStrip tiles={stripData.tiles} activeId={colorTab} onPick={onPickTile} text={stripData.text} letterSpacing={value.letterSpacing} sceneMode={!!scene} wrap />
      )}
      {colors.length > 0 && !scene && (
        <div className="space-y-1 rounded-lg bg-slate-50 p-2">
          <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
            <Icon name="star" className="h-3.5 w-3.5 text-amber-500" />
            <span className="font-medium text-slate-700">{t("รูปค่าหลัก", "Main photo")}</span>
            <span>= {mainLabel}</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {colors.map((c) => {
              const k = colorPhoto(c);
              const on = mainFrom?.id === c.id;
              return (
                <button key={c.id} type="button" disabled={!k} onClick={() => setMainPhoto(c)} aria-pressed={on}
                  title={t(`ใช้รูปสี "${c.label}" เป็นรูปค่าหลัก`, `Use the "${c.label}" photo as the main photo`)}
                  className={`flex items-center gap-1 rounded-full border bg-white py-0.5 pl-0.5 pr-2 text-[11px] disabled:opacity-40 ${on ? "border-orange-500 text-orange-700 ring-1 ring-orange-200" : "border-slate-200 text-slate-600 hover:border-slate-400"}`}>
                  {k ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pzKeyUrl(k, 80)} alt="" className="h-5 w-5 rounded-full object-cover" />
                  ) : <span className="h-5 w-5 rounded-full bg-slate-100" />}
                  {c.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-400">{t("ตั้งตำแหน่งบนรูปค่าหลัก = ตรงกับรูปสีนั้นพอดี · เปลี่ยนแล้วกดย้อนกลับได้", "Positions set on the main photo line up exactly with that colour · undo is available")}</p>
        </div>
      )}
      {/* 🖼 ฉากพรีวิว — ฉากหลัก + รูปมุมอื่นที่ลูกค้ากดดูรอยปั๊มได้ */}
      <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
        {t("ฉาก:", "Scene:")}
        <button type="button" onClick={() => setSceneId(null)} className={chip(!scene)}>{t("⭐ ฉากหลัก", "⭐ Main scene")}</button>
        {value.scenes.map((sc, i) => (
          <button key={sc.id} type="button" onClick={() => setSceneId(sc.id)} className={`${chip(scene?.id === sc.id)} inline-flex items-center gap-1.5 ${sceneForColor(sc, tabColor?.id ?? null) ? "" : "opacity-40"}`}
            title={sceneForColor(sc, tabColor?.id ?? null) ? undefined : t(`ฉากนี้ไม่โชว์กับสี "${tabColor?.label}"`, `This scene isn't shown for "${tabColor?.label}"`)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pzKeyUrl(sc.imageKey, 80)} alt="" className="w-4 h-4 rounded object-cover" />
            {sc.label || t(`ฉาก ${i + 2}`, `Scene ${i + 2}`)}
          </button>
        ))}
        {value.scenes.length < PERSONALIZE_MAX_SCENES && imgOpts.length > 0 && (
          <button type="button" onClick={addScene} className="text-orange-600 hover:underline" title={t("เพิ่มรูปมุมอื่นให้ลูกค้าดูรอยปั๊ม (ตั้งตำแหน่งแยกต่อรูป)", "Add another angle for customers to see the stamp (positions set per photo)")}>
            {t("+ เพิ่มฉาก", "+ Add scene")}
          </button>
        )}
      </div>
      {/* แถบสีที่กำลังแก้ */}
      {tabColor && !scene && (
        <div className={`flex items-center gap-2 flex-wrap rounded-lg px-2 py-1.5 text-xs ${ov ? "bg-amber-50" : "bg-slate-50"}`}>
          <span className="font-medium text-slate-700">{tabColor.label}</span>
          {ov ? (
            <>
              <span className="rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-700">{t("ตั้งค่าแยกของสีนี้", "Own settings")}</span>
              <span className="text-slate-500">{t("ตำแหน่ง + เอฟเฟกต์ของสีนี้เอง", "this colour's own position + effects")}</span>
              <button type="button" onClick={backToMain} className="ml-auto text-orange-600 hover:underline">{t("↺ กลับไปใช้ค่าหลัก", "↺ Back to main settings")}</button>
            </>
          ) : (
            <>
              <span className="text-slate-500">{t("ตามค่าหลัก (แก้ค่าหลักแล้วสีนี้เปลี่ยนตาม)", "Follows main settings")}</span>
              <button type="button" onClick={makeOwn} className="ml-auto rounded-full bg-orange-500 px-2.5 py-0.5 text-white hover:bg-orange-600">{t("ตั้งค่าแยกสีนี้", "Separate this colour")}</button>
            </>
          )}
        </div>
      )}
    </div>
  );

  const canvas = (
    <div className={`relative ${fillCanvas ? "h-full" : ""}`}>
      <div
        ref={setView}
        tabIndex={0}
        onPointerDown={onViewDown}
        onPointerMove={onViewMove}
        onPointerUp={onViewUp}
        onPointerCancel={onViewUp}
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}
        onAuxClick={(e) => e.preventDefault()}
        className="relative overflow-auto overscroll-contain rounded-xl bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-orange-300"
        style={{ height: fillCanvas ? "100%" : fitH || undefined, maxHeight: fillCanvas ? undefined : maxH, touchAction: "none", cursor: zoom > 1 ? "grab" : undefined }}
        aria-label={t("รูปพรีวิว — ลากข้อความเพื่อย้าย · Ctrl + ล้อเมาส์ = ซูม", "Preview — drag the text to move · Ctrl + wheel = zoom")}
      >
        <div ref={setStage} className="relative select-none mx-auto" style={{ width: stageW ? `${stageW}px` : "100%", marginTop: stageTop || undefined }}>
          {imageKey ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={pzKeyUrl(imageKey)}
              alt=""
              draggable={false}
              className="block w-full h-auto pointer-events-none"
              ref={readImg}
              onLoad={(e) => readImg(e.currentTarget)}
            />
          ) : (
            <div className="aspect-square flex items-center justify-center text-sm text-slate-400">{t("ยังไม่มีรูปสินค้า", "No product photo yet")}</div>
          )}
          {/* รูปอ้างอิงจาง ๆ (ซ้อนเทียบ) */}
          {refImg && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={pzKeyUrl(refImg)} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-fill" style={{ opacity: refOpacity / 100 }} />
          )}
          {/* 🎚 วาดด้วย SVG ตัวเดียวกับเว็บร้าน (ของกลาง components/personalize-stamp) */}
          {svgStamp && (
            <PersonalizeStampSvg w={stageSize.w} h={stageSize.h} positions={stagePositions.filter((p) => p.enabled)} text={shown} letterSpacing={value.letterSpacing} embossFx={eff.embossFx} foil={previewFoil} />
          )}
          {/* เงาตำแหน่งค่าหลัก (สีแดง) — เทียบว่าสีนี้ขยับไปจากค่าหลักเท่าไร */}
          {ghostOn && !scene && mainPositions.map((p) => (
            <div key={`ghost-${p.key}`} className="pointer-events-none absolute whitespace-nowrap leading-none rounded outline outline-1 outline-dashed outline-red-500"
              style={{ ...personalizeTextPlacement(p), padding: "0.1em 0", fontFamily: PZ_FONT, letterSpacing: `${value.letterSpacing}em`, fontSize: `${((stageSize.w || imgW) * p.size) / 100}px`, color: "rgba(239,68,68,0.55)" }}>
              {head}<span style={{ letterSpacing: 0 }}>{last}</span>
            </div>
          ))}
          {/* ข้อความที่ลากได้ (มองไม่เห็น — ตัวจริงวาดใน SVG) + กรอบปรับ */}
          {stagePositions.filter((p) => p.enabled).map((p) => {
            const sel = active === p.key;
            return (
              <div
                key={p.key}
                data-pz="move"
                data-pz-key={p.key}
                ref={(el) => { textRefs.current[p.key] = el; }}
                title={canDrag ? t(`${posName(p)} — ลากเพื่อย้าย`, `${posName(p)} — drag to move`) : posName(p)}
                className={`absolute whitespace-nowrap leading-none ${canDrag ? "cursor-move" : "cursor-pointer"} ${frameOff ? "" : sel ? "outline outline-1 outline-orange-500" : "hover:outline hover:outline-1 hover:outline-dashed hover:outline-orange-300"}`}
                style={{
                  ...personalizeTextPlacement(p),
                  padding: "0.1em 0",
                  fontFamily: PZ_FONT,
                  letterSpacing: `${value.letterSpacing}em`,
                  fontSize: `${((stageSize.w || imgW) * p.size) / 100}px`,
                  ...(svgStamp ? { color: "transparent" } : PZ_STYLE[preview]),
                }}
              >
                {head}
                <span style={{ letterSpacing: 0 }}>{last}</span>
                {sel && canDrag && !frameOff && (
                  <>
                    {(["-left-1.5 -top-1.5 cursor-nwse-resize", "-right-1.5 -top-1.5 cursor-nesw-resize", "-left-1.5 -bottom-1.5 cursor-nesw-resize", "-right-1.5 -bottom-1.5 cursor-nwse-resize"] as const).map((c) => (
                      <span key={c} data-pz="size" data-pz-key={p.key} className={`absolute ${c} h-3 w-3 rounded-sm border border-orange-500 bg-white after:absolute after:-inset-2 after:content-['']`} />
                    ))}
                    <span className="pointer-events-none absolute left-1/2 -top-5 h-4 w-px -translate-x-1/2 bg-orange-500" />
                    <span data-pz="rotate" data-pz-key={p.key} title={t("ลากเพื่อหมุน (Shift = ทีละ 15°)", "Drag to rotate (Shift = 15° steps)")}
                      className="absolute left-1/2 -top-8 h-3.5 w-3.5 -translate-x-1/2 rounded-full border border-orange-500 bg-white cursor-grab after:absolute after:-inset-2 after:content-['']" />
                  </>
                )}
              </div>
            );
          })}
          {/* จุดยึดของตำแหน่งที่กำลังแก้ (ข้อความเริ่ม/กลาง/จบที่จุดนี้ตามการจัด) */}
          {!frameOff && stagePositions.filter((p) => p.enabled && p.key === active).map((p) => (
            <span key={`dot-${p.key}`} className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-orange-500 ring-2 ring-white pointer-events-none" style={{ left: `${p.x}%`, top: `${p.y}%` }} />
          ))}
          {/* เส้นกลาง (ตอนดูดเข้ากลาง) */}
          {guides.v && <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-fuchsia-500" />}
          {guides.h && <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-fuchsia-500" />}
        </div>
      </div>

      {/* ย้อนกลับ / ทำซ้ำ ลอยมุมซ้ายบน */}
      <div className="absolute left-2 top-2 z-10 flex items-center gap-0.5 rounded-full border border-slate-200 bg-white/95 px-1 py-0.5 shadow-md backdrop-blur">
        <button type="button" onClick={undo} disabled={!hist.canUndo()} className={pillBtn()} title={t("ย้อนกลับ (Ctrl+Z)", "Undo (Ctrl+Z)")} aria-label={t("ย้อนกลับ", "Undo")}><Icon name="arrow-back-up" className="h-4 w-4" /></button>
        <button type="button" onClick={redo} disabled={!hist.canRedo()} className={pillBtn()} title={t("ทำซ้ำ (Ctrl+Y)", "Redo (Ctrl+Y)")} aria-label={t("ทำซ้ำ", "Redo")}><Icon name="arrow-forward-up" className="h-4 w-4" /></button>
      </div>
      {/* กำลังดูอะไรอยู่ มุมขวาบน (มุมล่างมีแผงซูม) — กด = เปิดหัวข้อสีและแบบ */}
      <button type="button" onClick={() => soloSection("view")} title={t("เปลี่ยนสี / ฉาก (Alt+1)", "Change colour / scene (Alt+1)")}
        className={`absolute right-2 top-2 z-10 flex max-w-[60%] items-center gap-1 rounded-full border bg-white/95 px-2.5 py-1 text-[11px] shadow-md backdrop-blur ${tabColor && !value.colorOverrides[tabColor.id] && !scene ? "border-slate-200 text-slate-500" : "border-orange-300 text-orange-700"}`}>
        <span className="truncate">{viewingLabel}</span>
        <Icon name="chevron-down" className="h-3 w-3 shrink-0" />
      </button>
      {/* ซ่อนกรอบอยู่ — บอกวิธีเอากลับ (จอคอม = มุมซ้ายล่าง · จอเล็ก = เหนือแผงซูมที่กินเกือบเต็มแถวล่าง) */}
      {hideFrame && (
        <button type="button" onClick={() => setHideFrame(false)} className={`absolute ${wide ? "bottom-2" : "bottom-11"} left-2 z-10 rounded-full border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] text-slate-600 shadow-md backdrop-blur hover:text-orange-600`}>
          {t("ซ่อนกรอบอยู่ · กด H หรือกดตรงนี้เพื่อโชว์", "Frame hidden · press H or click here to show")}
        </button>
      )}
      {/* แผงซ้อนเทียบ */}
      {overlayPanel && (
        <div className="absolute bottom-12 right-2 z-20 w-64 space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 text-xs shadow-lg">
          <div className="flex items-center justify-between">
            <span className="font-medium text-slate-700">{t("ซ้อนเทียบ", "Overlay compare")}</span>
            <button type="button" onClick={() => setOverlayPanel(false)} className="text-slate-400 hover:text-slate-700" aria-label={t("ปิด", "Close")}>×</button>
          </div>
          <label className={`flex items-start gap-2 ${scene ? "opacity-50" : ""}`}>
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-red-500" checked={ghostOn} disabled={!!scene} onChange={(e) => setGhostOn(e.target.checked)} />
            <span>
              {t("เงาแดง = ตำแหน่งของค่าหลัก", "Red ghost = main positions")}
              <span className="block text-[11px] text-slate-400">{scene ? t("ใช้ได้เฉพาะฉากหลัก", "Main scene only") : t("เห็นว่าสีนี้ขยับไปจากค่าหลักเท่าไร", "See how far this colour moved from main")}</span>
            </span>
          </label>
          <label className="block space-y-1">
            <span className="text-slate-600">{t("รูปอ้างอิงจาง ๆ", "Faded reference photo")}</span>
            <select value={refImg ?? ""} onChange={(e) => setRefImg(e.target.value || null)} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs">
              <option value="">{t("— ไม่ซ้อน —", "— None —")}</option>
              {refOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </label>
          {refImg && <RangeInput label={<span className="text-[11px] text-slate-500">{t("ความจาง", "Opacity")}</span>} min={10} max={90} step={5} unit="%" value={refOpacity} onChange={(v) => setRefOpacity(clamp(Math.round(v), 10, 90))} />}
        </div>
      )}

      {/* แผงซูมลอย */}
      <div className="absolute bottom-2 right-2 z-10 flex items-center gap-0.5 rounded-full border border-slate-200 bg-white/95 px-1 py-0.5 shadow-md backdrop-blur">
        <button type="button" onClick={() => zoomAt(zoom / 1.25)} disabled={zoom <= 1} className={pillBtn()} title={t("ซูมออก", "Zoom out")} aria-label={t("ซูมออก", "Zoom out")}><Icon name="minus" className="h-4 w-4" /></button>
        <button type="button" onClick={() => zoomAt(1)} className="min-w-[44px] text-[11px] tabular-nums text-slate-600 hover:text-orange-600" title={t("กด = พอดีกรอบ · Ctrl + ล้อเมาส์ = ซูมตรงเมาส์", "Click = fit · Ctrl + wheel = zoom at cursor")}>{Math.round(zoom * 100)}%</button>
        <button type="button" onClick={() => zoomAt(zoom * 1.25)} disabled={zoom >= ZOOM_MAX} className={pillBtn()} title={t("ซูมเข้า", "Zoom in")} aria-label={t("ซูมเข้า", "Zoom in")}><Icon name="plus" className="h-4 w-4" /></button>
        <span className="mx-0.5 h-4 w-px bg-slate-200" />
        <button type="button" onClick={() => setHideFrame((h) => !h)} aria-pressed={hideFrame} className={pillBtn(hideFrame)}
          title={hideFrame ? t("โชว์กรอบ (H)", "Show frame (H)") : t("ซ่อนกรอบ ดูรอยปั๊มชัด ๆ (H · กด Space ค้าง = ดูชั่วคราว)", "Hide frame for a clean look (H · hold Space = peek)")}
          aria-label={hideFrame ? t("โชว์กรอบ", "Show frame") : t("ซ่อนกรอบ", "Hide frame")}>
          <Icon name={hideFrame ? "eye-off" : "eye"} className="h-4 w-4" />
        </button>
        <button type="button" onClick={() => zoomAt(1)} className={pillBtn()} title={t("พอดีกรอบ", "Fit")} aria-label={t("พอดีกรอบ", "Fit")}><Icon name="maximize" className="h-4 w-4" /></button>
        <button type="button" onClick={focusStamp} className={pillBtn()} title={t("ไปที่จุดปั๊ม", "Go to stamp")} aria-label={t("ไปที่จุดปั๊ม", "Go to stamp")}><Icon name="target" className="h-4 w-4" /></button>
        <button type="button" onClick={() => setOverlayPanel((o) => !o)} className={pillBtn(ghostOn || !!refImg)} title={t("ซ้อนเทียบ (เงาค่าหลัก / รูปอ้างอิง)", "Overlay compare (main ghost / reference photo)")} aria-label={t("ซ้อนเทียบ", "Overlay compare")}><Icon name="stack-2" className="h-4 w-4" /></button>
        <button type="button" onClick={() => setLockPos((l) => !l)} className={pillBtn(lockPos)} title={lockPos ? t("ปลดล็อกตำแหน่ง", "Unlock positions") : t("ล็อกตำแหน่ง (กันลากพลาด)", "Lock positions (no accidental drags)")} aria-label={lockPos ? t("ปลดล็อกตำแหน่ง", "Unlock positions") : t("ล็อกตำแหน่ง", "Lock positions")}>
          <Icon name={lockPos ? "lock" : "lock-open"} className="h-4 w-4" />
        </button>
      </div>
    </div>
  );

  /* ───────────── แผงขวา: ตำแหน่ง / เอฟเฟกต์ / ตัวอักษร / ฉาก ───────────── */
  const positionList = stagePositions.filter((p) => !scene || value.positions.find((m) => m.key === p.key)?.enabled);
  const posSection = (
    <fieldset disabled={posLocked} className={`min-w-0 space-y-2 ${posLocked ? "opacity-60" : ""}`}>
      {posLocked && <p className="text-[11px] text-slate-500">{t("สีนี้ตามค่าหลัก — กด \"ตั้งค่าแยกสีนี้\" ด้านบนก่อนถึงจะแก้ได้", "This colour follows main — press \"Separate this colour\" above to edit")}</p>}
      {positionList.map((p) => {
        const isShown = scene ? !!scene.positions.find((x) => x.key === p.key)?.show : p.enabled;
        const persp = !!(p.skewX || p.skewY || p.scaleX !== 100 || p.scaleY !== 100);
        return (
          <div key={p.key} className={`rounded-lg border p-2 space-y-1.5 ${active === p.key ? "border-orange-300 bg-orange-50/40" : "border-slate-200"}`} onClick={() => setActive(p.key)}>
            <div className="flex items-center gap-2">
              <input type="checkbox" className="w-4 h-4 accent-orange-500" checked={isShown} disabled={!scene && !!tabColor} onChange={(e) => setPos(p.key, { enabled: e.target.checked })}
                title={scene ? t("โชว์รอยปั๊มตำแหน่งนี้ในฉากนี้ (ไม่เห็นในรูปนี้ = เอาติ๊กออก)", "Show this position's stamp in this scene (not visible in this photo = untick)") : tabColor ? t("เปิด/ปิดตำแหน่ง แก้ที่ค่าหลัก (ใช้ร่วมทุกสี)", "Turn positions on/off in Main (shared by all colours)") : t("ให้ลูกค้าเลือกตำแหน่งนี้ได้", "Let customers pick this position")} />
              <input value={p.label} disabled={!!tabColor || !!scene} onChange={(e) => setPos(p.key, { label: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-50" placeholder={t(POSITION_EN[p.key][0], POSITION_EN[p.key][1])} title={t("ชื่อตำแหน่งที่ลูกค้าเห็นบนเว็บ", "Position name customers see on the web shop")} />
              <input value={p.label_en ?? ""} disabled={!!tabColor || !!scene} onChange={(e) => setPos(p.key, { label_en: e.target.value.slice(0, 40) })} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-50" placeholder={`EN: ${POSITION_EN[p.key][1]}`} aria-label={t("ชื่อตำแหน่งภาษาอังกฤษ", "English position name")} title={t(`ชื่อที่ลูกค้าเห็นตอนเว็บเป็นภาษาอังกฤษ (ว่าง = ${POSITION_EN[p.key][1]})`, `Name customers see on the English web shop (empty = ${POSITION_EN[p.key][1]})`)} />
              {scene && <span className="text-[11px] text-sky-600 whitespace-nowrap">{isShown ? t("โชว์ในฉากนี้", "Shown here") : t("ไม่โชว์", "Hidden here")}</span>}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500">
              <span>Align</span>
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
                {PERSONALIZE_ALIGNS.map((a) => (
                  <button key={a.value} type="button" onClick={(e) => { e.stopPropagation(); setActive(p.key); setAlign(p, a.value); }} title={t(a.label, ALIGN_EN[a.value])} aria-label={t(a.label, ALIGN_EN[a.value])}
                    className={`flex h-6 w-7 items-center justify-center rounded-md ${p.align === a.value ? "bg-orange-500 text-white" : "text-slate-500 hover:bg-slate-100"}`}>
                    <Icon name={`align-${a.value}`} className="h-4 w-4" />
                  </button>
                ))}
              </div>
              <span className="ml-auto tabular-nums text-slate-400">x {p.x}% · y {p.y}%</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <RangeInput label={<span className="text-[11px] text-slate-500">{t("ขนาด (% ของรูป)", "Size (% of photo)")}</span>} min={1} max={20} step={0.5} hardMax={30} unit="%" value={p.size} onChange={(v) => setPos(p.key, { size: clamp(v, 1, 30) })} />
              <RangeInput label={<span className="text-[11px] text-slate-500">{t("หมุน", "Rotate")}</span>} min={-PERSONALIZE_ROTATE_MAX} max={PERSONALIZE_ROTATE_MAX} step={1} hardMin={-PERSONALIZE_ROTATE_MAX} hardMax={PERSONALIZE_ROTATE_MAX} unit="°" value={p.rotate} onChange={(v) => setPos(p.key, { rotate: clamp(Math.round(v), -PERSONALIZE_ROTATE_MAX, PERSONALIZE_ROTATE_MAX) })} />
            </div>
            {/* 📐 มุมมอง — รูปถ่ายเฉียง/วางเอียง: รอยปั๊มเอียง + บีบตามผิวกระเป๋า */}
            <details className="rounded-md border border-slate-100 px-2 py-1" open={persp}>
              <summary className="cursor-pointer text-[11px] text-slate-500 flex items-center justify-between gap-2">
                <span>{t("มุมมอง (รูปถ่ายเฉียง)", "Perspective (angled photo)")}{persp ? <span className="ml-1 rounded-full bg-sky-100 px-1.5 text-[10px] text-sky-700">{t("ปรับแล้ว", "Adjusted")}</span> : null}</span>
                {persp && (
                  <button type="button" onClick={(e) => { e.preventDefault(); setPos(p.key, { skewX: 0, skewY: 0, scaleX: 100, scaleY: 100 }); }} className="text-[11px] text-orange-600 hover:underline">{t("↺ ไม่เอียง", "↺ Reset")}</button>
                )}
              </summary>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <RangeInput label={<span className="text-[11px] text-slate-500">{t("เอียงแนวนอน", "Horizontal skew")}</span>} min={PERSONALIZE_PERSPECTIVE.skewX[0]} max={PERSONALIZE_PERSPECTIVE.skewX[1]} step={1} unit="°" value={p.skewX} onChange={(v) => setPos(p.key, { skewX: Math.round(v) })} />
                <RangeInput label={<span className="text-[11px] text-slate-500">{t("เอียงแนวตั้ง", "Vertical skew")}</span>} min={PERSONALIZE_PERSPECTIVE.skewY[0]} max={PERSONALIZE_PERSPECTIVE.skewY[1]} step={1} unit="°" value={p.skewY} onChange={(v) => setPos(p.key, { skewY: Math.round(v) })} />
                <RangeInput label={<span className="text-[11px] text-slate-500">{t("ความกว้าง (บีบ/ยืด)", "Width (squeeze/stretch)")}</span>} min={PERSONALIZE_PERSPECTIVE.scaleX[0]} max={PERSONALIZE_PERSPECTIVE.scaleX[1]} step={1} unit="%" value={p.scaleX} onChange={(v) => setPos(p.key, { scaleX: Math.round(v) })} />
                <RangeInput label={<span className="text-[11px] text-slate-500">{t("ความสูง (บีบ/ยืด)", "Height (squeeze/stretch)")}</span>} min={PERSONALIZE_PERSPECTIVE.scaleY[0]} max={PERSONALIZE_PERSPECTIVE.scaleY[1]} step={1} unit="%" value={p.scaleY} onChange={(v) => setPos(p.key, { scaleY: Math.round(v) })} />
              </div>
            </details>
          </div>
        );
      })}
      <p className="text-[11px] text-slate-400">{t("จุดสีส้ม = จุดยึด · ชิดขวา = ชื่อยาวขึ้นงอกไปทางซ้าย ปลายชื่ออยู่ที่จุดเสมอ · ลูกค้าเลือกได้เฉพาะตำแหน่งที่ติ๊ก", "Orange dot = anchor · right-aligned = longer names grow left, ending at the dot · customers can only pick ticked positions")}</p>
    </fieldset>
  );

  const charSection = (
    <fieldset disabled={!!tabColor} className={`min-w-0 space-y-2 ${tabColor ? "opacity-60" : ""}`}>
      {tabColor && <p className="text-[11px] text-slate-500">{t("ตัวอักษรใช้ร่วมทุกสี — แก้ที่ ⭐ ค่าหลัก", "Characters are shared by all colours — edit them in ⭐ Main")}</p>}
      <RangeInput label={<span className="text-[11px] text-slate-500">{t("ความห่างตัวอักษร", "Letter spacing")}</span>} min={0} max={0.5} step={0.01} unit="em" value={value.letterSpacing} onChange={(v) => set({ letterSpacing: clamp(v, 0, 0.5) })} />
      <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
        {t("ปั๊มได้:", "Allowed:")}
        {PERSONALIZE_CHARSETS.map((c) => {
          const on = value.charset[c.key];
          return (
            <button key={c.key} type="button" onClick={() => set({ charset: { ...value.charset, [c.key]: !on } })} className={chip(on)}>
              {on ? "✓ " : ""}{t(c.label, c.labelEn)}
            </button>
          );
        })}
      </div>
      <label className="flex items-center gap-2 text-[11px] text-slate-600">
        <input type="checkbox" className="w-4 h-4 accent-orange-500" checked={value.autoUpper} onChange={(e) => set({ autoUpper: e.target.checked })} />
        {t("เปลี่ยนเป็นตัวพิมพ์ใหญ่ให้อัตโนมัติ (ลูกค้าพิมพ์ ann → ANN)", "Auto capitalise (customer types ann → ANN)")}
      </label>
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">{t("ตัวพิเศษ (ลูกค้ากดเลือกจากปุ่ม \"ตัวพิเศษ\")", "Symbols (customers pick them from the \"Symbols\" button)")}</span>
          {!value.symbols.length && (
            <button type="button" onClick={() => set({ symbols: parsePersonalizeSymbols(SYMBOL_PRESET) })} className="text-[11px] text-orange-600 hover:underline">
              {t("ใส่ชุดแนะนำ", "Use suggested set")} {SYMBOL_PRESET}
            </button>
          )}
        </div>
        <input
          value={symDraft ?? value.symbols.join(" ")}
          onChange={(e) => setSymDraft(e.target.value)}
          onBlur={() => {
            if (symDraft !== null) set({ symbols: parsePersonalizeSymbols(symDraft) });
            setSymDraft(null);
          }}
          placeholder={t("พิมพ์หรือวาง เช่น ♥ ★ ✦", "Type or paste, e.g. ♥ ★ ✦")}
          className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 text-sm"
          style={{ fontFamily: PZ_FONT }}
        />
        <p className="text-[11px] text-slate-400 mt-1">{t("ตัวละ 1 ตัวอักษร · สูงสุด 24 ตัว · ใส่เฉพาะตัวที่โรงงานมีบล็อกปั๊ม · ตัวที่ไม่ได้ติ๊ก/ไม่ได้ใส่ ลูกค้าจะพิมพ์ไม่ได้และขึ้นเตือน", "1 character each · up to 24 · only symbols the factory has stamps for · anything not ticked/added can't be typed by customers and shows a warning")}</p>
      </div>
    </fieldset>
  );

  const sceneSection = scene ? (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input value={scene.label} onChange={(e) => setScene({ label: e.target.value.slice(0, 40) })} placeholder={t(`ชื่อฉาก เช่น มุมข้าง (ว่าง = ฉาก ${sceneNo})`, `Scene name, e.g. side view (empty = Scene ${sceneNo})`)} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
        <button type="button" onClick={removeScene} className="inline-flex items-center gap-1 text-[11px] text-red-600 hover:underline"><Icon name="trash" className="h-3.5 w-3.5" />{t("ลบฉาก", "Delete scene")}</button>
      </div>
      <select value={scene.imageKey} onChange={(e) => e.target.value && setScene({ imageKey: e.target.value })} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs">
        {!imgOpts.some((o) => o.key === scene.imageKey) && <option value={scene.imageKey}>{t("รูปที่เลือกไว้ (ไม่อยู่ในรายการแล้ว)", "Chosen photo (no longer in the list)")}</option>}
        {imgOpts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      {colors.length > 1 && (
        <div className="flex items-center gap-1 flex-wrap text-[11px] text-slate-500">
          {t("โชว์กับสี:", "Show for colours:")}
          <button type="button" onClick={() => setScene({ colors: [] })} className={chip(!scene.colors.length)} title={t("ทุกสี — เว็บสลับเป็นรูปมุมเดียวกันของสีที่ลูกค้าเลือกให้เอง", "All colours — the web shop swaps to the same angle of the colour the customer picks")}>
            {t("ทุกสี", "All colours")}
          </button>
          {colors.map((c) => {
            const on = scene.colors.includes(c.id);
            return (
              <button key={c.id} type="button" onClick={() => setScene({ colors: on ? scene.colors.filter((x) => x !== c.id) : [...scene.colors, c.id] })} className={chip(on)}>
                {on ? "✓ " : ""}{c.label}
              </button>
            );
          })}
        </div>
      )}
      <p className="text-[11px] text-sky-600">{t("ฉากนี้ใช้ร่วมทุกสี — เว็บสลับเป็นรูปมุมเดียวกันของสีที่ลูกค้าเลือก · เอฟเฟกต์ใช้ของค่าหลัก/ค่าแยกสี · ตำแหน่งที่ไม่ติ๊ก \"โชว์ในฉากนี้\" = ฉากนี้เป็นรูปเปล่า", "Shared by all colours — the web shop swaps to the same angle of the picked colour · effects follow main/per-colour settings · positions not shown here = blank photo")}</p>
    </div>
  ) : (
    <div className="space-y-2">
      <label className="block space-y-1">
        <span className="text-[11px] text-slate-500">{t("รูปฉากหลัก", "Main scene photo")}</span>
        <select value={value.imageKey ?? ""} onChange={(e) => set({ imageKey: e.target.value || null })} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-xs">
          <option value="">{t("รูปแรกของสินค้า (อัตโนมัติ)", "Product's first photo (auto)")}</option>
          {imgOpts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
      <p className="text-[11px] text-slate-400">{t("สีที่มีรูปสลักอัปโหลดเอง ใช้รูปนั้นเป็นฉากหลักของสีนั้น · เพิ่มรูปมุมอื่นได้ที่ \"+ เพิ่มฉาก\" เหนือรูป", "Colours with their own engraving photo use it as their main scene · add other angles with \"+ Add scene\" above the photo")}</p>
    </div>
  );

  const panel = (
    <div className="space-y-2">
      <PzSection id={`${uid}-view`} title={t("สีและแบบ", "Colours & style")} icon="palette" open={open.includes("view")} onToggle={() => toggleSection("view")} kbd="1"
        badge={<span className="truncate text-[11px] font-normal text-slate-400">{tabColor ? tabColor.label : t("ค่าหลัก", "Main")}</span>}>
        {viewSection}
      </PzSection>
      <PzSection id={`${uid}-pos`} title={t("ตำแหน่ง", "Position")} icon="target" open={open.includes("pos")} onToggle={() => toggleSection("pos")} kbd="2"
        badge={<span className="text-[11px] font-normal text-slate-400">{positionList.filter((p) => p.enabled).length}/{positionList.length}</span>}>
        {posSection}
      </PzSection>
      <PzSection id={`${uid}-fx`} title={t("เอฟเฟกต์", "Effects")} icon="sparkles" open={open.includes("fx")} onToggle={() => toggleSection("fx")} kbd="3"
        badge={<span className="text-[11px] font-normal text-slate-400">{styleName(PERSONALIZE_STYLES.find((s) => s.value === preview) ?? PERSONALIZE_STYLES[0])}</span>}>
        {value.styles.length > 0 ? (
          <>
            {locked && <p className="mb-2 text-[11px] text-slate-500">{t("สีนี้ตามค่าหลัก — กด \"ตั้งค่าแยกสีนี้\" ด้านบนก่อนถึงจะแก้ได้", "This colour follows main — press \"Separate this colour\" above to edit")}</p>}
            <PersonalizeFxPanel styles={value.styles} preview={preview} onPreview={setPreview} embossFx={eff.embossFx} foilFx={eff.foilFx} setFx={setFx} setFoil={setFoil} disabled={locked} />
          </>
        ) : (
          <p className="text-[11px] text-slate-500">{t("ยังไม่ได้เลือก \"แบบที่ให้เลือก\" ด้านบน", "Pick \"Styles offered\" at the top first")}</p>
        )}
      </PzSection>
      <PzSection id={`${uid}-chars`} title={t("ตัวอักษร", "Characters")} icon="typography" open={open.includes("chars")} onToggle={() => toggleSection("chars")} kbd="4">
        {charSection}
      </PzSection>
      <PzSection id={`${uid}-scene`} title={t("ฉากพรีวิว", "Preview scene")} icon="photo" open={open.includes("scene")} onToggle={() => toggleSection("scene")} kbd="5"
        badge={<span className="text-[11px] font-normal text-slate-400">{scene ? scene.label || t(`ฉาก ${sceneNo}`, `Scene ${sceneNo}`) : t("ฉากหลัก", "Main")}</span>}>
        {sceneSection}
      </PzSection>
      <p className="px-1 text-[11px] leading-relaxed text-slate-400">
        {t(
          "ลากตัวหนังสือ = ย้าย · มุม = ขนาด · ปุ่มกลมด้านบน = หมุน · ลูกศร = ขยับทีละนิด · Ctrl + ล้อเมาส์ = ซูม (ถึง 1200%) · H = ซ่อน/โชว์กรอบ · Space ค้าง = ดูไม่มีกรอบชั่วคราว · Alt+1…5 = เปิดแค่หัวข้อนั้น",
          "Drag the text = move · corners = size · round handle = rotate · arrow keys = nudge · Ctrl + wheel = zoom (up to 1200%) · H = hide/show frame · hold Space = peek without frame · Alt+1…5 = open only that section",
        )}
      </p>
    </div>
  );

  /* ───────────── จัดหน้า: จอคอม = [รูป | เส้นแบ่ง | แผงขวา] · จอเล็ก = รูปค้างบน + ปุ่มลัด แล้วหัวข้อเรียงลง ───────────── */
  const wideGrid = (left: ReactNode, right: ReactNode) => (
    <div ref={split.containerRef} className={`grid grid-cols-[minmax(0,1fr)_14px_var(--pv-w)] ${fill ? "min-h-0 flex-1" : "items-start"}`} style={split.style("minmax(340px,32%)")}>
      <div className={fill ? "min-h-0 min-w-0" : "sticky top-0 z-10 min-w-0 self-start"}>{left}</div>
      <SplitHandle split={split} className="flex" label={t("ปรับความกว้างแผงขวา", "Resize the right panel")} title={t("ลากเพื่อปรับความกว้างแผงขวา · ดับเบิลคลิก = ค่าเริ่ม", "Drag to resize the right panel · double-click = default")} />
      <div className={fill ? "flex min-h-0 min-w-0 flex-col" : "min-w-0 space-y-2"}>
        <div className={fill ? "shrink-0 pb-2" : ""}>{topRow}</div>
        {pageTabs && <div className="shrink-0">{pageTabs}</div>}
        {right}
      </div>
    </div>
  );
  const arrangeRight = (
    <>
      <div className={fill ? "shrink-0 py-2" : "py-1"}>{jumpBar}</div>
      <div className={fill ? "min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pb-2 pr-1" : "space-y-2"}>
        <div className="rounded-xl border border-slate-200 bg-white px-3 py-2">{header}</div>
        {panel}
      </div>
    </>
  );
  const photoPage = (
    <ColorPhotoPage
      colorImages={value.colorImages}
      colors={colors}
      activeId={tabColor?.id ?? photoId}
      onPick={(id) => { setPhotoId(id); setColorTab(id); setSceneId(null); }}
      onChange={setColorImages}
      onNext={() => setPage("arrange")}
      wide={wide}
      layout={wide ? ({ head, grid, side }) => wideGrid(
        <div className={fill ? "h-full space-y-3 overflow-y-auto pr-1" : "space-y-3"}>{head}{grid}</div>,
        <div className={fill ? "min-h-0 flex-1 overflow-y-auto pt-2" : "pt-1"}>{side}</div>,
      ) : undefined}
    />
  );
  const narrow = page === "photos" && hasPhotos ? (
    <div className="space-y-3">{pageTabs}{photoPage}</div>
  ) : (
    <div className="space-y-2">
      <div className="sticky top-0 z-10 space-y-1.5 bg-white pb-1.5">{canvas}{jumpBar}</div>
      {pageTabs}
      {topRow}
      {header}
      {panel}
    </div>
  );

  return (
    <div ref={setRoot} className={fill ? "flex h-full min-h-0 flex-col" : "space-y-3"} onKeyDown={onKeyDown}>
      {!editing ? header : wide ? (page === "photos" && hasPhotos ? photoPage : wideGrid(canvas, arrangeRight)) : fill ? (
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{narrow}</div>
      ) : narrow}
    </div>
  );
}

"use client";
/**
 * 👜 แผงของหน้าวางผ้า "โหมดลูกค้า" (เจ้าของขอ 2026-12-12 · แบบ 2 จอ + ข้อ 1, 2, 3)
 *   ModelPanel  = จอโมเดลซ้าย: ภาพจำลองทุกด้าน (ผ้าที่วางจริงบนรูปกระเป๋า) + 3D · ลูกศรซ้าย/ขวา · ซูม · อัปเดตเองตอนขยับชิ้น
 *                 เลือกชิ้นบนกระดาน → พาไปด้านที่เห็นชิ้นนั้น (3D = ชิ้นนั้นสว่าง)
 *   PlainPanel  = แท็บ "สีพื้น · อะไหล่": กระดานว่างโชว์ชิ้นสีพื้น · ทาสีทุกชิ้นสีเดียว / ทีละชิ้น · สีที่ใช้ล่าสุด · สีอะไหล่
 *   ใช้ที่: components/fabric-lay/plan-editor.tsx (เฉพาะ customer) — หน้าพนักงานไม่ใช้
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorInput, ColorPicker } from "@/components/color-picker";
import { CUSTOMER_HW_FINISHES, CUSTOMER_HW_PRESETS, FINISHES_3D, HW_FINISHES, fillOf, hardwareOf, pieceLocal, type LayBag, type LayFill, type LayGroup, type LayHardware, type LayPiece, type Look3d, type PlainFill } from "@/lib/fabric-lay";
import { RangeInput } from "@/components/range-input";
import { colorsFromImage } from "@/lib/image-colors-client";
import { hexToHsl, hslToHex } from "@/lib/erp-theme-palettes";
import { polyD } from "@/lib/pattern-shape";
import { Bag3DView, type Bag3dPart } from "./bag-3d";
import type { Bag3dBuild } from "./bag3d-modal";
import type { MockPage } from "./mockup-modal";
import { FillCapsules, HardwareEditor, useColorNames } from "./fill-editor";

type Page = { label: string; src: string; ids: string[]; missing: string[] };

/** จอโมเดล: ภาพจำลองแต่ละด้าน + 3D (สร้างใหม่ ~0.5 วิ หลังหยุดขยับ) */
export function ModelPanel({ bag, sig, hot, peek, buildMock, build3d, onPickPiece, onPickHardware, onLight, lightOn }: {
  /** ชิ้นที่ชี้อยู่ในรายการ "ยังไม่วาง" → ไฮไลต์บน 3D (ไม่เปลี่ยนด้านที่ดู) */ peek?: string | null;
  /** ปุ่มแสงเปิดแผงที่อื่น (แผงขวาตอนเต็มจอ) */ onLight?: () => void; lightOn?: boolean;
  /** กดชิ้นบนโมเดล 3D */ onPickPiece?: (pieceId: string, copy: number) => void;
  /** กดอะไหล่บนโมเดล 3D */ onPickHardware?: () => void;
  bag: LayBag | null; sig: string;
  /** ชิ้นที่เลือกบนกระดาน (piece id) */ hot: string | null;
  buildMock: (b: LayBag) => Promise<MockPage[]>;
  /** open = โมเดลตอนเปิดกระเป๋า */ build3d: (b: LayBag, hot: string | null, open?: boolean) => Promise<Bag3dBuild>;
}) {
  const t = useT();
  const [pages, setPages] = useState<Page[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [parts, setParts] = useState<{ parts: Bag3dPart[]; real: boolean; canOpen?: boolean } | "err" | null>(null);
  // เปิดกระเป๋า (2026-12-22): โหลดโมเดลตอนเปิดเมื่อกดครั้งแรก · ภาพค่อย ๆ เปลี่ยน
  const [openOn, setOpenOn] = useState(false);
  const [alt, setAlt] = useState<Bag3dPart[] | null>(null);
  const [busy, setBusy] = useState(false);
  const mockRef = useRef(buildMock); mockRef.current = buildMock;
  const b3Ref = useRef(build3d); b3Ref.current = build3d;
  const picked = useRef<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const [h, setH] = useState(360);
  useEffect(() => {
    const el = host.current; if (!el) return;
    const ro = new ResizeObserver(() => setH(Math.max(240, el.clientHeight)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  // เปลี่ยนใบ = เริ่มด้านแรกใหม่
  useEffect(() => { setPages(null); setIdx(0); setZoom(1); setParts(null); setOpenOn(false); setAlt(null); }, [bag?.key]);
  // ภาพจำลอง (รอหยุดขยับ 0.5 วิ · ภาพเดิมค้างไว้ระหว่างทำ)
  useEffect(() => {
    if (!bag) return;
    let ok = true;
    const tm = setTimeout(() => {
      setBusy(true);
      void mockRef.current(bag).then((ps) => {
        if (!ok) return;
        setPages(ps.map((p) => ({ label: p.label, src: p.canvas.toDataURL("image/jpeg", 0.86), ids: p.ids ?? [], missing: p.missing })));
      }, () => ok && setPages((c) => c ?? [])).finally(() => ok && setBusy(false));
    }, pages ? 500 : 0);
    return () => { ok = false; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bag?.key, sig]);
  const n = (pages?.length ?? 0) + 1;            // ช่องสุดท้าย = 3D
  const is3d = !!pages && idx >= pages.length;
  // 3D: ทำเมื่ออยู่ช่อง 3D เท่านั้น (หนัก)
  useEffect(() => {
    if (!bag || !is3d) return;
    let ok = true;
    const tm = setTimeout(() => { void b3Ref.current(bag, peek ?? hot).then((r) => ok && setParts(r), () => ok && setParts("err")); }, parts ? (peek ? 250 : 500) : 0);
    return () => { ok = false; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bag?.key, sig, hot, peek, is3d]);
  useEffect(() => {
    if (!bag || !is3d || !openOn) return;
    let ok = true;
    const tm = setTimeout(() => { void b3Ref.current(bag, peek ?? hot, true).then((r) => ok && setAlt(r.parts), () => ok && setOpenOn(false)); }, alt ? (peek ? 250 : 500) : 0);
    return () => { ok = false; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bag?.key, sig, hot, peek, is3d, openOn]);
  // ข้อ 1: เลือกชิ้นบนกระดาน → ไปด้านที่เห็นชิ้นนั้น (ไม่มีด้านไหนเห็น = 3D)
  useEffect(() => {
    if (!hot || !pages) return;
    if (picked.current === hot) { picked.current = null; return; }   // กดมาจากโมเดล 3D เอง = อยู่หน้า 3D ต่อ
    const i = pages.findIndex((p) => p.ids.includes(hot));
    setIdx(i >= 0 ? i : pages.length);
  }, [hot, pages]);

  if (!bag) return <div className="flex h-full items-center justify-center p-4 text-center text-sm text-slate-500">{t("เพิ่มกระเป๋าก่อน แล้วโมเดลจะขึ้นที่นี่", "Add a bag and its model shows here")}</div>;
  const go = (d: number) => { setIdx((i) => (i + d + n) % n); setZoom(1); };
  const page = pages && !is3d ? pages[idx] : null;
  const label = !pages ? "" : is3d ? "3D" : page?.label ?? "";
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div ref={host} className="relative min-h-[240px] flex-1 overflow-hidden rounded-xl bg-slate-100">
        {pages === null ? <div className="flex h-full items-center justify-center text-sm text-slate-400">{t("กำลังทำภาพ…", "Building the preview…")}</div>
          : is3d ? (parts === "err" ? <div className="flex h-full items-center justify-center p-4 text-center text-sm text-slate-500">{t("ทำภาพ 3D ไม่ได้", "Couldn't build the 3D view")}</div>
            : parts === null ? <div className="flex h-full items-center justify-center text-sm text-slate-400">{t("กำลังทำ 3D…", "Building 3D…")}</div>
            : !parts.parts.length ? <div className="flex h-full items-center justify-center p-4 text-center text-sm text-slate-500">{t("แบบนี้ยังทำ 3D ไม่ได้", "This bag has no 3D view yet")}</div>
            : <div className="h-full overflow-auto p-1"><Bag3DView key={bag.key} parts={parts.parts} height={Math.max(200, h - 64)} onLight={onLight} lightOn={lightOn} alt={alt} altOn={openOn} onAlt={parts.canOpen ? () => setOpenOn((x) => !x) : undefined} onPick={onPickPiece || onPickHardware ? (k) => { const p = (openOn && alt ? alt : parts.parts).find((x) => x.key === k); if (p?.piece && onPickPiece) { picked.current = p.piece; onPickPiece(p.piece, p.copy ?? 0); } else if (p?.hw && onPickHardware) onPickHardware(); } : undefined} /></div>)
          : page ? <div className="h-full overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={page.src} alt={page.label} draggable={false} className="mx-auto block max-w-none select-none object-contain" style={zoom === 1 ? { width: "100%", height: "100%" } : { width: `${zoom * 100}%` }} />
            </div>
          : null}
        {pages !== null && n > 1 && <>
          <button type="button" onClick={() => go(-1)} aria-label={t("ด้านก่อนหน้า", "Previous view")} className="absolute left-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow hover:bg-white"><span className="inline-flex rotate-180"><Icon value="i:chevron-right" /></span></button>
          <button type="button" onClick={() => go(1)} aria-label={t("ด้านถัดไป", "Next view")} className="absolute right-2 top-1/2 z-10 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-slate-700 shadow hover:bg-white"><Icon value="i:chevron-right" /></button>
        </>}
        {pages !== null && <span className="absolute left-2 top-2 z-10 rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-medium text-slate-700 shadow-sm">{label} · {Math.min(idx + 1, n)}/{n}{busy ? " …" : ""}</span>}
        {page && <span className="absolute bottom-2 right-2 z-10 flex gap-1">
          <button type="button" onClick={() => setZoom((z) => Math.max(1, Math.round((z - 0.5) * 10) / 10))} aria-label={t("ซูมออก", "Zoom out")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow hover:bg-white"><Icon value="i:minus" /></button>
          <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} aria-label={t("ซูมเข้า", "Zoom in")} className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow hover:bg-white"><Icon value="i:plus" /></button>
        </span>}
      </div>
      {pages !== null && (
        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
          {Array.from({ length: n }, (_, i) => (
            <button key={i} type="button" onClick={() => { setIdx(i); setZoom(1); }} aria-label={i < pages.length ? pages[i].label : "3D"}
              className={`rounded-full px-2 py-0.5 text-[11px] ${i === idx ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{i < pages.length ? pages[i].label : "3D"}</button>
          ))}
        </div>
      )}
      {page && page.missing.length > 0 && <p className="mt-1 text-center text-[11px] text-amber-700">{t("ยังไม่วาง: ", "Not placed yet: ")}{page.missing.join(", ")}</p>}
    </div>
  );
}

/** อะไหล่หน้าลูกค้า: 3 สีโลหะ (ทอง · เงินสว่าง · รมดำ) + ผิว เงา/ด้าน (เจ้าของเลือก 2026-12-22 รอบ 6 ข้อ 1-4)
 *  สีที่ลูกค้าเลือกไว้ก่อน (เช่น โรสโกลด์) ยังคงไว้ โชว์ "สีเดิม" จนกว่าจะกดเปลี่ยน (ข้อ 3) */
function CustomerHardwarePicker({ value, ro, onChange }: { value: LayHardware | null; ro: boolean; onChange: (h: LayHardware) => void }) {
  const t = useT();
  const cur = CUSTOMER_HW_PRESETS.find((p) => value && p.color.toLowerCase() === value.color.toLowerCase()) ?? null;
  const fin = value?.finish ?? "shiny";
  const pick = (p: (typeof CUSTOMER_HW_PRESETS)[number]) => { const { css: _css, ...h } = p; onChange({ ...h, finish: CUSTOMER_HW_FINISHES.includes(fin) ? fin : "shiny" }); };
  return (
    <div className={`flex flex-col gap-2 ${ro ? "pointer-events-none opacity-60" : ""}`}>
      <span className="text-[11px] text-slate-500">{t("สี", "Colour")}</span>
      <div className="flex flex-wrap gap-2">
        {CUSTOMER_HW_PRESETS.map((p) => (
          <button key={p.en} type="button" onClick={() => pick(p)} aria-pressed={cur === p}
            className={`flex min-w-[4.5rem] flex-col items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs ${cur === p ? "border-2 border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>
            <span className="h-9 w-9 rounded-full border border-slate-300 shadow-inner" style={{ background: p.css }} />
            {t(p.th, p.en === "silver" ? "Silver" : p.en === "gold" ? "Gold" : "Gunmetal")}
          </button>
        ))}
      </div>
      {value && !cur && <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500"><span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: value.color }} />{t(`สีเดิม: ${value.th}`, `Current: ${value.en}`)}</span>}
      <span className="text-[11px] text-slate-500">{t("ผิว", "Finish")}</span>
      <div className="flex flex-wrap gap-1.5">
        {HW_FINISHES.filter((f) => CUSTOMER_HW_FINISHES.includes(f.key)).map((f) => (
          <button key={f.key} type="button" disabled={!value} onClick={() => value && onChange({ ...value, finish: f.key })}
            className={`h-7 rounded-full border px-3.5 text-xs disabled:opacity-50 ${fin === f.key ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{t(f.th, f.en)}</button>
        ))}
      </div>
    </div>
  );
}

const RECENT_KEY = "fl_recent_colors";
/** ใช้สีเดียวกับทุกชิ้นสีพื้นของใบนี้ (เจ้าของเลือก 2026-12-22 · รอบ 5 แบบ B)
 *  ชิ้นในกลุ่มวัสดุ = เปลี่ยนสีกลุ่มของใบนี้ · ชิ้นสีพื้นเอง = เปลี่ยนสีชิ้น — คงวัสดุ/ผิวเดิมทั้งคู่ · คืน patch เดียว → ย้อนกลับ (Ctrl+Z) ทีเดียวทั้งใบ */
function paintAllPlain(bag: LayBag, pieces: LayPiece[], groups: LayGroup[], hex: string, nm: { th?: string; en?: string }): { patch: Partial<LayBag>; count: number } {
  const fills = { ...(bag.fills ?? {}) }, gs = { ...(bag.groups ?? {}) };
  const seen = new Set<string>();
  for (const p of pieces) {
    const key = p.joinOf ?? p.id; if (seen.has(key)) continue;
    const f = fillOf(bag, p, groups); if (f.kind !== "plain") continue;
    seen.add(key);
    const named = { color: hex, th: nm.th || undefined, en: nm.en || undefined };
    if (f.group) { const { group: _g, kind: _k, ...rest } = f; gs[f.group] = { ...rest, ...named }; }
    else { const raw = bag.fills?.[key] ?? p.fill; fills[key] = { ...(raw?.kind === "plain" ? raw : { kind: "plain" as const }), ...named }; }
  }
  return { patch: { fills: Object.keys(fills).length ? fills : undefined, groups: Object.keys(gs).length ? gs : undefined }, count: seen.size };
}
/** จำนวนชิ้นสีพื้นของใบนี้ (นับชิ้นต่อจากชิ้นหลักครั้งเดียว) */
const plainCount = (bag: LayBag, pieces: LayPiece[], groups: LayGroup[]) => new Set(pieces.filter((p) => fillOf(bag, p, groups).kind === "plain").map((p) => p.joinOf ?? p.id)).size;
/** ปุ่ม "ใช้สีนี้กับชิ้นสีพื้นทั้งใบ (N ชิ้น)" — ใช้ร่วมแผงกดชิ้นบน 3D และแท็บสีพื้น · ซ่อนเมื่อมีชิ้นสีพื้นชิ้นเดียว */
function ApplyAllPlainButton({ count, ro, onApply }: { count: number; ro: boolean; onApply: () => void }) {
  const t = useT();
  if (count < 2 || ro) return null;
  return <button type="button" onClick={onApply} title={t("ทุกชิ้นสีพื้นของใบนี้เป็นสีเดียวกัน — Ctrl+Z ย้อนกลับได้ทีเดียว", "Every plain piece of this bag gets this colour — one Ctrl+Z undoes it")}
    className="inline-flex h-7 items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100">
    <Icon value="i:palette" size={13} />{t(`ใช้สีนี้กับชิ้นสีพื้นทั้งใบ (${count} ชิ้น)`, `Use on all plain pieces (${count})`)}
  </button>;
}
const readRecent = (): string[] => { try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string" && /^#[0-9a-f]{6}$/.test(x)).slice(0, 8) : []; } catch { return []; } };

/** แท็บสีพื้น · อะไหล่ ของใบที่เลือก */
export function PlainPanel({ bag, pieces, groups, defaults, ro, onChange, focus, customer }: {
  /** หน้าลูกค้า = อะไหล่เลือกได้ 3 สี (ทอง · เงิน · รมดำ) */ customer?: boolean;
  /** กดชิ้นบนโมเดล 3D มา (n = ครั้งที่กด) */ focus?: { id: string; n: number } | null;
  bag: LayBag; pieces: LayPiece[]; groups: LayGroup[]; defaults: { hardware?: LayHardware | null } | null | undefined; ro: boolean;
  onChange: (patch: Partial<LayBag>, msg: string) => void;
}) {
  const t = useT();
  const { name, swatches } = useColorNames();
  const [mode, setMode] = useState<"all" | "one">("all");
  const [selId, setSelId] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(readRecent()); }, []);
  // พรีวิวสีสดระหว่างลากตัวเลือกสี (ยังไม่บันทึก · ไม่แจ้งเตือน) — ปล่อยเมาส์แล้ว paint() บันทึกครั้งเดียว (เจ้าของสั่ง 2026-12-13)
  const [pv, setPv] = useState<{ ids: string[]; color: string } | null>(null);
  const look = (p: LayPiece): LayFill => pv && pv.ids.includes(p.id) ? { kind: "plain", color: pv.color } : fillOf(bag, p, groups);
  const plain = pieces.filter((p) => look(p).kind === "plain");
  const fabricP = pieces.filter((p) => look(p).kind !== "plain");
  // กดชิ้นบนโมเดล: ชิ้นสีพื้น = เลือกทาทีละชิ้น · ชิ้นผ้าลาย = โชว์ปุ่ม "เปลี่ยนเป็นสีพื้น"
  const [askId, setAskId] = useState<string | null>(null);
  useEffect(() => {
    if (!focus) return;
    const p = pieces.find((x) => x.id === focus.id); if (!p) return;
    if (look(p).kind === "plain") { setSelId(p.id); setMode("one"); setAskId(null); } else setAskId(p.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.n]);
  const askP = fabricP.find((p) => p.id === askId) ?? null;
  const sel = plain.find((p) => p.id === selId) ?? null;
  const maxDim = useMemo(() => Math.max(1, ...plain.map((p) => { const L = pieceLocal(p, false); return Math.max(L.w, L.h); })), [plain]);
  const colorOf = (p: LayPiece) => { const f = look(p); return f.kind === "plain" ? f.color : "#cbd5e1"; };
  const plainFill = (hex: string): LayFill => { const nm = name(hex); return { kind: "plain", color: hex, th: nm.th || undefined, en: nm.en || undefined }; };
  const remember = (hex: string) => { const next = [hex, ...recent.filter((x) => x !== hex)].slice(0, 8); setRecent(next); try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ไม่มีที่เก็บ */ } };
  const setFills = (ids: string[], f: LayFill | null, msg: string) => {
    const fills = { ...(bag.fills ?? {}) };
    for (const id of ids) { if (f) fills[id] = f; else delete fills[id]; }
    onChange({ fills: Object.keys(fills).length ? fills : undefined }, msg);
  };
  const preview = (hex: string) => {
    if (ro || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    const ids = mode === "all" ? pieces.filter((p) => fillOf(bag, p, groups).kind === "plain").map((p) => p.id) : sel ? [sel.id] : [];
    if (ids.length) setPv({ ids, color: hex.toLowerCase() });
  };
  const paint = (hex: string) => {
    setPv(null);
    if (ro || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    const c = hex.toLowerCase(), nm = name(c).th || c;
    if (mode === "all") { if (!plain.length) return; setFills(plain.map((p) => p.id), plainFill(c), t(`ทาสีพื้นทุกชิ้นเป็น${nm}`, `All plain pieces → ${name(c).en || c}`)); }
    else { if (!sel) return; setFills([sel.id], plainFill(c), t(`${sel.name} เป็นสี${nm}`, `${sel.name} → ${name(c).en || c}`)); }
    remember(c);
  };
  const toPlain = (p: LayPiece) => { const c = plain[0] ? colorOf(plain[0]) : recent[0] ?? "#1f1f1f"; setFills([p.id], plainFill(c), t(`${p.name} เป็นสีพื้นแล้ว`, `${p.name} is now plain colour`)); setSelId(p.id); setMode("one"); };
  const toFabric = (p: LayPiece) => { setFills([p.id], { kind: "fabric" }, t(`${p.name} กลับเป็นผ้าลาย — ไปวางบนผ้าด้วย`, `${p.name} is patterned again — place it on the fabric`)); setSelId(null); };
  const target = mode === "all" ? t(`ทุกชิ้นสีพื้น (${plain.length})`, `all plain pieces (${plain.length})`) : sel ? sel.name : t("กดเลือกชิ้นบนกระดานก่อน", "tap a piece first");
  const sw = (hex: string, title?: string) => (
    <button key={hex + (title ?? "")} type="button" disabled={ro} onClick={() => paint(hex)} title={title ?? hex} aria-label={title ?? hex}
      className="h-7 w-7 shrink-0 rounded-full border border-slate-300 shadow-sm transition hover:scale-110 disabled:opacity-50" style={{ background: hex }} />
  );
  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">{t("ทาสี:", "Paint:")}</span>
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white">
          <button type="button" onClick={() => setMode("all")} className={`px-2.5 py-1 ${mode === "all" ? "bg-indigo-600 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}>{t("ทุกชิ้นสีเดียว", "All one colour")}</button>
          <button type="button" onClick={() => setMode("one")} className={`border-l border-slate-300 px-2.5 py-1 ${mode === "one" ? "bg-indigo-600 font-medium text-white" : "text-slate-600 hover:bg-slate-50"}`}>{t("ทีละชิ้น", "One piece")}</button>
        </span>
        <span className="text-slate-500">→ <b className="font-medium text-slate-700">{target}</b></span>
      </div>
      {askP && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
          <span>{t(`“${askP.name}” เป็นผ้าลาย`, `“${askP.name}” is patterned`)}</span>
          {!ro && <button type="button" onClick={() => { toPlain(askP); setAskId(null); }} className="h-7 rounded-lg bg-indigo-600 px-3 font-medium text-white hover:bg-indigo-700">{t("เปลี่ยนเป็นสีพื้น", "Make it plain colour")}</button>}
          <button type="button" onClick={() => setAskId(null)} className="h-7 rounded-lg px-2 text-indigo-700 hover:bg-indigo-100">{t("ไม่เปลี่ยน", "Keep")}</button>
        </div>
      )}
      {/* กระดานว่าง: ชิ้นสีพื้น (ขนาดเทียบกัน) */}
      <div className="flex min-h-[180px] flex-1 flex-wrap content-center items-end justify-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
        {!plain.length && <p className="max-w-xs text-center text-sm text-slate-500">{t("ใบนี้ยังไม่มีชิ้นสีพื้น — กดชิ้นผ้าลายด้านล่างเพื่อเปลี่ยนเป็นสีพื้น", "No plain-colour pieces yet — tap a patterned piece below to make it plain")}</p>}
        {plain.map((p) => {
          const L = pieceLocal(p, false), size = 48 + 112 * (Math.max(L.w, L.h) / maxDim), pad = Math.max(L.w, L.h) * 0.05;
          const on = mode === "one" && selId === p.id, f = look(p);
          return (
            <button key={p.id} type="button" onClick={() => { setSelId(p.id); setMode("one"); }} className={`flex flex-col items-center gap-1 rounded-lg p-1 ${on ? "bg-indigo-50 ring-2 ring-indigo-500" : "hover:bg-slate-50"}`} title={p.name}>
              <svg viewBox={`${-pad} ${-pad} ${L.w + pad * 2} ${L.h + pad * 2}`} width={size} height={size} aria-hidden>
                <path d={polyD(L.sew) + L.holes.map((x) => polyD(x)).join("")} fillRule="evenodd" fill={colorOf(p)} stroke="rgba(15,23,42,.35)" strokeWidth={Math.max(L.w, L.h) / 80} />
              </svg>
              <span className="max-w-[8rem] truncate text-[11px] text-slate-600">{p.name}{p.count > 1 ? ` ×${p.count}` : ""}{f.kind === "plain" && f.th ? ` · ${f.th}` : ""}</span>
            </button>
          );
        })}
      </div>
      {sel && mode === "one" && <ApplyAllPlainButton count={plainCount(bag, pieces, groups)} ro={ro} onApply={() => { const c = colorOf(sel); onChange(paintAllPlain(bag, pieces, groups, c, name(c)).patch, ""); }} />}
      {sel && mode === "one" && !ro && <button type="button" onClick={() => toFabric(sel)} className="self-start text-[11px] text-indigo-600 hover:underline">{t(`เปลี่ยน “${sel.name}” กลับเป็นผ้าลาย`, `Make “${sel.name}” patterned again`)}</button>}
      {/* จานสี */}
      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-2.5">
        {recent.length > 0 && <div className="flex flex-wrap items-center gap-1.5"><span className="w-16 shrink-0 text-[11px] text-slate-500">{t("ใช้ล่าสุด", "Recent")}</span>{recent.map((c) => sw(c, name(c).th || c))}</div>}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="w-16 shrink-0 text-[11px] text-slate-500">{t("สีพื้น", "Colours")}</span>
          {swatches.slice(0, 18).map((s) => sw(s.color, s.label))}
          <span className={ro ? "pointer-events-none opacity-50" : ""}><ColorInput value={sel ? colorOf(sel) : plain[0] ? colorOf(plain[0]) : "#1f1f1f"} onChange={(v) => paint(v)} onPreview={preview} swatches={swatches} allowText={false} /></span>
        </div>
        <div className="flex flex-wrap items-start gap-1.5 border-t border-slate-100 pt-1.5">
          <span className="w-16 shrink-0 pt-1 text-[11px] text-slate-500">{t("อะไหล่", "Hardware")}</span>
          <div className="min-w-0 flex-1">{customer
            ? <CustomerHardwarePicker value={hardwareOf(bag, defaults)} ro={ro} onChange={(h) => onChange({ hardware: h }, "")} />
            : <HardwareEditor value={hardwareOf(bag, defaults)} ro={ro} inherited={!bag.hardware} onChange={(h) => onChange({ hardware: h ?? undefined }, t(`สีอะไหล่${h?.th ?? "ตามแบบ"}`, `Hardware ${h?.en ?? "default"}`))} />}</div>
        </div>
      </div>
      {fabricP.length > 0 && !ro && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500">{t("ชิ้นผ้าลาย — กดเพื่อเปลี่ยนเป็นสีพื้น:", "Patterned pieces — tap to make plain:")}</span>
          {fabricP.map((p) => <button key={p.id} type="button" onClick={() => toPlain(p)} className="rounded-md border border-slate-300 bg-white px-1.5 py-0.5 hover:bg-slate-50">{p.name}</button>)}
        </div>
      )}
    </div>
  );
}

/** 🖱️ กดชิ้นบนโมเดล 3D ในกระดานวางผ้า (เจ้าของเลือกข้อ 1-6 · 2026-12-18)
 *  ชิ้นที่ยังไม่วาง / ชิ้นสีพื้น-กลุ่มวัสดุ → แผงนี้: วางเลย · ชิ้นนี้ทำจาก (FillCapsules กลาง) · ตั้งหน้าตากลุ่มวัสดุ (สี · สว่าง · เงา · ผิว)
 *  อะไหล่ → สี (HardwareEditor กลาง) + ผิว (เงา/ด้าน/รมดำ) · ทุกการเปลี่ยนผ่าน updateBag ของกระดาน = ย้อนกลับได้ */
export type ModelPick = { bag: string; kind: "piece"; id: string; copy: number } | { bag: string; kind: "hw" };
export function ModelPickPanel({ pick, bag, pieces, groups, defaults, editable, placed, fabricKey, onPlace, onFill, onGroup, onBag, onHardware, onPreview, onClose, customer }: {
  /** หน้าลูกค้า = อะไหล่เลือกได้ 3 สี (ทอง · เงิน · รมดำ) + เงา/ด้าน */ customer?: boolean;
  pick: ModelPick; bag: LayBag; pieces: LayPiece[]; groups: LayGroup[]; defaults: { hardware?: LayHardware | null } | null | undefined; editable: boolean;
  /** ชิ้นนี้วางบนผ้าแล้วไหม */ placed: boolean;
  onPlace: () => void;
  /** msg = ข้อความแจ้งเตือน (ไม่ส่ง = ข้อความกลางของกระดาน · "" = ไม่แจ้งเตือน) */ onFill: (f: LayFill, msg?: string) => void;
  /** เปลี่ยนค่ากลุ่มของใบนี้ (ทุกชิ้นในกลุ่มตาม) */ onGroup: (key: string, v: Omit<LayGroup, "key" | "name">, msg?: string) => void;
  onHardware: (h: LayHardware) => void; onClose: () => void;
  /** แก้ใบนี้ทีเดียวหลายชิ้น (ปุ่มใช้กับชิ้นสีพื้นทั้งใบ) — ย้อนกลับครั้งเดียว */ onBag?: (patch: Partial<LayBag>) => void;
  /** รูปผ้าลายของแผน (r2 key) — ดึง "สีจากผ้าลาย" */ fabricKey?: string | null;
  /** สีระหว่างลาก: ส่วนที่จะเปลี่ยนของใบนี้ (null = เลิกพรีวิว) — กระดานเอาไปโชว์บน 3D ก่อนบันทึก */ onPreview?: (patch: Partial<LayBag> | null) => void;
}) {
  const t = useT();
  const { name, swatches } = useColorNames();
  const [matOpen, setMatOpen] = useState(false);
  const head = (title: string, sub: string) => (
    <div className="flex items-start gap-1.5">
      <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{title}</div><div className="text-[11px] text-slate-500">{sub}</div></div>
      <button type="button" onClick={onClose} aria-label={t("ปิด", "Close")} className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100"><Icon value="i:x" size={14} /></button>
    </div>
  );
  const chip = (on: boolean) => `h-7 rounded-full border px-2.5 text-xs disabled:opacity-50 ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  const box = "flex flex-col gap-2 rounded-lg bg-white p-2.5 text-slate-800";
  if (pick.kind === "hw") {
    const hw = hardwareOf(bag, defaults) ?? { color: "#c0c4c8", th: "เงิน", en: "silver" };
    return (
      <div className={box}>
        {head(t("อะไหล่", "Hardware"), t("สีและผิวของอะไหล่ทั้งใบ (ตัวล็อก · ห่วง · หัวซิป)", "Colour and finish of all metal parts"))}
        {customer ? <CustomerHardwarePicker value={hardwareOf(bag, defaults)} ro={!editable} onChange={onHardware} /> : <>
        <span className="text-[11px] text-slate-500">{t("สี", "Colour")}</span>
        <HardwareEditor value={hardwareOf(bag, defaults)} ro={!editable} inherited={!bag.hardware} onChange={(h) => h && onHardware({ ...h, ...(hw.finish ? { finish: hw.finish } : {}) })} />
        <span className="text-[11px] text-slate-500">{t("ผิว", "Finish")}</span>
        <div className="flex flex-wrap gap-1">
          {HW_FINISHES.map((f) => <button key={f.key} type="button" disabled={!editable} onClick={() => onHardware({ ...hw, finish: f.key })} className={chip((hw.finish ?? "shiny") === f.key)}>{t(f.th, f.en)}</button>)}
        </div>
        </>}
      </div>
    );
  }
  const p = pieces.find((x) => x.id === pick.id);
  if (!p) return null;
  const f = fillOf(bag, p, groups);
  const raw = bag.fills?.[p.id] ?? p.fill;
  const fabric = f.kind === "fabric";
  const g = f.kind === "plain" && f.group ? groups.find((x) => x.key === f.group) ?? null : null;
  const label = `${p.name}${p.count > 1 ? ` ${pick.copy + 1}` : ""}`;
  const gValue = (c: PlainFill): Omit<LayGroup, "key" | "name"> => ({ color: c.color, ...(c.th ? { th: c.th } : {}), ...(c.en ? { en: c.en } : {}), ...(c.material ? { material: c.material } : {}), ...(c.look ? { look: c.look } : {}) });
  const plainOf = (hex: string, keep?: PlainFill): PlainFill => { const nm = name(hex); return { kind: "plain", color: hex, ...(nm.th ? { th: nm.th } : {}), ...(nm.en ? { en: nm.en } : {}), ...(keep?.material ? { material: keep.material } : {}), ...(keep?.look ? { look: keep.look } : {}) }; };
  /** สีใหม่ → ทั้งกลุ่ม (ค่ากลุ่มของใบนี้) หรือแค่ชิ้นนี้ (หลุดจากกลุ่ม) */
  const patchFor = (hex: string, scope: "one" | "group"): Partial<LayBag> => {
    if (f.kind !== "plain") return {};
    if (scope === "group" && g) { const nm = name(hex); return { groups: { ...(bag.groups ?? {}), [g.key]: { ...gValue(f), color: hex, th: nm.th || undefined, en: nm.en || undefined } } }; }
    return { fills: { ...(bag.fills ?? {}), [p.id]: plainOf(hex, f) } };
  };
  const materials = (
    <>
      <span className="text-[11px] text-slate-500">{t("ชิ้นนี้ทำจาก", "Made from")}</span>
      <FillCapsules value={raw ?? { kind: "fabric" }} groups={groups} ro={!editable} onChange={onFill} />
      {g && f.kind === "plain" && <GroupLook key={g.key} name={g.name} value={gValue(f)}
        ro={!editable} swatches={swatches} nameOf={name} onChange={(v) => onGroup(g.key, v)} />}
      {f.kind === "plain" && !g && <div className="text-[11px] text-slate-500">{t("สีพื้นเอง — ตั้งผิว/ความเงาได้เมื่อใช้กลุ่มวัสดุ", "Own colour — finish and shine are set on a material group")}</div>}
    </>
  );
  return (
    <div className={box}>
      {head(label, !fabric ? t("ไม่ต้องวางบนผ้าลาย", "Not cut from the patterned fabric") : placed ? t("วางบนผ้าแล้ว", "On the fabric") : t("ยังไม่วาง", "Not placed yet"))}
      {fabric && !placed && editable && <button type="button" onClick={onPlace} className="h-8 rounded-md bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700">{t("วางเลย", "Place it")}</button>}
      {/* ข้อ 4: ชิ้นผ้าลาย → ทาสีพื้นแทนได้จากแผงนี้เลย */}
      {fabric && editable && <button type="button" onClick={() => { const c = readRecent()[0] ?? "#1f1f1f"; onFill(plainOf(c), t(`${label} เป็นสีพื้นแล้ว — เลือกสีด้านล่าง`, `${label} is now a plain colour — pick one below`)); }} className="h-8 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50">{t("ทาสีพื้นแทน", "Use a plain colour instead")}</button>}
      {f.kind === "plain" && <PieceColorPicker key={p.id} color={f.color} groupName={g?.name ?? null} fabricKey={fabricKey ?? null} ro={!editable}
        swatches={swatches} nameOf={name}
        allCount={onBag ? plainCount(bag, pieces, groups) : 0}
        onApplyAll={(hex) => { onPreview?.(null); onBag?.(paintAllPlain(bag, pieces, groups, hex, name(hex)).patch); pushRecent(hex); }}
        onPreview={(hex, scope) => onPreview?.(hex ? patchFor(hex, scope) : null)}
        onCommit={(hex, scope) => {
          onPreview?.(null);
          if (hex === f.color) return;
          if (scope === "group" && g) { const nm = name(hex); onGroup(g.key, { ...gValue(f), color: hex, th: nm.th || undefined, en: nm.en || undefined }, ""); }
          else onFill(plainOf(hex, f), "");   // เปลี่ยนสีไม่ต้องมีแจ้งเตือนมุมจอ (เจ้าของสั่ง 2026-12-22) · ย้อนกลับ = Ctrl+Z / ปุ่มย้อนกลับของกระดาน
          pushRecent(hex);
        }} />}
      {/* ข้อ 5: ทำจาก / ผิว / ความเงา ย่อไว้ใต้ปุ่มเดียว (ชิ้นผ้าลายเปิดไว้เลย) */}
      {fabric ? materials : (
        <>
          <button type="button" onClick={() => setMatOpen((v) => !v)} className="inline-flex items-center gap-1 self-start text-[11px] text-indigo-600 hover:underline" aria-expanded={matOpen}>
            <span className={`inline-flex transition ${matOpen ? "rotate-90" : ""}`}><Icon value="i:chevron-right" size={12} /></span>{t("ตั้งวัสดุ · ผิว · ความเงา", "Material · finish · shine")}
          </button>
          {matOpen && materials}
        </>
      )}
    </div>
  );
}

// ── จานสีของชิ้นที่กดบนโมเดล 3D (เจ้าของเลือก 2026-12-22 · ข้อ 1, 2, 3, 6, 7, 8) ──
const fabricColorCache = new Map<string, Promise<string[]>>();
function useFabricColors(key: string | null) {
  const [cols, setCols] = useState<string[]>([]);
  useEffect(() => {
    if (!key) return;
    let off = false;
    if (!fabricColorCache.has(key)) fabricColorCache.set(key, colorsFromImage(key, 6).catch(() => []));
    void fabricColorCache.get(key)!.then((c) => { if (!off) setCols(c.map((x) => x.toLowerCase())); });
    return () => { off = true; };
  }, [key]);
  return cols;
}
const pushRecent = (hex: string) => { const next = [hex, ...readRecent().filter((x) => x !== hex)].slice(0, 8); try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ไม่มีที่เก็บ */ } };
/** ปรับสี: มืด–สว่าง (−40…+40 จุดความสว่าง) · หม่น–สด (−100…+100 % ของความสด) */
export function toneColor(hex: string, light: number, sat: number): string {
  if (!light && !sat) return hex;
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h, s * (1 + sat / 100), l + light / 100);
}

function PieceColorPicker({ color, groupName, fabricKey, ro, swatches, nameOf, onPreview, onCommit, allCount = 0, onApplyAll }: {
  /** จำนวนชิ้นสีพื้นของใบนี้ + ทาทั้งใบ (ซ่อนเมื่อ < 2) */ allCount?: number; onApplyAll?: (hex: string) => void;
  color: string; groupName: string | null; fabricKey: string | null; ro: boolean;
  swatches: ReturnType<typeof useColorNames>["swatches"]; nameOf: ReturnType<typeof useColorNames>["name"];
  /** สีระหว่างลาก (null = เลิกพรีวิว) */ onPreview: (hex: string | null, scope: "one" | "group") => void;
  /** ปล่อยแล้ว = บันทึก (ย้อนกลับได้ที่แจ้งเตือนมุมจอ) */ onCommit: (hex: string, scope: "one" | "group") => void;
}) {
  const t = useT();
  const [scope, setScope] = useState<"one" | "group">(groupName ? "group" : "one");
  const [base, setBase] = useState(color);              // ข้อ 8: สีก่อนปรับแถบ
  const [light, setLight] = useState(0);
  const [sat, setSat] = useState(0);
  // สีเปลี่ยนจากที่อื่น (ย้อนกลับ · แก้ในแท็บอื่น) → เริ่มแถบใหม่จากสีนั้น
  useEffect(() => { if (color.toLowerCase() !== toneColor(base, light, sat).toLowerCase()) { setBase(color); setLight(0); setSat(0); } }, [color]); // eslint-disable-line react-hooks/exhaustive-deps
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => { setRecent(readRecent()); }, []);
  const [stdOpen, setStdOpen] = useState(false);   // ข้อ C: สีมาตรฐานซ่อนใต้ปุ่ม
  const fab = useFabricColors(fabricKey);
  // เลิกพรีวิวเมื่อปิดแผง
  const pvRef = useRef(onPreview); pvRef.current = onPreview;
  useEffect(() => () => pvRef.current(null, "one"), []);
  const cur = toneColor(base, light, sat);
  const pick = (hex: string) => { if (ro) return; const c = hex.toLowerCase(); setBase(c); setLight(0); setSat(0); onCommit(c, scope); setRecent(readRecent()); };
  const sw = (hex: string, title?: string) => (
    <button key={hex + (title ?? "")} type="button" disabled={ro} onClick={() => pick(hex)} title={title || hex} aria-label={title || hex}
      className={`h-6 w-6 shrink-0 rounded-full border transition hover:scale-110 disabled:opacity-50 ${hex.toLowerCase() === color.toLowerCase() ? "border-indigo-600 ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`} style={{ background: hex }} />
  );
  const row = (lbl: string, items: ReactNode) => (
    <div className="flex flex-col gap-1.5"><span className="text-[11px] text-slate-500">{lbl}</span><div className="flex flex-wrap items-center gap-2">{items}</div></div>
  );
  const nm = nameOf(cur);
  const chip = (on: boolean) => `h-7 rounded-full border px-2.5 text-xs ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  // แบบรอบ 3 (เจ้าของเลือก 2026-12-22 · A B C D): ซ้าย = ทางลัด (สีจากผ้า · ล่าสุด · แถบปรับโทน) · ขวา = กล่องเลือกสีใหญ่ + R G B
  //   มือถือ = กล่องสีขึ้นบนสุดเต็มกว้าง · สีมาตรฐานซ่อนใต้ปุ่ม
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="h-7 w-7 shrink-0 rounded-md border border-slate-300" style={{ background: cur }} />
        <span className="min-w-0 text-xs text-slate-600">{t(`สีตอนนี้ ${nm.th || cur}`, `Now ${nm.en || cur}`)}</span>
        {onApplyAll && <span className="ml-auto"><ApplyAllPlainButton count={allCount} ro={ro} onApply={() => onApplyAll(cur)} /></span>}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex min-w-0 flex-col gap-3">
          {/* ข้อ 3: อยู่ในกลุ่มวัสดุ → เลือกทั้งกลุ่ม / แค่ชิ้นนี้ */}
          {groupName && (
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => setScope("group")} className={chip(scope === "group")}>{t(`ทั้งกลุ่ม “${groupName}”`, `Whole group “${groupName}”`)}</button>
              <button type="button" onClick={() => setScope("one")} className={chip(scope === "one")}>{t("แค่ชิ้นนี้", "Just this piece")}</button>
            </div>
          )}
          {fab.length > 0 && row(t("สีจากผ้าลาย", "From the fabric"), fab.map((c) => sw(c, nameOf(c).th || c)))}
          {recent.length > 0 && row(t("ใช้ล่าสุด", "Recent"), recent.slice(0, 6).map((c) => sw(c, nameOf(c).th || c)))}
          {swatches.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <button type="button" onClick={() => setStdOpen((v) => !v)} aria-expanded={stdOpen} className="inline-flex items-center gap-1 self-start text-[11px] text-indigo-600 hover:underline">
                {t(`สีมาตรฐาน ${swatches.length} สี`, `${swatches.length} standard colours`)}
                <span className={`inline-flex transition ${stdOpen ? "rotate-90" : ""}`}><Icon value="i:chevron-right" size={12} /></span>
              </button>
              {stdOpen && <div className="flex flex-wrap items-center gap-2">{swatches.map((s) => sw(s.color, s.label))}</div>}
            </div>
          )}
          {/* ข้อ 7: มืด–สว่าง · หม่น–สด (ลาก = เห็นบน 3D · ปล่อย = บันทึก) */}
          <div className={`flex flex-col gap-2 ${ro ? "pointer-events-none opacity-50" : ""}`}>
            <RangeInput label={t("มืด ← → สว่าง", "Darker ← → Lighter")} value={light} min={-40} max={40} step={1} defaultValue={0}
              track={`linear-gradient(to right, ${toneColor(base, -40, sat)}, ${toneColor(base, 0, sat)}, ${toneColor(base, 40, sat)})`}
              onChange={(v) => { setLight(v); onPreview(toneColor(base, v, sat), scope); }} onCommit={(v) => onCommit(toneColor(base, v, sat), scope)} />
            <RangeInput label={t("หม่น ← → สด", "Muted ← → Vivid")} value={sat} min={-100} max={100} step={1} defaultValue={0}
              track={`linear-gradient(to right, ${toneColor(base, light, -100)}, ${toneColor(base, light, 0)}, ${toneColor(base, light, 100)})`}
              onChange={(v) => { setSat(v); onPreview(toneColor(base, light, v), scope); }} onCommit={(v) => onCommit(toneColor(base, light, v), scope)} />
            {(light !== 0 || sat !== 0) && <button type="button" onClick={() => { setLight(0); setSat(0); onCommit(base, scope); }} className="self-start text-[11px] text-indigo-600 hover:underline">{t("คืนสีเดิม", "Back to the original colour")}</button>}
          </div>
        </div>
        {/* ข้อ A B: กล่องเลือกสีใหญ่ (ของกลาง ColorPicker size="lg") — มือถืออยู่บนสุด */}
        <div className={`order-first min-w-0 md:order-none ${ro ? "pointer-events-none opacity-50" : ""}`}>
          <ColorPicker size="lg" hideRecent value={cur}
            onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) pick(v); }}
            onPreview={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) onPreview(v.toLowerCase(), scope); }} />
        </div>
      </div>
    </div>
  );
}

/** หน้าตากลุ่มวัสดุของใบนี้ในภาพ 3D: สี · ความสว่าง · ความเงา · ผิว — แถบเลื่อนบันทึกตอนปล่อย (ย้อนกลับได้ครั้งเดียวต่อการลาก) */
function GroupLook({ name: gName, value, ro, swatches, nameOf, onChange }: {
  name: string; value: Omit<LayGroup, "key" | "name">; ro: boolean; swatches: ReturnType<typeof useColorNames>["swatches"];
  nameOf: ReturnType<typeof useColorNames>["name"]; onChange: (v: Omit<LayGroup, "key" | "name">) => void;
}) {
  const t = useT();
  const look: Look3d = value.look ?? {};
  const fin = FINISHES_3D.find((x) => x.key === look.finish);
  const [bright, setBright] = useState(look.bright ?? 0);
  const [gloss, setGloss] = useState(look.gloss ?? fin?.gloss ?? 18);
  useEffect(() => { setBright(look.bright ?? 0); setGloss(look.gloss ?? fin?.gloss ?? 18); }, [look.bright, look.gloss, fin?.gloss]);
  const put = (l: Look3d) => onChange({ ...value, look: { ...look, ...l } });
  const slider = (lbl: string, v: number, lo: number, hi: number, set: (n: number) => void, commit: (n: number) => void) => (
    <label className="flex flex-col gap-0.5 text-[11px] text-slate-500">
      <span className="flex justify-between"><span>{lbl}</span><span className="tabular-nums text-slate-700">{v > 0 && lo < 0 ? `+${v}` : v}</span></span>
      <input type="range" min={lo} max={hi} value={v} disabled={ro} onChange={(e) => set(Number(e.target.value))}
        onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))} onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))} className="w-full accent-indigo-600" />
    </label>
  );
  return (
    <div className="flex flex-col gap-2 border-t border-slate-100 pt-2">
      <div className="text-xs font-semibold">{t(`กลุ่ม “${gName}”`, `Group “${gName}”`)} <span className="font-normal text-slate-400">{t("· ทุกชิ้นในกลุ่มเปลี่ยนตาม", "· every piece in the group follows")}</span></div>
      <div className={`flex items-center gap-2 ${ro ? "pointer-events-none opacity-60" : ""}`}>
        <ColorInput value={value.color} swatches={swatches} allowText={false} onChange={(v) => { if (!/^#[0-9a-f]{6}$/i.test(v)) return; const n = nameOf(v); onChange({ ...value, color: v.toLowerCase(), th: n.th || undefined, en: n.en || undefined }); }} />
        <span className="text-xs text-slate-600">{t(`สี${value.th ?? ""}`, value.en ?? "")}</span>
      </div>
      {slider(t("ความสว่าง", "Brightness"), bright, -50, 50, setBright, (n) => n !== (look.bright ?? 0) && put({ bright: n }))}
      {slider(t("ความเงา", "Shine"), gloss, 0, 100, setGloss, (n) => n !== (look.gloss ?? fin?.gloss ?? 18) && put({ gloss: n }))}
      <span className="text-[11px] text-slate-500">{t("ผิว", "Finish")}</span>
      <div className="flex flex-wrap gap-1">
        {FINISHES_3D.map((x) => (
          <button key={x.key} type="button" disabled={ro} onClick={() => put({ finish: x.key, gloss: undefined })}
            className={`h-7 rounded-full border px-2.5 text-xs disabled:opacity-50 ${look.finish === x.key ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{t(x.th, x.en)}</button>
        ))}
      </div>
      {(look.finish || look.bright || look.gloss != null) && !ro && <button type="button" onClick={() => onChange({ ...value, look: undefined })} className="self-start text-[11px] text-indigo-600 hover:underline">{t("คืนค่าเดิม", "Reset")}</button>}
    </div>
  );
}

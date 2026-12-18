"use client";
/**
 * 👜 แผงของหน้าวางผ้า "โหมดลูกค้า" (เจ้าของขอ 2026-12-12 · แบบ 2 จอ + ข้อ 1, 2, 3)
 *   ModelPanel  = จอโมเดลซ้าย: ภาพจำลองทุกด้าน (ผ้าที่วางจริงบนรูปกระเป๋า) + 3D · ลูกศรซ้าย/ขวา · ซูม · อัปเดตเองตอนขยับชิ้น
 *                 เลือกชิ้นบนกระดาน → พาไปด้านที่เห็นชิ้นนั้น (3D = ชิ้นนั้นสว่าง)
 *   PlainPanel  = แท็บ "สีพื้น · อะไหล่": กระดานว่างโชว์ชิ้นสีพื้น · ทาสีทุกชิ้นสีเดียว / ทีละชิ้น · สีที่ใช้ล่าสุด · สีอะไหล่
 *   ใช้ที่: components/fabric-lay/plan-editor.tsx (เฉพาะ customer) — หน้าพนักงานไม่ใช้
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorInput } from "@/components/color-picker";
import { FINISHES_3D, HW_FINISHES, fillOf, hardwareOf, pieceLocal, type LayBag, type LayFill, type LayGroup, type LayHardware, type LayPiece, type Look3d } from "@/lib/fabric-lay";
import { polyD } from "@/lib/pattern-shape";
import { Bag3DView, type Bag3dPart } from "./bag-3d";
import type { Bag3dBuild } from "./bag3d-modal";
import type { MockPage } from "./mockup-modal";
import { FillCapsules, HardwareEditor, useColorNames } from "./fill-editor";

type Page = { label: string; src: string; ids: string[]; missing: string[] };

/** จอโมเดล: ภาพจำลองแต่ละด้าน + 3D (สร้างใหม่ ~0.5 วิ หลังหยุดขยับ) */
export function ModelPanel({ bag, sig, hot, buildMock, build3d, onPickPiece, onPickHardware }: {
  /** กดชิ้นบนโมเดล 3D */ onPickPiece?: (pieceId: string, copy: number) => void;
  /** กดอะไหล่บนโมเดล 3D */ onPickHardware?: () => void;
  bag: LayBag | null; sig: string;
  /** ชิ้นที่เลือกบนกระดาน (piece id) */ hot: string | null;
  buildMock: (b: LayBag) => Promise<MockPage[]>;
  build3d: (b: LayBag, hot: string | null) => Promise<Bag3dBuild>;
}) {
  const t = useT();
  const [pages, setPages] = useState<Page[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [parts, setParts] = useState<{ parts: Bag3dPart[]; real: boolean } | "err" | null>(null);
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
  useEffect(() => { setPages(null); setIdx(0); setZoom(1); setParts(null); }, [bag?.key]);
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
    const tm = setTimeout(() => { void b3Ref.current(bag, hot).then((r) => ok && setParts(r), () => ok && setParts("err")); }, parts ? 500 : 0);
    return () => { ok = false; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bag?.key, sig, hot, is3d]);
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
            : <div className="h-full overflow-auto p-1"><Bag3DView key={bag.key} parts={parts.parts} height={Math.max(200, h - 56)} onPick={onPickPiece || onPickHardware ? (k) => { const p = parts.parts.find((x) => x.key === k); if (p?.piece && onPickPiece) { picked.current = p.piece; onPickPiece(p.piece, p.copy ?? 0); } else if (p?.hw && onPickHardware) onPickHardware(); } : undefined} /></div>)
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

const RECENT_KEY = "fl_recent_colors";
const readRecent = (): string[] => { try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string" && /^#[0-9a-f]{6}$/.test(x)).slice(0, 8) : []; } catch { return []; } };

/** แท็บสีพื้น · อะไหล่ ของใบที่เลือก */
export function PlainPanel({ bag, pieces, groups, defaults, ro, onChange, focus }: {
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
          <div className="min-w-0 flex-1"><HardwareEditor value={hardwareOf(bag, defaults)} ro={ro} inherited={!bag.hardware} onChange={(h) => onChange({ hardware: h ?? undefined }, t(`สีอะไหล่${h?.th ?? "ตามแบบ"}`, `Hardware ${h?.en ?? "default"}`))} /></div>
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
export function ModelPickPanel({ pick, bag, pieces, groups, defaults, editable, placed, onPlace, onFill, onGroup, onHardware, onClose }: {
  pick: ModelPick; bag: LayBag; pieces: LayPiece[]; groups: LayGroup[]; defaults: { hardware?: LayHardware | null } | null | undefined; editable: boolean;
  /** ชิ้นนี้วางบนผ้าแล้วไหม */ placed: boolean;
  onPlace: () => void; onFill: (f: LayFill) => void;
  /** เปลี่ยนค่ากลุ่มของใบนี้ (ทุกชิ้นในกลุ่มตาม) */ onGroup: (key: string, v: Omit<LayGroup, "key" | "name">) => void;
  onHardware: (h: LayHardware) => void; onClose: () => void;
}) {
  const t = useT();
  const { name, swatches } = useColorNames();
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
        <span className="text-[11px] text-slate-500">{t("สี", "Colour")}</span>
        <HardwareEditor value={hardwareOf(bag, defaults)} ro={!editable} inherited={!bag.hardware} onChange={(h) => h && onHardware({ ...h, ...(hw.finish ? { finish: hw.finish } : {}) })} />
        <span className="text-[11px] text-slate-500">{t("ผิว", "Finish")}</span>
        <div className="flex flex-wrap gap-1">
          {HW_FINISHES.map((f) => <button key={f.key} type="button" disabled={!editable} onClick={() => onHardware({ ...hw, finish: f.key })} className={chip((hw.finish ?? "shiny") === f.key)}>{t(f.th, f.en)}</button>)}
        </div>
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
  return (
    <div className={box}>
      {head(label, !fabric ? t("ไม่ต้องวางบนผ้าลาย", "Not cut from the patterned fabric") : placed ? t("วางบนผ้าแล้ว", "On the fabric") : t("ยังไม่วาง", "Not placed yet"))}
      {fabric && !placed && editable && <button type="button" onClick={onPlace} className="h-8 rounded-md bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700">{t("วางเลย", "Place it")}</button>}
      <span className="text-[11px] text-slate-500">{t("ชิ้นนี้ทำจาก", "Made from")}</span>
      <FillCapsules value={raw ?? { kind: "fabric" }} groups={groups} ro={!editable} onChange={onFill} />
      {g && f.kind === "plain" && <GroupLook key={g.key} name={g.name} value={{ color: f.color, ...(f.th ? { th: f.th } : {}), ...(f.en ? { en: f.en } : {}), ...(f.material ? { material: f.material } : {}), ...(f.look ? { look: f.look } : {}) }}
        ro={!editable} swatches={swatches} nameOf={name} onChange={(v) => onGroup(g.key, v)} />}
      {f.kind === "plain" && !g && <div className="text-[11px] text-slate-500">{t("สีพื้นเอง — ตั้งผิว/ความเงาได้เมื่อใช้กลุ่มวัสดุ", "Own colour — finish and shine are set on a material group")}</div>}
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

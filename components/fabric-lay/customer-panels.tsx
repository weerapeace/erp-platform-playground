"use client";
/**
 * 👜 แผงของหน้าวางผ้า "โหมดลูกค้า" (เจ้าของขอ 2026-12-12 · แบบ 2 จอ + ข้อ 1, 2, 3)
 *   ModelPanel  = จอโมเดลซ้าย: ภาพจำลองทุกด้าน (ผ้าที่วางจริงบนรูปกระเป๋า) + 3D · ลูกศรซ้าย/ขวา · ซูม · อัปเดตเองตอนขยับชิ้น
 *                 เลือกชิ้นบนกระดาน → พาไปด้านที่เห็นชิ้นนั้น (3D = ชิ้นนั้นสว่าง)
 *   ModelPickPanel = แผงของชิ้น/อะไหล่ที่กดบนโมเดล 3D · วัสดุทั้งใบ = material-panel.tsx (BagMaterials)
 *   ใช้ที่: components/fabric-lay/plan-editor.tsx (ลูกค้า + พนักงาน)
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorInput, ColorPicker } from "@/components/color-picker";
import { CUSTOMER_HW_FINISHES, HW_FINISHES, fillOf, hardwareOf, pieceLocal, type LayBag, type LayFill, type LayGroup, type LayHardware, type LayPiece, type Look3d, type PlainFill } from "@/lib/fabric-lay";
import { RangeInput } from "@/components/range-input";
import { colorsFromImage } from "@/lib/image-colors-client";
import { colorAll, materialAll, materialLabel, plainRows } from "@/lib/fabric-lay-materials";
import { polyD } from "@/lib/pattern-shape";
import { Bag3DView, type Bag3dPart } from "./bag-3d";
import type { Bag3dBuild } from "./bag3d-modal";
import type { MockPage } from "./mockup-modal";
import { HardwareEditor, useColorNames } from "./fill-editor";
import { ApplyAllPlainButton, MadeFrom, MaterialChooser } from "./material-panel";
import { MetalShades } from "./metal-shades";
import { pushRecent, readRecent, toneColor } from "./tone";

type Page = { label: string; src: string; ids: string[]; missing: string[] };

/** จอโมเดล: ภาพจำลองแต่ละด้าน + 3D (สร้างใหม่ ~0.5 วิ หลังหยุดขยับ) */
export function ModelPanel({ openReq, bag, sig, hot, peek, buildMock, build3d, onPickPiece, onPickHardware, onLight, lightOn }: {
  /** ชิ้นที่ชี้อยู่ในรายการ "ยังไม่วาง" → ไฮไลต์บน 3D (ไม่เปลี่ยนด้านที่ดู) */ peek?: string | null;
  /** ขอให้เปิดกระเป๋าใน 3D (กดแถว "ซับใน") — เปลี่ยนเลข = เปิด */ openReq?: number;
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
  useEffect(() => { if (openReq && pages) { setIdx(pages.length); setOpenOn(true); } }, [openReq, !!pages]); // eslint-disable-line react-hooks/exhaustive-deps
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
            : <div className="h-full overflow-auto p-1"><Bag3DView key={bag.key} parts={parts.parts} total={h - 8} onLight={onLight} lightOn={lightOn} alt={alt} altOn={openOn} onAlt={parts.canOpen ? () => setOpenOn((x) => !x) : undefined} onPick={onPickPiece || onPickHardware ? (k) => { const p = (openOn && alt ? alt : parts.parts).find((x) => x.key === k); if (p?.piece && onPickPiece) { picked.current = p.piece; onPickPiece(p.piece, p.copy ?? 0); } else if (p?.hw && onPickHardware) onPickHardware(); } : undefined} /></div>)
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

/** อะไหล่หน้าลูกค้า: โลหะ + เฉด (MetalShades) + ผิว เงา/ด้าน (เจ้าของเลือก 2026-12-22 รอบ 6 + เฉดแบบ B) */
export function CustomerHardwarePicker({ value, ro, onChange }: { value: LayHardware | null; ro: boolean; onChange: (h: LayHardware) => void }) {
  const t = useT();
  const fin = value?.finish ?? "shiny";
  return (
    <div className="flex flex-col gap-2">
      <MetalShades value={value} ro={ro} onPick={(h) => onChange({ ...h, finish: CUSTOMER_HW_FINISHES.includes(fin) ? fin : "shiny" })} />
      <span className="text-[11px] text-slate-500">{t("ผิว", "Finish")}</span>
      <div className="flex flex-wrap gap-1.5">
        {HW_FINISHES.filter((f) => CUSTOMER_HW_FINISHES.includes(f.key)).map((f) => (
          <button key={f.key} type="button" disabled={!value || ro} onClick={() => value && onChange({ ...value, finish: f.key })}
            className={`h-7 rounded-full border px-3.5 text-xs disabled:opacity-50 ${fin === f.key ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}>{t(f.th, f.en)}</button>
        ))}
      </div>
    </div>
  );
}

/** 🖱️ กดชิ้นบนโมเดล 3D ในกระดานวางผ้า (เจ้าของเลือกข้อ 1-6 · 2026-12-18)
 *  ชิ้นที่ยังไม่วาง / ชิ้นสีพื้น → แผงนี้: วางเลย · วัสดุ + ลายผิว (MaterialChooser) · สี (ทุกชิ้นของส่วนเดียวกัน หรือแค่ชิ้นนี้)
 *  อะไหล่ → สี (HardwareEditor กลาง) + ผิว (เงา/ด้าน/รมดำ) · ทุกการเปลี่ยนผ่าน updateBag ของกระดาน = ย้อนกลับได้ */
export type ModelPick = { bag: string; kind: "piece"; id: string; copy: number } | { bag: string; kind: "hw" };
export function ModelPickPanel({ pick, bag, pieces, groups, defaults, editable, placed, fabricKey, onPlace, onFill, onGroup, onBag, onHardware, onPreview, onClose, customer, mesh }: {
  /** กลุ่มที่โมเดล 3D ใช้ — นับ "ทุกชิ้นสีพื้น" */ mesh: Set<string>;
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
  /** เปลี่ยนวัสดุ/สี: ทุกชิ้นของส่วนเดียวกัน หรือแค่ชิ้นนี้ */ const [scope, setScope] = useState<"one" | "group">("group");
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
  const wide = scope === "group" && !!g;
  const setLook = (look: Look3d) => {
    if (f.kind !== "plain") return;
    if (wide && g) onGroup(g.key, { ...gValue(f), look }, "");
    else { const { group: _g, ...own } = f; onFill({ ...own, look }, ""); }
  };
  const toMaterial = (look: Look3d) => { const m = materialLabel(look); onFill({ ...plainOf(readRecent()[0] ?? "#1f1f1f"), look }, t(`${label} เป็น${m?.[0] ?? "สีพื้น"}แล้ว — ไม่ต้องวางบนผ้า`, `${label} is now ${m?.[1] ?? "plain"} — not cut from the fabric`)); };
  return (
    <div className={box}>
      {head(label, !fabric ? t("ไม่ต้องวางบนผ้าลาย", "Not cut from the patterned fabric") : placed ? t("วางบนผ้าแล้ว", "On the fabric") : t("ยังไม่วาง", "Not placed yet"))}
      {fabric && !placed && editable && <button type="button" onClick={onPlace} className="h-8 rounded-md bg-indigo-600 text-xs font-semibold text-white hover:bg-indigo-700">{t("วางเลย", "Place it")}</button>}
      {/* ข้อ 4: ชิ้นผ้าลาย → ทาสีพื้นแทนได้จากแผงนี้เลย */}
      {fabric && editable && <button type="button" onClick={() => { const c = readRecent()[0] ?? "#1f1f1f"; onFill(plainOf(c), t(`${label} เป็นสีพื้นแล้ว — เลือกสีด้านล่าง`, `${label} is now a plain colour — pick one below`)); }} className="h-8 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50">{t("ทาสีพื้นแทน", "Use a plain colour instead")}</button>}
      <span className="text-[11px] text-slate-500">{fabric ? t("หรือเปลี่ยนชิ้นนี้เป็นวัสดุ", "Or make this piece from") : t("วัสดุ", "Material")}</span>
      {fabric
        ? <MadeFrom value={f} ro={!editable} color={readRecent()[0] ?? "#1f1f1f"} onFabric={() => undefined} onMaterial={toMaterial} />
        : f.kind === "plain" && <>
          {g && (
            <div className="flex flex-wrap gap-1">
              <button type="button" onClick={() => setScope("group")} aria-pressed={wide} className={chip(wide)}>{t(`ทุกชิ้น “${g.name}”`, `All “${g.name === "หนังหลัก" ? "Main material" : g.name}”`)}</button>
              <button type="button" onClick={() => setScope("one")} aria-pressed={!wide} className={chip(!wide)}>{t("แค่ชิ้นนี้", "Just this piece")}</button>
            </div>
          )}
          <MaterialChooser look={f.look} color={f.color} ro={!editable} onChange={setLook} allCount={onBag ? plainRows(bag, pieces, groups, mesh).length : 0}
            onApplyAll={onBag ? (l) => onBag(materialAll(bag, pieces, groups, mesh, l)) : undefined} />
          {editable && <button type="button" onClick={() => onFill({ kind: "fabric" })} className="self-start text-[11px] text-indigo-600 hover:underline">{t("เปลี่ยนกลับเป็นผ้าลาย", "Make it from the fabric again")}</button>}
        </>}
      {f.kind === "plain" && <PieceColorPicker key={p.id} color={f.color} scope={wide ? "group" : "one"} fabricKey={fabricKey ?? null} ro={!editable}
        swatches={swatches} nameOf={name}
        allCount={onBag ? plainRows(bag, pieces, groups, mesh).length : 0}
        onApplyAll={(hex) => { onPreview?.(null); onBag?.(colorAll(bag, pieces, groups, mesh, { color: hex, th: name(hex).th || undefined, en: name(hex).en || undefined })); pushRecent(hex); }}
        onPreview={(hex, scope) => onPreview?.(hex ? patchFor(hex, scope) : null)}
        onCommit={(hex, scope) => {
          onPreview?.(null);
          if (hex === f.color) return;
          if (scope === "group" && g) { const nm = name(hex); onGroup(g.key, { ...gValue(f), color: hex, th: nm.th || undefined, en: nm.en || undefined }, ""); }
          else onFill(plainOf(hex, f), "");   // เปลี่ยนสีไม่ต้องมีแจ้งเตือนมุมจอ (เจ้าของสั่ง 2026-12-22) · ย้อนกลับ = Ctrl+Z / ปุ่มย้อนกลับของกระดาน
          pushRecent(hex);
        }} />}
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
function PieceColorPicker({ color, scope, fabricKey, ro, swatches, nameOf, onPreview, onCommit, allCount = 0, onApplyAll }: {
  /** จำนวนชิ้นสีพื้นของใบนี้ + ทาทั้งใบ (ซ่อนเมื่อ < 2) */ allCount?: number; onApplyAll?: (hex: string) => void;
  /** สีนี้ใช้กับทุกชิ้นของส่วนเดียวกัน หรือแค่ชิ้นนี้ (ปุ่มเลือกอยู่บนแผง) */ scope: "one" | "group"; color: string; fabricKey: string | null; ro: boolean;
  swatches: ReturnType<typeof useColorNames>["swatches"]; nameOf: ReturnType<typeof useColorNames>["name"];
  /** สีระหว่างลาก (null = เลิกพรีวิว) */ onPreview: (hex: string | null, scope: "one" | "group") => void;
  /** ปล่อยแล้ว = บันทึก (ย้อนกลับได้ที่แจ้งเตือนมุมจอ) */ onCommit: (hex: string, scope: "one" | "group") => void;
}) {
  const t = useT();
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
  // แบบรอบ 3 (เจ้าของเลือก 2026-12-22 · A B C D): ซ้าย = ทางลัด (สีจากผ้า · ล่าสุด · แถบปรับโทน) · ขวา = กล่องเลือกสีใหญ่ + R G B
  //   มือถือ = กล่องสีขึ้นบนสุดเต็มกว้าง · สีมาตรฐานซ่อนใต้ปุ่ม
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <span className="h-7 w-7 shrink-0 rounded-md border border-slate-300" style={{ background: cur }} />
        <span className="min-w-0 text-xs text-slate-600">{t(`สีตอนนี้ ${nm.th || cur}`, `Now ${nm.en || cur}`)}</span>
        {onApplyAll && <span className="ml-auto"><ApplyAllPlainButton count={allCount} ro={ro} onApply={() => onApplyAll(cur)} /></span>}
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[repeat(auto-fit,minmax(min(100%,200px),1fr))]">
        <div className="flex min-w-0 flex-col gap-3">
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

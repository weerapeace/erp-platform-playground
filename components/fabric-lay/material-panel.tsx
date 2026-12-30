"use client";
/**
 * 🧵 เลือกวัสดุตรง ๆ ในแผนวาง (เจ้าของเลือก 2026-12-22 แบบ A + ข้อ 1-4) — แทนปุ่ม "กลุ่มวัสดุ"
 *   MaterialChooser = การ์ด หนัง · แคนวาส · ไนลอน · PU + ลายผิว 2 แบบ (รูปตัวอย่างทาสีจริง) + ความสว่าง/ความเงา (พับไว้)
 *   MadeFrom        = "ชิ้นนี้ทำจาก" ผ้าลาย / วัสดุ (แผงของชิ้นที่กดบนผ้า)
 *   BagMaterials    = วัสดุ · สี ของทั้งใบ: ส่วนสีพื้นทุกส่วน · ซับใน (เปิดกระเป๋าใน 3D ให้เห็น) · อะไหล่
 *   กติกา/ข้อมูล: lib/fabric-lay-materials · ลายผิว: ./surface-tex · ทุกการเปลี่ยนผ่าน onChange ของใบ = ย้อนกลับได้
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { ColorInput } from "@/components/color-picker";
import { RangeInput } from "@/components/range-input";
import { FINISHES_3D, MATERIALS_3D, TEX_SCALE, texScale, fillOf, hardwareOf, isLining, type LayBag, type LayFill, type LayGroup, type LayHardware, type LayPiece, type Look3d, type PlainFill } from "@/lib/fabric-lay";
import { lookGloss } from "@/lib/fabric-lay-3d";
import { colorAll, liningOf, matOf, materialAll, materialLabel, plainRows, setStyle, withMaterial, type StylePatch, type StyleSet } from "@/lib/fabric-lay-materials";
import { useColorNames } from "./fill-editor";
import { surfaceThumb, useSurfaceVersion } from "./surface-tex";
import { pushRecent, readRecent } from "./tone";

/** ปุ่ม "ใช้สีนี้กับชิ้นสีพื้นทั้งใบ (N ชิ้น)" — ใช้ร่วมแผงกดชิ้นบน 3D และแผงวัสดุ · ซ่อนเมื่อมีชิ้นสีพื้นชิ้นเดียว */
export function ApplyAllPlainButton({ count, ro, onApply }: { count: number; ro: boolean; onApply: () => void }) {
  const t = useT(); useSurfaceVersion();
  if (count < 2 || ro) return null;
  return <button type="button" onClick={onApply} title={t("ทุกชิ้นสีพื้นของใบนี้เป็นสีเดียวกัน — Ctrl+Z ย้อนกลับได้ทีเดียว", "Every plain piece of this bag gets this colour — one Ctrl+Z undoes it")}
    className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-left text-xs font-medium leading-tight text-indigo-700 hover:bg-indigo-100">
    <span className="shrink-0"><Icon value="i:palette" size={13} /></span>{t("ใช้สีนี้กับชิ้นสีพื้นทั้งใบ", "Use this colour on all plain pieces")}
  </button>;
}
const card = (on: boolean) => `overflow-hidden rounded-lg border-2 text-center text-[11px] leading-tight disabled:opacity-60 ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`;

export function MaterialChooser({ look, color, ro, onChange, onApplyAll, allCount = 0 }: {
  look: Look3d | undefined; color: string; ro?: boolean; onChange: (l: Look3d) => void;
  /** ข้อ 1: ใช้วัสดุนี้กับทุกส่วนสีพื้น (ซ่อนเมื่อมีส่วนเดียว หรือยังไม่เลือกวัสดุ) */ onApplyAll?: (l: Look3d) => void; allCount?: number;
}) {
  const t = useT(); useSurfaceVersion();
  const cur = matOf(look), m = MATERIALS_3D.find((x) => x.key === cur) ?? null;
  const old = !look?.mat && look?.finish ? FINISHES_3D.find((f) => f.key === look.finish) ?? null : null;
  const [fine, setFine] = useState(false);
  const gloss0 = lookGloss(look), bright0 = look?.bright ?? 0;
  const [gloss, setGloss] = useState(gloss0), [bright, setBright] = useState(bright0);
  useEffect(() => { setGloss(gloss0); setBright(bright0); }, [gloss0, bright0]);
  const size0 = texScale(look), [size, setSize] = useState<number>(size0);
  useEffect(() => { setSize(size0); }, [size0]);
  const thumb = (k: Parameters<typeof surfaceThumb>[0], g: number, cls: string) => <span className={`block w-full bg-cover ${cls}`} style={{ backgroundImage: `url(${surfaceThumb(k, color, g)})` }} />;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={t("วัสดุ", "Material")}>
        {MATERIALS_3D.map((x) => {
          const tx = x.tex.find((q) => q.key === look?.tex) ?? x.tex[0];
          return <button key={x.key} type="button" disabled={ro} aria-pressed={cur === x.key} onClick={() => look?.mat !== x.key && onChange(withMaterial(look, x.key))} className={card(cur === x.key)}>
            {thumb(tx.key, tx.gloss, "h-10")}<span className="block truncate px-0.5 py-1">{t(x.th, x.en)}</span></button>;
        })}
      </div>
      {m && (
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t("ลายผิว", "Surface")}>
          {m.tex.map((x) => (
            <button key={x.key} type="button" disabled={ro} aria-pressed={look?.tex === x.key} onClick={() => look?.tex !== x.key && onChange(withMaterial(look, m.key, x.key))} className={`${card(look?.tex === x.key)} flex items-stretch text-left`}>
              {thumb(x.key, x.gloss, "min-h-8 !w-10 shrink-0")}<span className="flex min-w-0 items-center px-1.5 py-1">{t(x.th, x.en)}</span></button>
          ))}
        </div>
      )}
      {look?.mat && look.tex !== "pu-smooth" && (
        <div className={ro ? "pointer-events-none opacity-60" : ""}>
          <RangeInput label={t("ขนาดลาย", "Texture size")} value={size} min={TEX_SCALE.min} max={TEX_SCALE.max} step={TEX_SCALE.step} unit="%" defaultValue={TEX_SCALE.def} onChange={setSize} onCommit={(v) => v !== size0 && onChange({ ...look, scale: v === TEX_SCALE.def ? undefined : v })} />
        </div>
      )}
      {old && <span className="text-[11px] text-slate-500">{t(`ผิวเดิม: ${old.th} — เลือกลายผิวด้านบนได้`, `Current finish: ${old.en} — pick a surface above`)}</span>}
      {onApplyAll && look?.mat && allCount > 1 && !ro && (
        <button type="button" onClick={() => onApplyAll(look)} title={t("เปลี่ยนวัสดุทุกส่วนสีพื้นของใบนี้ สีคงเดิม ไม่รวมซับใน · ย้อนกลับได้", "Changes the material of every plain part, keeps colours, not the lining · undo available")}
          className="inline-flex min-h-8 items-center justify-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"><Icon value="i:stack" size={13} />{t("ใช้กับทุกชิ้นสีพื้น", "Use on all plain pieces")}</button>
      )}
      <button type="button" onClick={() => setFine((v) => !v)} aria-expanded={fine} className="inline-flex items-center gap-1 self-start text-[11px] text-indigo-600 hover:underline">
        <span className={`inline-flex transition ${fine ? "rotate-90" : ""}`}><Icon value="i:chevron-right" size={12} /></span>{t("ความสว่าง · ความเงา", "Brightness · shine")}</button>
      {fine && (
        <div className={`flex flex-col gap-2 ${ro ? "pointer-events-none opacity-60" : ""}`}>
          <RangeInput label={t("ความสว่าง", "Brightness")} value={bright} min={-50} max={50} step={1} defaultValue={0} onChange={setBright} onCommit={(v) => v !== bright0 && onChange({ ...look, bright: v || undefined })} />
          <RangeInput label={t("ความเงา", "Shine")} value={gloss} min={0} max={100} step={1} defaultValue={lookGloss({ ...look, gloss: undefined })} onChange={setGloss} onCommit={(v) => v !== gloss0 && onChange({ ...look, gloss: v })} />
        </div>
      )}
    </div>
  );
}

/** ชิ้นนี้ทำจาก: ผ้าลาย หรือวัสดุ (เลือกวัสดุ = เป็นสีพื้น ไม่ต้องวางบนผ้า) */
export function MadeFrom({ value, ro, color, onFabric, onMaterial }: { value: LayFill; ro?: boolean; /** สีเริ่มเมื่อเปลี่ยนจากผ้าลาย */ color: string; onFabric: () => void; onMaterial: (l: Look3d) => void }) {
  const t = useT(); useSurfaceVersion();
  const plain = value.kind === "plain" ? value : null, cur = plain ? matOf(plain.look) : null;
  const pill = (on: boolean) => `inline-flex h-8 items-center gap-1.5 rounded-full border-[1.5px] px-2.5 text-xs disabled:opacity-60 ${on ? "border-indigo-500 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button type="button" disabled={ro} aria-pressed={!plain} onClick={() => plain && onFabric()} className={pill(!plain)}>
        <span className="h-3.5 w-3.5 rounded-sm" style={{ background: "repeating-linear-gradient(45deg,#f59e0b 0 2px,#fde68a 2px 4px)" }} aria-hidden />{t("ผ้าลาย", "Fabric")}</button>
      {MATERIALS_3D.map((m) => (
        <button key={m.key} type="button" disabled={ro} aria-pressed={cur === m.key} onClick={() => plain?.look?.mat !== m.key && onMaterial(withMaterial(plain?.look, m.key))} className={pill(cur === m.key)}>
          <span className="h-3.5 w-3.5 rounded-full border border-slate-300 bg-cover" style={{ backgroundImage: `url(${surfaceThumb(m.tex[0].key, plain?.color ?? color, m.tex[0].gloss)})` }} aria-hidden />{t(m.th, m.en)}</button>
      ))}
    </div>
  );
}

/** วัสดุ · สี ของกระเป๋าทั้งใบ */
export function BagMaterials({ bag, pieces, groups, defaults, mesh, openOnly, ro, hardware, canOpen, onOpenBag, onChange, onPreview }: {
  bag: LayBag; pieces: LayPiece[]; groups: LayGroup[]; defaults: { hardware?: LayHardware | null } | null | undefined; ro: boolean;
  /** กลุ่มที่โมเดล 3D ใช้ (meshGroupKeys) */ mesh: Set<string>;
  /** กลุ่มที่เห็นเฉพาะตอนเปิดกระเป๋า — กดแถวแล้วเปิดใน 3D ให้ด้วย */ openOnly?: Set<string>;
  /** ตัวเลือกอะไหล่ (ลูกค้า/พนักงานคนละตัว) */ hardware: ReactNode;
  /** แบบนี้มีโมเดลตอนเปิด */ canOpen?: boolean;
  /** ข้อ 3: กดซับใน = เปิดกระเป๋าใน 3D */ onOpenBag?: () => void;
  onChange: (patch: Partial<LayBag>, msg: string) => void;
  onPreview?: (patch: Partial<LayBag> | null) => void;
}) {
  const t = useT(); useSurfaceVersion();
  const { name, swatches } = useColorNames();
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => plainRows(bag, pieces, groups, mesh), [bag, pieces, groups, mesh]);
  const lining = useMemo(() => liningOf(bag, pieces, groups, mesh), [bag, pieces, groups, mesh]);
  const hw = hardwareOf(bag, defaults);
  const fabricPieces = pieces.filter((p) => !p.joinOf && !isLining(p) && fillOf(bag, p, groups).kind === "fabric");
  const toggle = (k: string) => { onPreview?.(null); setOpen((o) => (o === k ? null : k)); };
  const row = (key: string, title: string, sub: string, swatch: string | null, body: ReactNode, onOpen?: () => void) => (
    <div key={key} className={`rounded-lg border ${open === key ? "border-indigo-300" : "border-slate-200"} bg-white`}>
      <button type="button" aria-expanded={open === key} onClick={() => { if (open !== key) onOpen?.(); toggle(key); }} className="flex min-h-11 w-full items-center gap-2 px-2 py-1.5 text-left hover:bg-slate-50">
        <span className="h-7 w-7 shrink-0 rounded-md border border-slate-300 bg-cover" style={swatch ? (swatch.startsWith("data:") ? { backgroundImage: `url(${swatch})` } : { background: swatch }) : { background: "repeating-linear-gradient(45deg,#f59e0b 0 3px,#fde68a 3px 6px)" }} />
        <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-slate-800">{title}</span><span className="block truncate text-[11px] text-slate-500">{sub}</span></span>
        <span className={`inline-flex text-slate-400 transition ${open === key ? "rotate-90" : ""}`}><Icon value="i:chevron-right" size={14} /></span>
      </button>
      {open === key && <div className="border-t border-slate-100 p-2">{body}</div>}
    </div>
  );
  const setColor = (hex: string, set: (v: StyleSet) => StylePatch) => { onPreview?.(null); onChange(set(colorSet(hex)), ""); pushRecent(hex.toLowerCase()); };
  const colorSet = (hex: string): StyleSet & { color: string } => { const n = name(hex); return { color: hex.toLowerCase(), th: n.th || undefined, en: n.en || undefined }; };
  const swatchOf = (f: PlainFill) => { const x = MATERIALS_3D.find((m) => m.key === f.look?.mat)?.tex.find((q) => q.key === f.look?.tex); return x ? surfaceThumb(x.key, f.color, x.gloss) : f.color; };
  const subOf = (f: PlainFill, n: number) => { const l = materialLabel(f.look); return [l ? t(l[0], l[1]) : t("ยังไม่เลือกวัสดุ", "No material yet"), t(f.th ? `สี${f.th}` : f.color, f.en || f.color), n ? t(`${n} ชิ้น`, `${n} pcs`) : ""].filter(Boolean).join(" · "); };
  const editor = (f: PlainFill, set: (v: StyleSet) => StylePatch, all: boolean) => (
    <div className="flex flex-col gap-2.5">
      <MaterialChooser look={f.look} color={f.color} ro={ro} onChange={(l) => onChange(set({ look: l }), "")}
        allCount={all ? rows.length : 0} onApplyAll={all ? (l) => { const m = materialLabel(l); onChange(materialAll(bag, pieces, groups, mesh, l), t(`ชิ้นสีพื้นทุกชิ้นเป็น${m?.[0] ?? ""}แล้ว`, `All plain pieces are now ${m?.[1] ?? ""}`)); } : undefined} />
      <div className={`flex flex-wrap items-center gap-1.5 ${ro ? "pointer-events-none opacity-60" : ""}`}>
        <span className="w-full text-[11px] text-slate-500">{t("สี", "Colour")}</span>
        {[...readRecent().slice(0, 4).map((c) => ({ color: c })), ...swatches.slice(0, 14)].filter((s, i, a) => a.findIndex((x) => x.color.toLowerCase() === s.color.toLowerCase()) === i).map((s) => <button key={s.color} type="button" onClick={() => setColor(s.color, set)} title={t(name(s.color).th, name(s.color).en)} aria-label={t(name(s.color).th, name(s.color).en)} className={`h-6 w-6 rounded-full border ${s.color.toLowerCase() === f.color ? "border-indigo-600 ring-2 ring-indigo-500 ring-offset-1" : "border-slate-300"}`} style={{ background: s.color }} />)}
        <ColorInput value={f.color} swatches={swatches} allowText={false} onPreview={(v) => /^#[0-9a-f]{6}$/i.test(v) && onPreview?.(set(colorSet(v)))} onChange={(v) => { if (/^#[0-9a-f]{6}$/i.test(v)) setColor(v, set); }} />
      </div>
      {all && <ApplyAllPlainButton count={rows.length} ro={ro} onApply={() => onChange(colorAll(bag, pieces, groups, mesh, colorSet(f.color)), t("ชิ้นสีพื้นทั้งใบเป็นสีเดียวกันแล้ว", "All plain pieces now share this colour"))} />}
    </div>
  );
  const setLining = (v: StyleSet) => setStyle(bag, pieces, groups, lining ?? {}, v);
  const liningFill: PlainFill = lining?.fill ?? { kind: "plain", color: "#1f1f1f", th: "ดำ", en: "black" };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-xs font-semibold text-slate-700">{t("วัสดุ · สี", "Materials · colours")}</div>
      {rows.map((r) => row(r.key, r.name === "หนังหลัก" ? t(r.name, "Main material") : r.name, subOf(r.fill, r.count), swatchOf(r.fill), editor(r.fill, (v) => setStyle(bag, pieces, groups, r.kind === "group" ? { groups: [r.id] } : { pieces: [r.id] }, v), true), canOpen && r.kind === "group" && !r.count && openOnly?.has(r.id) ? onOpenBag : undefined))}
      {!rows.length && <p className="rounded-lg border border-dashed border-slate-300 p-2 text-[11px] text-slate-500">{t("ใบนี้ยังไม่มีชิ้นสีพื้น — กดชิ้นบนโมเดล 3D หรือบนผ้า แล้วเลือกวัสดุ", "No plain pieces yet — tap a piece on the 3D model or the fabric, then pick a material")}</p>}
      {lining
        ? row("lining", t("ซับใน", "Lining"), lining.fill ? subOf(lining.fill, 0) : t("ตัดจากผ้าลาย", "Cut from the fabric"), lining.fill ? swatchOf(lining.fill) : null, (
          <div className="flex flex-col gap-2">
            {lining.pieces.length > 0 && !lining.groups.length && lining.fill && !ro && <button type="button" onClick={() => onChange({ fills: { ...(bag.fills ?? {}), ...Object.fromEntries(lining.pieces.map((id) => [id, { kind: "fabric" as const }])) } }, t("ซับในตัดจากผ้าลาย — ไปวางบนผ้าด้วย", "Lining is cut from the fabric — place it too"))} className="self-start text-[11px] text-indigo-600 hover:underline">{t("ใช้ผ้าลายเป็นซับใน", "Use the fabric as lining")}</button>}
            {editor(liningFill, setLining, false)}
          </div>), canOpen ? onOpenBag : undefined)
        : <p className="px-1 text-[11px] text-slate-400">{t("แบบกระเป๋านี้ยังไม่ได้ตั้งชิ้นซับใน", "This bag pattern has no lining pieces yet")}</p>}
      {row("hw", t("อะไหล่", "Hardware"), hw ? t(hw.th, hw.en) : t("ตามแบบ", "Default"), hw?.color ?? "#a1a1aa", hardware)}
      {!ro && fabricPieces.length > 0 && (
        <details className="px-1 text-[11px] text-slate-500">
          <summary className="cursor-pointer py-1 text-indigo-600">{t(`เปลี่ยนชิ้นผ้าลายเป็นสีพื้น (${fabricPieces.length})`, `Make a patterned piece plain (${fabricPieces.length})`)}</summary>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {fabricPieces.map((p) => <button key={p.id} type="button" className="min-h-7 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-slate-700 hover:bg-slate-50"
              onClick={() => { const c = rows[0]?.fill ?? { kind: "plain" as const, ...colorSet(readRecent()[0] ?? "#1f1f1f") }; const { group: _g, material: _m, look, ...rest } = c; const fill: PlainFill = { ...rest, ...(look?.mat ? { look: withMaterial(null, look.mat, look.tex) } : {}) };   /* วัสดุเดียวกับส่วนแรก แต่ไม่เอาความสว่าง/เงาที่ปรับไว้มาด้วย */
              onChange({ fills: { ...(bag.fills ?? {}), [p.id]: fill } }, t(`${p.name} เป็นสีพื้นแล้ว`, `${p.name} is now plain`)); setOpen(`p:${p.id}`); }}>{p.name}</button>)}
          </div>
        </details>
      )}
    </div>
  );
}

"use client";

/**
 * ตัวตั้งค่าการ์ด (ของกลาง) — แต่งหน้าตาการ์ดแยกตามประเภท เก็บต่อผู้ใช้ (สเปกการเงินข้อ 2 · ภาพดีไซน์ "ตั้งค่าการ์ด")
 *
 * ใช้ 3 ชิ้น:
 *   const cp = useCardPrefs("cashflow_board");                 // โหลด/บันทึกค่าของฉัน (scope ต้องอยู่ใน CARD_PREF_SCOPES)
 *   <CardPrefsProvider prefs={cp.prefs} types={TYPES}> … </CardPrefsProvider>   // ครอบส่วนที่มีการ์ด
 *   const look = useCardLook(typeKey);                         // ในการ์ด: { className, style, badgeStyle, amountColor(dir) }
 *   <CardPrefsModal open … types={TYPES} prefs={cp.prefs} onSave={cp.save} samples={…} />   // ป๊อปตั้งค่า (ยืนยันก่อนบันทึก + ย้อนกลับได้)
 *
 * ค่า/ชุดสำเร็จรูป/ตัวคิด: lib/card-prefs · ที่เก็บ: ตาราง card_prefs ผ่าน /api/card-prefs (audit) · คู่มือ docs/card-prefs.md
 * เคารพ prefers-reduced-motion (CSS) + สวิตช์ "ปิดแอนิเมชันทั้งหมด"
 */
import "./card-prefs.css";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { THEME_FONTS, fontsHref } from "@/lib/erp-theme-fonts";
import {
  CARD_ANIMS, CARD_DENSITIES, CARD_FONTS, CARD_PRESETS, CARD_RADII, CARD_SCALES, CARD_SPEEDS, CARD_STYLES, EMPTY_CARD_PREFS,
  applyCardPreset, cardFontFamily, cardPrefDiffCount, cleanCardPrefs, hexAlpha, isTypeCustomized, resetCardPrefs, resolveCardPref, setCardPref,
  type CardFont, type CardPrefType, type CardPrefValues, type CardPrefs,
} from "@/lib/card-prefs";

export type { CardPrefType, CardPrefs, CardPrefValues } from "@/lib/card-prefs";

// ---------------------------------------------------------------- โหลด/บันทึก

const lsKey = (scope: string) => `card-prefs:${scope}`;

/** ค่าการ์ดของฉันในหน้านี้ — อ่านจากเครื่องก่อน (เร็ว) แล้วเทียบกับเซิร์ฟเวอร์ · save = บันทึกจริง (ผ่าน API + audit) */
export function useCardPrefs(scope: string) {
  const [prefs, setPrefs] = useState<CardPrefs>(EMPTY_CARD_PREFS);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancel = false;
    try { const raw = localStorage.getItem(lsKey(scope)); if (raw) setPrefs(cleanCardPrefs(JSON.parse(raw))); } catch { /* โหมดส่วนตัว */ }
    apiFetch(`/api/card-prefs?scope=${encodeURIComponent(scope)}`).then((r) => r.json()).then((j) => {
      if (cancel || !j?.data) return;
      const p = cleanCardPrefs(j.data.prefs);
      setPrefs(p);
      try { localStorage.setItem(lsKey(scope), JSON.stringify(p)); } catch { /* ไม่เป็นไร */ }
    }).catch(() => { /* ใช้ค่าในเครื่อง/ค่าเริ่มต้น */ }).finally(() => { if (!cancel) setLoaded(true); });
    return () => { cancel = true; };
  }, [scope]);

  /** บันทึก — คืนข้อความผิดพลาด (null = สำเร็จ) */
  const save = useCallback(async (next: CardPrefs): Promise<string | null> => {
    try {
      const res = await apiFetch("/api/card-prefs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scope, prefs: next }) });
      const j = await res.json().catch(() => null);
      if (!res.ok || j?.error) return j?.error || "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง";
      const p = cleanCardPrefs(j.data?.prefs ?? next);
      setPrefs(p);
      try { localStorage.setItem(lsKey(scope), JSON.stringify(p)); } catch { /* ไม่เป็นไร */ }
      return null;
    } catch { return "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"; }
  }, [scope]);

  return { prefs, loaded, save };
}

/** โหลดฟอนต์ที่ต้องใช้ (Google Fonts) ครั้งเดียวต่อชุด */
function useCardFonts(fonts: CardFont[]) {
  const key = [...new Set(fonts)].sort().join(",");
  useEffect(() => {
    if (!key) return;
    const href = fontsHref(key.split(",").map((k) => THEME_FONTS.find((f) => f.key === k) ?? null), [400, 600, 700]);
    if (!href) return;
    const id = `cp-fonts-${key}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id; link.rel = "stylesheet"; link.href = href;
    document.head.appendChild(link);
  }, [key]);
}

// ---------------------------------------------------------------- ใส่ค่าให้การ์ด

type Ctx = { prefs: CardPrefs; colors: Record<string, string> };
const CardPrefsCtx = createContext<Ctx>({ prefs: EMPTY_CARD_PREFS, colors: {} });

/** ครอบส่วนที่มีการ์ด — การ์ดข้างในเรียก useCardLook(typeKey) */
export function CardPrefsProvider({ prefs, types, children }: { prefs: CardPrefs; types: CardPrefType[]; children: ReactNode }) {
  const colors = useMemo(() => Object.fromEntries(types.map((t) => [t.key, t.color])), [types]);
  const fonts = useMemo(() => [resolveCardPref(prefs).font, ...Object.values(prefs.types).map((t) => t.font).filter((f): f is CardFont => !!f)], [prefs]);
  useCardFonts(fonts);
  const value = useMemo(() => ({ prefs, colors }), [prefs, colors]);
  return <CardPrefsCtx.Provider value={value}>{children}</CardPrefsCtx.Provider>;
}

export type CardLook = {
  values: CardPrefValues;
  /** สีประเภทที่ใช้จริง */
  typeColor: string;
  className: string;
  style: CSSProperties;
  /** ป้ายประเภท (พื้นอ่อน + ตัวอักษรสีประเภท) */
  badgeStyle: CSSProperties;
  amountColor: (dir: "in" | "out") => string;
};

/** หน้าตาการ์ดจากค่าที่ตั้ง (ใช้ได้นอก Provider ด้วย — ส่ง prefs เอง) */
export function cardLook(prefs: CardPrefs, typeKey: string | null, fallbackColor: string): CardLook {
  const v = resolveCardPref(prefs, typeKey);
  const typeColor = v.typeColor ?? fallbackColor;
  const pad = v.density === "compact" ? "6px 8px" : "10px 12px";
  const base: CSSProperties = {
    borderRadius: v.radius, padding: pad, fontFamily: cardFontFamily(v.font), fontSize: `${(12 * v.scale).toFixed(1)}px`,
    backgroundColor: "#fff", border: "1px solid #e2e8f0", ["--cp-speed" as string]: String(v.speed),
  };
  if (v.style === "shadow") Object.assign(base, { border: "1px solid #f1f5f9", boxShadow: "0 6px 16px -6px rgba(15,23,42,.22)" });
  if (v.style === "stripe") Object.assign(base, { borderLeft: `4px solid ${typeColor}` });
  if (v.style === "soft") Object.assign(base, { backgroundColor: hexAlpha(typeColor, 0.08), border: `1px solid ${hexAlpha(typeColor, 0.18)}` });
  if (v.style === "outline") Object.assign(base, { border: `1.5px solid ${typeColor}` });
  const motion = !prefs.motionOff && v.anim !== "none" ? `cp-anim-${v.anim}` : "";
  return {
    values: v, typeColor,
    className: `cp-card ${v.hover ? "cp-hover" : ""} ${motion}`,
    style: base,
    badgeStyle: { color: typeColor, backgroundColor: hexAlpha(typeColor, 0.12) },
    amountColor: (dir) => (dir === "in" ? v.inColor : v.outColor),
  };
}

/** หน้าตาการ์ดของประเภทนี้ (ในตัวครอบ CardPrefsProvider) */
export function useCardLook(typeKey: string, fallbackColor?: string): CardLook {
  const { prefs, colors } = useContext(CardPrefsCtx);
  return useMemo(() => cardLook(prefs, typeKey, colors[typeKey] ?? fallbackColor ?? "#64748b"), [prefs, colors, typeKey, fallbackColor]);
}

// ---------------------------------------------------------------- แผงตั้งค่า

export type CardPrefSample = { typeKey: string; title: string; amount: string; direction: "in" | "out"; date?: string };

const PALETTE = ["#BE123C", "#C2410C", "#B45309", "#15803D", "#0F766E", "#1E40AF", "#7C3AED", "#334155"];

const segBtn = (on: boolean) =>
  `min-h-[36px] px-3 text-sm rounded-lg border transition-colors ${on ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`;

/** แผงตั้งค่าการ์ด (ซ้าย) + ตัวอย่างสด (ขวา) — ควบคุมค่าโดยหน้าที่เรียก (value/onChange) ยังไม่บันทึกเอง */
export function CardPrefsPanel({ types, value, onChange, samples }: {
  types: CardPrefType[]; value: CardPrefs; onChange: (next: CardPrefs) => void; samples?: CardPrefSample[];
}) {
  const [scope, setScope] = useState<string>("all");
  const v = resolveCardPref(value, scope === "all" ? null : scope);
  const set = <K extends keyof CardPrefValues>(field: K, val: CardPrefValues[K]) => onChange(setCardPref(value, scope, field, val));
  useCardFonts(CARD_FONTS.map((f) => f.key));
  const list: CardPrefSample[] = samples?.length ? samples : types.map((t, i) => ({ typeKey: t.key, title: t.label, amount: `฿${(12500 * (i + 1)).toLocaleString("th-TH")}`, direction: "out" as const }));
  const colorOf = (k: string) => types.find((t) => t.key === k)?.color ?? "#64748b";
  const curTypeColor = scope === "all" ? null : (v.typeColor ?? colorOf(scope));

  return (
    <div className="grid lg:grid-cols-[340px_minmax(0,1fr)] min-h-[60vh]">
      {/* ---- ซ้าย: ตั้งค่า ---- */}
      <div className="bg-white border-b lg:border-b-0 lg:border-r border-slate-200 p-4 space-y-5 lg:max-h-[72vh] lg:overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-900">ตั้งค่าการ์ด</h3>
          <button type="button" onClick={() => onChange(resetCardPrefs(value, scope))}
            className="min-h-[36px] px-3 text-sm font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
            title={scope === "all" ? "ล้างทุกค่า กลับเป็นค่าเริ่มต้น" : "ประเภทนี้กลับไปใช้ค่ากลาง"}>รีเซ็ต</button>
        </div>

        <div className="rounded-xl bg-slate-100/80 p-3">
          <p className="text-xs font-semibold text-slate-600 mb-2">กำลังตั้งค่าให้</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => setScope("all")}
              className={`min-h-[36px] px-3 text-sm rounded-full border inline-flex items-center gap-1.5 ${scope === "all" ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-700"}`}>
              <span className="w-2 h-2 rounded-full" style={{ background: "linear-gradient(135deg,#BE123C,#7C3AED,#0F766E)" }} />ทุกประเภท
            </button>
            {types.map((t) => {
              const on = scope === t.key;
              const custom = isTypeCustomized(value, t.key);
              return (
                <button key={t.key} type="button" onClick={() => setScope(t.key)}
                  className={`min-h-[36px] px-3 text-sm rounded-full border inline-flex items-center gap-1.5 ${on ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-700"}`}>
                  <span className="w-2 h-2 rounded-full" style={{ background: resolveCardPref(value, t.key).typeColor ?? t.color }} />{t.label}
                  {custom && <Icon name="pencil" size={12} title="แต่งเองแล้ว" />}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 mt-2">{scope === "all" ? "ค่ากลาง ใช้กับทุกประเภทที่ยังไม่ได้แต่งเอง" : "แต่งเฉพาะประเภทนี้ — เก็บเฉพาะค่าที่ต่างจากค่ากลาง"}</p>
        </div>

        <Section title="ชุดสำเร็จรูป">
          <div className="grid grid-cols-3 gap-2">
            {CARD_PRESETS.map((p) => (
              <button key={p.key} type="button" onClick={() => onChange(applyCardPreset(value, scope, p.key))}
                className="min-h-[40px] px-2 text-sm font-semibold rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100">{p.label}</button>
            ))}
          </div>
        </Section>

        <Section title="สไตล์การ์ด">
          <div className="grid grid-cols-5 gap-1.5">
            {CARD_STYLES.map((s) => {
              const on = v.style === s.key;
              const c = curTypeColor ?? "#7C3AED";
              const thumb: CSSProperties = s.key === "plain" ? { border: "1px solid #cbd5e1" }
                : s.key === "shadow" ? { boxShadow: "0 3px 8px rgba(15,23,42,.25)" }
                : s.key === "stripe" ? { border: "1px solid #cbd5e1", borderLeft: `4px solid ${c}` }
                : s.key === "soft" ? { background: hexAlpha(c, 0.15), border: `1px solid ${hexAlpha(c, 0.3)}` }
                : { border: `2px solid ${c}` };
              return (
                <button key={s.key} type="button" onClick={() => set("style", s.key)}
                  className={`flex flex-col items-center gap-1.5 rounded-lg border p-2 min-h-[64px] ${on ? "border-slate-900 ring-1 ring-slate-900 font-semibold" : "border-slate-200 hover:bg-slate-50"}`}>
                  <span className="block w-9 h-5 rounded bg-white" style={thumb} />
                  <span className="text-[11px] text-slate-700">{s.label}</span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="แอนิเมชัน (ขยับตลอด)">
          <div className="flex flex-wrap gap-1.5">
            {CARD_ANIMS.map((a) => <button key={a.key} type="button" onClick={() => set("anim", a.key)} className={segBtn(v.anim === a.key)}>{a.label}</button>)}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 mt-2">
            <span className="text-xs text-slate-500 mr-1">ความเร็ว</span>
            {CARD_SPEEDS.map((s) => <button key={s.key} type="button" onClick={() => set("speed", s.key)} className={segBtn(v.speed === s.key)}>{s.label}</button>)}
          </div>
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-600 min-h-[36px]">
            <input type="checkbox" checked={!!value.motionOff} onChange={(e) => onChange({ ...value, motionOff: e.target.checked || undefined })} className="w-4 h-4" />
            ปิดแอนิเมชันทั้งหมด (เครื่องที่ตั้ง "ลดการเคลื่อนไหว" ไว้ จะไม่ขยับอยู่แล้ว)
          </label>
        </Section>

        <Section title="ฟอนต์">
          <div className="space-y-1.5">
            {CARD_FONTS.map((f) => {
              const on = v.font === f.key;
              return (
                <button key={f.key} type="button" onClick={() => set("font", f.key)}
                  className={`w-full min-h-[40px] px-3 flex items-center justify-between rounded-lg border text-sm ${on ? "bg-slate-900 border-slate-900 text-white font-semibold" : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"}`}
                  style={{ fontFamily: f.family }}>
                  <span>{f.label}</span><span>ยอดเงิน ฿1,234</span>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="ขนาดตัวอักษร">
          <div className="flex flex-wrap gap-1.5">{CARD_SCALES.map((s) => <button key={s.key} type="button" onClick={() => set("scale", s.key)} className={segBtn(v.scale === s.key)}>{s.label}</button>)}</div>
        </Section>

        <Section title="สี">
          <ColorRow label="เงินเข้า" value={v.inColor} onPick={(c) => set("inColor", c)} />
          <ColorRow label="เงินออก" value={v.outColor} onPick={(c) => set("outColor", c)} />
          {scope !== "all" && <ColorRow label="สีประเภท" value={curTypeColor ?? "#64748b"} onPick={(c) => set("typeColor", c)} />}
        </Section>

        <Section title="มุมโค้ง">
          <div className="flex flex-wrap gap-1.5">{CARD_RADII.map((r) => <button key={r} type="button" onClick={() => set("radius", r)} className={segBtn(v.radius === r)}>{r}px</button>)}</div>
        </Section>

        <Section title="ความแน่น">
          <div className="flex flex-wrap gap-1.5">{CARD_DENSITIES.map((d) => <button key={d.key} type="button" onClick={() => set("density", d.key)} className={segBtn(v.density === d.key)}>{d.label}</button>)}</div>
        </Section>

        <Section title="เอฟเฟกต์เมาส์ชี้">
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => set("hover", true)} className={segBtn(v.hover)}>เปิด (ยกการ์ด)</button>
            <button type="button" onClick={() => set("hover", false)} className={segBtn(!v.hover)}>ปิด</button>
          </div>
        </Section>
      </div>

      {/* ---- ขวา: ตัวอย่างสด ---- */}
      <div className="bg-[#F4F2EE] p-4 lg:p-6 flex flex-col">
        <div className="flex items-baseline justify-between gap-2 mb-4 flex-wrap">
          <h3 className="text-lg font-bold text-slate-900">ตัวอย่างสด</h3>
          <span className="text-xs text-slate-500">กดเปลี่ยนทางซ้ายแล้วดูตรงนี้ได้เลย</span>
        </div>
        <div className="grid sm:grid-cols-2 gap-3 content-start">
          {list.map((s, i) => {
            const look = cardLook(value, s.typeKey, colorOf(s.typeKey));
            const label = types.find((t) => t.key === s.typeKey)?.label ?? s.typeKey;
            return (
              <div key={`${s.typeKey}-${i}`} className={look.className} style={look.style}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[0.85em] px-2 py-0.5 rounded-full font-medium" style={look.badgeStyle}>{label}</span>
                  {s.date && <span className="text-[0.85em] text-slate-500">{s.date}</span>}
                </div>
                <p className="mt-1.5 font-semibold text-slate-800 truncate">{s.title}</p>
                <p className="mt-1 text-[1.45em] font-bold tabular-nums" style={{ color: look.amountColor(s.direction) }}>
                  {s.direction === "in" ? "+" : "-"}{s.amount}
                </p>
              </div>
            );
          })}
        </div>
        <p className="mt-auto pt-6 text-xs text-slate-500">
          เลือก &quot;ทุกประเภท&quot; เพื่อตั้งค่ากลาง แล้วเลือกประเภทเพื่อแต่งแยก · ประเภทที่ไม่ได้แต่งเองจะใช้ค่ากลาง
        </p>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <div><p className="text-sm font-semibold text-slate-700 mb-2">{title}</p>{children}</div>;
}

function ColorRow({ label, value, onPick }: { label: string; value: string; onPick: (c: string) => void }) {
  return (
    <div className="flex items-center gap-2 mb-2 flex-wrap">
      <span className="text-xs text-slate-500 w-16">{label}</span>
      {PALETTE.map((c) => (
        <button key={c} type="button" onClick={() => onPick(c)} aria-label={`สี ${c}`}
          className={`w-7 h-7 rounded-full border-2 ${value.toLowerCase() === c.toLowerCase() ? "border-slate-900" : "border-white shadow"}`} style={{ background: c }} />
      ))}
      <label className="w-7 h-7 rounded-full border border-slate-300 overflow-hidden cursor-pointer" title="เลือกสีเอง">
        <input type="color" value={value} onChange={(e) => onPick(e.target.value.toUpperCase())} className="w-10 h-10 -m-1.5 cursor-pointer" />
      </label>
    </div>
  );
}

// ---------------------------------------------------------------- ป๊อปตั้งค่า (ยืนยัน + ย้อนกลับได้)

/** ป๊อปตั้งค่าการ์ด — แก้ในป๊อปยังไม่มีผล จนกดบันทึก (มีกล่องยืนยัน) · บันทึกแล้วมีปุ่ม "ย้อนกลับ" ในแจ้งผล */
export function CardPrefsModal({ open, onClose, types, prefs, onSave, samples, title = "ตั้งค่าการ์ด" }: {
  open: boolean; onClose: () => void; types: CardPrefType[]; prefs: CardPrefs;
  /** มาจาก useCardPrefs().save — คืนข้อความผิดพลาด หรือ null */
  onSave: (next: CardPrefs) => Promise<string | null>;
  samples?: CardPrefSample[]; title?: string;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<CardPrefs>(prefs);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setDraft(prefs); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = cardPrefDiffCount(prefs, draft);

  const doSave = async () => {
    setBusy(true);
    const before = prefs;
    const err = await onSave(draft);
    setBusy(false); setAsk(false);
    if (err) { toast.error(err); return; }
    onClose();
    toast.undo("บันทึกการตั้งค่าการ์ดแล้ว", async () => {
      const e2 = await onSave(before);
      if (e2) toast.error(e2); else toast.success("ย้อนกลับเป็นค่าเดิมแล้ว");
    });
  };

  return (
    <>
      <ERPModal open={open} onClose={onClose} title={title} size="xl" storageKey="card-prefs-modal" hasUnsavedChanges={changed > 0}
        description="แต่งหน้าตาการ์ดของฉัน (คนอื่นไม่เปลี่ยนตาม) · แต่งแยกตามประเภทได้"
        footer={
          <div className="flex items-center justify-end gap-2 w-full">
            <span className="mr-auto text-xs text-slate-500">{changed ? `แก้ไว้ ${changed} จุด · ยังไม่บันทึก` : "ยังไม่ได้แก้"}</span>
            <button type="button" onClick={onClose} className="min-h-[40px] px-4 text-sm rounded-lg border border-slate-200 hover:bg-slate-50">ยกเลิก</button>
            <button type="button" disabled={!changed || busy} onClick={() => setAsk(true)}
              className="min-h-[40px] px-4 text-sm font-semibold rounded-lg text-white bg-[#E8590C] hover:brightness-95 disabled:opacity-50">บันทึก</button>
          </div>
        }>
        <div className="-m-4 sm:-m-5">
          <CardPrefsPanel types={types} value={draft} onChange={setDraft} samples={samples} />
        </div>
      </ERPModal>
      <ConfirmDialog open={ask} onClose={() => setAsk(false)} onConfirm={doSave} loading={busy}
        title="บันทึกการตั้งค่าการ์ด?"
        message={`เปลี่ยน ${changed} จุด — มีผลกับการ์ดที่คุณเห็นเท่านั้น (คนอื่นไม่เปลี่ยนตาม) · บันทึกแล้วกด "ย้อนกลับ" ในแจ้งผลได้`}
        confirmText="บันทึก" />
    </>
  );
}

"use client";

/**
 * PersonalizeEditor — ตั้งค่า "ปั๊มชื่อ" ของรุ่นในร้านหนึ่ง (ใช้ในแท็บ 🛍 เว็บไซต์ ของ Parent SKU)
 *   - เปิด/ปิด · จำนวนตัวอักษรสูงสุด · แบบที่อนุญาต (จม/เงิน/ทอง) · รูปฉาก
 *   - ตำแหน่ง 2 จุด (ตรงกลาง / มุมขวาล่าง): ลากข้อความบนรูปเพื่อวาง + จัดชิดซ้าย/กลาง/ขวา + ขนาด + เอียง · เปิด/ปิดแต่ละจุด
 *   - ตัวอักษร: ความห่าง · กลุ่มตัวที่ปั๊มได้ · เปลี่ยนเป็นตัวใหญ่อัตโนมัติ · ตัวพิเศษ (♥ ★ …)
 *   - 🎨 แท็บ ⭐ ค่าหลัก (ทุกสี) / รายสี: ติ๊ก "ตั้งค่าแยกสำหรับสีนี้" = ตำแหน่ง (x/y/ขนาด/เอียง/จัดชิด) + เอฟเฟกต์ ของสีนั้นเอง
 *        ไม่ติ๊ก = ใช้ค่าหลัก · ค่าที่ใช้ร่วม (เปิด/ปิดตำแหน่ง · ชื่อตำแหน่ง · ตัวอักษร) แก้ที่แท็บค่าหลักเท่านั้น
 *   - 🎚 เอฟเฟกต์ตัวอักษรแบบ Photoshop แยกแท็บ พิมพ์จม (Bevel & Emboss · Inner Shadow · Outer Glow)
 *        / เงิน · ทอง (สีเดียว/ไล่สี 2–6 ระดับ + Bevel & Emboss · Drop Shadow · Inner Shadow) — พรีวิวด้วย SVG ตัวเดียวกับเว็บร้าน
 *   - พรีวิวเหมือนเว็บจริง (ฟอนต์ Times New Roman + เอฟเฟกต์เดียวกัน)
 *   - 🖼 แท็บฉากพรีวิว: ⭐ ฉากหลัก / ฉากเพิ่ม (รูปมุมอื่น สูงสุด 8) — ฉากเพิ่มมีรูป · ชื่อ · ตำแหน่งของตัวเอง (ลากบนรูป) · ติ๊กว่าตำแหน่งไหนเห็นในฉากนั้น
 *        ใช้ร่วมทุกสี (แท็บสี = ดูรูปมุมเดียวกันของสีนั้น + เอฟเฟกต์ของสีนั้น) · หรือจำกัด "โชว์กับสี" = ใช้รูปของฉากตรง ๆ เฉพาะสีที่เลือก
 *   - 📐 มุมมองต่อตำแหน่ง (เอียงแนวนอน/แนวตั้ง · ยืด/บีบ) — รูปที่ถ่ายเฉียง ให้รอยปั๊มเอียงตามผิวกระเป๋า
 * วาดรอยปั๊ม: components/personalize-stamp (ของกลาง ใช้กับหน้าออเดอร์ด้วย)
 *   - 📌 จอคอม: คอลัมน์รูปค้างที่ตอนเลื่อนแผงขวา (sticky — กล่องที่ห่อห้ามมี overflow-hidden ดู memory sticky_overflow_gotcha)
 *   - 🔍 ซูมรูป: กรอบดูรูปสูงไม่เกิน 55% ของจอ (พอดี = เห็นทั้งรูป) · 150–400% เลื่อนดูในกรอบ · 🎯 ไปที่จุดปั๊ม · ลากวางได้ทุกระดับซูม
 *   - 📷 รูปสำหรับสลัก (ต่อสี) — รูปเว็บมีตัวหนังสือติด (YOUR NAME) = อัปโหลดรูปสะอาดแทน (value.colorImages) · ใช้กับทุกสีได้
 *        รูปที่อัปโหลดเข้าเป็นตัวเลือกในช่องรูปฉาก · ใช้ทุกที่: แผงนี้ · ดูของจริงงานสลัก · ภาพในออเดอร์ · เว็บร้าน (2026-12-12)
 * ของกลาง: lib/website-personalize.ts (ชนิดข้อมูล/ค่าเริ่มต้น/ตัวกรอง/ตำแหน่งข้อความ) · MediaUploadField (อัปโหลด/คลังรูป/ลากวาง/Ctrl+V)
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { RangeInput } from "@/components/range-input";
import { MediaUploadField } from "@/components/media-upload-field";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { ColorInput } from "@/components/color-picker";
import { askConfirm } from "@/components/modal/ask-dialog";
import { PersonalizeStampSvg } from "@/components/personalize-stamp";
import {
  PERSONALIZE_ALIGNS,
  PERSONALIZE_ALIGN_OFFSET,
  PERSONALIZE_CHARSETS,
  PERSONALIZE_STYLES,
  DEFAULT_EMBOSS_FX,
  DEFAULT_FOIL_FX,
  EMBOSS_FX_RANGE,
  FOIL_FX_RANGE,
  FOIL_MAX_STOPS,
  FOIL_PRESETS,
  PERSONALIZE_MAX_SCENES,
  PERSONALIZE_PERSPECTIVE,
  applyColorOverride,
  cleanPersonalizeText,
  makeColorOverride,
  makeScene,
  personalizeGeo,
  personalizeFoilCss,
  parsePersonalizeSymbols,
  personalizeSplitLast,
  personalizeTextPlacement,
  sameAngleImage,
  type PersonalizeAlign,
  type PersonalizeConfig,
  type PersonalizeEmbossFx,
  type PersonalizeFoilFx,
  type PersonalizeFoilStyle,
  type PersonalizePosition,
  type PersonalizeScene,
  type PersonalizeStyle,
} from "@/lib/website-personalize";

const keyUrl = (key: string, w = 900) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
/** ชุดตัวพิเศษแนะนำ (มีในฟอนต์ทั่วไป) */
const SYMBOL_PRESET = "♥ ★ ✦ ∞ ✿ ☺";

/** เอฟเฟกต์ตัวอักษร (เหมือน storefront globals.css .pz-fx-*) */
export const PZ_STYLE: Record<PersonalizeStyle, React.CSSProperties> = {
  emboss: { color: "rgba(20,10,0,0.42)", mixBlendMode: "multiply", textShadow: "1px 1px 0 rgba(255,255,255,0.45), -1px -1px 1px rgba(0,0,0,0.55)" },
  silver: { color: "transparent", backgroundImage: "linear-gradient(180deg,#fdfdfd 0%,#c9ccd1 30%,#8e939a 48%,#eef0f2 58%,#a7abb1 78%,#6f747a 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.6))" },
  gold: { color: "transparent", backgroundImage: "linear-gradient(180deg,#fff1b8 0%,#f0cf6a 20%,#b98a2c 44%,#f9e08f 54%,#d4a640 70%,#8f6519 100%)", WebkitBackgroundClip: "text", backgroundClip: "text", filter: "drop-shadow(0 1px 0 rgba(0,0,0,0.65)) drop-shadow(0 0 1px rgba(255,214,120,0.35))" },
};

type FxNum = keyof typeof EMBOSS_FX_RANGE;
/** ช่องตัวเลขของเอฟเฟกต์พิมพ์จม แบ่งตามชั้นของ Photoshop */
const FX_LAYERS: { key: "bevel" | "inner" | "glow" | "drop" | null; title: string; th: string; en: string; rows: [FxNum, string, string][] }[] = [
  {
    key: "bevel",
    title: "Bevel & Emboss",
    th: "ขอบนูน/ยุบ",
    en: "raised/sunken edge",
    rows: [
      ["depth", "ความลึก (Depth)", "%"],
      ["size", "ขนาด (Size)", "px"],
      ["soften", "นุ่ม (Soften)", "px"],
      ["angle", "มุมแสง (Angle)", "°"],
      ["altitude", "ความสูงแสง (Altitude)", "°"],
      ["highlight", "ไฮไลต์ (Highlight)", "%"],
      ["shadow", "เงา (Shadow)", "%"],
    ],
  },
  { key: "inner", title: "Inner Shadow", th: "เงาในร่อง", en: "shadow in the groove", rows: [["innerOpacity", "ความเข้ม (Opacity)", "%"], ["innerDistance", "ระยะ (Distance)", "px"], ["innerSize", "ขนาด (Size)", "px"]] },
  { key: "glow", title: "Outer Glow", th: "ขอบเข้มรอบตัว", en: "dark rim around letters", rows: [["glowOpacity", "ความเข้ม (Opacity)", "%"], ["glowSpread", "กระจาย (Spread)", "%"], ["glowSize", "ขนาด (Size)", "px"]] },
  {
    key: "drop",
    title: "Drop Shadow",
    th: "เงาตกกระทบ (มุมแสงเดียวกับ Bevel)",
    en: "cast shadow (same light angle as Bevel)",
    rows: [["dropOpacity", "ความเข้ม (Opacity)", "%"], ["dropDistance", "ระยะ (Distance)", "px"], ["dropSpread", "กระจาย (Spread)", "%"], ["dropSize", "ความฟุ้ง (Size)", "px"]],
  },
  { key: null, title: "Fill", th: "เนื้อตัวอักษร", en: "letter fill", rows: [["fill", "ความทึบ (Fill)", "%"]] },
];

type FoilNum = keyof typeof FOIL_FX_RANGE;
/** ชั้นเอฟเฟกต์ของเงิน/ทอง (ชื่อตาม Photoshop + คำไทย) */
const FOIL_LAYERS: { key: "bevel" | "drop" | "inner"; title: string; th: string; en: string; rows: [FoilNum, string, string][] }[] = [
  {
    key: "bevel",
    title: "Bevel & Emboss",
    th: "ขอบนูน",
    en: "raised edge",
    rows: [
      ["depth", "ความลึก (Depth)", "%"],
      ["size", "ขนาด (Size)", "px"],
      ["angle", "มุมแสง (Angle)", "°"],
      ["altitude", "ความสูงแสง (Altitude)", "°"],
      ["highlight", "ไฮไลต์ (Highlight)", "%"],
      ["shadow", "เงาขอบ (Shadow)", "%"],
    ],
  },
  { key: "drop", title: "Drop Shadow", th: "เงาใต้ตัวอักษร", en: "shadow under letters", rows: [["dropOpacity", "ความเข้ม (Opacity)", "%"], ["dropDistance", "ระยะ (Distance)", "px"], ["dropSize", "ความฟุ้ง (Size)", "px"]] },
  { key: "inner", title: "Inner Shadow", th: "เงาด้านใน", en: "inner shadow", rows: [["innerOpacity", "ความเข้ม (Opacity)", "%"], ["innerDistance", "ระยะ (Distance)", "px"], ["innerSize", "ขนาด (Size)", "px"]] },
];

/** ป้ายอังกฤษของค่าคงที่ใน lib/website-personalize (ไฟล์นั้นคู่กับเว็บร้าน — แปลที่แผงนี้แทน ไม่ต้องแก้ 2 repo) */
const STYLE_EN: Record<PersonalizeStyle, string> = { emboss: "Debossed", silver: "Silver foil", gold: "Gold foil" };
const ALIGN_EN: Record<PersonalizeAlign, string> = { left: "Left", center: "Center", right: "Right" };
const POSITION_EN: Record<PersonalizePosition["key"], [string, string]> = { center: ["ตรงกลาง", "Center"], right: ["มุมขวาล่าง", "Bottom right"] };
const FOIL_PRESET_EN: Record<string, string> = {
  "ทองฟอยล์เงา (เดิม)": "Glossy gold foil (original)",
  "ทองอ่อน": "Light gold",
  "ทองเข้ม": "Dark gold",
  "ทองชมพู": "Rose gold",
  "เงินฟอยล์ (เดิม)": "Silver foil (original)",
  "เงินเงา": "Glossy silver",
  "เงินด้าน": "Matte silver",
};
/** ป้ายแถวเอฟเฟกต์ "ไทย (English)" → โหมดอังกฤษใช้ส่วนในวงเล็บ */
const rowEn = (label: string) => label.match(/\(([^)]+)\)\s*$/)?.[1] ?? label;

/** 📷 แถบ "รูปสำหรับสลัก (ต่อสี)" — เลือกสี → อัปโหลด / คลังรูป / ลากวาง / Ctrl+V (ของกลาง MediaUploadField) · ติ๊ก "ใช้กับทุกสี" = รูปเดียวทุกสี */
function ColorPhotoStrip({ colorImages, colors, activeId, onPick, onChange }: {
  colorImages: Record<string, string>;
  colors: { id: string; label: string; imageKey: string | null }[];
  activeId: string | null;
  onPick: (id: string) => void;
  onChange: (next: Record<string, string>, msg: string) => void;
}) {
  const t = useT();
  const [allColors, setAllColors] = useState(false);
  const cur = colors.find((c) => c.id === activeId) ?? colors[0];
  if (!cur) return null;
  const own = colorImages[cur.id];
  const count = colors.filter((c) => colorImages[c.id]).length;
  const apply = (key: string | null) => {
    const ids = allColors && colors.length > 1 ? colors.map((c) => c.id) : [cur.id];
    const next = { ...colorImages };
    for (const id of ids) {
      if (key) next[id] = key;
      else delete next[id];
    }
    const many = ids.length > 1;
    onChange(next, key
      ? many ? t(`ใช้รูปสลักนี้กับทุกสี (${ids.length} สี)`, `Engraving photo set for all ${ids.length} colours`) : t(`ตั้งรูปสลักของสี "${cur.label}" แล้ว`, `Engraving photo set for "${cur.label}"`)
      : many ? t("ทุกสีกลับไปใช้รูปเว็บ", "All colours back to web photos") : t(`สี "${cur.label}" กลับไปใช้รูปเว็บ`, `"${cur.label}" back to its web photo`));
  };
  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-2 space-y-2">
      <div className="flex items-center gap-1.5 flex-wrap text-xs">
        <Icon name="photo" className="h-4 w-4 text-violet-600" />
        <span className="font-medium text-slate-700">{t("รูปสำหรับสลัก (ต่อสี)", "Engraving photo (per colour)")}</span>
        <span className="text-slate-400">· {t("รูปเว็บมีตัวหนังสือ = อัปโหลดรูปสะอาดแทน", "Web photo has text on it = upload a clean one instead")}</span>
        <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-[10px] text-violet-700 border border-violet-200">{t(`อัปโหลดเอง ${count}/${colors.length} สี`, `Own photo ${count}/${colors.length} colours`)}</span>
      </div>
      {colors.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {colors.map((c) => {
            const mine = colorImages[c.id];
            const img = mine ?? c.imageKey;
            const on = c.id === cur.id;
            return (
              <button key={c.id} type="button" onClick={() => onPick(c.id)} className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg border px-1.5 py-1 text-left ${on ? "border-violet-500 bg-white ring-1 ring-violet-300" : "border-slate-200 bg-white/70 hover:border-slate-400"}`}>
                {img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={keyUrl(img, 80)} alt="" className="h-8 w-8 rounded object-cover" />
                ) : (
                  <span className="flex h-8 w-8 items-center justify-center rounded bg-slate-100 text-slate-300"><Icon name="photo" className="h-4 w-4" /></span>
                )}
                <span className="leading-tight">
                  <span className="block text-[11px] text-slate-700">{c.label}</span>
                  <span className={`block text-[10px] ${mine ? "text-violet-700" : "text-slate-400"}`}>{mine ? t("รูปสลัก (อัปโหลดเอง)", "Own engraving photo") : c.imageKey ? t("รูป 1 (เว็บ)", "Photo 1 (web)") : t("ยังไม่มีรูป", "No photo yet")}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <MediaUploadField
        key={cur.id}
        label={t(`รูปสลักของสี "${cur.label}"`, `Engraving photo for "${cur.label}"`)}
        value={own ? { kind: "image", key: own } : null}
        onChange={(m) => apply(m?.key ?? null)}
        allowVideo={false}
        folder="storefront-products"
        previewRatio="1 / 1"
        removeLabel={t("กลับไปใช้รูปเว็บ", "Back to web photo")}
        hint={t(
          "ว่าง = ใช้รูปเว็บของสีนี้ · อัปโหลดแล้วเข้าไปเป็นตัวเลือกในช่องรูปฉากด้วย · ใช้ทั้งงานสลักและเว็บร้าน (มีผลเมื่อกดบันทึก)",
          "Empty = this colour's web photo · uploads also appear in the scene photo list · used for engraving jobs and the web shop (applies on save)",
        )}
      />
      {colors.length > 1 && (
        <label className="flex items-center gap-2 text-[11px] text-slate-600">
          <input type="checkbox" className="h-4 w-4 accent-violet-600" checked={allColors} onChange={(e) => setAllColors(e.target.checked)} />
          {t("ใช้กับทุกสี", "Use for all colours")}
          <span className="text-slate-400">{t("— ติ๊กแล้วอัปโหลด/เลือก/เอาออก = ทำกับทุกสีของรุ่นนี้ (รุ่นที่บางสีไม่มีรูป)", "— when ticked, upload/pick/remove applies to every colour of this model (for models missing colour photos)")}</span>
        </label>
      )}
    </div>
  );
}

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
}: {
  value: PersonalizeConfig;
  onChange: (next: PersonalizeConfig) => void;
  /** รูปให้เลือกเป็นฉาก (key + ป้าย) */
  imageOptions: { key: string; label: string }[];
  /** รูปที่เว็บจะใช้เมื่อไม่ได้เลือก (รูปแรกของสินค้า) */
  fallbackImageKey: string | null;
  /** 🎨 สีของรุ่น (SKU ลูก) — id = คีย์ค่าแยกตามสี · imageKey = รูปที่เว็บใช้ตอนเลือกสีนั้น · images = รูปทั้งหมดของสี (ฉากเพิ่มใช้รูปลำดับเดียวกัน) */
  colors?: { id: string; label: string; imageKey: string | null; images?: string[] }[];
  /** ตั้งตำแหน่ง/เอฟเฟกต์ได้แม้ปิดปั๊มชื่อบนเว็บ (งานพิเศษสลักชื่อ › ตั้งค่าสลัก — ดูรูปจริงภายในโดยไม่เปิดให้ลูกค้าปั๊ม) */
  alwaysEdit?: boolean;
  /** ป้ายสวิตช์เปิด/ปิด (ค่าเริ่ม "ปั๊มชื่อได้ (Personalized)") */
  enabledLabel?: string;
  /** ข้อความตัวอย่างตอนเปิด (เช่น ชื่อที่ลูกค้าสั่ง) */
  initialSample?: string;
  initialStyle?: PersonalizeStyle;
  initialPosition?: PersonalizePosition["key"];
}) {
  const t = useT();
  const toast = useToast();
  const [preview, setPreview] = useState<PersonalizeStyle>(initialStyle ?? value.styles[0] ?? "emboss");
  const [active, setActive] = useState<PersonalizePosition["key"]>(initialPosition ?? "center");
  const [sample, setSample] = useState(initialSample?.trim() || "YOUR NAME");
  const [symDraft, setSymDraft] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  // 🎚 พรีวิวพิมพ์จมเป็น SVG ต้องรู้ขนาดกรอบจริง (px) — วัดตอนกรอบโผล่ + รูปโหลด/จอเปลี่ยน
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
  // 🎨 แท็บสี: null = ค่าหลัก · ov = ค่าแยกของสีนั้น (ไม่มี = ใช้ค่าหลัก → ล็อกช่อง) · eff = ค่าที่ใช้จริงของแท็บนี้
  const [colorTab, setColorTab] = useState<string | null>(null);
  const tabColor = colors.find((c) => c.id === colorTab) ?? null;
  const ov = tabColor ? value.colorOverrides[tabColor.id] : undefined;
  const locked = !!tabColor && !ov;
  const eff = applyColorOverride(value, ov);
  const setOv = (p: Partial<NonNullable<typeof ov>>) => {
    if (!tabColor || !ov) return;
    set({ colorOverrides: { ...value.colorOverrides, [tabColor.id]: { ...ov, ...p } } });
  };
  const setFx = (p: Partial<PersonalizeEmbossFx>) => {
    if (tabColor) setOv({ embossFx: { ...eff.embossFx, ...p } });
    else set({ embossFx: { ...value.embossFx, ...p } });
  };
  const svgStamp = stageSize.w > 0 && stageSize.h > 0;
  const setFoil = (style: PersonalizeFoilStyle, p: Partial<PersonalizeFoilFx>) => {
    const foilFx = { ...eff.foilFx, [style]: { ...eff.foilFx[style], ...p } };
    if (tabColor) setOv({ foilFx });
    else set({ foilFx });
  };
  const previewFoil = preview === "emboss" ? null : eff.foilFx[preview];
  // 🖼 ฉากพรีวิว: null = ฉากหลัก · ฉากเพิ่ม = ตำแหน่งของฉากนั้น (ใช้ร่วมทุกสี → ไม่ล็อกตามแท็บสี)
  const [sceneId, setSceneId] = useState<string | null>(null);
  const scene = value.scenes.find((x) => x.id === sceneId) ?? null;
  const sceneNo = scene ? value.scenes.indexOf(scene) + 2 : 1;
  const posLocked = !scene && locked;
  /** ตำแหน่งที่วาด/แก้: ฉากหลัก = ค่าของแท็บสี · ฉากเพิ่ม = ค่าของฉาก (เห็น = เปิดในค่าหลัก + ติ๊กโชว์ในฉาก) */
  const stagePositions: PersonalizePosition[] = scene
    ? eff.positions.map((p) => {
        const sp = scene.positions.find((x) => x.key === p.key);
        return sp ? { ...p, ...personalizeGeo(sp), enabled: p.enabled && sp.show } : { ...p, enabled: false };
      })
    : eff.positions;
  const setScene = (p: Partial<PersonalizeScene>) => {
    if (scene) set({ scenes: value.scenes.map((x) => (x.id === scene.id ? { ...x, ...p } : x)) });
  };
  const addScene = () => {
    const used = new Set([value.imageKey ?? fallbackImageKey, ...value.scenes.map((x) => x.imageKey)]);
    const img = imgOpts.find((o) => !used.has(o.key))?.key ?? imgOpts[0]?.key;
    if (!img || value.scenes.length >= PERSONALIZE_MAX_SCENES) return;
    const sc = makeScene(value, img);
    set({ scenes: [...value.scenes, sc] });
    setSceneId(sc.id);
  };
  const removeScene = async () => {
    if (!scene) return;
    const name = scene.label || t(`ฉาก ${sceneNo}`, `Scene ${sceneNo}`);
    if (!(await askConfirm({ title: t(`ลบ "${name}"?`, `Delete "${name}"?`), message: t("ตำแหน่งที่ตั้งไว้ในฉากนี้จะหายไป (มีผลเมื่อกดบันทึก)", "Positions set in this scene will be removed (applies on save)"), variant: "danger", confirmText: t("ลบฉาก", "Delete scene") }))) return;
    set({ scenes: value.scenes.filter((x) => x.id !== scene.id) });
    setSceneId(null);
  };
  const textRefs = useRef<Partial<Record<PersonalizePosition["key"], HTMLDivElement | null>>>({});
  const [imgW, setImgW] = useState(600);
  // 🔍 ซูม: กรอบดูรูป (viewport) สูงไม่เกิน 55% ของจอ · พอดี = รูปทั้งใบในกรอบ · ซูม = รูปกว้างขึ้น เลื่อนดูในกรอบ
  const ZOOMS = [1, 1.5, 2, 3, 4];
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState(0);
  const [viewBox, setViewBox] = useState({ w: 0, maxH: 480 });
  const viewRef = useRef<HTMLDivElement | null>(null);
  const viewRo = useRef<ResizeObserver | null>(null);
  const setView = useCallback((el: HTMLDivElement | null) => {
    viewRef.current = el;
    viewRo.current?.disconnect();
    viewRo.current = null;
    if (!el) return;
    const measure = () => setViewBox({ w: el.clientWidth, maxH: Math.round(window.innerHeight * 0.55) });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    viewRo.current = ro;
    measure();
  }, []);
  const fitW = ratio && viewBox.w ? Math.min(viewBox.w, viewBox.maxH / ratio) : 0;
  const stageW = fitW ? Math.round(fitW * zoom) : 0;
  const set = (p: Partial<PersonalizeConfig>) => onChange({ ...value, ...p });
  // 📷 รูปสลักรายสี — ย้อนกลับได้ (ปุ่มในแจ้งผล) · ย้อนเฉพาะรูปสลัก ไม่ทับค่าที่แก้ต่อหลังจากนั้น
  const valueRef = useRef(value);
  valueRef.current = value;
  const [photoId, setPhotoId] = useState<string | null>(null);
  const setColorImages = (next: Record<string, string>, msg: string) => {
    const prev = value.colorImages;
    set({ colorImages: next });
    toast.undo(msg, () => onChange({ ...valueRef.current, colorImages: prev }));
  };
  /** รูปสลักที่อัปโหลดเองเป็นตัวเลือกรูปฉากด้วย (อยู่บนสุด) */
  const ownOptions = colors
    .filter((c) => value.colorImages[c.id])
    .map((c) => ({ key: value.colorImages[c.id], label: t(`${c.label} · รูปสลัก (อัปโหลดเอง)`, `${c.label} · own engraving photo`) }))
    .filter((o, i, a) => a.findIndex((x) => x.key === o.key) === i);
  const imgOpts = [...ownOptions, ...imageOptions.filter((o) => !ownOptions.some((x) => x.key === o.key))];
  /** สีที่มีรูปสลักของตัวเอง → ฉากหลักใช้รูปนั้น (แท็บสี · รุ่นสีเดียว) */
  const ownStage = (tabColor && value.colorImages[tabColor.id]) || (colors.length === 1 ? value.colorImages[colors[0].id] : undefined);
  /** ตำแหน่ง: เปิด/ปิด + ชื่อ = ใช้ร่วมทุกสี (ค่าหลัก) · x/y/ขนาด/เอียง/จัดชิด = ของแท็บที่เปิด (สีที่แยกค่า หรือค่าหลัก) */
  const setPos = (key: PersonalizePosition["key"], p: Partial<PersonalizePosition>) => {
    const { enabled, label, ...geo } = p;
    if (scene) {
      setScene({ positions: scene.positions.map((x) => (x.key === key ? { ...x, ...geo, ...(enabled !== undefined ? { show: enabled } : {}) } : x)) });
      return;
    }
    if (enabled !== undefined || label !== undefined) {
      if (tabColor) return;
      set({ positions: value.positions.map((x) => (x.key === key ? { ...x, ...(enabled !== undefined ? { enabled } : {}), ...(label !== undefined ? { label } : {}) } : x)) });
    }
    if (!Object.keys(geo).length || locked) return;
    if (tabColor && ov) setOv({ positions: ov.positions.map((x) => (x.key === key ? { ...x, ...geo } : x)) });
    else if (!tabColor) set({ positions: value.positions.map((x) => (x.key === key ? { ...x, ...geo } : x)) });
  };
  // ฉากเพิ่ม + แท็บสี = รูปลำดับเดียวกันของสีนั้น (เหมือนที่เว็บร้านสลับให้ลูกค้า)
  const imagesOf = (c: (typeof colors)[number]) => ({ images: c.images?.length ? c.images : c.imageKey ? [c.imageKey] : [] });
  const imageKey = scene
    ? scene.colors.length
      ? scene.imageKey
      : sameAngleImage(scene.imageKey, colors.map(imagesOf), tabColor ? imagesOf(tabColor) : null)
    : ownStage || (tabColor?.imageKey ?? value.imageKey ?? fallbackImageKey);
  /** ฉากนี้โชว์กับสีของแท็บที่เปิดไหม (ไม่ได้เลือกสี/ไม่จำกัดสี = โชว์) */
  const sceneForTab = (sc: PersonalizeScene) => !tabColor || !sc.colors.length || sc.colors.includes(tabColor.id);
  const shown = cleanPersonalizeText(sample, value) ?? "YOUR NAME";
  /** ชื่อตำแหน่ง: ยังเป็นชื่อเริ่มต้น = แปลตามภาษา · ตั้งชื่อเองแล้ว = ตามที่ตั้ง */
  const posName = (p: PersonalizePosition) => (p.label === POSITION_EN[p.key][0] ? t(POSITION_EN[p.key][0], POSITION_EN[p.key][1]) : p.label);
  const styleName = (s: { value: PersonalizeStyle; label: string }) => t(s.label, STYLE_EN[s.value]);

  /** เปลี่ยนการจัด → ขยับจุดยึดให้ข้อความตัวอย่างอยู่ที่เดิม (ไม่กระโดด) */
  const setAlign = (p: PersonalizePosition, align: PersonalizeAlign) => {
    const el = textRefs.current[p.key];
    const stageW = stageRef.current?.clientWidth ?? 0;
    const w = el && stageW ? (el.offsetWidth / stageW) * 100 : 0;
    const x = Math.round(Math.min(100, Math.max(0, p.x + (PERSONALIZE_ALIGN_OFFSET[align] - PERSONALIZE_ALIGN_OFFSET[p.align]) * w)) * 10) / 10;
    setPos(p.key, { align, x });
  };

  // ลากข้อความบนรูป → x/y เป็น % ของรูป
  const dragging = useRef(false);
  const onDown = (e: React.PointerEvent) => {
    if (posLocked) return;
    dragging.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    e.preventDefault();
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current || !stageRef.current) return;
    const r = stageRef.current.getBoundingClientRect();
    const x = Math.round(Math.max(2, Math.min(98, ((e.clientX - r.left) / r.width) * 100)) * 10) / 10;
    const y = Math.round(Math.max(2, Math.min(98, ((e.clientY - r.top) / r.height) * 100)) * 10) / 10;
    setPos(active, { x, y });
  };
  const onUp = () => {
    dragging.current = false;
  };

  const centerOnStamp = () => {
    const v = viewRef.current;
    const st = stageRef.current;
    const p = stagePositions.find((x) => x.enabled && x.key === active) ?? stagePositions.find((x) => x.enabled);
    if (!v || !st || !p) return;
    v.scrollTo({ left: Math.max(0, st.offsetLeft + (st.clientWidth * p.x) / 100 - v.clientWidth / 2), top: Math.max(0, st.offsetTop + (st.clientHeight * p.y) / 100 - v.clientHeight / 2), behavior: "smooth" });
  };
  useEffect(() => {
    if (zoom <= 1) return;
    const id = window.setTimeout(centerOnStamp, 40);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);
  const chip = (on: boolean) => `px-2.5 py-1 rounded-full border text-xs ${on ? "border-orange-500 bg-orange-50 text-orange-700" : "border-slate-200 text-slate-600 hover:border-slate-400"}`;
  const [head, last] = personalizeSplitLast(shown);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4 flex-wrap">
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
        <div className="flex items-center gap-1.5 text-xs text-slate-600">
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

      {/* 🎨 แท็บ ค่าหลัก / รายสี */}
      {(value.enabled || alwaysEdit) && colors.length > 1 && (
        <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-2 space-y-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button type="button" onClick={() => setColorTab(null)} className={chip(!tabColor)}>
              {t("⭐ ค่าหลัก (ทุกสี)", "⭐ Main (all colours)")}
            </button>
            {colors.map((c) => (
              <button key={c.id} type="button" onClick={() => setColorTab(c.id)} className={`${chip(colorTab === c.id)} inline-flex items-center gap-1.5`}>
                {(value.colorImages[c.id] ?? c.imageKey) && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={keyUrl(value.colorImages[c.id] ?? c.imageKey ?? "", 80)} alt="" className="w-4 h-4 rounded-full object-cover" />
                )}
                {c.label}
                {value.colorOverrides[c.id] && <span className="rounded-full bg-amber-100 px-1.5 text-[10px] text-amber-700">{t("แยก", "Own")}</span>}
              </button>
            ))}
          </div>
          {tabColor ? (
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  className="w-4 h-4 accent-orange-500"
                  checked={!!ov}
                  onChange={(e) => {
                    const next = { ...value.colorOverrides };
                    if (e.target.checked) next[tabColor.id] = makeColorOverride(value);
                    else delete next[tabColor.id];
                    set({ colorOverrides: next });
                  }}
                />
                {t(`ตั้งค่าแยกสำหรับสี "${tabColor.label}"`, `Separate settings for "${tabColor.label}"`)} <span className="text-slate-400">{t("(ตำแหน่ง + เอฟเฟกต์)", "(position + effects)")}</span>
              </label>
              {ov ? (
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...value.colorOverrides };
                    delete next[tabColor.id];
                    set({ colorOverrides: next });
                  }}
                  className="text-[11px] text-orange-600 hover:underline"
                >
                  {t("↺ กลับไปใช้ค่าหลัก", "↺ Back to main settings")}
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">{t("ตอนนี้ = ตามค่าหลัก (แก้ค่าหลักแล้วสีนี้เปลี่ยนตาม)", "Now = follows main settings (this colour changes with them)")}</span>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-slate-400">{t("ค่าหลักใช้กับทุกสีที่ไม่ได้ตั้งแยก · กดแท็บสีเพื่อดูบนรูปของสีนั้น หรือตั้งค่าแยกเฉพาะสี", "Main settings apply to every colour without its own · click a colour tab to see its photo or give it separate settings")}</p>
          )}
        </div>
      )}

      {(value.enabled || alwaysEdit) && colors.length > 0 && (
        <ColorPhotoStrip
          colorImages={value.colorImages}
          colors={colors}
          activeId={tabColor?.id ?? photoId}
          onPick={(id) => {
            setPhotoId(id);
            setColorTab(id);
            setSceneId(null);
          }}
          onChange={setColorImages}
        />
      )}

      {(value.enabled || alwaysEdit) && (
        <div className="grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-3">
          {/* พรีวิว + ลากวางตำแหน่ง — 📌 จอคอมค้างที่ตอนเลื่อนแผงขวา */}
          <div className="lg:sticky lg:top-0 lg:self-start lg:z-10 lg:bg-white">
            {/* 🖼 ฉากพรีวิว — ฉากหลัก + รูปมุมอื่นที่ลูกค้ากดดูรอยปั๊มได้ */}
            <div className="flex items-center gap-1.5 flex-wrap mb-1.5 text-[11px] text-slate-500">
              {t("ฉากพรีวิว:", "Preview scene:")}
              <button type="button" onClick={() => setSceneId(null)} className={chip(!scene)}>
                {t("⭐ ฉากหลัก", "⭐ Main scene")}
              </button>
              {value.scenes.map((sc, i) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setSceneId(sc.id)}
                  className={`${chip(scene?.id === sc.id)} inline-flex items-center gap-1.5 ${sceneForTab(sc) ? "" : "opacity-40"}`}
                  title={sceneForTab(sc) ? undefined : t(`ฉากนี้ไม่โชว์กับสี "${tabColor?.label}"`, `This scene isn't shown for "${tabColor?.label}"`)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={keyUrl(sc.imageKey, 80)} alt="" className="w-4 h-4 rounded object-cover" />
                  {sc.label || t(`ฉาก ${i + 2}`, `Scene ${i + 2}`)}
                  {sc.colors.length > 0 && <span className="rounded-full bg-sky-100 px-1.5 text-[10px] text-sky-700">{t(`${sc.colors.length} สี`, `${sc.colors.length} colours`)}</span>}
                </button>
              ))}
              {value.scenes.length < PERSONALIZE_MAX_SCENES && imgOpts.length > 0 && (
                <button type="button" onClick={addScene} className="text-orange-600 hover:underline" title={t("เพิ่มรูปมุมอื่นให้ลูกค้าดูรอยปั๊ม (ตั้งตำแหน่งแยกต่อรูป)", "Add another angle for customers to see the stamp (positions set per photo)")}>
                  {t("+ เพิ่มฉาก", "+ Add scene")}
                </button>
              )}
            </div>
            {scene && (
              <div className="flex items-center gap-2 mb-1.5">
                <input value={scene.label} onChange={(e) => setScene({ label: e.target.value.slice(0, 40) })} placeholder={t(`ชื่อฉาก เช่น มุมข้าง (ว่าง = ฉาก ${sceneNo})`, `Scene name, e.g. side view (empty = Scene ${sceneNo})`)} className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
                <button type="button" onClick={removeScene} className="text-[11px] text-red-600 hover:underline">
                  {t("ลบฉากนี้", "Delete this scene")}
                </button>
              </div>
            )}
            {scene && colors.length > 1 && (
              <div className="flex items-center gap-1 flex-wrap mb-1.5 text-[11px] text-slate-500">
                {t("🎨 โชว์กับสี:", "🎨 Show for colours:")}
                <button type="button" onClick={() => setScene({ colors: [] })} className={chip(!scene.colors.length)} title={t("ทุกสี — เว็บสลับเป็นรูปมุมเดียวกันของสีที่ลูกค้าเลือกให้เอง", "All colours — the web shop swaps to the same angle of the colour the customer picks")}>
                  {t("ทุกสี", "All colours")}
                </button>
                {colors.map((c) => {
                  const on = scene.colors.includes(c.id);
                  return (
                    <button key={c.id} type="button" onClick={() => setScene({ colors: on ? scene.colors.filter((x) => x !== c.id) : [...scene.colors, c.id] })} className={chip(on)}>
                      {on ? "✓ " : ""}
                      {c.label}
                    </button>
                  );
                })}
                <span className="text-slate-400">{scene.colors.length ? t("· เลือกสีแล้ว = ใช้รูปนี้ตรง ๆ เฉพาะสีที่เลือก", "· colours picked = this exact photo, only for those colours") : t("· ทุกสี = สลับรูปมุมเดียวกันตามสี", "· all colours = same angle swapped per colour")}</span>
              </div>
            )}
            <div className="flex items-center justify-between mb-1.5 gap-2 flex-wrap">
              {scene ? (
                <select value={scene.imageKey} onChange={(e) => e.target.value && setScene({ imageKey: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1 text-xs max-w-[60%]">
                  {!imgOpts.some((o) => o.key === scene.imageKey) && <option value={scene.imageKey}>{t("รูปที่เลือกไว้ (ไม่อยู่ในรายการแล้ว)", "Chosen photo (no longer in the list)")}</option>}
                  {imgOpts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                </select>
              ) : (
              <select value={value.imageKey ?? ""} onChange={(e) => set({ imageKey: e.target.value || null })} className="rounded-lg border border-slate-300 px-2 py-1 text-xs max-w-[60%]">
                <option value="">{t("รูปฉาก: รูปแรกของสินค้า (อัตโนมัติ)", "Scene photo: product's first photo (auto)")}</option>
                {imgOpts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
              )}
              <div className="flex items-center gap-1">
                {PERSONALIZE_STYLES.filter((s) => value.styles.includes(s.value)).map((s) => (
                  <button key={s.value} type="button" onClick={() => setPreview(s.value)} className={chip(preview === s.value)}>{styleName(s)}</button>
                ))}
              </div>
            </div>
            {/* 🔍 กรอบดูรูป (เลื่อนดูได้ตอนซูม) → รูป + ข้อความลากได้ */}
            <div ref={setView} className="relative rounded-xl overflow-auto overscroll-contain bg-slate-100" style={{ maxHeight: viewBox.maxH }}>
            <div ref={setStage} className="relative select-none mx-auto" style={{ touchAction: "none", width: stageW ? `${stageW}px` : "100%" }}>
              {imageKey ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={keyUrl(imageKey)}
                  alt=""
                  className="block w-full h-auto pointer-events-none"
                  onLoad={(e) => {
                    setImgW(e.currentTarget.clientWidth);
                    if (e.currentTarget.naturalWidth) setRatio(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth);
                  }}
                />
              ) : (
                <div className="aspect-square flex items-center justify-center text-sm text-slate-400">{t("ยังไม่มีรูปสินค้า", "No product photo yet")}</div>
              )}
              {stagePositions.filter((p) => p.enabled).map((p) => (
                <div
                  key={p.key}
                  ref={(el) => {
                    textRefs.current[p.key] = el;
                  }}
                  onPointerDown={(e) => { setActive(p.key); onDown(e); }}
                  onPointerMove={onMove}
                  onPointerUp={onUp}
                  title={t(`${posName(p)} — ลากเพื่อย้าย`, `${posName(p)} — drag to move`)}
                  className={`absolute whitespace-nowrap cursor-move leading-none ${active === p.key ? "outline outline-1 outline-dashed outline-orange-400 rounded" : ""}`}
                  style={{
                    ...personalizeTextPlacement(p),
                    padding: "0.1em 0",
                    fontFamily: '"Times New Roman", Times, serif',
                    letterSpacing: `${value.letterSpacing}em`,
                    fontSize: `${((stageSize.w || imgW) * p.size) / 100}px`,
                    ...(svgStamp ? { color: "transparent" } : PZ_STYLE[preview]),
                  }}
                >
                  {head}
                  <span style={{ letterSpacing: 0 }}>{last}</span>
                </div>
              ))}
              {/* 🎚 วาดด้วย SVG ตัวเดียวกับเว็บร้าน (ของกลาง components/personalize-stamp) — พิมพ์จม · เงิน/ทอง · มุมมอง */}
              {svgStamp && (
                <PersonalizeStampSvg w={stageSize.w} h={stageSize.h} positions={stagePositions.filter((p) => p.enabled)} text={shown} letterSpacing={value.letterSpacing} embossFx={eff.embossFx} foil={previewFoil} />
              )}
              {/* จุดยึดของตำแหน่งที่กำลังแก้ (ข้อความเริ่ม/กลาง/จบที่จุดนี้ตามการจัด) */}
              {stagePositions.filter((p) => p.enabled && p.key === active).map((p) => (
                <span key={`dot-${p.key}`} className="absolute w-2 h-2 -ml-1 -mt-1 rounded-full bg-orange-500 ring-2 ring-white pointer-events-none" style={{ left: `${p.x}%`, top: `${p.y}%` }} title={t("จุดยึด", "Anchor point")} />
              ))}
            </div>
            </div>
            {/* 🔍 ซูม */}
            <div className="flex items-center gap-1 flex-wrap mt-1.5 text-[11px] text-slate-500">
              {t("🔍 ซูม:", "🔍 Zoom:")}
              <button type="button" onClick={() => setZoom((z) => ZOOMS[Math.max(0, ZOOMS.indexOf(z) - 1)])} disabled={zoom <= 1} className="h-6 w-6 rounded-full border border-slate-200 text-slate-600 hover:border-slate-400 disabled:opacity-30" aria-label={t("ซูมออก", "Zoom out")}>
                −
              </button>
              {ZOOMS.map((z) => (
                <button key={z} type="button" onClick={() => setZoom(z)} className={chip(zoom === z)}>
                  {z === 1 ? t("พอดี", "Fit") : `${z * 100}%`}
                </button>
              ))}
              <button type="button" onClick={() => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)])} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} className="h-6 w-6 rounded-full border border-slate-200 text-slate-600 hover:border-slate-400 disabled:opacity-30" aria-label={t("ซูมเข้า", "Zoom in")}>
                +
              </button>
              {zoom > 1 && (
                <button type="button" onClick={centerOnStamp} className="ml-1 text-orange-600 hover:underline">
                  {t("🎯 ไปที่จุดปั๊ม", "🎯 Go to stamp")}
                </button>
              )}
            </div>
            <div className="flex items-center gap-2 mt-1.5">
              <span className="text-[11px] text-slate-500">{t("ข้อความตัวอย่าง", "Sample text")}</span>
              <input value={sample} onChange={(e) => setSample(e.target.value)} className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-xs" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">{t("จุดสีส้ม = จุดยึดของตำแหน่งที่เลือก · ชิดขวา = ชื่อยาวขึ้นจะงอกไปทางซ้าย ปลายชื่ออยู่ที่จุดเสมอ", "Orange dot = anchor of the selected position · right-aligned = longer names grow to the left, the name always ends at the dot")}</p>
            {scene && <p className="text-[11px] text-sky-600 mt-1">{t("🖼 ฉากนี้ใช้ร่วมทุกสี — เว็บสลับเป็นรูปมุมเดียวกันของสีที่ลูกค้าเลือกให้เอง · เอฟเฟกต์ใช้ของค่าหลัก/ค่าแยกสี · ตำแหน่งที่ไม่ติ๊ก \"โชว์ในฉากนี้\" = ฉากนี้เป็นรูปเปล่า", "🖼 This scene is shared by all colours — the web shop swaps to the same angle of the picked colour · effects follow main/per-colour settings · positions not ticked \"shown in this scene\" = blank photo in this scene")}</p>}
          </div>

          <div className="space-y-2">
            {/* ตำแหน่ง 2 จุด — แท็บสีที่ยังไม่แยกค่า = ล็อก (ดูค่าหลัก) · เปิด/ปิด + ชื่อ แก้ที่ค่าหลักเท่านั้น */}
            <fieldset disabled={posLocked} className={`space-y-2 ${posLocked ? "opacity-60" : ""}`}>
            {stagePositions.filter((p) => !scene || value.positions.find((m) => m.key === p.key)?.enabled).map((p) => {
              const shown = scene ? !!scene.positions.find((x) => x.key === p.key)?.show : p.enabled;
              return (
              <div key={p.key} className={`rounded-lg border p-2 space-y-1.5 ${active === p.key ? "border-orange-300 bg-orange-50/40" : "border-slate-200"}`} onClick={() => setActive(p.key)}>
                <div className="flex items-center gap-2">
                  <input type="checkbox" className="w-4 h-4 accent-orange-500" checked={shown} disabled={!scene && !!tabColor} onChange={(e) => setPos(p.key, { enabled: e.target.checked })} title={scene ? t("โชว์รอยปั๊มตำแหน่งนี้ในฉากนี้ (ไม่เห็นในรูปนี้ = เอาติ๊กออก)", "Show this position's stamp in this scene (not visible in this photo = untick)") : tabColor ? t("เปิด/ปิดตำแหน่ง แก้ที่แท็บค่าหลัก (ใช้ร่วมทุกสี)", "Turn positions on/off in the Main tab (shared by all colours)") : t("ให้ลูกค้าเลือกตำแหน่งนี้ได้", "Let customers pick this position")} />
                  <input value={p.label} disabled={!!tabColor || !!scene} onChange={(e) => setPos(p.key, { label: e.target.value })} className="flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-50" placeholder={t(POSITION_EN[p.key][0], POSITION_EN[p.key][1])} title={t("ชื่อตำแหน่งที่ลูกค้าเห็นบนเว็บ", "Position name customers see on the web shop")} />
                  {scene && <span className="text-[11px] text-sky-600 whitespace-nowrap">{shown ? t("โชว์ในฉากนี้", "Shown in this scene") : t("ไม่โชว์ในฉากนี้", "Not shown in this scene")}</span>}
                  <span className="text-[11px] text-slate-400">x {p.x}% · y {p.y}%</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  {t("จัดข้อความ:", "Align:")}
                  {PERSONALIZE_ALIGNS.map((a) => (
                    <button key={a.value} type="button" onClick={(e) => { e.stopPropagation(); setActive(p.key); setAlign(p, a.value); }} className={chip(p.align === a.value)}>{t(a.label, ALIGN_EN[a.value])}</button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <RangeInput label={<span className="text-[11px] text-slate-500">{t("ขนาดตัวอักษร (% ของความกว้างรูป)", "Text size (% of photo width)")}</span>} min={1} max={20} step={0.5} hardMax={30} unit="%" value={p.size} onChange={(v) => setPos(p.key, { size: v })} />
                  <RangeInput label={<span className="text-[11px] text-slate-500">{t("เอียง", "Rotate")}</span>} min={-30} max={30} step={1} hardMin={-45} hardMax={45} unit="°" value={p.rotate} onChange={(v) => setPos(p.key, { rotate: v })} />
                </div>
                {/* 📐 มุมมอง — รูปถ่ายเฉียง/วางเอียง: รอยปั๊มเอียง + บีบตามผิวกระเป๋า */}
                <details className="rounded-md border border-slate-100 px-2 py-1" open={!!(p.skewX || p.skewY || p.scaleX !== 100 || p.scaleY !== 100)}>
                  <summary className="cursor-pointer text-[11px] text-slate-500 flex items-center justify-between gap-2">
                    <span>{t("📐 มุมมอง (รูปถ่ายเฉียง)", "📐 Perspective (angled photo)")}{p.skewX || p.skewY || p.scaleX !== 100 || p.scaleY !== 100 ? <span className="ml-1 rounded-full bg-sky-100 px-1.5 text-[10px] text-sky-700">{t("ปรับแล้ว", "Adjusted")}</span> : null}</span>
                    {(p.skewX || p.skewY || p.scaleX !== 100 || p.scaleY !== 100) && (
                      <button type="button" onClick={(e) => { e.preventDefault(); setPos(p.key, { skewX: 0, skewY: 0, scaleX: 100, scaleY: 100 }); }} className="text-[11px] text-orange-600 hover:underline">
                        {t("↺ ไม่เอียง", "↺ Reset")}
                      </button>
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
            </fieldset>

            {/* ตัวอักษร — ใช้ร่วมทุกสี (แก้ที่แท็บค่าหลัก) */}
            <fieldset disabled={!!tabColor} className={`rounded-lg border border-slate-200 p-2 space-y-2 ${tabColor ? "opacity-60" : ""}`}>
              <p className="text-xs font-medium text-slate-700">{t("ตัวอักษร", "Characters")}</p>
              <RangeInput label={<span className="text-[11px] text-slate-500">{t("ความห่างตัวอักษร", "Letter spacing")}</span>} min={0} max={0.5} step={0.01} unit="em" value={value.letterSpacing} onChange={(v) => set({ letterSpacing: Math.min(0.5, Math.max(0, v)) })} />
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
                  style={{ fontFamily: '"Times New Roman", Times, serif' }}
                />
                <p className="text-[11px] text-slate-400 mt-1">{t("ตัวละ 1 ตัวอักษร · สูงสุด 24 ตัว · ใส่เฉพาะตัวที่โรงงานมีบล็อกปั๊ม · ตัวที่ไม่ได้ติ๊ก/ไม่ได้ใส่ ลูกค้าจะพิมพ์ไม่ได้และขึ้นเตือน", "1 character each · up to 24 · only symbols the factory has stamps for · anything not ticked/added can't be typed by customers and shows a warning")}</p>
              </div>
              {tabColor && <p className="text-[11px] text-slate-400">{t("ตัวอักษรใช้ร่วมทุกสี — แก้ที่แท็บ ⭐ ค่าหลัก", "Characters are shared by all colours — edit them in the ⭐ Main tab")}</p>}
            </fieldset>

            {/* 🎚 เอฟเฟกต์ตัวอักษร (แบบ Photoshop Layer Style) — แท็บตามแบบที่เปิด · เลือกแท็บ = พรีวิวซ้ายเป็นแบบนั้น */}
            {value.styles.length > 0 && (
              <fieldset disabled={locked} className={`rounded-lg border border-slate-200 p-2 space-y-2 ${locked ? "opacity-60" : ""}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-700">{t("🎚 เอฟเฟกต์ตัวอักษร", "🎚 Text effects")} <span className="font-normal text-slate-400">{t("(แบบ Photoshop · ตั้งต่อรุ่น)", "(Photoshop style · per model)")}</span></p>
                  {preview === "emboss" ? (
                    <button type="button" onClick={() => setFx({ ...DEFAULT_EMBOSS_FX })} className="text-[11px] text-orange-600 hover:underline" title={t("ค่าที่ตั้งใน Photoshop (Depth 136 · Angle 119 · Inner Shadow 18/12/21 · Outer Glow 61/5/5 · Drop Shadow 82/2/10/0)", "Photoshop values (Depth 136 · Angle 119 · Inner Shadow 18/12/21 · Outer Glow 61/5/5 · Drop Shadow 82/2/10/0)")}>
                      {t("↺ กลับค่า Photoshop", "↺ Photoshop defaults")}
                    </button>
                  ) : (
                    <button type="button" onClick={() => setFoil(preview, { ...DEFAULT_FOIL_FX[preview], stops: DEFAULT_FOIL_FX[preview].stops.map((x) => ({ ...x })) })} className="text-[11px] text-orange-600 hover:underline">
                      {preview === "gold" ? t("↺ ค่าเริ่มต้นทอง", "↺ Gold defaults") : t("↺ ค่าเริ่มต้นเงิน", "↺ Silver defaults")}
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {PERSONALIZE_STYLES.filter((x) => value.styles.includes(x.value)).map((x) => (
                    <button key={x.value} type="button" onClick={() => setPreview(x.value)} className={chip(preview === x.value)}>
                      {styleName(x)}
                    </button>
                  ))}
                </div>
                {preview === "emboss" ? (
                <>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  {t("ทิศ (Direction):", "Direction:")}
                  {(["down", "up"] as const).map((d) => (
                    <button key={d} type="button" onClick={() => setFx({ dir: d })} className={chip(eff.embossFx.dir === d)}>
                      {d === "down" ? t("Down · ยุบลง", "Down · sunken") : t("Up · นูนขึ้น", "Up · raised")}
                    </button>
                  ))}
                </div>
                {FX_LAYERS.map((layer) => {
                  const on = layer.key ? eff.embossFx[layer.key] : true;
                  return (
                    <div key={layer.title} className={`rounded-md border px-2 py-1.5 ${on ? "border-slate-200" : "border-dashed border-slate-200 opacity-60"}`}>
                      <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                        {layer.key && <input type="checkbox" className="w-3.5 h-3.5 accent-orange-500" checked={on} onChange={(e) => setFx({ [layer.key as "bevel"]: e.target.checked })} />}
                        {layer.title} <span className="font-normal text-slate-400">· {t(layer.th, layer.en)}</span>
                      </label>
                      {on && (
                        <div className="grid grid-cols-2 gap-x-2 gap-y-1 mt-1">
                          {layer.rows.map(([k, label, unit]) => (
                            <RangeInput
                              key={k}
                              label={<span className="text-[11px] text-slate-500">{t(label, rowEn(label))}</span>}
                              min={EMBOSS_FX_RANGE[k][0]}
                              max={EMBOSS_FX_RANGE[k][1]}
                              step={1}
                              unit={unit}
                              value={eff.embossFx[k]}
                              onChange={(v) => setFx({ [k]: Math.round(Math.min(EMBOSS_FX_RANGE[k][1], Math.max(EMBOSS_FX_RANGE[k][0], v))) })}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                </>
                ) : (
                  previewFoil && (
                    <>
                      {/* สีตัวอักษร: สีเดียว / ไล่สี */}
                      <div className="rounded-md border border-slate-200 px-2 py-1.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-medium text-slate-700">{t("สีตัวอักษร", "Text colour")} <span className="font-normal text-slate-400">· Color / Gradient Overlay</span></span>
                          <div className="flex gap-1">
                            {(["solid", "gradient"] as const).map((m) => (
                              <button key={m} type="button" onClick={() => setFoil(preview, { mode: m })} className={chip(previewFoil.mode === m)}>
                                {m === "solid" ? t("สีเดียว", "Solid") : t("ไล่สี", "Gradient")}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div className="h-4 rounded" style={{ backgroundImage: personalizeFoilCss(previewFoil) }} aria-hidden />
                        {previewFoil.mode === "solid" ? (
                          <ColorInput value={previewFoil.solid} onChange={(v) => setFoil(preview, { solid: v })} />
                        ) : (
                          <>
                            {previewFoil.stops.map((st, i) => (
                              <div key={i} className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_24px] items-end gap-2">
                                <ColorInput value={st.color} onChange={(v) => setFoil(preview, { stops: previewFoil.stops.map((x, j) => (j === i ? { ...x, color: v } : x)) })} />
                                <RangeInput
                                  label={<span className="text-[11px] text-slate-500">{t(`ระดับที่ ${i + 1}`, `Stop ${i + 1}`)}</span>}
                                  min={0}
                                  max={100}
                                  step={1}
                                  unit="%"
                                  value={st.pos}
                                  onChange={(v) => setFoil(preview, { stops: previewFoil.stops.map((x, j) => (j === i ? { ...x, pos: Math.round(Math.min(100, Math.max(0, v))) } : x)) })}
                                />
                                <button
                                  type="button"
                                  disabled={previewFoil.stops.length <= 2}
                                  onClick={() => setFoil(preview, { stops: previewFoil.stops.filter((_, j) => j !== i) })}
                                  className="h-7 rounded border border-slate-200 text-xs text-slate-500 hover:border-red-300 hover:text-red-600 disabled:opacity-30"
                                  title={t("ลบระดับสีนี้", "Remove this colour stop")}
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                disabled={previewFoil.stops.length >= FOIL_MAX_STOPS}
                                onClick={() => setFoil(preview, { stops: [...previewFoil.stops, { color: "#ffffff", pos: 100 }] })}
                                className="text-[11px] text-orange-600 hover:underline disabled:opacity-40"
                              >
                                {t(`+ เพิ่มระดับสี (สูงสุด ${FOIL_MAX_STOPS})`, `+ Add colour stop (max ${FOIL_MAX_STOPS})`)}
                              </button>
                            </div>
                            <RangeInput label={<span className="text-[11px] text-slate-500">{t("มุมไล่สี (90 = บนลงล่าง)", "Gradient angle (90 = top to bottom)")}</span>} min={0} max={180} step={1} unit="°" value={previewFoil.gradAngle} onChange={(v) => setFoil(preview, { gradAngle: Math.round(Math.min(180, Math.max(0, v))) })} />
                          </>
                        )}
                        <div className="flex items-center gap-1 flex-wrap text-[11px] text-slate-500">
                          {t("ชุดสำเร็จรูป:", "Presets:")}
                          {FOIL_PRESETS[preview].map((p) => (
                            <button key={p.name} type="button" onClick={() => setFoil(preview, { mode: "gradient", stops: p.stops.map((x) => ({ ...x })) })} className={chip(false)}>
                              <span className="inline-block w-3 h-3 rounded-full align-[-2px] mr-1" style={{ backgroundImage: personalizeFoilCss({ ...previewFoil, mode: "gradient", stops: p.stops }) }} />
                              {t(p.name, FOIL_PRESET_EN[p.name] ?? p.name)}
                            </button>
                          ))}
                        </div>
                      </div>
                      {/* นูน / เงา */}
                      {FOIL_LAYERS.map((layer) => {
                        const on = previewFoil[layer.key];
                        return (
                          <div key={layer.title} className={`rounded-md border px-2 py-1.5 ${on ? "border-slate-200" : "border-dashed border-slate-200 opacity-60"}`}>
                            <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700">
                              <input type="checkbox" className="w-3.5 h-3.5 accent-orange-500" checked={on} onChange={(e) => setFoil(preview, { [layer.key]: e.target.checked })} />
                              {layer.title} <span className="font-normal text-slate-400">· {t(layer.th, layer.en)}</span>
                            </label>
                            {on && layer.key === "bevel" && (
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-1">
                                {t("ทิศ:", "Direction:")}
                                {(["up", "down"] as const).map((d) => (
                                  <button key={d} type="button" onClick={() => setFoil(preview, { dir: d })} className={chip(previewFoil.dir === d)}>
                                    {d === "up" ? t("Up · นูนขึ้น", "Up · raised") : t("Down · ยุบลง", "Down · sunken")}
                                  </button>
                                ))}
                              </div>
                            )}
                            {on && (
                              <div className="grid grid-cols-2 gap-x-2 gap-y-1 mt-1">
                                {layer.rows.map(([k, label, unit]) => (
                                  <RangeInput
                                    key={k}
                                    label={<span className="text-[11px] text-slate-500">{t(label, rowEn(label))}</span>}
                                    min={FOIL_FX_RANGE[k][0]}
                                    max={FOIL_FX_RANGE[k][1]}
                                    step={1}
                                    unit={unit}
                                    value={previewFoil[k]}
                                    onChange={(v) => setFoil(preview, { [k]: Math.round(Math.min(FOIL_FX_RANGE[k][1], Math.max(FOIL_FX_RANGE[k][0], v))) })}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </>
                  )
                )}
                <p className="text-[11px] text-slate-400">{t("ค่า px อ้างอิงตัวอักษรสูง 100px แล้วย่อ/ขยายตามขนาดจริงบนรูป · ตั้งต่อรุ่น/แยกตามสีได้ (แท็บสีด้านบน) · ปรับแล้วพรีวิวซ้ายเปลี่ยนทันที", "px values assume 100px-tall letters, then scale to the real size on the photo · set per model or per colour (colour tabs above) · the preview updates instantly")}</p>
              </fieldset>
            )}
            <p className="text-[11px] text-slate-400">{t("ลากข้อความบนรูปซ้ายมือเพื่อวางตำแหน่ง · ลูกค้าจะเลือกได้เฉพาะจุดที่ติ๊กไว้ · ขนาดเป็น % ของรูป จะได้เท่ากันทุกจอ · รูปทุกสีของรุ่นนี้ควรถ่ายมุมเดียวกัน", "Drag the text on the photo to place it · customers can only pick ticked positions · size is % of the photo so it matches on every screen · photos of every colour should share the same angle")}</p>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

/**
 * 🔣 IconPickerModal — ของกลาง: ป๊อปเลือกไอคอนจากทะเบียนไอคอนกลาง
 *   แท็บ 〰 ไอคอนเส้น (ชุด lib/erp-icons · ค้นหาไทย/อังกฤษได้) · 📁 ไอคอนของฉัน (อัปโหลดรูป/SVG หรือวางโค้ด SVG)
 *   แท็บ 🎞️ ขยับ (เจ้าของสั่ง 2026-12-04 · เพิ่มหมวด 2026-12-11) = ไอคอนขยับทุกชุดในที่เดียว:
 *     ชิ้นส่วนขยับ (FULL_ANIMS) · ฉาก (lib/icon-scenes) · งานผลิต (lib/lottie-library) · อัปโหลดเอง (คลัง lib/anim-icons — อัปโหลดเพิ่มได้ในแท็บนี้)
 *     · ขยับพิเศษ (Lottie ลิขสิทธิ์เปิด) · ทั้งชุดไอคอนเส้นแบบขยับ แบ่งหมวด · ไอคอนเส้นเลือกท่าได้ · ทดลองเล่น
 *   คืนค่า "i:<key>" / "a:<key>[~ท่า]" / "a:u-<code>" / "img:/lottie/library/<k>.json" / "c:<id>" ผ่าน onPick · null = กลับไปใช้ไอคอนเริ่มต้น
 *   ส่ง onColor มา = มีแถบเลือกสี (สีอัตโนมัติ / สีด่วน 12 สี / เลือกเองจาก ColorInput) · โหมดนี้กดไอคอนแล้วป๊อปไม่ปิด (กด "เสร็จ")
 * ใช้ที่: /admin/icons (เปลี่ยนไอคอนของความหมาย) · ปุ่ม "ดูทั้งหมด" ของ IconField (ช่องเลือกไอคอนทุกที่ในระบบ — หน้าใหม่ใช้ IconField)
 *   · ตัวเลือกไอคอนประเภทงาน (app/design/pattern-tickets/type-icon-picker)
 *
 * <IconPickerModal open title="เลือกไอคอนให้ “บันทึก”" value={v} settings={s} onPick={...} onAddCustom={...} onClose={...} />
 */
import { useMemo, useRef, useState } from "react";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { useLang, useT } from "@/components/i18n";
import { askConfirm } from "@/components/modal/ask-dialog";
import { ERP_ICONS, ERP_ICON_GROUPS } from "@/lib/erp-icons";
import { ICON_COLOR_SWATCHES, type CustomIcon, type IconSettings } from "@/lib/icon-registry";
import { ColorInput } from "@/components/color-picker";
import { Icon, reloadIconSettings } from "@/components/icon";
import { newCustomIconId, svgTextToPng, uploadIconFile } from "@/components/icon/upload";
import { prepareAnimFile, saveAnimIcon } from "@/components/icon/anim-upload";
import { FULL_ANIMS, ICON_MOVES, ICON_MOVE_META, animValue, effectiveMove, parseAnimValue, type IconMove } from "@/lib/icon-anim";
import { LOTTIE_OSS, LOTTIE_OSS_CATS } from "@/lib/lottie-oss";
import { lottieLibraryKey } from "@/lib/lottie-library";
import { craftAnimItems, sceneAnimItems, uploadAnimItems } from "@/lib/anim-icon-catalog";
import { ANIM_ICON_CATEGORIES, ANIM_WARN_BYTES, animUploadHint, animUploadValue } from "@/lib/anim-icons";

type Tab = "line" | "anim" | "mine";
/** หมวดในแท็บขยับ: -2 = ชิ้นส่วนขยับ · -4 = ฉาก · -5 = งานผลิต · -6 = อัปโหลดเอง · -3 = ขยับพิเศษ (Lottie) · -1 = ทั้งหมด · 0.. = หมวดชุดกลาง */
const G_FULL = -2, G_OSS = -3, G_SCENE = -4, G_CRAFT = -5, G_UP = -6, G_ALL = -1;
const FULL_KEYS = Object.keys(FULL_ANIMS);
type AnimItem = { value: string; label: string; full?: boolean };
const SCENES = sceneAnimItems();
const CRAFTS = craftAnimItems();

/** หมวดเริ่มต้นตามค่าที่เลือกอยู่ */
function startGroup(v: string | null): number {
  if (!v) return G_FULL;
  if (v.startsWith("a:u-")) return G_UP;
  if (v.startsWith("a:sc-")) return G_SCENE;
  if (v.startsWith("a:lt-")) return G_OSS;
  if (lottieLibraryKey(v)) return G_CRAFT;
  return G_FULL;
}

export function IconPickerModal({
  open,
  onClose,
  title,
  value,
  defaultValue,
  settings,
  onPick,
  onAddCustom,
  color,
  defaultColor,
  onColor,
  noAnim,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** ค่าที่เลือกอยู่ ("i:" / "a:" / "c:" / "img:") */
  value: string | null;
  /** ค่าเริ่มต้นของช่องนี้ — มีแล้วจะมีปุ่ม "ใช้ค่าเริ่มต้น" */
  defaultValue?: string;
  settings: IconSettings;
  onPick: (v: string | null) => void;
  /** มี = อัปโหลดไอคอนของฉันใหม่ได้ในป๊อปนี้ (ผู้เรียกเก็บลงรายการ custom) */
  onAddCustom?: (c: CustomIcon) => void;
  /** สีที่ตั้งเองอยู่ ("#rrggbb") · null = ใช้สีอัตโนมัติ */
  color?: string | null;
  /** สีอัตโนมัติของช่องนี้ (โชว์ในปุ่ม "อัตโนมัติ") · null = ตามตัวหนังสือ */
  defaultColor?: string | null;
  /** มี = เลือกสีได้ในป๊อปนี้ · null = กลับไปสีอัตโนมัติ */
  onColor?: (hex: string | null) => void;
  /** true = ไม่มีแท็บขยับ (ที่เก็บค่าได้แค่ไอคอนนิ่ง เช่น ไอคอนประจำความหมายในหน้าแอดมินไอคอน) */
  noAnim?: boolean;
}) {
  const toast = useToast();
  const t = useT();
  const en = useLang().lang === "en";
  const isAnimValue = !!value && (value.startsWith("a:") || !!lottieLibraryKey(value));
  const [tab, setTab] = useState<Tab>(value?.startsWith("c:") ? "mine" : isAnimValue && !noAnim ? "anim" : "line");
  const [agrp, setAgrp] = useState(() => startGroup(value));
  const [lcat, setLcat] = useState(0);   // หมวดย่อยของ "ขยับพิเศษ" · -1 = ทั้งหมด (เริ่มที่หมวดใหญ่สุด ไม่โหลด 300 ตัวพร้อมกัน)
  const [ucat, setUcat] = useState<string | null>(null);   // หมวดของ "อัปโหลดเอง"
  const [replay, setReplay] = useState(0);   // ทดลองเล่นซ้ำ
  const picked = parseAnimValue(value);
  const pickedCraft = lottieLibraryKey(value) ? value : null;
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [svgText, setSvgText] = useState("");
  const [label, setLabel] = useState("");
  const [tint, setTint] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const animFileRef = useRef<HTMLInputElement>(null);

  const [grp, setGrp] = useState(-1);   // หมวดไอคอน · -1 = ทั้งหมด
  const lines = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s) return ERP_ICONS.filter((i) => `${i.key} ${i.label}`.toLowerCase().includes(s));
    return grp < 0 ? ERP_ICONS : ERP_ICONS.filter((i) => i.g === grp);
  }, [q, grp]);

  const uploads = useMemo(() => settings.anim.filter((x) => !x.deleted), [settings.anim]);
  const lbl = (th: string, enl: string) => (en ? enl : th);
  const anims = useMemo<AnimItem[]>(() => {
    const s = q.trim().toLowerCase();
    const lineItem = (i: { key: string; label: string }): AnimItem => ({ value: `a:${i.key}`, label: i.label, full: !!FULL_ANIMS[i.key] });
    if (s) return [
      ...uploadAnimItems(uploads).filter((x) => `${x.th} ${x.en}`.toLowerCase().includes(s)).map((x) => ({ value: x.value, label: lbl(x.th, x.en) })),
      ...SCENES.filter((x) => `${x.th} ${x.en} ${x.value}`.toLowerCase().includes(s)).map((x) => ({ value: x.value, label: lbl(x.th, x.en) })),
      ...CRAFTS.filter((x) => `${x.th} ${x.en}`.toLowerCase().includes(s)).map((x) => ({ value: x.value, label: lbl(x.th, x.en) })),
      ...ERP_ICONS.filter((i) => `${i.key} ${i.label}`.toLowerCase().includes(s)).map(lineItem),
      ...LOTTIE_OSS.filter((x) => `${x.key} ${x.th} ${x.en}`.toLowerCase().includes(s)).map((x) => ({ value: `a:lt-${x.key}`, label: `${lbl(x.th, x.en)} · ${t("ขยับพิเศษ", "Special")}` })),
    ];
    if (agrp === G_FULL) return FULL_KEYS.map((k) => lineItem({ key: k, label: ERP_ICONS.find((i) => i.key === k)?.label ?? k }));
    if (agrp === G_SCENE) return SCENES.map((x) => ({ value: x.value, label: lbl(x.th, x.en) }));
    if (agrp === G_CRAFT) return CRAFTS.map((x) => ({ value: x.value, label: lbl(x.th, x.en) }));
    if (agrp === G_UP) return uploadAnimItems(uploads, ucat).map((x) => ({ value: x.value, label: lbl(x.th, x.en) }));
    if (agrp === G_OSS) return LOTTIE_OSS.filter((x) => lcat < 0 || x.c === lcat).map((x) => ({ value: `a:lt-${x.key}`, label: lbl(x.th, x.en) }));
    return (agrp < 0 ? ERP_ICONS : ERP_ICONS.filter((i) => i.g === agrp)).map(lineItem);
  }, [q, agrp, lcat, ucat, uploads, en]); // eslint-disable-line react-hooks/exhaustive-deps

  /** ค่านี้คือตัวที่เลือกอยู่ไหม (ไม่สนท่า/สี) */
  const isSel = (v: string) => (v.startsWith("a:") ? picked?.key === v.slice(2) : pickedCraft === v);
  // แท็บขยับ: กดไอคอน = เลือก (ป๊อปไม่ปิด · เล่นวนให้ดู) · เลือกท่า/ทดลองเล่น แล้วกด "ใช้ไอคอนนี้"
  const pickAnim = (v: string, move: IconMove | null = null) => {
    if (v.startsWith("a:")) onPick(animValue(v.slice(2), move));
    else onPick(v);
    setReplay((n) => n + 1);
  };

  // มีแถบสี = แก้ทั้งไอคอนและสีในป๊อปเดียว → กดไอคอนแล้วยังไม่ปิด
  const pick = (v: string | null) => { onPick(v); if (!onColor) onClose(); };
  const shown = color ?? defaultColor ?? null;

  const addCustom = async (file: File) => {
    if (!onAddCustom) return;
    setBusy(true);
    try {
      const src = await uploadIconFile(file);
      const c: CustomIcon = { id: newCustomIconId(), label: label.trim() || file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 60), src, tint };
      onAddCustom(c);
      setSvgText("");
      setLabel("");
      toast.success(t("เพิ่มไอคอนของฉันแล้ว", "Icon added"));
      pick(`c:${c.id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("อัปโหลดไม่สำเร็จ", "Upload failed"));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  /** อัปโหลดไอคอนขยับเข้าคลังกลาง แล้วเลือกตัวนั้นเลย (แก้ชื่อ/หมวดทีหลังได้ที่ /admin/icons แท็บคลังไอคอนขยับ) */
  const addAnim = async (file: File) => {
    setBusy(true);
    try {
      const p = await prepareAnimFile(file);
      if (p.size > ANIM_WARN_BYTES && !(await askConfirm({
        title: t("ไฟล์ค่อนข้างใหญ่", "This file is quite large"),
        message: t(`ขนาด ${Math.round(p.size / 1024)} KB (แนะนำไม่เกิน 300 KB) — หน้าที่ใช้ไอคอนนี้จะโหลดช้าลง ใช้ต่อไหม?`, `${Math.round(p.size / 1024)} KB (300 KB or less is best) — pages using it will load slower. Use it anyway?`),
        confirmText: t("ใช้ต่อ", "Use anyway"),
      }))) return;
      const row = await saveAnimIcon(p, { name: p.name, name_en: null, category: ucat ?? "other", tint: false });
      await reloadIconSettings();
      toast.success(t("เพิ่มเข้าคลังไอคอนขยับแล้ว — แก้ชื่อ/หมวดได้ที่หน้าไอคอนทั้งระบบ", "Added to the animated icon library — rename it on the System icons page"));
      pickAnim(animUploadValue(String(row.code)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("อัปโหลดไม่สำเร็จ", "Upload failed"));
    } finally {
      setBusy(false);
      if (animFileRef.current) animFileRef.current.value = "";
    }
  };

  const cell = (v: string, node: React.ReactNode, tip: string) => (
    <button key={v} type="button" title={tip} onClick={() => pick(v)}
      style={shown ? { color: shown } : undefined}
      className={`h-11 w-11 flex items-center justify-center rounded-lg border text-slate-700 text-[22px] transition-colors ${value === v ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200" : "border-slate-200 hover:bg-slate-50 hover:border-slate-300"}`}>
      {node}
    </button>
  );
  const tabBtn = (k: Tab, text: string) => (
    <button type="button" onClick={() => setTab(k)}
      className={`px-3 py-1.5 rounded-lg text-sm ${tab === k ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-500 hover:bg-slate-50"}`}>{text}</button>
  );
  const groupLabel = (g: number) =>
    g === G_FULL ? `${t("ชิ้นส่วนขยับ", "Moving parts")} (${FULL_KEYS.length})`
      : g === G_SCENE ? `${t("ฉาก", "Scenes")} (${SCENES.length})`
      : g === G_CRAFT ? `${t("งานผลิต", "Production")} (${CRAFTS.length})`
      : g === G_UP ? `${t("อัปโหลดเอง", "Uploaded")} (${uploads.length})`
      : g === G_OSS ? `${t("ขยับพิเศษ", "Special")} (${LOTTIE_OSS.length})`
      : g === G_ALL ? t("ทั้งหมด", "All") : ERP_ICON_GROUPS[g];
  const animTotal = ERP_ICONS.length + LOTTIE_OSS.length + SCENES.length + CRAFTS.length + uploads.length;
  const anyPicked = !!picked || !!pickedCraft;

  return (
    <ERPModal open={open} onClose={onClose} title={title} size="lg" defaultExpanded={false} storageKey="icon-picker"
      footer={
        <div className="flex items-center gap-2 w-full">
          {defaultValue && (
            <button type="button" onClick={() => pick(null)} className="px-3 py-2 rounded-lg text-sm border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5">
              <Icon value={defaultValue} size={16} /> {t("ใช้ไอคอนเริ่มต้น", "Use default icon")}
            </button>
          )}
          {tab === "anim" && !onColor && anyPicked && <button type="button" onClick={onClose} className="ml-auto px-5 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700">{t("ใช้ไอคอนนี้", "Use this icon")}</button>}
          {tab === "anim" && !onColor && anyPicked ? null : onColor
            ? <button type="button" onClick={onClose} className="ml-auto px-5 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700">{t("เสร็จ", "Done")}</button>
            : <button type="button" onClick={onClose} className="ml-auto px-4 py-2 rounded-lg text-sm text-slate-500 hover:text-slate-800">{t("ปิด", "Close")}</button>}
        </div>
      }>
      {onColor && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
          <div className="flex items-center gap-3 mb-2.5">
            <span className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[28px] text-slate-700 shrink-0" style={shown ? { color: shown } : undefined}>
              {value && <Icon value={value} settings={settings} />}
            </span>
            <div className="text-sm">
              <div className="font-medium text-slate-800">{t("สีไอคอน", "Icon colour")}</div>
              <div className="text-xs text-slate-500">{color ? t("สีที่ตั้งเอง — โชว์ทั้งโหมดไอคอนเส้น และไอคอนเส้น + สี", "Custom colour — shows in both line and line + colour modes") : t("อัตโนมัติ — ตามตัวหนังสือ หรือสีตามความหมายในโหมดไอคอนเส้น + สี", "Auto — follows the text, or the meaning colour in line + colour mode")}</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => onColor(null)} title={t("กลับไปสีอัตโนมัติ", "Back to auto colour")}
              className={`h-8 px-2.5 rounded-lg border text-xs inline-flex items-center gap-1.5 ${!color ? "border-blue-500 bg-white ring-2 ring-blue-200 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
              <span className="w-3.5 h-3.5 rounded-full border border-slate-300" style={{ background: defaultColor ?? "linear-gradient(135deg,#fff 45%,#94a3b8 45%,#94a3b8 55%,#fff 55%)" }} />
              {t("อัตโนมัติ", "Auto")}
            </button>
            {ICON_COLOR_SWATCHES.map((c) => (
              <button key={c.hex} type="button" onClick={() => onColor(c.hex)} title={c.label} aria-label={c.label}
                className={`w-8 h-8 rounded-lg border-2 ${color === c.hex ? "border-slate-800 ring-2 ring-blue-200" : "border-white shadow-sm hover:scale-110"} transition-transform`}
                style={{ background: c.hex }} />
            ))}
            <span className="ml-1 text-xs text-slate-400">{t("หรือเลือกเอง", "or pick")}</span>
            <ColorInput value={color ?? defaultColor ?? "#334155"} onChange={(v) => /^#[0-9a-f]{6}$/i.test(v) && onColor(v.toLowerCase())} allowText />
          </div>
        </div>
      )}

      <div className="flex items-center gap-1 mb-3">
        {tabBtn("line", `${t("ไอคอนเส้น", "Line icons")} (${ERP_ICONS.length})`)}
        {!noAnim && tabBtn("anim", `${t("ขยับ", "Animated")} (${animTotal})`)}
        {tabBtn("mine", `${t("ไอคอนของฉัน", "My icons")} (${settings.custom.length})`)}
      </div>

      {tab === "line" && (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา เช่น บันทึก, รถ, เงิน, truck", "Search e.g. save, truck, money")}
            className="w-full h-9 px-3 mb-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
          {!q.trim() && (
            <div className="flex gap-1 overflow-x-auto pb-2 mb-1">
              {[-1, ...ERP_ICON_GROUPS.map((_, i) => i)].map((g) => (
                <button key={g} type="button" onClick={() => setGrp(g)}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-xs border ${grp === g ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                  {g < 0 ? t("ทั้งหมด", "All") : ERP_ICON_GROUPS[g]}
                </button>
              ))}
            </div>
          )}
          {lines.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">{t(`ไม่พบไอคอน “${q}” — ลองคำอื่น หรืออัปโหลดเองที่แท็บไอคอนของฉัน`, `No icon “${q}” — try another word, or upload your own in My icons`)}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {lines.map((i) => cell(`i:${i.key}`, <Icon value={`i:${i.key}`} settings={settings} />, `${i.label} (${i.key})`))}
            </div>
          )}
        </>
      )}

      {tab === "anim" && (
        <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา เช่น กระดิ่ง, ไมค์, รถ, bell", "Search e.g. bell, mic, truck")}
            className="w-full h-9 px-3 mb-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />
          {!q.trim() && (
            <div className="flex gap-1 overflow-x-auto pb-2 mb-1">
              {[G_FULL, G_SCENE, G_CRAFT, G_UP, ...(LOTTIE_OSS.length ? [G_OSS] : []), G_ALL, ...ERP_ICON_GROUPS.map((_, i) => i)].map((g) => (
                <button key={g} type="button" onClick={() => setAgrp(g)}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-xs border ${agrp === g ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                  {groupLabel(g)}
                </button>
              ))}
            </div>
          )}
          {!q.trim() && agrp === G_OSS && (
            <div className="flex gap-1 overflow-x-auto pb-2 mb-1">
              {[-1, ...LOTTIE_OSS_CATS.map((_, i) => i)].map((c) => (
                <button key={c} type="button" onClick={() => setLcat(c)}
                  className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] border ${lcat === c ? "border-violet-400 bg-white text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                  {c < 0 ? t("ทุกแบบ", "All kinds") : LOTTIE_OSS_CATS[c]}
                </button>
              ))}
            </div>
          )}
          {!q.trim() && agrp === G_UP && (
            <div className="flex gap-1 overflow-x-auto pb-2 mb-1">
              {[null, ...ANIM_ICON_CATEGORIES.map((c) => c.key)].map((c) => (
                <button key={c ?? "all"} type="button" onClick={() => setUcat(c)}
                  className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] border ${ucat === c ? "border-violet-400 bg-white text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                  {c ? (en ? ANIM_ICON_CATEGORIES.find((x) => x.key === c)?.en : ANIM_ICON_CATEGORIES.find((x) => x.key === c)?.th) : t("ทุกหมวด", "All")}
                </button>
              ))}
            </div>
          )}
          <p className="mb-2 text-xs text-slate-400">{t("ชี้ที่ไอคอนเพื่อดูท่า · กดเพื่อเลือก (เล่นวนให้ดู) · ไอคอนเส้นที่ไม่มีชิ้นส่วนขยับจะขยับตามความหมาย หรือวาดเส้นเอง · ตอนใช้งานจริงขยับเมื่อชี้", "Hover to preview · click to pick (loops so you can see it) · line icons without moving parts move by meaning or draw themselves · in use they animate on hover")}</p>
          {anims.length === 0 ? (
            <p className="text-sm text-slate-400 py-6 text-center">{q.trim() ? t(`ไม่พบไอคอน “${q}”`, `No icon “${q}”`) : t("ยังไม่มีไอคอนในหมวดนี้", "No icons in this group yet")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {anims.map((i) => {
                const sel = isSel(i.value);
                const shownValue = sel && picked?.move && i.value.startsWith("a:") ? `${i.value}~${picked.move}` : i.value;
                return (
                  <button key={i.value} type="button" title={`${i.label}${i.full ? ` · ${t("ชิ้นส่วนขยับ", "Moving parts")}` : ""}`} onClick={() => pickAnim(i.value, sel ? picked?.move ?? null : null)}
                    style={shown ? { color: shown } : undefined}
                    className={`relative h-11 w-11 flex items-center justify-center rounded-lg border text-slate-700 text-[22px] transition-colors ${sel ? "border-violet-500 bg-violet-50 ring-2 ring-violet-200" : "border-slate-200 hover:bg-slate-50 hover:border-slate-300"}`}>
                    <Icon key={sel ? `s${replay}` : "n"} value={shownValue} settings={settings} animate={sel ? "loop" : "hover"} />
                    {i.full && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-violet-500" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          )}
          {!q.trim() && agrp === G_UP && (
            <div className="mt-3 rounded-xl border border-dashed border-slate-300 p-3 flex flex-wrap items-center gap-3">
              <span className="text-[22px] text-violet-500"><Icon value="a:cloud-upload" animate="loop" /></span>
              <div className="min-w-[200px] flex-1">
                <div className="text-sm font-medium text-slate-700">{t("อัปโหลดไอคอนขยับ", "Upload an animated icon")}</div>
                <div className="text-[11px] leading-snug text-slate-500">{animUploadHint(en)}</div>
              </div>
              <button type="button" disabled={busy} onClick={() => animFileRef.current?.click()}
                className="h-9 px-3 rounded-lg text-sm bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50 inline-flex items-center gap-1.5">
                <Icon value="i:upload" size={16} /> {busy ? t("กำลังอัปโหลด…", "Uploading…") : t("เลือกไฟล์", "Choose file")}
              </button>
              <input ref={animFileRef} type="file" className="hidden" accept=".json,.lottie,.svg,.webp,.gif,.png,.apng,application/json,image/svg+xml,image/webp,image/gif,image/png"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void addAnim(f); }} />
            </div>
          )}
          {picked && !picked.lottie && !picked.upload && !picked.key.startsWith("sc-") && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-slate-500 mr-1">{t("ท่าขยับ:", "Motion:")}</span>
                {[null, ...ICON_MOVES].map((m) => {
                  const on = (picked.move ?? null) === m;
                  const auto = effectiveMove(picked.key, null);
                  return (
                    <button key={m ?? "auto"} type="button" onClick={() => pickAnim(`a:${picked.key}`, m)}
                      className={`px-2.5 py-1 rounded-full text-xs border ${on ? "border-violet-500 bg-white text-violet-700 ring-1 ring-violet-200" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
                      {m ? (en ? ICON_MOVE_META[m].en : ICON_MOVE_META[m].th) : `${t("อัตโนมัติ", "Auto")} (${auto === "full" ? t("ชิ้นส่วนขยับ", "moving parts") : en ? ICON_MOVE_META[auto].en : ICON_MOVE_META[auto].th})`}
                    </button>
                  );
                })}
                <button type="button" onClick={() => setReplay((n) => n + 1)} className="ml-auto px-2.5 py-1 rounded-lg text-xs border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1">
                  <Icon value="i:player-play" size={13} /> {t("ทดลองเล่น", "Play")}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {tab === "mine" && (
        <>
          {settings.custom.length === 0 ? (
            <p className="text-sm text-slate-400 mb-3">{t("ยังไม่มีไอคอนของฉัน — อัปโหลดรูปหรือวางโค้ด SVG ด้านล่าง", "No icons yet — upload an image or paste SVG code below")}</p>
          ) : (
            <div className="flex flex-wrap gap-1.5 mb-4">
              {settings.custom.map((c) => cell(`c:${c.id}`, <Icon value={`c:${c.id}`} settings={settings} />, c.label || t("ไอคอนของฉัน", "My icon")))}
            </div>
          )}
          {onAddCustom && (
            <div className="rounded-xl border border-dashed border-slate-300 p-3 space-y-2.5">
              <div className="text-sm font-medium text-slate-700">{t("เพิ่มไอคอนของฉัน", "Add my icon")}</div>
              <div className="flex flex-wrap items-center gap-2">
                <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t("ชื่อไอคอน (ไม่ใส่ก็ได้)", "Icon name (optional)")}
                  className="h-9 px-3 rounded-lg border border-slate-200 text-sm flex-1 min-w-[160px]" />
                <label className="inline-flex items-center gap-1.5 text-sm text-slate-600 cursor-pointer select-none">
                  <input type="checkbox" checked={tint} onChange={(e) => setTint(e.target.checked)} />
                  {t("ระบายสีตามตัวหนังสือ", "Tint with text colour")}
                </label>
              </div>
              <p className="text-xs text-slate-400">{t("ติ๊ก = ไอคอนสีเดียว (สีเปลี่ยนตามเมนู/ธีม) · ไม่ติ๊ก = ใช้สีเดิมของรูป · ใช้รูปพื้นใส (PNG/SVG) จะสวยที่สุด · ไอคอนขยับ (Lottie/GIF) อัปที่แท็บ “ขยับ” › อัปโหลดเอง", "Ticked = single-colour icon (follows menu/theme colour) · unticked = keeps the image colours · transparent PNG/SVG looks best · animated icons (Lottie/GIF) go in “Animated” › Uploaded")}</p>
              <div className="flex flex-wrap items-center gap-2">
                <input ref={fileRef} type="file" accept="image/png,image/svg+xml,image/webp,image/jpeg" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) void addCustom(f); }} />
                <button type="button" disabled={busy} onClick={() => fileRef.current?.click()}
                  className="h-9 px-3 rounded-lg text-sm bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 inline-flex items-center gap-1.5">
                  <Icon value="i:upload" size={16} /> {busy ? t("กำลังอัปโหลด…", "Uploading…") : t("อัปโหลดรูป / SVG", "Upload image / SVG")}
                </button>
                <span className="text-xs text-slate-400">{t("หรือวางโค้ด SVG (เช่น กด Copy SVG จากเว็บไอคอน)", "or paste SVG code (e.g. Copy SVG from an icon site)")}</span>
              </div>
              <textarea value={svgText} onChange={(e) => setSvgText(e.target.value)} rows={3} placeholder={'<svg viewBox="0 0 24 24" ...>...</svg>'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono" />
              <button type="button" disabled={busy || !svgText.trim()}
                onClick={async () => {
                  try { await addCustom(await svgTextToPng(svgText, "pasted")); } catch (e) { toast.error(e instanceof Error ? e.message : t("โค้ด SVG ใช้ไม่ได้", "That SVG code can't be used")); }
                }}
                className="h-9 px-3 rounded-lg text-sm border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                {t("ใช้โค้ด SVG นี้", "Use this SVG")}
              </button>
            </div>
          )}
        </>
      )}
    </ERPModal>
  );
}

"use client";
/**
 * ห้องทำชิ้นส่วนใหม่ (ของกลาง avatar-maker) — หน้าเดียว ไม่มีขั้นตอนเลข · ทำทีละหลายรูปได้ (คิว)
 *   ซ้าย  = หมวด · เพศ · ตัวเลือกของหมวด (ของรายการที่เปิดอยู่) · โหลดตัวเปล่า / คัดลอก prompt A / B / หลายแบบ + ตั้งชื่อ
 *   กลาง  = ยังไม่มีรูป: กรอบอัปโหลด 2 ช่อง (A รูปมีตัว → ตัดอัตโนมัติ · B เฉพาะชิ้น → วางเอง) วางได้ทีละหลายรูป
 *           มีรูปแล้ว: แถบคิว (สถานะ · ก่อนหน้า/ถัดไป/← → · + เพิ่มหลายรูป · เอาออก) + ตัวอย่างย่อของรายการที่เปิด
 *           ปุ่ม "แต่งชิ้นนี้" / ดับเบิลคลิกรูป = ตัวแต่งเต็มจอ PartEditor (วางตำแหน่ง + เก็บขอบ + โซนสี ในผืนเดียว · ← → ไปรายการอื่น)
 *           ปุ่มสลับ A | B บอก % คราบ · ลากมาวาง / กด / Ctrl+V = เพิ่มเข้าคิว
 *   ขวา   = ตัวอย่างสด · ลองคู่กับ · ชื่อไทย/อังกฤษ + AI ตั้งชื่อ + วางรายชื่อจาก ChatGPT · ส่งชิ้นนี้ / ส่งทั้งหมดที่พร้อม (มือถือติดล่างจอ)
 *   คิวเก็บในเครื่อง (IndexedDB) — เปิดหน้าใหม่ถาม "กู้คิวเดิม" · ตรรกะคิว: part-queue.ts
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { AiPriceTag, useAiCostNotice, useAiPrice } from "@/components/ai-price-tag";
import { formatAiThb } from "@/lib/ai-price";
import { avatarPickable,
  AVATAR_GENDERED, avatarModePrompt, isLayerCat, avatarMultiPrompt, avatarOptions, normalizeAvatar,
  AVATAR_SWATCHES, AVATAR_ZONE_KEYS, isZoneCat, type AvatarCategory, type AvatarConfig, type AvatarExtraPart, type AvatarGender,
} from "@/lib/avatar-parts";
import { fringePercent } from "@/lib/avatar-cut";
import { AvatarPartThumb, AvatarView, avatarStageStyle } from "./index";
import { urlToImageData } from "./cut-run";
import { PartEditor } from "./part-editor";
import { FullBodyToggle, LayerPick } from "./layer-pick";
import { SeasonTagsField } from "./season-tags-field";
import { BaseViewToggle, UnisexFitHint, WearPick, wearOf, type PartWear } from "./gender-pick";
import { PlaceOverlay } from "./place-overlay";
import { CATS, PREVIEW_ID, baseCfg, cfgWith, chipCls, fringeTone, useCatLabel } from "./parts-common";
import { compose, curKindOf, curOf, looksLikeOutfit, placeInitOf, statusOf, usePartQueue, zonesUrl, type Cand, type Kind } from "./part-queue";
import { ZONE_2, ZONE_3, zoneHas, type ColourMode } from "@/lib/avatar-zones";
import { QueueStrip, useQueueStatusLabel } from "./queue-strip";
import { NameListModal } from "./name-list-modal";

/** แถบลองใส่: ชิ้นใหม่คู่กับหมวก/ทรงผมทุกแบบ (เลื่อนข้าง) */
/** หมวด → ช่องสีในตัวละคร (ลองสีบนตัวอย่าง) */
const TINT_KEY: Partial<Record<AvatarCategory, "hc" | "oc" | "tc" | "ec" | "bc" | "hic">> = { hair: "hc", outfit: "oc", hat: "tc", eyes: "ec", brows: "bc", held: "hic" };
/** ลองคู่กับ: ผม → ของบนหัว · ของในมือ → ชุด · อื่น ๆ → ทรงผม */
const tryVaryOf = (cat: AvatarCategory): AvatarCategory => (cat === "hair" ? "hat" : cat === "held" ? "outfit" : "hair");

/** แถบลองใส่: ชิ้นใหม่คู่กับหมวก/ทรงผมทุกแบบ (เลื่อนข้าง) · กดรูป = ใส่ให้ตัวอย่างใหญ่ · กดซ้ำ = เอาออก */
function TryOnStrip({ cat, g, extra, over, picked, onPick }: { cat: AvatarCategory; g: AvatarGender; extra: AvatarExtraPart[]; over: Partial<AvatarConfig>; picked: string | null; onPick: (id: string | null) => void }) {
  const t = useT();
  const vary = tryVaryOf(cat);
  const opts = avatarOptions(vary, g, extra.filter((e) => e.id !== PREVIEW_ID)).filter((o) => avatarPickable(o));
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
        <span>{vary === "hat" ? t("ลองคู่กับของบนหัว · กดเพื่อใส่", "Try with headwear · tap to wear") : vary === "outfit" ? t("ลองคู่กับชุด · กดเพื่อใส่", "Try with outfits · tap to wear") : t("ลองคู่กับทรงผม · กดเพื่อใส่", "Try with hairstyles · tap to wear")}</span>
        {picked != null && <button type="button" onClick={() => onPick(null)} className="rounded-full px-2 text-[11px] text-blue-600 hover:bg-blue-50">{t("แบบเดิม", "Default")}</button>}
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {opts.map((o) => {
          const on = picked === o.id;
          return (
            <button key={o.id || "none"} type="button" aria-pressed={on} onClick={() => onPick(on ? null : o.id)} title={t(o.th, o.en)}
              className={`flex w-[64px] shrink-0 cursor-pointer flex-col items-center gap-1 rounded-xl p-0.5 transition-colors hover:bg-blue-50 ${on ? "bg-blue-50" : ""}`}>
              <AvatarPartThumb config={cfgWith(cat, g, PREVIEW_ID, extra, { ...over, [vary]: o.id })} cat={cat === "hat" ? "hair" : cat} extra={extra} size={56} className={on ? "ring-2 ring-blue-500" : ""} />
              <span className={`line-clamp-1 text-center text-[10px] ${on ? "font-semibold text-blue-700" : "text-slate-500"}`}>{t(o.th, o.en)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const isTyping = (el: EventTarget | null) => !!(el as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]');

export function PartStudio({ extra, cat: catProp, onCat, onDone }: { extra: AvatarExtraPart[]; cat: AvatarCategory; onCat: (c: AvatarCategory) => void; onDone: () => void }) {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel(); const statusLabel = useQueueStatusLabel();
  const [defaults, setDefaults] = useState({ cat: catProp, g: "f" as AvatarGender, uni: !AVATAR_GENDERED[catProp], solid: false, clipHair: false, cmode: null as ColourMode | null, tags: [] as string[], so: false });
  const q = usePartQueue(defaults);
  const it = q.activeItem;
  const cat = it?.cat ?? defaults.cat, g = it?.g ?? defaults.g, uni = it?.uni ?? defaults.uni, solid = it?.solid ?? defaults.solid, clipHair = it?.clipHair ?? defaults.clipHair, cmode = it ? it.cmode : defaults.cmode;
  // ทั้งสองเพศ → สลับดูบนตัวผู้หญิง/ผู้ชายได้ (ดูอย่างเดียว · ตัดจากตัวเปล่า g เหมือนเดิม)
  const [viewPick, setViewPick] = useState<AvatarGender | null>(null);
  const vg: AvatarGender = uni ? viewPick ?? g : g;
  const baseSrc = `/avatar/base_${g}.png`, viewSrc = `/avatar/base_${vg}.png`;
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(editing); editingRef.current = editing;
  const [multiN, setMultiN] = useState(4);
  const [multiB, setMultiB] = useState(false);
  const [over, setOver] = useState<Kind | "stage" | null>(null);
  const [namesOpen, setNamesOpen] = useState(false);
  const [askClear, setAskClear] = useState(false);
  const [askAiAll, setAskAiAll] = useState(false);
  const [sendingAll, setSendingAll] = useState(false);
  const [basePx, setBasePx] = useState<Uint8ClampedArray | null>(null);
  const lastZone = useRef<Kind>("a");
  const addRef = useRef<HTMLInputElement>(null);
  const zoneRefA = useRef<HTMLInputElement>(null);
  const zoneRefB = useRef<HTMLInputElement>(null);
  const swapRef = useRef<HTMLInputElement>(null);
  const swapKind = useRef<Kind>("a");

  useEffect(() => { onCat(cat); }, [cat, onCat]);
  useEffect(() => { let live = true; urlToImageData(baseSrc).then((d) => { if (live) setBasePx(d.data); }).catch(() => {}); return () => { live = false; }; }, [baseSrc]);
  // ลองบนตัวอย่างเท่านั้น (ไม่บันทึกกับชิ้น) — เปลี่ยนรูปในคิว/หมวด = ล้าง
  const [tryPick, setTryPick] = useState<string | null>(null);
  const [tint, setTint] = useState<string | null>(null);
  useEffect(() => { setTryPick(null); setTint(null); setViewPick(null); }, [it?.id, cat]);

  /** หมวด/เพศ/ตัวเลือก: แก้รายการที่เปิดอยู่ + จำเป็นค่าเริ่มของรูปถัดไป */
  const setOpt = (patch: Partial<typeof defaults>) => {
    // เปลี่ยนหมวด (ไม่ได้เลือกเพศมาด้วย) = เพศกลับเป็นค่าเริ่มของหมวด — เหมือน part-queue.update
    const p = patch.cat && patch.uni === undefined ? { ...patch, uni: !AVATAR_GENDERED[patch.cat] } : patch;
    setDefaults((d) => ({ ...d, ...p })); if (it) q.update(it.id, p);
  };
  const setWear = (w: PartWear) => { setViewPick(null); setOpt(w === "both" ? { uni: true } : { g: w, uni: false }); };

  const cur = curOf(it);
  const curKey: Kind = it ? curKindOf(it) : "a";
  const extraWith = (url: string | null, zones: Uint8Array | null | undefined = cur?.zones) => url ? [...extra, {
    id: PREVIEW_ID, cat, g: uni ? null : g, th: it?.nameTh ?? "", en: it?.nameEn ?? "", src: url, clipHair: cat === "hat" && clipHair,
    ...(zones ? { zones: zonesUrl(zones), dark: it?.dark, z2: zoneHas(zones, ZONE_2), z3: zoneHas(zones, ZONE_3), zi: it?.zinfo } : {}),
    ...(cat === "outfit" && it?.fullBody ? { fb: true } : {}),
    ...(isLayerCat(cat) && it?.layer ? { ly: it.layer } : {}),
    ...(it?.cmode ? { cm: it.cmode } : {}),
  }] : extra;
  const previewExtra = useMemo<AvatarExtraPart[]>(() => extraWith(cur?.url ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extra, cur?.url, cur?.zones, it?.dark, it?.zinfo, it?.fullBody, it?.layer, it?.cmode, cat, g, uni, it?.nameTh, it?.nameEn, clipHair]);
  const zonesOn = !!TINT_KEY[cat] && cat !== "brows";
  const itIdx = it ? q.items.findIndex((x) => x.id === it.id) : -1;
  // สีตั้งต้นที่ตั้งไว้ → ตัวอย่างใช้สีนั้น (ลองสีทับได้)
  const zdef: Partial<AvatarConfig> = {};
  if (isZoneCat(cat) && it?.zinfo?.colors) for (const z of ["main", "c2", "c3"] as const) { const v = it.zinfo.colors[z]; if (v) (zdef as Record<string, string>)[AVATAR_ZONE_KEYS[cat][z]] = v; }
  const tintKey = TINT_KEY[cat];
  const tryOver: Partial<AvatarConfig> = { ...zdef, ...(tint && tintKey ? { [tintKey]: tint } : {}) };
  const previewCfg = cur ? cfgWith(cat, vg, PREVIEW_ID, previewExtra, { ...tryOver, ...(tryPick != null ? { [tryVaryOf(cat)]: tryPick } : {}) }) : normalizeAvatar(baseCfg(vg), extra);
  const score = (c: Cand | null) => (c ? fringePercent(new Uint8ClampedArray(c.layer.data), c.layer.width, c.layer.height, basePx) : null);
  const outfitLike = useMemo(() => looksLikeOutfit(cur?.layer), [cur?.layer]);
  const scoreA = useMemo(() => score(it?.a ?? null), [it?.a, basePx]);   // eslint-disable-line react-hooks/exhaustive-deps
  const scoreB = useMemo(() => score(it?.b ?? null), [it?.b, basePx]);   // eslint-disable-line react-hooks/exhaustive-deps

  const add = (files: File[] | FileList | null | undefined, kind: Kind = "a") => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const n = q.addFiles(list, kind);
    if (!n) toast.error(t("ไฟล์ต้องเป็นรูปภาพ", "Choose image files"));
    else if (n > 1) toast.success(t(`เพิ่ม ${n} รูปเข้าคิว · กำลังตัดพื้นให้ทีละรูป`, `Added ${n} images. Cutting them one by one.`));
  };
  const addRefFn = useRef(add); addRefFn.current = add;

  // Ctrl+V = เพิ่มรูปจากคลิปบอร์ดเข้าคิว (ช่อง A หรือ B ถ้าเพิ่งชี้ช่อง B)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || editingRef.current) return;
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (!f) return;
      e.preventDefault();
      addRefFn.current([new File([f], f.name || "pasted.png", { type: f.type })], lastZone.current);
      toast.success(t("วางรูปเข้าคิวแล้ว", "Pasted into the queue"));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [t, toast]);
  // ← → = รายการก่อนหน้า/ถัดไป
  const moveRef = useRef(q.move); moveRef.current = q.move;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target) || editingRef.current) return;
      if (e.key === "ArrowLeft") moveRef.current(-1); else if (e.key === "ArrowRight") moveRef.current(1); else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success(t("คัดลอก prompt แล้ว · แก้ข้อความใน [ ] เป็นสิ่งที่อยากได้", "Prompt copied. Replace the [ ] part with what you want.")); }
    catch { toast.error(t("คัดลอกไม่ได้", "Couldn't copy")); }
  };
  const nextUnsent = (fromId: string) => { const xs = q.items; const i = xs.findIndex((x) => x.id === fromId); return [...xs.slice(i + 1), ...xs.slice(0, i)].find((x) => !x.sent && x.id !== fromId) ?? null; };
  const sendThis = async () => {
    if (!it) return;
    const ok = await q.sendOne(it.id);
    if (ok) { toast.success(t("ส่งแล้ว · รอแอดมินอนุมัติ", "Sent for admin approval")); onDone(); const n = nextUnsent(it.id); if (n) q.select(n.id); }
  };
  const readyCount = q.items.filter((x) => statusOf(x) === "ready").length;
  const sendAll = async () => {
    setSendingAll(true);
    const r = await q.sendAll();
    setSendingAll(false);
    if (r.ok) onDone();
    if (r.fail) toast.error(t(`ส่งแล้ว ${r.ok} · ผิดพลาด ${r.fail} (ดูป้ายแดงในคิว)`, `Sent ${r.ok}, failed ${r.fail} (see red badges)`));
    else toast.success(t(`ส่งแล้ว ${r.ok} ชิ้น · รอแอดมินอนุมัติ`, `Sent ${r.ok} parts for approval`));
  };
  // ป้ายราคาปุ่ม AI (ของกลาง) — แอดมินเห็นราคา · กดเสร็จแจ้งราคาจริง · พนักงานเห็นแค่ใช้ได้อีกกี่ครั้ง
  const aiCost = useAiCostNotice("ai.avatar_part_name");
  const aiPrice = useAiPrice("ai.avatar_part_name");
  const aiOne = async () => {
    if (!it) return;
    const e = await q.aiName(it.id);
    if (e) toast.error(e); else void aiCost.notify(1, t("AI ตั้งชื่อให้แล้ว · แก้ต่อได้", "AI named it. You can edit."));
  };
  const aiTargets = q.items.filter((x) => !x.sent && curOf(x) && (!x.nameTh.trim() || !x.nameEn.trim()));
  const aiAll = async () => {
    let fail = 0; let ok = 0; let msg = "";
    for (const x of aiTargets) { const e = await q.aiName(x.id, true); if (e) { fail++; msg = e; if (fail >= 2) break; } else ok++; }
    if (fail) toast.error(msg);
    const shown = ok > 0 && await aiCost.notify(ok, t("AI ตั้งชื่อให้แล้ว · แก้ต่อได้", "AI named them. You can edit."));
    if (!fail && !shown) toast.success(t("AI ตั้งชื่อให้แล้ว · แก้ต่อได้", "AI named them. You can edit."));
  };
  const aiAllPrice = aiPrice?.cost ? formatAiThb(aiPrice.cost.per_call_thb * aiTargets.length) : null;

  const missing = it ? [!cur && t("รูป", "image"), !it.nameTh.trim() && t("ชื่อ", "name")].filter(Boolean) as string[] : [t("รูป", "image"), t("ชื่อ", "name")];
  const btn = "inline-flex h-9 w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-left text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50/40";
  const small = "inline-flex h-8 items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  const label = "mb-1.5 text-xs font-semibold text-slate-500";
  const dropProps = (k: Kind | "stage") => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(k); },
    onDragLeave: () => setOver((o) => (o === k ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); add(e.dataTransfer.files, k === "stage" ? lastZone.current : k); },
  });
  const loadingText = !it ? null : (curKey === "a" || !it.b) && it.aBusy ? t("กำลังตัดชิ้นส่วน…", "Cutting out the part…") : it.bBusy ? t("กำลังลบพื้นชิ้นส่วน…", "Removing the part's background…") : null;
  const kindName = (k: Kind) => (k === "a" ? t("A · ตัดจากรูปมีตัว", "A · Cut from full figure") : t("B · เฉพาะชิ้น", "B · Part only"));
  const status = it ? statusOf(it) : null;
  const pos = it ? q.items.indexOf(it) + 1 : 0;

  const zone = (k: Kind) => (
    <label {...dropProps(k)} onMouseEnter={() => { lastZone.current = k; }} onFocus={() => { lastZone.current = k; }}
      className={`flex min-h-[240px] flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-blue-300 ${over === k ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/40"}`}>
      <span className={`flex h-12 w-12 items-center justify-center rounded-full ${k === "a" ? "bg-blue-100 text-blue-600" : "bg-violet-100 text-violet-600"}`}><Icon name={k === "a" ? "photo" : "upload"} size={22} /></span>
      <span className="text-sm font-semibold text-slate-800">{k === "a" ? t("A · รูปมีตัว", "A · With the figure") : t("B · เฉพาะชิ้น (ไม่มีตัว)", "B · Part only (no figure)")}</span>
      <span className="max-w-[220px] text-[11px] leading-relaxed text-slate-500">{k === "a"
        ? t("รูปที่ ChatGPT วาดบนตัวเปล่า · ตัดพื้นให้อัตโนมัติ", "Drawn on the base. The background is cut automatically.")
        : t("เช่น ทรงผมอย่างเดียว บนพื้นโปร่ง/พื้นสีเรียบ · วางบนหัวเอง", "Like hair alone on a transparent or plain background. You place it yourself.")}</span>
      <span className="mt-1 rounded-full bg-white px-2.5 py-1 text-[11px] text-slate-500 ring-1 ring-slate-200">{t("ลากมาวาง · กดเลือก (หลายรูปได้) · Ctrl+V", "Drop · click (several OK) · Ctrl+V")}</span>
      <input ref={k === "a" ? zoneRefA : zoneRefB} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { add(e.target.files, k); e.target.value = ""; }} />
    </label>
  );

  const sendBar = (mobile: boolean) => (
    <div className={mobile ? "sticky z-20 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-2 backdrop-blur lg:hidden" : "hidden lg:block"}
      style={mobile ? { bottom: "calc(4rem + env(safe-area-inset-bottom))" } : undefined}>
      <div className="flex gap-2">
        <button type="button" onClick={sendThis} disabled={!it || it.sending || it.sent || missing.length > 0}
          className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:bg-slate-300 disabled:shadow-none">
          <Icon name="send" /> {it?.sending ? t("กำลังส่ง…", "Sending…") : it?.sent ? t("ส่งแล้ว", "Sent") : q.items.length > 1 ? t("ส่งชิ้นนี้", "Send this one") : t("ส่งให้แอดมินอนุมัติ", "Send for approval")}
        </button>
        {q.items.length > 1 && (
          <button type="button" onClick={sendAll} disabled={sendingAll || readyCount === 0}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1 rounded-xl border border-blue-600 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50 disabled:border-slate-300 disabled:text-slate-400">
            {sendingAll ? t("กำลังส่ง…", "Sending…") : t(`ส่งทั้งหมดที่พร้อม (${readyCount})`, `Send all ready (${readyCount})`)}
          </button>
        )}
      </div>
      <div className={`mt-1 text-center text-[11px] ${it?.sent ? "text-slate-500" : missing.length ? "text-amber-600" : "text-emerald-600"}`}>
        {it?.sent ? t("ชิ้นนี้ส่งแล้ว · รอแอดมินอนุมัติ", "This one is sent and waiting for approval")
          : missing.length ? `${t("ยังขาด", "Still needed")}: ${missing.join(" · ")}` : t("พร้อมส่ง · อนุมัติแล้วทุกคนเลือกใช้ได้", "Ready. Once approved, everyone can use it.")}
      </div>
    </div>
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-800">{t("สร้างชิ้นส่วนใหม่", "Make a new part")}</h2>
        {q.items.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {q.items.some((x) => x.sent) && <button type="button" className={small} onClick={q.clearSent}><Icon name="check" /> {t("เอาที่ส่งแล้วออก", "Remove sent")}</button>}
            <button type="button" className={small} onClick={() => setAskClear(true)}><Icon name="refresh" /> {t("ล้างคิว / เริ่มใหม่", "Clear queue")}</button>
          </div>
        )}
      </div>
      {q.offer && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <Icon name="arrow-back-up" />
          <span className="flex-1">{t(`พบคิวเดิมที่ยังไม่เสร็จ ${q.offer.items.length} รูป (${new Date(q.offer.savedAt).toLocaleString()})`, `Found an unfinished queue of ${q.offer.items.length} images (${new Date(q.offer.savedAt).toLocaleString()})`)}</span>
          <button type="button" onClick={q.restore} className="h-8 rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white hover:bg-amber-700">{t("กู้คิวเดิม", "Restore queue")}</button>
          <button type="button" onClick={q.discardSaved} className="h-8 rounded-lg border border-amber-300 bg-white px-3 text-xs text-amber-800 hover:bg-amber-100">{t("ทิ้ง", "Discard")}</button>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[210px_minmax(0,1fr)_280px]">
        {/* ซ้าย: หมวด · เพศ · ให้ ChatGPT วาด */}
        <div className="space-y-4">
          <div>
            <div className={label}>{it && q.items.length > 1 ? t(`หมวด (รูปที่ ${pos})`, `Category (image ${pos})`) : t("หมวด", "Category")}</div>
            <div className="flex flex-wrap gap-1.5">{CATS.map((c) => <button key={c} type="button" className={chipCls(cat === c)} onClick={() => setOpt({ cat: c })}>{catLabel(c)}</button>)}</div>
          </div>
          <div>
            <div className={label}>{t("ใช้กับเพศ", "Who can wear it")}</div>
            <WearPick value={wearOf(uni, g)} onChange={setWear} size="sm" />
            {uni && (
              <div className="mt-2 space-y-1">
                <div className="text-[11px] text-slate-500">{t("วาดบนตัวเปล่า", "Drawn on base")}</div>
                <div className="flex gap-1.5">{(["f", "m"] as const).map((x) => <button key={x} type="button" className={chipCls(g === x)} onClick={() => { setViewPick(null); setOpt({ g: x }); }}>{x === "f" ? t("ตัวผู้หญิง", "Female base") : t("ตัวผู้ชาย", "Male base")}</button>)}</div>
                <UnisexFitHint cat={cat} />
              </div>
            )}
            {cat === "facc" && <label className="mt-2 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={solid} onChange={(e) => setOpt({ solid: e.target.checked })} /> {t("ของทึบ (เช่น หน้ากาก)", "Solid item (like a mask)")}</label>}
            {cat === "outfit" && it && <div className="mt-2"><FullBodyToggle value={it.fullBody} onChange={(v) => q.update(it.id, { fullBody: v })} /></div>}
            {isLayerCat(cat) && it && (
              <div className="mt-3">
                <div className={label}>{t("ลำดับชั้น", "Layer order")}</div>
                <LayerPick cat={cat} value={it.layer} onChange={(v) => q.update(it.id, { layer: v })} />
              </div>
            )}
            {/* แท็กเทศกาล · รูปถัดไปจำแท็กเดิม (ติดทีละชุดได้) */}
            {it && !it.sent && <div className="mt-3"><SeasonTagsField cat={cat} tags={it.tags} seasonOnly={it.so} onChange={(tags, so) => setOpt({ tags, so })} /></div>}
          </div>
          <div>
            <div className={label}>{t("โหมดสี", "Colour mode")}</div>
            <div className="mb-3 space-y-1">
              {([[null, t("แบบเดิม (ระบบเดาสี)", "Classic (colors guessed)"), t("วาดเทา ๆ ตาม prompt เดิม", "Grey drawing, as before")],
                ["key", t("ให้คนเปลี่ยนสีได้", "Recolourable (key colours)"), t("AI วาดด้วยสีคีย์ เทา/ฟ้า/ม่วงชมพู/พีช → แยกโซนสี 1/2/3 + ผิว ให้เอง", "AI draws in key colours (grey/cyan/magenta/peach); zones 1/2/3 and skin are built for you")],
                ["finished", t("ชุดสำเร็จ (เปลี่ยนแค่ผิว)", "Finished colours (skin only)"), t("สีจริงครบ ผิวที่โผล่เปลี่ยนตามตัวละคร ไม่มีแถวสีในตัวแต่ง", "Full final colours; only visible skin follows the character")]] as const).map(([k, l, d]) => (
                <button key={k ?? "classic"} type="button" onClick={() => { setOpt({ cmode: k }); if (k === "finished" && cat === "outfit" && it && !it.fullBody) q.update(it.id, { fullBody: true }); }} aria-pressed={cmode === k}
                  className={`block w-full rounded-lg border px-2.5 py-1.5 text-left text-xs ${cmode === k ? "border-blue-500 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                  <span className="font-medium">{l}</span><span className="block text-[10px] text-slate-500">{d}</span>
                </button>
              ))}
            </div>
            <div className={label}>{t("ให้ ChatGPT วาด", "Ask ChatGPT")}</div>
            <div className="space-y-1.5">
              <a className={btn} href={`/avatar/src/base_${g}.png`} download={`chibi_base_${g === "f" ? "female" : "male"}.png`}><Icon name="download" /> {t("โหลดตัวเปล่า", "Download base")}</a>
              <button type="button" className={btn} onClick={() => void copy(avatarModePrompt(cat, false, cmode))}><Icon name="copy" /> {t("คัดลอก prompt A (มีตัว)", "Copy prompt A (figure)")}</button>
              <button type="button" className={btn} onClick={() => void copy(avatarModePrompt(cat, true, cmode))}><Icon name="copy" /> {t("คัดลอก prompt B (เฉพาะชิ้น)", "Copy prompt B (part only)")}</button>
            </div>
            <div className="mt-2 rounded-xl border border-violet-200 bg-violet-50/50 p-2">
              <div className="mb-1.5 text-[11px] font-semibold text-violet-700">{t("หลายแบบ + ตั้งชื่อ", "Many designs + names")}</div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                <select value={multiN} onChange={(e) => setMultiN(+e.target.value)} aria-label={t("จำนวนแบบ", "Number of designs")} className="h-7 rounded-md border border-slate-300 bg-white px-1 text-xs">
                  {[3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{t(`${n} แบบ`, `${n} designs`)}</option>)}
                </select>
                <label className="flex items-center gap-1"><input type="checkbox" checked={multiB} onChange={(e) => setMultiB(e.target.checked)} /> {t("เฉพาะชิ้น (B)", "Part only (B)")}</label>
              </div>
              <button type="button" className={btn} onClick={() => void copy(avatarMultiPrompt(cat, multiN, multiB, cmode))}><Icon name="copy" /> {t("คัดลอก prompt หลายแบบ", "Copy multi prompt")}</button>
              <p className="mt-1 text-[10px] leading-relaxed text-slate-500">{t("ได้รูปหลายรูป + รายชื่อ → ลากรูปทั้งหมดมาวาง แล้วกด วางรายชื่อจาก ChatGPT", "You get several images and a name list. Drop all images, then use Paste names from ChatGPT.")}</p>
            </div>
          </div>
        </div>

        {/* กลาง: กรอบอัปโหลด → คิว + ที่เก็บขอบ */}
        <div className="min-w-0">
          <input ref={addRef} type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { add(e.target.files, lastZone.current); e.target.value = ""; }} />
          <input ref={swapRef} type="file" accept="image/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f && it) { if (f.type.startsWith("image/")) q.setFile(it.id, swapKind.current, f); else toast.error(t("ไฟล์ต้องเป็นรูปภาพ", "Choose an image file")); } e.target.value = ""; }} />
          {!q.items.length ? (
            <div className="flex flex-col gap-3 sm:flex-row">{zone("a")}{zone("b")}</div>
          ) : (
            <div {...dropProps("stage")} className={`space-y-2 rounded-2xl border p-3 transition-colors ${over === "stage" ? "border-blue-500 bg-blue-50/50" : "border-slate-200 bg-slate-50/40"}`}>
              <QueueStrip items={q.items} active={q.active} onSelect={q.select} onRemove={q.remove} onAdd={() => addRef.current?.click()} onMove={q.move} />
              {it && (
                <>
                  {cat === "hair" && outfitLike && !it.sent && (
                    <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      <Icon name="alert-triangle" />
                      <span className="min-w-0 flex-1">{t("รูปนี้ดูเหมือนชุดเต็มตัว แต่หมวดยังเป็น ผม · ตัวอย่างจะวาดเป็นผม (หัวโล้น สีผม และชุดเดิมโผล่)", "This image looks like a full outfit, but the category is Hair. The preview draws it as hair (bald head, hair colour, the old outfit showing).")}</span>
                      <button type="button" className="h-7 rounded-full bg-amber-600 px-3 font-medium text-white hover:bg-amber-700" onClick={() => setOpt({ cat: "outfit" })}>{t("เปลี่ยนเป็นชุด", "Change to Outfit")}</button>
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-semibold text-white" title={t("หมวดของรูปนี้ (เปลี่ยนได้ที่คอลัมน์ซ้าย)", "Category of this image (change it in the left column)")}>{t("หมวด", "Category")}: {catLabel(cat)}</span>
                    {status && <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusLabel(status).cls}`}>{statusLabel(status).text}</span>}
                    {!it.sent && (
                      <div className="inline-flex rounded-full border border-slate-300 bg-white p-0.5" role="group" aria-label={t("เลือกแบบที่ใช้", "Pick a version")}>
                        {([["a", scoreA], ["b", scoreB]] as const).map(([k, s]) => (
                          <button key={k} type="button" aria-pressed={curKey === k} onClick={() => { q.update(it.id, { variant: k }); lastZone.current = k; }}
                            title={k === "a" ? t("ตัดอัตโนมัติจากรูปมีตัว", "Auto-cut from the full figure") : t("ใช้เป็นรูปเฉพาะชิ้น แล้ววางเอง", "Use as a part-only image and place it")}
                            className={`h-7 rounded-full px-3 text-xs ${curKey === k ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
                            {k.toUpperCase()}{s != null ? <> · <span className={curKey === k ? "" : fringeTone(s)}>{t(`คราบ ${s.toFixed(1)}%`, `fringe ${s.toFixed(1)}%`)}</span></> : k === "a" ? ` · ${t("มีตัว", "figure")}` : ` · ${t("เฉพาะชิ้น", "part only")}`}
                          </button>
                        ))}
                      </div>
                    )}
                    {!it.sent && (!it.fileA || !it.fileB || it.fileA === it.fileB) && (
                      <button type="button" className={`${small} border-dashed text-blue-700`} onClick={() => { swapKind.current = curKey === "a" ? "b" : "a"; swapRef.current?.click(); }}>
                        <Icon name="plus" /> {t("อัปโหลดอีกแบบ", "Add the other version")} ({curKey === "a" ? "B" : "A"})
                      </button>
                    )}
                    <span className="ml-auto flex gap-1.5">
                      {!it.sent && <button type="button" className={small} onClick={() => { swapKind.current = curKey; swapRef.current?.click(); }}><Icon name="photo" /> {t("เปลี่ยนรูป", "Change image")}</button>}
                      <button type="button" className={`${small} hover:text-red-600`} onClick={() => q.remove(it.id)}><Icon name="x" /> {t("เอาออกจากคิว", "Remove")}</button>
                    </span>
                  </div>
                  {loadingText && !it.sent && <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200"><Icon name="refresh" className="animate-spin" /> {loadingText}</div>}
                  {it.sent ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl bg-white py-8 text-sm text-slate-500 ring-1 ring-slate-200">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {cur && <img src={cur.url} alt="" className="h-40 w-auto" />}
                      <span className="inline-flex items-center gap-1 text-emerald-700"><Icon name="check" /> {t("ส่งแล้ว · รอแอดมินอนุมัติ", "Sent and waiting for approval")}</span>
                    </div>
                  ) : (
                    <>
                      {cur && (
                        <div className="flex flex-col items-center gap-2 rounded-xl bg-white p-3 ring-1 ring-slate-200">
                          <button type="button" onDoubleClick={() => setEditing(true)} onClick={(e) => { if (e.detail === 0) setEditing(true); }} title={t("ดับเบิลคลิก = แต่งชิ้นนี้", "Double-click to edit this part")}
                            className="relative aspect-[362/620] w-full max-w-[260px] cursor-zoom-in overflow-hidden rounded-lg bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={viewSrc} alt="" className="pointer-events-none absolute inset-0 h-full w-full opacity-40" />
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={cur.url} alt="" className="pointer-events-none absolute inset-0 h-full w-full" />
                          </button>
                          <button type="button" onClick={() => setEditing(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"><Icon name="brush" /> {t("แต่งชิ้นนี้", "Edit this part")}</button>
                          <p className="text-center text-[11px] text-slate-500">{t("วางตำแหน่ง ย่อ/ยืด/หมุน ลบ/คืนขอบ และใส่โซนสี ได้ในหน้าจอเดียว · ย้ายแล้วรอยลบไม่หาย", "Position, resize, rotate, erase/restore and colour zones on one screen. Moving never loses your erase work.")}</p>
                        </div>
                      )}
                      {editing && cur && (
                        <PartEditor key={`${it.id}${curKey}`} title={it.nameTh || it.nameEn} local={cur.local} raw={cur.raw} zones={cur.lz} place={cur.place} placeInit={placeInitOf(cur, cat)} baseSrc={baseSrc}
                          bodyView={uni ? { g: vg, onChange: setViewPick } : undefined}
                          backOn={isLayerCat(cat)} previewKey={JSON.stringify([it.layer ?? null, it.fullBody])}
                          layer={isLayerCat(cat) ? { cat, value: it.layer, onChange: (v) => q.update(it.id, { layer: v }) } : undefined}
                          fullBody={cat === "outfit" ? { value: it.fullBody, onChange: (v) => q.update(it.id, { fullBody: v }) } : undefined}
                          preview={(s) => { const c = compose({ ...cur, local: s.local, lz: s.lz, place: s.place }); const ex = extraWith(c.url, c.zones); return <div className="flex w-full justify-center p-1" style={avatarStageStyle("#f9dde3")}><AvatarView config={cfgWith(cat, vg, PREVIEW_ID, ex, tryOver)} extra={ex} className="h-[180px] w-auto sm:h-[280px]" /></div>; }}
                          nav={q.items.length > 1 ? { label: t(`รูปที่ ${itIdx + 1} จาก ${q.items.length}`, `Image ${itIdx + 1} of ${q.items.length}`), onPrev: () => q.move(-1), onNext: () => q.move(1) } : undefined}
                          overlay={<PlaceOverlay cat={cat} g={vg} extra={extra} />} zonesOn={zonesOn} zoneMode={cat === "hair" ? "hair" : "cloth"}
                          dark={it.dark} onDark={(v) => q.update(it.id, { dark: v })} zoneInfo={it.zinfo} onZoneInfo={(v) => q.update(it.id, { zinfo: v })} colourMode={it.cmode}
                          onCommit={(r) => q.setEdit(it.id, curKey, { ...(r.changed.px ? { local: r.local } : {}), ...(r.changed.z ? { lz: r.lz } : {}), ...(r.changed.place ? { place: r.place } : {}) })}
                          onClose={() => setEditing(false)} />
                      )}
                      {!cur && !loadingText && (
                        <div className="py-10 text-center text-sm text-red-600">{curKey === "b"
                          ? t("อ่านรูปชิ้นส่วนไม่ได้ (ต้องมีชิ้นส่วนบนพื้นโปร่ง หรือพื้นสีเรียบ) · ลองเปลี่ยนรูป หรือสลับเป็น A", "Couldn't read the part image. Use a transparent or plain background, change the image, or switch to A.")
                          : t("ตัดอัตโนมัติไม่สำเร็จ · ลองเปลี่ยนรูป หรือสลับเป็น B", "Auto-cut failed. Change the image or switch to B.")}</div>
                      )}
                    </>
                  )}
                  {it.err && <div className="flex items-center gap-1 text-xs text-red-600"><Icon name="alert-circle" /> {it.err}</div>}
                </>
              )}
              {q.items.length > 1 && <p className="text-[11px] text-slate-400">{t("← → เลื่อนรูป · ลากรูปมาวางเพิ่มได้ · แต่ละรูปจำหมวด/ชื่อ/รอยเก็บขอบของตัวเอง", "Use ← → to move between images. Drop more images any time. Each image keeps its own category, name and touch-ups.")}</p>}
            </div>
          )}
        </div>

        {/* ขวา: ตัวอย่างสด · ลองคู่กับ · ชื่อ · ส่ง */}
        <div className="min-w-0 space-y-3">
          <div className="flex flex-col items-center rounded-2xl p-2" style={avatarStageStyle("#f9dde3")}>
            <AvatarView config={previewCfg} extra={previewExtra} className="h-[240px] w-auto" />
          </div>
          {uni && cur && <div className="flex justify-center"><BaseViewToggle value={vg} onChange={setViewPick} /></div>}
          <div className="text-center text-[11px] text-slate-500">{cur ? `${t("ตัวอย่างบนตัวละคร", "On the character")} · ${catLabel(cat)} · ${kindName(curKey)}` : t("ใส่รูปแล้วจะเห็นชิ้นใหม่บนตัวละครตรงนี้", "Add an image to see the new part here")}</div>
          {cat === "hat" && (
            <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-700">
              <input type="checkbox" className="mt-0.5" checked={clipHair} onChange={(e) => setOpt({ clipHair: e.target.checked })} />
              <span>{t("หมวกครอบหัว (ซ่อนผมด้านบน)", "Covers the head (hide hair on top)")}<span className="block text-[10px] text-slate-500">{t("ที่คาดผม กิ๊บ หูกระต่าย โบว์ = ไม่ต้องติ๊ก", "Leave off for headbands, clips, ears and bows")}</span></span>
            </label>
          )}
          {cur && tintKey && (
            <div>
              <div className="mb-1 text-xs font-medium text-slate-600">{t("ลองสี (แค่ดูตัวอย่าง ไม่บันทึก)", "Try a colour (preview only, not saved)")}</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {AVATAR_SWATCHES[tintKey].slice(0, 6).map((c) => (
                  <button key={c} type="button" onClick={() => setTint(tint === c ? null : c)} aria-pressed={tint === c} aria-label={c} title={c}
                    className={`h-7 w-7 cursor-pointer rounded-full ring-1 ring-slate-300 transition-transform hover:scale-110 ${tint === c ? "ring-2 ring-blue-500 ring-offset-1" : ""}`} style={{ background: c }} />
                ))}
                <button type="button" onClick={() => setTint(null)} aria-pressed={!tint}
                  className={`h-7 rounded-full border px-2.5 text-[11px] ${!tint ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-300 bg-white text-slate-600 hover:bg-slate-50"}`}>{t("สีเดิม", "Original")}</button>
              </div>
            </div>
          )}
          {cur && <TryOnStrip cat={cat} g={vg} extra={previewExtra} over={tryOver} picked={tryPick} onPick={setTryPick} />}
          <div className="space-y-2">
            <input value={it?.nameTh ?? ""} onChange={(e) => it && q.update(it.id, { nameTh: e.target.value })} disabled={!it || it.sent} placeholder={t("ชื่อไทย เช่น ผมหางม้า", "Thai name")} aria-label={t("ชื่อไทย", "Thai name")} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50" />
            <input value={it?.nameEn ?? ""} onChange={(e) => it && q.update(it.id, { nameEn: e.target.value })} disabled={!it || it.sent} placeholder={t("ชื่ออังกฤษ เช่น Ponytail (ไม่บังคับ)", "English name, like Ponytail (optional)")} aria-label={t("ชื่ออังกฤษ", "English name")} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50" />
            {it && !it.sent && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" className={small} onClick={aiOne} disabled={!cur || it.naming} title={t("ใช้เครดิต AI", "Uses AI credits")}><Icon name="sparkles" /> {it.naming ? t("กำลังคิดชื่อ…", "Thinking…") : t("AI ตั้งชื่อ", "AI name")}</button>
                {q.items.length > 1 && <button type="button" className={small} onClick={() => setAskAiAll(true)} disabled={!aiTargets.length || q.items.some((x) => x.naming)} title={t("ใช้เครดิต AI", "Uses AI credits")}><Icon name="sparkles" /> {t("ทั้งคิว", "Whole queue")}</button>}
                <AiPriceTag k="ai.avatar_part_name" />
                <span className="text-[10px] text-slate-400">{t("แก้ชื่อต่อได้", "Editable")}</span>
              </div>
            )}
            {q.items.length > 0 && <button type="button" className={`${small} w-full justify-center`} onClick={() => setNamesOpen(true)}><Icon name="clipboard" /> {t("วางรายชื่อจาก ChatGPT", "Paste names from ChatGPT")}</button>}
          </div>
          {sendBar(false)}
        </div>
      </div>
      {sendBar(true)}

      {namesOpen && <NameListModal items={q.items} onClose={() => setNamesOpen(false)} onApply={(names) => {
        const r = q.applyNames(names); setNamesOpen(false);
        toast.undo(t(`เติมชื่อแล้ว ${r.filled} รูป`, `Filled names for ${r.filled} images`), async () => { r.undo(); });
      }} />}
      <ConfirmDialog open={askClear} onClose={() => setAskClear(false)} variant="danger"
        title={t("ล้างคิวทั้งหมด?", "Clear the whole queue?")}
        message={t(`เอารูปทั้ง ${q.items.length} รูปออกจากคิว (รูปที่ยังไม่ส่งจะหาย · ชิ้นที่ส่งแล้วยังอยู่ในคลัง)`, `Removes all ${q.items.length} images from the queue. Unsent work is lost; sent parts stay in the library.`)}
        confirmText={t("ล้างคิว", "Clear queue")} onConfirm={() => { setAskClear(false); q.clearAll(); }} />
      <ConfirmDialog open={askAiAll} onClose={() => setAskAiAll(false)}
        title={t("ให้ AI ตั้งชื่อทั้งคิว?", "Let AI name the whole queue?")}
        message={t(`ตั้งชื่อ ${aiTargets.length} รูปที่ยังไม่มีชื่อ (รูปละ 1 ครั้ง · ใช้เครดิต AI${aiAllPrice ? ` · ประมาณ ${aiAllPrice}` : ""}) · ชื่อที่ตั้งไว้แล้วไม่ถูกทับ`, `Names ${aiTargets.length} images without names (one AI call each, uses credits${aiAllPrice ? `, about ${aiAllPrice}` : ""}). Existing names are kept.`)}
        confirmText={t("ตั้งชื่อ", "Name them")} onConfirm={() => { setAskAiAll(false); void aiAll(); }} />
    </section>
  );
}

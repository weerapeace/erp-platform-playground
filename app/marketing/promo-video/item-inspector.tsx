"use client";
/**
 * แผงตั้งค่าสินค้าทีละชิ้น (แบบ A · เจ้าของเลือก 2026-12-16) — แทนหน้าต่างสินค้าเดิม (item-modal)
 *   PC = แผงขวาข้างจอวิดีโอ (ที่เดียวกับแผงแก้ชิ้นอิสระ) · มือถือ = แผ่นเลื่อนจากล่าง (editor ครอบ BottomSheet)
 *   รูป: ตัดพื้น (lib/remove-bg) · รูปเดิม · อัปโหลด PNG · เลือกรูปจากแหล่งอื่น (ItemImagePicker) — เก็บเฉพาะงานนี้ รูปสินค้าในระบบไม่เปลี่ยน
 *   ท่าเข้า/ท่าออกเฉพาะชิ้นนี้ + เวลาโผล่/เวลาออก ของฉากที่เปิดอยู่ (เก็บในฉาก item_fx · lib/promo-video/item-fx.ts) → Ctrl+Z ย้อนได้
 *   อยู่ในฉากไหนบ้าง (ติ๊กสลับ) · ราคา/สต๊อกจาก ERP · ใช้ท่านี้ทุกชิ้น / ทุกฉาก · เอาออกจากงาน (ย้อนกลับได้)
 */
import { tr } from "@/lib/lang";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { removeBackground, removePlainBackground } from "@/lib/remove-bg";
import { uploadPromoFile } from "@/lib/promo-video/client";
import { motionsOfCat, motionDef } from "@/lib/promo-video/motion-catalog";
import type { SceneItem } from "@/lib/promo-video/render";
import type { PromoItem, PromoItemFx, PromoMotion, PromoTexts } from "@/lib/promo-video/types";
import { baht, isOutOfStock, type ErpLive } from "./panels";
import { ItemImagePicker } from "./item-images";
import { Fold, Row, Slider } from "./elements-ui";

const tb = "flex h-7 min-w-7 items-center justify-center gap-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1.5 text-[12px] hover:bg-[var(--ui-page)] disabled:opacity-40";
const tbMain = "flex h-7 items-center justify-center gap-1 rounded-md bg-[var(--ui-accent)] px-2 text-[12px] font-semibold text-white hover:bg-[var(--ui-accent-hover)] disabled:opacity-40";
const sel = "h-7 min-w-0 flex-1 rounded-md border border-[var(--ui-border)] bg-[var(--ui-panel)] px-1 text-[12px]";
const checker = { backgroundImage: "linear-gradient(45deg,var(--ui-raised) 25%,transparent 25%,transparent 75%,var(--ui-raised) 75%),linear-gradient(45deg,var(--ui-raised) 25%,transparent 25%,transparent 75%,var(--ui-raised) 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" };
const numOf = (s: string | undefined) => { const m = (s ?? "").replace(/,/g, "").match(/\d+(\.\d+)?/); return m ? Number(m[0]) : null; };

/** ตัดพื้นรูปสินค้า 1 ชิ้น → r2 key ของรูปใหม่ (ใช้ร่วม: แผงสินค้า · ปุ่ม "ตัดพื้นให้ทุกชิ้น") */
export async function cutoutItem(it: PromoItem, loaded: SceneItem | undefined, onStage?: (s: string) => void): Promise<string> {
  let file: File | null = null;
  if (loaded?.img) { try { onStage?.("plain"); file = await removePlainBackground(loaded.img); } catch { file = null; } }
  if (!file) {
    const src = r2ImageUrl(it.image_key, 1200);
    if (!src) throw new Error(tr("สินค้านี้ไม่มีรูป", "This product has no image"));
    onStage?.("ai"); file = await removeBackground(src, { trim: true });
  }
  onStage?.("saving");
  return uploadPromoFile(new File([file], `${it.code}-cutout.${file.name.split(".").pop() || "webp"}`, { type: file.type }), "promo-video");
}

export type ItemSceneInfo = {
  /** เลขฉากที่เปิดอยู่ (0-based) · ความยาวฉาก · เทมเพลตรองรับท่ารายชิ้นไหม */
  index: number; length: number; supportsFx: boolean;
  /** สินค้านี้อยู่ในฉากที่เปิดอยู่ไหม · เวลาโผล่ตอนนี้ (วินาทีในฉาก) */
  inScene: boolean; start: number;
  /** ค่าท่ารายชิ้นของฉากนี้ */
  fx: PromoItemFx | undefined;
  /** อยู่ในฉากไหนบ้าง (ทุกฉาก) */
  inScenes: boolean[];
};

export function ItemInspector({ item, loaded, live, texts, canEdit, scene, custom, sheet = false,
  onChange, onBegin, onFx, onStart, onToggleScene, onFxAllItems, onFxAllScenes, onRemove, onUsePrice, onClose }: {
  item: PromoItem; loaded: SceneItem | undefined; live: ErpLive; texts: PromoTexts; canEdit: boolean;
  scene: ItemSceneInfo; custom: PromoMotion[];
  /** อยู่ในแผ่นล่างมือถือ (ไม่วาดกรอบ/หัวซ้ำ) */
  sheet?: boolean;
  /** แก้ข้อมูลชิ้น (ชื่อ · รูป) */
  onChange: (patch: Partial<PromoItem>) => void;
  /** ก่อนแก้ต่อเนื่อง (ลากแถบเลื่อน) — ลงประวัติ Ctrl+Z ครั้งเดียว */
  onBegin: () => void;
  /** rec false = ไม่ลงประวัติ (ลงไว้แล้วตอน onBegin) */
  onFx: (fx: PromoItemFx | undefined, rec?: boolean) => void;
  onStart: (sec: number, rec?: boolean) => void;
  onToggleScene: (i: number) => void;
  onFxAllItems: () => void; onFxAllScenes: () => void;
  onRemove: () => void; onUsePrice: (t: Partial<PromoTexts>) => void; onClose: () => void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const began = useRef(false);
  const live1 = (fn: () => void) => { if (!began.current) { began.current = true; onBegin(); } fn(); };
  useEffect(() => { const up = () => { began.current = false; }; window.addEventListener("pointerup", up); return () => window.removeEventListener("pointerup", up); }, []);

  const key = item.cutout_key || item.image_key;
  const erp = live.prices[item.code];
  const st = live.stock[item.sku_id];
  const out = isOutOfStock(live, item);
  const clipP = numOf(texts.price), clipO = numOf(texts.old_price);
  const priceOk = erp?.list_price != null && clipP != null ? erp.list_price === clipP : null;
  const transparent = item.cutout_key ? true : loaded?.transparent;
  const fx = scene.fx ?? {};
  const ro = !canEdit;
  const stageLabel = (s: string) => (s === "plain" ? t("กำลังตัดพื้น…", "Removing background…") : s === "ai" ? t("พื้นไม่เรียบ — ใช้ AI ตัด (ครั้งแรกโหลด ~25MB)…", "Busy background — using AI (first time loads ~25MB)…") : t("กำลังบันทึก…", "Saving…"));

  const cut = async () => {
    const before = item.cutout_key ?? null;
    try {
      const k = await cutoutItem(item, loaded, (s) => setBusy(stageLabel(s)));
      onChange({ cutout_key: k });
      toast.undo(t("ตัดพื้นแล้ว", "Background removed"), () => onChange({ cutout_key: before }));
    } catch (e) { toast.error(t("ตัดพื้นไม่สำเร็จ", "Couldn't remove the background"), { details: (e as Error).message }); }
    finally { setBusy(null); }
  };
  const upload = async (f: File) => {
    const before = item.cutout_key ?? null;
    try {
      if (f.type !== "image/png" && f.type !== "image/webp") throw new Error(t("ใช้ไฟล์ PNG หรือ WebP พื้นใส", "Use a transparent PNG or WebP"));
      setBusy(t("กำลังอัปโหลด…", "Uploading…"));
      const k = await uploadPromoFile(f, "promo-video");
      onChange({ cutout_key: k });
      toast.undo(t("ใช้รูปที่อัปโหลดแล้ว", "Using the uploaded image"), () => onChange({ cutout_key: before }));
    } catch (e) { toast.error(t("อัปโหลดไม่สำเร็จ", "Upload failed"), { details: (e as Error).message }); }
    finally { setBusy(null); if (fileRef.current) fileRef.current.value = ""; }
  };
  const pickImage = (k: string) => {
    const before = { image_key: item.image_key, cutout_key: item.cutout_key ?? null };
    onChange({ image_key: k, cutout_key: null });
    toast.undo(t("เปลี่ยนรูปที่ใช้แล้ว", "Photo changed"), () => onChange(before));
  };
  const original = () => { const before = item.cutout_key ?? null; onChange({ cutout_key: null }); toast.undo(t("กลับไปใช้รูปเดิมแล้ว", "Back to the original photo"), () => onChange({ cutout_key: before })); };

  const nameOf = (k: string) => {
    if (k.startsWith("c:")) { const m = custom.find((x) => `c:${x.id}` === k); return m ? t(m.name, m.name_en || m.name) : t("(ท่าที่ลบไปแล้ว)", "(deleted motion)"); }
    const d = motionDef(k); return d ? t(d.name, d.name_en) : k;
  };
  const optsOf = (cat: "in" | "out") => [
    ...motionsOfCat(cat).map((d) => ({ key: d.key, label: t(d.name, d.name_en) })),
    ...custom.filter((m) => motionDef(m.base)?.cat === cat).map((m) => ({ key: `c:${m.id}`, label: `★ ${t(m.name, m.name_en || m.name)}` })),
  ];
  const len = Math.max(0.5, scene.length);
  const hasFx = !!(fx.in || fx.out || fx.out_at != null);

  const body = (
    <div className="space-y-2">
      {/* รูป */}
      <Fold title={t("รูป", "Photo")}>
        <div className="flex items-start gap-2">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--ui-border-soft)]" style={checker}>
            {key
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={r2ImageUrl(key, 240) ?? ""} alt="" className="max-h-full max-w-full object-contain" />
              : <span className="text-[11px] text-[var(--ui-muted)]">{t("ไม่มีรูป", "No image")}</span>}
          </div>
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className={`text-[11.5px] ${transparent ? "text-[var(--ui-ok-text)]" : transparent === false ? "text-[var(--ui-warn-text)]" : "text-[var(--ui-muted)]"}`}>
              {transparent ? t("✓ พื้นใส — สินค้าลอยสวย", "✓ Transparent — floats nicely") : transparent === false ? t("มีพื้นหลังทึบ — กดตัดพื้น หรืออัปโหลด PNG พื้นใส", "Solid background — remove it or upload a transparent PNG") : t("กำลังตรวจรูป…", "Checking image…")}
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-1">
                <button className={tbMain} disabled={!!busy || !item.image_key} onClick={cut}><Icon name="scissors" /> {t("ตัดพื้น", "Remove bg")}</button>
                {item.cutout_key && <button className={tb} disabled={!!busy} onClick={original}><Icon name="arrow-back-up" /> {t("รูปเดิม", "Original")}</button>}
                <button className={tb} disabled={!!busy} onClick={() => fileRef.current?.click()}><Icon name="upload" /> PNG</button>
                <input ref={fileRef} type="file" accept="image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); }} />
              </div>
            )}
            {busy && <div className="text-[11.5px] text-[var(--ui-text-3)]">{busy}</div>}
          </div>
        </div>
        <div className="text-[11px] text-[var(--ui-muted)]">{t("รูปที่ตัดพื้น/เปลี่ยน เก็บเฉพาะในงานนี้ — รูปสินค้าในระบบไม่เปลี่ยน", "Cut-outs and swaps stay in this video — the ERP photo is unchanged")}</div>
      </Fold>

      {/* ท่าเข้า · ท่าออก · เวลา (ฉากที่เปิดอยู่) */}
      <Fold title={t(`ท่าและเวลา · ฉาก ${scene.index + 1}`, `Motion and timing · scene ${scene.index + 1}`)}>
        {!scene.inScene ? (
          <div className="rounded-md bg-[var(--ui-page)] p-2 text-[12px] text-[var(--ui-text-2)]">
            {t(`สินค้านี้ไม่ได้อยู่ในฉาก ${scene.index + 1}`, `This product isn't in scene ${scene.index + 1}`)}
            {canEdit && <button className={tb + " mt-1.5"} onClick={() => onToggleScene(scene.index)}><Icon name="plus" /> {t("ใส่ในฉากนี้", "Add to this scene")}</button>}
          </div>
        ) : <>
          {!scene.supportsFx && <div className="rounded-md bg-[var(--ui-info-bg)] px-2 py-1 text-[11.5px] text-[var(--ui-info-text)]">{t("เทมเพลตนี้ใช้ท่าของตัวเอง — ตั้งได้แค่เวลาโผล่", "This template has its own moves — only the start time can change")}</div>}
          <Row label={t("ท่าเข้า", "Entrance")}>
            <select className={sel} disabled={ro || !scene.supportsFx} value={fx.in ?? ""} onChange={(e) => onFx({ ...fx, in: e.target.value || undefined })} aria-label={t("ท่าเข้า", "Entrance")}>
              <option value="">{t("ตามฉาก", "Same as scene")}</option>
              {optsOf("in").map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </Row>
          <Row label={t("เริ่มวินาที", "Starts at")}>
            <Slider value={Math.min(scene.start, len)} min={0} max={len} step={0.05} onChange={(v) => !ro && live1(() => onStart(Math.round(v * 100) / 100, false))} fmt={(v) => v.toFixed(2)} />
          </Row>
          <Row label={t("ท่าออก", "Exit")}>
            <select className={sel} disabled={ro || !scene.supportsFx} value={fx.out ?? ""} onChange={(e) => onFx({ ...fx, out: e.target.value || undefined })} aria-label={t("ท่าออก", "Exit")}>
              <option value="">{fx.out_at != null ? t("จางหาย", "Fade out") : t("ไม่ออก (อยู่ถึงจบฉาก)", "Stays to the end")}</option>
              {optsOf("out").map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </Row>
          {scene.supportsFx && (fx.out || fx.out_at != null) && (
            <Row label={t("ออกวินาที", "Leaves at")}>
              <Slider value={Math.min(fx.out_at ?? Math.max(0, len - 0.5), len)} min={0} max={len} step={0.05} onChange={(v) => !ro && live1(() => onFx({ ...fx, out_at: Math.round(v * 100) / 100 }, false))} fmt={(v) => v.toFixed(2)} />
            </Row>
          )}
          {scene.supportsFx && fx.out_at != null && canEdit && <button className={tb} onClick={() => onFx({ ...fx, out_at: undefined })}>{t("ให้ออกตอนจบฉาก", "Leave at scene end")}</button>}
          {canEdit && scene.supportsFx && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              <button className={tb} disabled={!hasFx} onClick={onFxAllItems} title={t("ใช้ท่าเข้า/ออกนี้กับทุกชิ้นในฉากนี้", "Use these moves for every product in this scene")}><Icon name="copy" /> {t("ใช้ทุกชิ้น", "All products")}</button>
              <button className={tb} disabled={!hasFx || scene.inScenes.length < 2} onClick={onFxAllScenes} title={t("ใช้ท่าของชิ้นนี้ในทุกฉากที่มีชิ้นนี้", "Use these moves in every scene with this product")}><Icon name="stack" /> {t("ใช้ทุกฉาก", "All scenes")}</button>
              {hasFx && <button className={tb} onClick={() => onFx(undefined)}><Icon name="arrow-back-up" /> {t("กลับไปตามฉาก", "Back to scene")}</button>}
            </div>
          )}
          {hasFx && <div className="text-[11px] text-[var(--ui-muted)]">{[fx.in && `${t("เข้า", "In")}: ${nameOf(fx.in)}`, fx.out && `${t("ออก", "Out")}: ${nameOf(fx.out)}`].filter(Boolean).join(" · ")}</div>}
        </>}
        <div>
          <div className="mb-1 text-[11.5px] text-[var(--ui-text-3)]">{t("อยู่ในฉาก", "In scenes")}</div>
          <div className="flex flex-wrap gap-1">
            {scene.inScenes.map((on, i) => (
              <button key={i} disabled={ro} onClick={() => onToggleScene(i)} aria-pressed={on}
                className={`h-7 min-w-7 rounded-full border px-2 text-[12px] ${on ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent-strong)]" : "border-[var(--ui-border)] bg-[var(--ui-panel)] text-[var(--ui-muted)]"} ${i === scene.index ? "ring-2 ring-[var(--ui-accent)]/30" : ""}`}>{i + 1}</button>
            ))}
          </div>
        </div>
      </Fold>

      {/* ข้อมูลจาก ERP */}
      <Fold title={t("ข้อมูล", "Details")}>
        <label className="block">
          <span className="text-[11.5px] text-[var(--ui-text-2)]">{t("ชื่อที่โชว์ในวิดีโอ", "Name shown in the video")}</span>
          <input value={item.name} disabled={ro} onChange={(e) => onChange({ name: e.target.value })} className="mt-0.5 h-8 w-full rounded-md border border-[var(--ui-border)] px-2 text-[12.5px]" />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-md border border-[var(--ui-border-soft)] p-1.5">
            <div className="text-[11px] text-[var(--ui-text-2)]">{t("ราคาเดิม (ERP)", "Full price (ERP)")}</div>
            <div className="text-[13.5px] font-semibold">{live.loading ? "…" : erp?.fake_price ? baht(erp.fake_price) : "-"}</div>
            {erp?.fake_price && clipO != null && clipO !== erp.fake_price && <div className="text-[11px] text-[var(--ui-warn-text)]">{t(`ในคลิป ${baht(clipO)}`, `Clip: ${baht(clipO)}`)}</div>}
          </div>
          <div className="rounded-md border border-[var(--ui-border-soft)] p-1.5">
            <div className="text-[11px] text-[var(--ui-text-2)]">{t("ราคาขาย (ERP)", "Selling price (ERP)")}</div>
            <div className="text-[13.5px] font-semibold">{live.loading ? "…" : erp?.list_price ? baht(erp.list_price) : "-"}</div>
            {priceOk === true && <div className="text-[11px] text-[var(--ui-ok-text)]">{t("✓ ตรงคลิป", "✓ Matches clip")}</div>}
            {priceOk === false && <div className="text-[11px] text-[var(--ui-warn-text)]">{t(`ในคลิป ${baht(clipP!)}`, `Clip: ${baht(clipP!)}`)}</div>}
          </div>
        </div>
        {canEdit && erp?.list_price ? (
          <button className={tb + " w-full"} onClick={() => onUsePrice({ price: baht(erp.list_price!), old_price: erp.fake_price ? baht(erp.fake_price) : texts.old_price ?? "" })}>{t("ใช้ราคานี้ในคลิป", "Use this price in the clip")}</button>
        ) : null}
        <div className={`rounded-md p-1.5 text-[12px] ${out ? "bg-[var(--ui-danger-bg)] text-[var(--ui-danger-text)]" : "bg-[var(--ui-page)] text-[var(--ui-text-2)]"}`}>
          {!st ? t("ยังไม่มีข้อมูลสต๊อก", "No stock data yet") : out ? t(`หมดสต๊อก (พร้อมขาย ${st.available})`, `Out of stock (available ${st.available})`) : t(`พร้อมขาย ${st.available.toLocaleString()} ชิ้น`, `${st.available.toLocaleString()} available`)}
        </div>
      </Fold>

      <Fold title={t("เปลี่ยนรูปจากแหล่งอื่น", "Pick another photo")} defaultOpen={false}>
        <ItemImagePicker skuId={item.sku_id} code={item.code} current={item.cutout_key ? null : item.image_key} canEdit={canEdit && !busy} onPick={pickImage} />
      </Fold>

      {canEdit && <button className={tb + " w-full text-[var(--ui-danger-text)]"} onClick={onRemove}><Icon name="trash" /> {t("เอาออกจากงาน", "Remove from video")}</button>}
    </div>
  );

  if (sheet) return body;
  return (
    <div className="space-y-2 rounded-xl border border-[var(--ui-accent)]/40 bg-[var(--ui-panel)] p-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-[var(--ui-info-bg)] px-1.5 text-[11px] text-[var(--ui-info-text)]">{t("สินค้า", "Product")}</span>
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--ui-text)]" title={item.name}>{item.code} <span className="font-normal text-[var(--ui-text-2)]">{item.name}</span></span>
        <button className={tb} onClick={onClose} title={t("ปิด (Esc)", "Close (Esc)")} aria-label={t("ปิด", "Close")}><Icon name="x" /></button>
      </div>
      {body}
    </div>
  );
}

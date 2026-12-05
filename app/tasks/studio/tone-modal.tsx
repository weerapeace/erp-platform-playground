"use client";

/**
 * 🎨 Creative Studio รอบ 12 — ป๊อป "โทนสี" (เจ้าของเลือกข้อเสนอ 1–7 · 2026-12-05)
 *   ซ้าย: ตัวอย่างงาน (ขนาดที่เปิดอยู่) เปลี่ยนสีสด · ขวา: สีในงานตอนนี้ (กดเลือก) → เลือกสีใหม่จาก 5 ที่มา
 *   ที่มาของสี: รูปอ้างอิง (AI อ่านไว้แล้ว) · ชุดสำเร็จรูป · ดึงจากรูปสินค้า (คิดในเบราว์เซอร์) · วางรหัสสี (Coolors/Adobe) · คลังของแบรนด์
 *   "จับคู่ทั้งชุด" = เอาชุดสีที่เลือกไปแทนสีเดิมตามความสว่าง · ใช้สีนี้ = ทุกขนาด (หรือเฉพาะขนาดนี้) · ยังไม่บันทึก · ย้อนได้
 *   คลัง: บันทึก · เปลี่ยนชื่อ · อัปเดตสี · ลบลงถัง · กู้คืน (ชุดสำเร็จรูปแก้ได้เฉพาะผู้ดูแล)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { ColorInput } from "@/components/color-picker";
import { CardPreview } from "@/components/card-designer/preview";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import type { CardDoc } from "@/lib/gift-card-design";
import type { StudioSize } from "@/lib/creative-studio";
import type { StudioRef } from "@/lib/creative-studio-refs";
import {
  cleanColorSwap, docColors, extractColors, matchPalette, normHex, parseHexList, recolorDoc, recolorDocs,
  type PaletteColor, type PaletteRow, type PaletteSource,
} from "@/lib/creative-studio-palette";
import { studioWrite } from "./use-studio";

const chip = (on: boolean) => `rounded-full border px-2.5 py-0.5 text-[12px] ${on ? "border-violet-400 bg-violet-50 font-medium text-violet-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;
const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const sw = (hex: string, on = false, big = false) => `${big ? "h-9 w-9" : "h-7 w-7"} shrink-0 rounded-lg border ${on ? "border-violet-500 ring-2 ring-violet-400" : "border-slate-300"}`;

type Product = { id: string; code: string; name: string; image_key: string | null };

/** ข้อ 6: ดึงสีหลักจากรูป (r2 key) — ย่อเหลือ ≤160px แล้วนับสีในเบราว์เซอร์ ไม่ส่งรูปออกไปไหน */
async function colorsFromImage(key: string): Promise<string[]> {
  const url = r2ImageUrl(key, 200);
  if (!url) return [];
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error("โหลดรูปไม่ได้")); img.src = url; });
  const k = Math.min(1, 160 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const ctx = c.getContext("2d"); if (!ctx) return [];
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return extractColors(ctx.getImageData(0, 0, c.width, c.height).data, { k: 6 });
}

export function ToneModal({ open, onClose, sizes, docs, sizeKey, brandId, refs, fromRefId, products, phone, onApply, onSendPs }: {
  open: boolean; onClose: () => void; sizes: StudioSize[]; docs: Record<string, CardDoc>; sizeKey: string;
  brandId: string | null; refs: StudioRef[]; fromRefId: string | null; products: Product[]; phone: boolean;
  onApply: (docs: Record<string, CardDoc>, label: string) => void;
  /** ส่ง Photoshop พร้อมชุดสีนี้ (ข้อ 3) — เปิดป๊อปส่ง Photoshop โดยตั้งชุดสีไว้ให้ */
  onSendPs: (colors: PaletteColor[]) => void;
}) {
  const t = useT();
  const toast = useToast();
  const [allSizes, setAllSizes] = useState(true);
  const [swap, setSwap] = useState<Record<string, string>>({});
  const [hist, setHist] = useState<Record<string, string>[]>([]);
  const [selFrom, setSelFrom] = useState<string | null>(null);
  const [src, setSrc] = useState<PaletteSource>(refs.some((r) => r.ai_result?.palette.length) ? "ref" : "preset");
  const [refId, setRefId] = useState<string | null>(fromRefId);
  const [paste, setPaste] = useState("");
  const [prodId, setProdId] = useState<string | null>(products.find((p) => p.image_key)?.id ?? null);
  const [prodColors, setProdColors] = useState<Record<string, string[]>>({});
  const [prodBusy, setProdBusy] = useState(false);
  const [lib, setLib] = useState<PaletteRow[] | null>(null);
  const [libErr, setLibErr] = useState<string | null>(null);
  const [trash, setTrash] = useState(false);
  const [can, setCan] = useState({ edit: false, manage: false });
  const [libSel, setLibSel] = useState<string | null>(null);
  const [saveName, setSaveName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const used = useMemo(() => docColors(docs).slice(0, 12), [docs]);
  const doc = docs[sizeKey] ?? Object.values(docs)[0];
  const preview = useMemo(() => (doc ? recolorDoc(doc, swap) : null), [doc, swap]);
  const changed = Object.keys(cleanColorSwap(swap)).length;
  const result: PaletteColor[] = useMemo(() => {
    const seen = new Set<string>(); const out: PaletteColor[] = [];
    for (const u of used) { const h = swap[u.hex] ?? u.hex; if (!seen.has(h)) { seen.add(h); out.push({ hex: h, name: "" }); } }
    return out.slice(0, 10);
  }, [used, swap]);

  // ── คลังชุดสี ──
  const loadLib = useCallback(async () => {
    setLibErr(null);
    try {
      const res = await apiFetch(`/api/studio/palettes?${brandId ? `brand=${brandId}&` : ""}${trash ? "trash=1" : ""}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || t("โหลดคลังชุดสีไม่สำเร็จ", "Couldn't load palettes"));
      setLib(j.data as PaletteRow[]); setCan(j.can ?? { edit: false, manage: false });
    } catch (e) { setLibErr((e as Error).message); setLib([]); }
  }, [brandId, trash, t]);
  useEffect(() => { if (open) void loadLib(); }, [open, loadLib]);

  // ── ข้อ 6: สีจากรูปสินค้า ──
  useEffect(() => {
    if (!open || src !== "product" || !prodId || prodColors[prodId]) return;
    const p = products.find((x) => x.id === prodId); if (!p?.image_key) return;
    setProdBusy(true);
    colorsFromImage(p.image_key)
      .then((c) => setProdColors((m) => ({ ...m, [prodId]: c })))
      .catch(() => { toast.error(t("ดึงสีจากรูปนี้ไม่ได้ ลองรูปอื่น", "Couldn't read colours from this image")); setProdColors((m) => ({ ...m, [prodId]: [] })); })
      .finally(() => setProdBusy(false));
  }, [open, src, prodId, prodColors, products, toast, t]);

  const refsWithPalette = refs.filter((r) => r.ai_result?.palette.length);
  const target: PaletteColor[] = useMemo(() => {
    if (src === "ref") return (refsWithPalette.find((r) => r.id === refId) ?? refsWithPalette[0])?.ai_result?.palette ?? [];
    if (src === "product") return (prodId ? prodColors[prodId] ?? [] : []).map((hex) => ({ hex, name: "" }));
    if (src === "paste") return parseHexList(paste).map((hex) => ({ hex, name: "" }));
    const row = (lib ?? []).find((p) => p.id === libSel);
    return row?.colors ?? [];
  }, [src, refsWithPalette, refId, prodId, prodColors, paste, lib, libSel]);

  const push = (next: Record<string, string>) => { setHist((h) => [...h.slice(-30), swap]); setSwap(next); };
  const pickTarget = (hex: string) => {
    const h = normHex(hex); if (!h) return;
    if (!selFrom) { toast.info(t("กดสีในงาน (แถวบน) ก่อน แล้วค่อยเลือกสีใหม่", "Pick a colour in your design first")); return; }
    push({ ...swap, [selFrom]: h });
  };
  const matchAll = () => {
    if (target.length < 2) { toast.info(t("ชุดนี้มีสีน้อยเกินไป", "This palette has too few colours")); return; }
    push(matchPalette(used.map((u) => u.hex), target.map((c) => c.hex)));
    toast.success(t("จับคู่ตามความสว่างแล้ว — กดสีในงานเพื่อสลับเองได้", "Matched by lightness — click a colour to adjust"));
  };
  const undo = () => setHist((h) => { if (!h.length) return h; setSwap(h[h.length - 1]); return h.slice(0, -1); });

  const apply = () => {
    if (!changed) { toast.info(t("ยังไม่ได้เปลี่ยนสี", "No colours changed yet")); return; }
    const next = allSizes ? recolorDocs(docs, swap) : { ...docs, [sizeKey]: recolorDoc(docs[sizeKey], swap) };
    onApply(next, t(`เปลี่ยน ${changed} สี${allSizes ? ` ทุกขนาด (${sizes.length})` : " ขนาดนี้"}`, `Changed ${changed} colour(s)${allSizes ? ` in all ${sizes.length} sizes` : " in this size"}`));
    onClose();
  };

  // ── ข้อ 5/7: บันทึก/แก้/ลบ ชุดสี ──
  const save = async (kind: "saved" | "preset") => {
    const name = saveName.trim();
    if (!name) { toast.error(t("ตั้งชื่อชุดสีก่อน", "Name the palette first")); return; }
    setBusy(true);
    try {
      const j = await studioWrite<{ data: PaletteRow }>("/api/studio/palettes", "POST", { kind, brand_id: brandId, name, colors: result, source: src });
      setSaveName(""); setTrash(false); await loadLib(); setSrc(kind === "preset" ? "preset" : "saved"); setLibSel(j.data.id);
      toast.undo(t(`บันทึกชุดสี "${name}" แล้ว`, `Saved palette "${name}"`), async () => { await studioWrite(`/api/studio/palettes/${j.data.id}`, "DELETE"); void loadLib(); });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const patchRow = async (row: PaletteRow, body: Record<string, unknown>, label: string) => {
    try {
      await studioWrite(`/api/studio/palettes/${row.id}`, "PATCH", body);
      await loadLib();
      toast.undo(label, async () => { await studioWrite(`/api/studio/palettes/${row.id}`, "PATCH", { name: row.name, colors: row.colors }); void loadLib(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const delRow = async (row: PaletteRow) => {
    try {
      await studioWrite(`/api/studio/palettes/${row.id}`, "DELETE");
      if (libSel === row.id) setLibSel(null);
      await loadLib();
      toast.undo(t(`ย้าย "${row.name}" ไปถังขยะแล้ว`, `Moved "${row.name}" to trash`), async () => { await studioWrite(`/api/studio/palettes/${row.id}`, "PATCH", { restore: true }); void loadLib(); });
    } catch (e) { toast.error((e as Error).message); }
  };
  const restoreRow = async (row: PaletteRow) => {
    try { await studioWrite(`/api/studio/palettes/${row.id}`, "PATCH", { restore: true }); await loadLib(); toast.success(t("กู้คืนแล้ว", "Restored")); }
    catch (e) { toast.error((e as Error).message); }
  };

  const libRows = (lib ?? []).filter((p) => (src === "preset" ? p.kind === "preset" : p.kind === "saved"));
  const canEditRow = (p: PaletteRow) => (p.kind === "preset" ? can.manage : can.edit);

  const swatchRow = (colors: PaletteColor[]) => (
    <div className="flex flex-wrap gap-1.5">
      {colors.map((c) => <button key={c.hex} type="button" className={sw(c.hex)} style={{ background: c.hex }} title={`${c.name ? `${c.name} ` : ""}${c.hex}`} onClick={() => pickTarget(c.hex)} />)}
    </div>
  );

  const sources: { key: PaletteSource; th: string; en: string }[] = [
    { key: "ref", th: "รูปอ้างอิง", en: "Reference" },
    { key: "preset", th: "ชุดสำเร็จรูป", en: "Presets" },
    { key: "product", th: "รูปสินค้า", en: "Product photo" },
    { key: "paste", th: "วางรหัสสี", en: "Paste codes" },
    { key: "saved", th: "คลังของแบรนด์", en: "Brand library" },
  ];

  return (
    <ERPModal open={open} onClose={onClose} size="xl" title={t("โทนสี", "Colour tones")} hasUnsavedChanges={changed > 0}
      description={t("กดสีในงาน แล้วเลือกสีใหม่ — เปลี่ยนทุกจุดที่ใช้สีนั้นพร้อมกัน · ยังไม่บันทึกจนกว่าจะกดบันทึกแบบร่าง", "Click a colour in your design, then pick a new one — every place using it changes · not saved until you save the draft")}
      footer={<div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" className={btn} onClick={onClose}>{t("ปิด", "Close")}</button>
        <button type="button" className={btn} onClick={() => { onSendPs(result); onClose(); }} title={t("ส่งแบบร่างไป Photoshop พร้อมชุดสีนี้ (Swatches + แถบสี)", "Send to Photoshop with this palette")}><Icon name="design" /> {t("ส่ง Photoshop พร้อมชุดสีนี้", "Send to Photoshop with palette")}</button>
        <button type="button" className="inline-flex h-8 items-center gap-1 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-50" disabled={!changed} onClick={apply}>
          <Icon name="check" /> {t(`ใช้สีนี้${changed ? ` (${changed} สี)` : ""}`, `Apply${changed ? ` (${changed})` : ""}`)}
        </button>
      </div>}>
      <div className={`grid gap-4 ${phone ? "grid-cols-1" : "lg:grid-cols-[minmax(0,1fr)_340px]"}`}>
        <div className="space-y-2">
          <div className="rounded-xl bg-slate-100 p-3">{preview && <CardPreview doc={preview} className="mx-auto" maxHeight={phone ? 280 : 460} />}</div>
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-600">
            {sizes.length > 1 && <>
              <button type="button" className={chip(allSizes)} onClick={() => setAllSizes(true)}>{t(`ทุกขนาด (${sizes.length})`, `All sizes (${sizes.length})`)}</button>
              <button type="button" className={chip(!allSizes)} onClick={() => setAllSizes(false)}>{t("เฉพาะขนาดนี้", "This size only")}</button>
            </>}
            <span className="text-slate-400">{t("เลย์เอาต์ไม่เปลี่ยน เปลี่ยนเฉพาะสี", "Layout stays the same — only colours change")}</span>
          </div>
        </div>

        <div className="space-y-3 text-[13px]">
          <section>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-medium text-slate-700">{t("สีในงานตอนนี้ (กดเพื่อเปลี่ยน)", "Colours in your design")}</span>
              <span className="flex gap-1">
                <button type="button" className={btn} disabled={!hist.length} onClick={undo} title={t("ย้อนกลับ", "Undo")}><Icon name="arrow-back-up" /></button>
                <button type="button" className={btn} disabled={!changed} onClick={() => push({})} title={t("กลับเป็นสีเดิมทั้งหมด", "Reset")}><Icon name="refresh" /></button>
              </span>
            </div>
            {!used.length ? <p className="text-[12px] text-slate-500">{t("แบบร่างนี้ยังไม่มีสี (พื้นเป็นรูปทั้งหมด)", "This draft has no editable colours yet")}</p> : (
              <div className="flex flex-wrap gap-2">
                {used.map((u) => {
                  const to = swap[u.hex];
                  return (
                    <button key={u.hex} type="button" onClick={() => setSelFrom(u.hex === selFrom ? null : u.hex)} className="flex flex-col items-center gap-0.5" title={`${u.hex} · ${t(`ใช้ ${u.count} จุด`, `${u.count} uses`)}`}>
                      <span className="flex items-center gap-0.5">
                        <span className={sw(u.hex, selFrom === u.hex, true)} style={{ background: u.hex }} />
                        {to && <><Icon name="arrow-right" className="text-[10px] text-slate-400" /><span className={sw(to, false, true)} style={{ background: to }} /></>}
                      </span>
                      <span className="text-[10px] text-slate-500">{u.count}</span>
                    </button>
                  );
                })}
              </div>
            )}
            {selFrom && <div className="mt-2 flex items-center gap-2 rounded-lg bg-violet-50 p-2 text-[12px] text-violet-800">
              <span>{t("เปลี่ยน", "Change")} <b>{selFrom}</b> {t("เป็น", "to")}</span>
              <ColorInput value={swap[selFrom] ?? selFrom} onChange={(v) => pickTarget(v)} />
              {swap[selFrom] && <button type="button" className="underline" onClick={() => { const n = { ...swap }; delete n[selFrom]; push(n); }}>{t("คืนสีเดิม", "Revert")}</button>}
            </div>}
          </section>

          <section className="rounded-xl border border-slate-200 p-2.5">
            <div className="mb-2 flex flex-wrap gap-1">{sources.map((s) => <button key={s.key} type="button" className={chip(src === s.key)} onClick={() => { setSrc(s.key); setLibSel(null); }}>{t(s.th, s.en)}</button>)}</div>

            {src === "ref" && (refsWithPalette.length ? <div className="space-y-2">
              <div className="flex flex-wrap gap-1">{refsWithPalette.map((r, i) => <button key={r.id} type="button" className={chip((refId ?? refsWithPalette[0].id) === r.id)} onClick={() => setRefId(r.id)}>{r.title || t(`รูปที่ ${i + 1}`, `Image ${i + 1}`)}</button>)}</div>
              {swatchRow(target)}
            </div> : <p className="text-[12px] text-slate-500">{t("ยังไม่มีรูปอ้างอิงที่ AI อ่านสีไว้ — ใช้ที่มาอื่นได้", "No AI-read references yet — try another source")}</p>)}

            {src === "product" && (products.some((p) => p.image_key) ? <div className="space-y-2">
              <div className="flex flex-wrap gap-1">{products.filter((p) => p.image_key).map((p) => <button key={p.id} type="button" className={chip(prodId === p.id)} onClick={() => setProdId(p.id)}>{p.code}</button>)}</div>
              {prodBusy ? <LoadingState /> : swatchRow(target)}
              <p className="text-[11px] text-slate-400">{t("คำนวณในเบราว์เซอร์ ไม่ส่งรูปออกไปข้างนอก", "Computed in your browser — the photo isn't sent anywhere")}</p>
            </div> : <p className="text-[12px] text-slate-500">{t("โปรเจกต์นี้ยังไม่ผูกสินค้าที่มีรูป", "No products with photos in this project")}</p>)}

            {src === "paste" && <div className="space-y-2">
              <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-300 px-2 py-1 text-[12px]"
                placeholder="https://coolors.co/264653-2a9d8f-e9c46a-f4a261-e76f51" />
              {target.length ? swatchRow(target) : <p className="text-[11px] text-slate-400">{t("วางลิงก์ Coolors / Adobe Color หรือรหัสสี #RRGGBB หลายตัว", "Paste a Coolors / Adobe Color link or several #RRGGBB codes")}</p>}
            </div>}

            {(src === "preset" || src === "saved") && <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>{src === "preset" ? t("ผู้ดูแลแก้/เพิ่ม/ลบได้", "Admins can edit") : t("ชุดที่ทีมบันทึกไว้ของแบรนด์นี้", "Saved by your team for this brand")}</span>
                {(src === "saved" ? can.edit : can.manage) && <button type="button" className="underline" onClick={() => setTrash((v) => !v)}>{trash ? t("กลับ", "Back") : t("ถังขยะ", "Trash")}</button>}
              </div>
              {lib === null ? <LoadingState /> : libErr ? <ErrorState title={t("โหลดไม่สำเร็จ", "Couldn't load")} hint={libErr} onRetry={() => void loadLib()} /> : !libRows.length
                ? <EmptyState icon={<Icon name="palette" />} title={trash ? t("ถังขยะว่าง", "Trash is empty") : t("ยังไม่มีชุดสี", "No palettes yet")} hint={src === "saved" && !trash ? t("ปรับสีจนชอบ แล้วกดบันทึกชุดนี้ด้านล่าง", "Adjust colours, then save below") : undefined} />
                : <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
                  {libRows.map((p) => (
                    <div key={p.id} className={`rounded-lg border p-1.5 ${libSel === p.id ? "border-violet-400 bg-violet-50" : "border-slate-200"}`}>
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => !trash && setLibSel(p.id)}>
                          <span className="flex shrink-0">{p.colors.map((c) => <span key={c.hex} className="h-5 w-4 first:rounded-l last:rounded-r" style={{ background: c.hex }} />)}</span>
                          {renaming?.id === p.id
                            ? <input autoFocus value={renaming.name} onChange={(e) => setRenaming({ id: p.id, name: e.target.value })} onClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => { if (e.key === "Enter") { void patchRow(p, { name: renaming.name }, t("เปลี่ยนชื่อแล้ว", "Renamed")); setRenaming(null); } if (e.key === "Escape") setRenaming(null); }}
                                className="h-6 min-w-0 flex-1 rounded border border-slate-300 px-1 text-[12px]" />
                            : <span className="truncate text-[12px]">{p.name}</span>}
                        </button>
                        {canEditRow(p) && (trash
                          ? <button type="button" className="text-[11px] text-violet-700 underline" onClick={() => void restoreRow(p)}>{t("กู้คืน", "Restore")}</button>
                          : <span className="flex shrink-0 gap-1 text-slate-400">
                            <button type="button" title={t("เปลี่ยนชื่อ", "Rename")} onClick={() => setRenaming({ id: p.id, name: p.name })}><Icon name="pencil" /></button>
                            <button type="button" title={t("อัปเดตเป็นสีในงานตอนนี้", "Update to current colours")} onClick={() => void patchRow(p, { colors: result }, t(`อัปเดตสี "${p.name}" แล้ว`, `Updated "${p.name}"`))}><Icon name="refresh" /></button>
                            <button type="button" title={t("ลบ (กู้คืนได้)", "Delete (restorable)")} className="hover:text-rose-600" onClick={() => void delRow(p)}><Icon name="trash" /></button>
                          </span>)}
                      </div>
                      {libSel === p.id && <div className="mt-1.5">{swatchRow(p.colors)}</div>}
                    </div>
                  ))}
                </div>}
            </div>}

            <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
              <span className="text-[11px] text-slate-500">{selFrom ? t("กดสีด้านบนเพื่อแทนสีที่เลือก", "Click a colour above to replace the selected one") : t("กดสีในงานก่อน หรือจับคู่ทั้งชุด", "Pick a design colour, or match the whole set")}</span>
              <button type="button" className={btn} disabled={target.length < 2} onClick={matchAll}><Icon name="wand" /> {t("จับคู่ทั้งชุด", "Match all")}</button>
            </div>
          </section>

          {can.edit && <section className="flex flex-wrap items-center gap-1.5">
            <input value={saveName} onChange={(e) => setSaveName(e.target.value)} maxLength={60} placeholder={t("ชื่อชุดสี เช่น โปรปลายปี", "Palette name")} className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-[13px]" />
            <button type="button" className={btn} disabled={busy || result.length < 2} onClick={() => void save("saved")}><Icon name="star" /> {t("บันทึกชุดนี้", "Save palette")}</button>
            {can.manage && <button type="button" className="text-[11px] text-violet-700 underline" disabled={busy || result.length < 2} onClick={() => void save("preset")}>{t("เป็นชุดสำเร็จรูป", "As preset")}</button>}
          </section>}
        </div>
      </div>
    </ERPModal>
  );
}

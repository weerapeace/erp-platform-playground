"use client";
/**
 * ห้องทำชิ้นส่วนใหม่ (ของกลาง avatar-maker) — หน้าเดียว ไม่มีขั้นตอนเลข
 *   ซ้าย  = หมวด · เพศ · ตัวเลือกของหมวด · โหลดตัวเปล่า / คัดลอก prompt A / คัดลอก prompt เฉพาะชิ้น B
 *   กลาง  = กรอบอัปโหลด 2 ช่อง (A รูปมีตัว → ตัดอัตโนมัติ · B เฉพาะชิ้น → วางเอง) — โหลดรูปแล้วกรอบกลายเป็นที่เก็บขอบ (CutEditor) ทันที
 *           B มีสวิตช์ "วางตำแหน่ง / เก็บขอบ" · อัปโหลดทั้ง A และ B = ปุ่มสลับ A | B บอก % คราบที่ขอบ · ลากมาวาง / กด / Ctrl+V วางรูป
 *   ขวา   = ตัวอย่างบนตัวละครสด · "ลองคู่กับ" ผม/หมวกทุกแบบ · ชื่อไทย/อังกฤษ · ปุ่มส่ง (บอกว่ายังขาดอะไร · มือถือติดล่างจอ)
 *   มือถือเรียงซ้าย → กลาง → ขวา
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import {
  AVATAR_GENDERED, AVATAR_PROMPTS, AVATAR_PROMPTS_PART, avatarOptions, normalizeAvatar,
  type AvatarCategory, type AvatarExtraPart, type AvatarGender,
} from "@/lib/avatar-parts";
import { fringePercent } from "@/lib/avatar-cut";
import { AvatarPartThumb, AvatarView, avatarStageStyle } from "./index";
import { CutEditor } from "./cut-editor";
import { PART_PLACE_DEFAULT, alignAiImage, cutFromWarped, imageDataToBlob, imageDataToUrl, loadPartOnly, placePart, urlToImageData, type PartImage, type PartPlace } from "./cut-run";
import { PlacePart } from "./place-part";
import { CATS, PREVIEW_ID, baseCfg, callParts, cfgWith, chipCls, fringeTone, useCatLabel } from "./parts-common";

type Cand = { layer: ImageData; source: ImageData; orig: ImageData; url: string };
type Kind = "a" | "b";
const cand = (layer: ImageData, source: ImageData): Cand => ({ layer, source, orig: layer, url: imageDataToUrl(layer) });

/** แถบลองใส่: ชิ้นใหม่คู่กับหมวก/ทรงผมทุกแบบ (เลื่อนข้าง) */
function TryOnStrip({ cat, g, extra }: { cat: AvatarCategory; g: AvatarGender; extra: AvatarExtraPart[] }) {
  const t = useT();
  const vary: AvatarCategory = cat === "hair" ? "hat" : "hair";
  const opts = avatarOptions(vary, g, extra.filter((e) => e.id !== PREVIEW_ID));
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium text-slate-600">{vary === "hat" ? t("ลองคู่กับของบนหัว", "Try with headwear") : t("ลองคู่กับทรงผม", "Try with hairstyles")}</div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {opts.map((o) => (
          <div key={o.id || "none"} className="flex w-[64px] shrink-0 flex-col items-center gap-1">
            <AvatarPartThumb config={cfgWith(cat, g, PREVIEW_ID, extra, { [vary]: o.id })} cat={cat === "hat" ? "hair" : cat} extra={extra} size={56} />
            <span className="line-clamp-1 text-center text-[10px] text-slate-500">{t(o.th, o.en)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PartStudio({ extra, cat, onCat, onDone }: { extra: AvatarExtraPart[]; cat: AvatarCategory; onCat: (c: AvatarCategory) => void; onDone: () => void }) {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel();
  const [g, setG] = useState<AvatarGender>("f");
  // A = รูปมีตัว (ตัดอัตโนมัติ) · B = เฉพาะชิ้น ไม่มีตัว (วางเอง)
  const [file, setFile] = useState<File | null>(null);
  const [warped, setWarped] = useState<{ g: AvatarGender; px: Uint8ClampedArray } | null>(null);
  const [a, setA] = useState<Cand | null>(null);
  const [phase, setPhase] = useState<"idle" | "align" | "cut" | "ready">("idle");
  const [fileB, setFileB] = useState<File | null>(null);
  const [part, setPart] = useState<PartImage | null>(null);
  const [place, setPlace] = useState<PartPlace | null>(null);
  const [b, setB] = useState<Cand | null>(null);
  const [phaseB, setPhaseB] = useState<"idle" | "load" | "ready">("idle");
  const [variant, setVariant] = useState<Kind>("a");
  const [modeB, setModeB] = useState<"place" | "touch">("place");
  const [basePx, setBasePx] = useState<Uint8ClampedArray | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [solid, setSolid] = useState(false);
  const [clipHair, setClipHair] = useState(true);
  const [nameTh, setNameTh] = useState(""); const [nameEn, setNameEn] = useState("");
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<Kind | "stage" | null>(null);
  const lastZone = useRef<Kind>("a");
  const fileRef = useRef<HTMLInputElement>(null);
  const fileRefB = useRef<HTMLInputElement>(null);
  const gendered = AVATAR_GENDERED[cat];
  const baseSrc = `/avatar/base_${g}.png`;

  useEffect(() => { let live = true; urlToImageData(baseSrc).then((d) => { if (live) setBasePx(d.data); }).catch(() => {}); return () => { live = false; }; }, [baseSrc]);
  // A: วางรูปให้ตรง (เมื่อเปลี่ยนไฟล์/เพศ) → ตัด (เมื่อเปลี่ยนหมวด/ตัวเลือก)
  useEffect(() => {
    if (!file) return; let live = true;
    setPhase("align"); setErr(null);
    alignAiImage(file, g).then((px) => { if (live) setWarped({ g, px }); })
      .catch(() => { if (live) { setErr(t("อ่านรูปไม่ได้ ลองไฟล์ PNG/JPG อื่น", "Couldn't read this image. Try another PNG or JPG.")); setPhase("idle"); setFile(null); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, g]);
  useEffect(() => {
    if (!warped) return; let live = true;
    setPhase("cut");
    cutFromWarped(warped.px, cat, warped.g, { solid }).then((r) => { if (live) { setA(cand(r.layer, r.source)); setPhase("ready"); } })
      .catch(() => { if (live) { setErr(t("ตัดอัตโนมัติไม่สำเร็จ", "Auto-cut failed")); setPhase("idle"); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warped, cat, solid]);
  // B: อ่านรูป + ลบพื้น → วางตำแหน่งตั้งต้นตามหมวด
  useEffect(() => {
    if (!fileB) return; let live = true;
    setPhaseB("load"); setErr(null);
    loadPartOnly(fileB).then((p) => { if (live) { setPart(p); setPlace(PART_PLACE_DEFAULT[cat]); } })
      .catch(() => { if (live) { setErr(t("อ่านรูปชิ้นส่วนไม่ได้ (ต้องมีชิ้นส่วนบนพื้นโปร่ง หรือพื้นสีเรียบ)", "Couldn't read the part image. Use a transparent or plain background.")); setPhaseB("idle"); setFileB(null); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileB]);
  useEffect(() => { if (part) setPlace(PART_PLACE_DEFAULT[cat]); }, [cat, part]);
  useEffect(() => {
    if (!part || !place) return;
    const r = placePart(part, place); setB(cand(r.layer, r.source)); setPhaseB("ready");
  }, [part, place]);
  // อันที่เพิ่งพร้อมแต่อีกอันยังไม่มี → เลือกให้อัตโนมัติ
  useEffect(() => { if (a && !b) setVariant("a"); if (b && !a) setVariant("b"); }, [a, b]);

  const cur = (variant === "b" ? b : a) ?? a ?? b;
  const curKey: Kind = cur === b ? "b" : "a";
  const setLayer = (k: Kind) => (layer: ImageData) => {
    const c = new ImageData(new Uint8ClampedArray(layer.data), layer.width, layer.height);
    const up = (p: Cand | null) => (p ? { ...p, layer: c, url: imageDataToUrl(c) } : p);
    if (k === "b") setB(up); else setA(up);
  };
  const placing = curKey === "b" && modeB === "place" && !!part && !!place;
  const extraWith = (url: string | null) => url ? [...extra, { id: PREVIEW_ID, cat, g: gendered ? g : null, th: nameTh, en: nameEn, src: url, clipHair: cat === "hat" && clipHair }] : extra;
  const previewExtra = useMemo<AvatarExtraPart[]>(() => extraWith(cur?.url ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extra, cur?.url, cat, g, gendered, nameTh, nameEn, clipHair]);
  const previewCfg = cur ? cfgWith(cat, g, PREVIEW_ID, previewExtra) : normalizeAvatar(baseCfg(g), extra);
  const score = (c: Cand | null) => (c ? fringePercent(new Uint8ClampedArray(c.layer.data), c.layer.width, c.layer.height, basePx) : 0);
  const scoreA = useMemo(() => score(a), [a, basePx]);   // eslint-disable-line react-hooks/exhaustive-deps
  const scoreB = useMemo(() => score(b), [b, basePx]);   // eslint-disable-line react-hooks/exhaustive-deps

  const isImage = (f: File) => { if (f.type.startsWith("image/")) return true; setErr(t("ไฟล์ต้องเป็นรูปภาพ", "Choose an image file")); return false; };
  const pick = (f: File | null) => {
    if (!f || !isImage(f)) return;
    setFile(f); setA(null); setVariant("a"); lastZone.current = "a";
  };
  const pickB = (f: File | null) => {
    if (!f || !isImage(f)) return;
    setFileB(f); setB(null); setPart(null); setVariant("b"); setModeB("place"); lastZone.current = "b";
  };
  const pickTo = (k: Kind, f: File | null) => (k === "b" ? pickB(f) : pick(f));
  const pickRef = useRef(pickTo); pickRef.current = pickTo;
  const reset = () => {
    setFile(null); setWarped(null); setA(null); setPhase("idle"); setFileB(null); setPart(null); setPlace(null); setB(null); setPhaseB("idle");
    setNameTh(""); setNameEn(""); setErr(null); setModeB("place"); lastZone.current = "a";
    if (fileRef.current) fileRef.current.value = ""; if (fileRefB.current) fileRefB.current.value = "";
  };

  // Ctrl+V วางรูปจากคลิปบอร์ด → ช่อง A (หรือ B ถ้าเพิ่งชี้/เลือกช่อง B) · ไม่แย่งตอนพิมพ์ในช่อง/ป๊อปอัป
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const f = Array.from(e.clipboardData?.files ?? []).find((x) => x.type.startsWith("image/"));
      if (!f) return;
      e.preventDefault();
      const k = lastZone.current;
      pickRef.current(k, new File([f], f.name || "pasted.png", { type: f.type }));
      toast.success(k === "b" ? t("วางรูปลงช่อง B แล้ว", "Pasted into box B") : t("วางรูปลงช่อง A แล้ว", "Pasted into box A"));
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [t, toast]);

  const copyPrompt = async (partOnly = false) => {
    try { await navigator.clipboard.writeText(partOnly ? AVATAR_PROMPTS_PART[cat] : AVATAR_PROMPTS[cat]); toast.success(t("คัดลอก prompt แล้ว · แก้ข้อความใน [ ] เป็นสิ่งที่อยากได้", "Prompt copied. Replace the [ ] part with what you want.")); }
    catch { toast.error(t("คัดลอกไม่ได้", "Couldn't copy")); }
  };
  const missing = [!cur && t("รูป", "image"), !nameTh.trim() && t("ชื่อ", "name")].filter(Boolean) as string[];
  const submit = async () => {
    if (!cur || missing.length) return;
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      fd.append("category", cat); fd.append("gender", g); fd.append("name_th", nameTh.trim()); fd.append("name_en", nameEn.trim());
      fd.append("clip_hair", cat === "hat" && clipHair ? "1" : "0");
      fd.append("file", new File([await imageDataToBlob(cur.layer)], "part.png", { type: "image/png" }));
      fd.append("source", new File([await imageDataToBlob(cur.source)], "source.png", { type: "image/png" }));
      await callParts("POST", fd);
      toast.success(t("ส่งแล้ว · รอแอดมินอนุมัติ", "Sent for admin approval"));
      reset(); onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const btn = "inline-flex h-9 w-full items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-left text-xs text-slate-700 hover:border-blue-300 hover:bg-blue-50/40";
  const small = "inline-flex h-8 items-center gap-1 rounded-full border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50";
  const label = "mb-1.5 text-xs font-semibold text-slate-500";
  const dropProps = (k: Kind | "stage") => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(k); },
    onDragLeave: () => setOver((o) => (o === k ? null : o)),
    onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); pickTo(k === "stage" ? curKey : k, e.dataTransfer.files?.[0] ?? null); },
  });
  const loadingText = phase === "align" ? t("กำลังวางรูปให้ตรงตัวเปล่า…", "Lining the image up with the base…")
    : phase === "cut" ? t("กำลังตัดชิ้นส่วน…", "Cutting out the part…")
    : phaseB === "load" ? t("กำลังลบพื้นชิ้นส่วน…", "Removing the part's background…") : null;
  const hasAny = !!(file || fileB || a || b);
  const kindName = (k: Kind) => (k === "a" ? t("A · ตัดจากรูปมีตัว", "A · Cut from full figure") : t("B · เฉพาะชิ้น", "B · Part only"));

  const zone = (k: Kind) => (
    <label {...dropProps(k)} onMouseEnter={() => { lastZone.current = k; }} onFocus={() => { lastZone.current = k; }}
      className={`flex min-h-[240px] flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-blue-300 ${over === k ? "border-blue-500 bg-blue-50" : "border-slate-300 bg-slate-50/60 hover:border-blue-400 hover:bg-blue-50/40"}`}>
      <span className={`flex h-12 w-12 items-center justify-center rounded-full ${k === "a" ? "bg-blue-100 text-blue-600" : "bg-violet-100 text-violet-600"}`}><Icon name={k === "a" ? "photo" : "upload"} size={22} /></span>
      <span className="text-sm font-semibold text-slate-800">{k === "a" ? t("A · รูปมีตัว", "A · With the figure") : t("B · เฉพาะชิ้น (ไม่มีตัว)", "B · Part only (no figure)")}</span>
      <span className="max-w-[220px] text-[11px] leading-relaxed text-slate-500">{k === "a"
        ? t("รูปที่ ChatGPT วาดบนตัวเปล่า · ตัดพื้นให้อัตโนมัติ", "Drawn on the base. The background is cut automatically.")
        : t("เช่น ทรงผมอย่างเดียว บนพื้นโปร่ง/พื้นสีเรียบ · วางบนหัวเอง", "Like hair alone on a transparent or plain background. You place it yourself.")}</span>
      <span className="mt-1 rounded-full bg-white px-2.5 py-1 text-[11px] text-slate-500 ring-1 ring-slate-200">{t("ลากมาวาง · กดเลือกไฟล์ · Ctrl+V", "Drop · click to choose · Ctrl+V")}</span>
      <input ref={k === "a" ? fileRef : fileRefB} type="file" accept="image/*" className="sr-only" onChange={(e) => pickTo(k, e.target.files?.[0] ?? null)} />
    </label>
  );

  const sendBar = (mobile: boolean) => (
    <div className={mobile ? "sticky z-20 -mx-4 border-t border-slate-200 bg-white/95 px-4 py-2 backdrop-blur lg:hidden" : "hidden lg:block"}
      style={mobile ? { bottom: "calc(4rem + env(safe-area-inset-bottom))" } : undefined}>
      <button type="button" onClick={submit} disabled={busy || missing.length > 0}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:bg-slate-300 disabled:shadow-none">
        <Icon name="send" /> {busy ? t("กำลังส่ง…", "Sending…") : t("ส่งให้แอดมินอนุมัติ", "Send for approval")}
      </button>
      <div className={`mt-1 text-center text-[11px] ${missing.length ? "text-amber-600" : "text-emerald-600"}`}>
        {missing.length ? `${t("ยังขาด", "Still needed")}: ${missing.join(" · ")}` : t("พร้อมส่ง · อนุมัติแล้วทุกคนเลือกใช้ได้", "Ready. Once approved, everyone can use it.")}
      </div>
    </div>
  );

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-800">{t("สร้างชิ้นส่วนใหม่", "Make a new part")}</h2>
        {hasAny && <button type="button" className={small} onClick={reset}><Icon name="refresh" /> {t("เริ่มใหม่", "Start over")}</button>}
      </div>
      <div className="grid gap-4 lg:grid-cols-[210px_minmax(0,1fr)_280px]">
        {/* ซ้าย: หมวด · เพศ · ให้ ChatGPT วาด */}
        <div className="space-y-4">
          <div>
            <div className={label}>{t("หมวด", "Category")}</div>
            <div className="flex flex-wrap gap-1.5">{CATS.map((c) => <button key={c} type="button" className={chipCls(cat === c)} onClick={() => onCat(c)}>{catLabel(c)}</button>)}</div>
          </div>
          <div>
            <div className={label}>{t("เพศของตัวเปล่า", "Base body")}</div>
            <div className="flex flex-wrap gap-1.5">
              {(["f", "m"] as const).map((x) => <button key={x} type="button" className={chipCls(g === x)} onClick={() => setG(x)}>{x === "f" ? t("ผู้หญิง", "Female") : t("ผู้ชาย", "Male")}</button>)}
            </div>
            {!gendered && <p className="mt-1 text-[11px] text-slate-400">{t("หมวดนี้ใช้ได้ทั้งสองเพศ", "This category works for both.")}</p>}
            {cat === "facc" && <label className="mt-2 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={solid} onChange={(e) => setSolid(e.target.checked)} /> {t("ของทึบ (เช่น หน้ากาก)", "Solid item (like a mask)")}</label>}
            {cat === "hat" && <label className="mt-2 flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={clipHair} onChange={(e) => setClipHair(e.target.checked)} /> {t("หมวกครอบหัว · ซ่อนผมเหนือหมวก", "Covers the head. Hide hair above it.")}</label>}
          </div>
          <div>
            <div className={label}>{t("ให้ ChatGPT วาด", "Ask ChatGPT")}</div>
            <div className="space-y-1.5">
              <a className={btn} href={`/avatar/src/base_${g}.png`} download={`chibi_base_${g === "f" ? "female" : "male"}.png`}><Icon name="download" /> {t("โหลดตัวเปล่า", "Download base")}</a>
              <button type="button" className={btn} onClick={() => void copyPrompt()}><Icon name="copy" /> {t("คัดลอก prompt A (มีตัว)", "Copy prompt A (figure)")}</button>
              <button type="button" className={btn} onClick={() => void copyPrompt(true)}><Icon name="copy" /> {t("คัดลอก prompt B (เฉพาะชิ้น)", "Copy prompt B (part only)")}</button>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{t("แนบตัวเปล่า + วาง prompt ใน ChatGPT แล้วเอารูปที่ได้มาใส่กรอบตรงกลาง", "Attach the base, paste the prompt in ChatGPT, then put the result in the frame.")}</p>
          </div>
        </div>

        {/* กลาง: กรอบอัปโหลด → ที่เก็บขอบ */}
        <div className="min-w-0">
          {!hasAny ? (
            <div className="flex flex-col gap-3 sm:flex-row">{zone("a")}{zone("b")}</div>
          ) : (
            <div {...dropProps("stage")} className={`space-y-2 rounded-2xl border p-3 transition-colors ${over === "stage" ? "border-blue-500 bg-blue-50/50" : "border-slate-200 bg-slate-50/40"}`}>
              <div className="flex flex-wrap items-center gap-1.5">
                {a && b ? (
                  <div className="inline-flex rounded-full border border-slate-300 bg-white p-0.5" role="group" aria-label={t("เลือกแบบที่ใช้", "Pick a version")}>
                    {([["a", scoreA], ["b", scoreB]] as const).map(([k, s]) => (
                      <button key={k} type="button" aria-pressed={curKey === k} onClick={() => { setVariant(k); lastZone.current = k; }}
                        className={`h-7 rounded-full px-3 text-xs ${curKey === k ? "bg-blue-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
                        {k.toUpperCase()} · <span className={curKey === k ? "" : fringeTone(s)}>{t(`คราบ ${s.toFixed(1)}%`, `fringe ${s.toFixed(1)}%`)}</span>
                      </button>
                    ))}
                  </div>
                ) : cur ? (
                  <span className="inline-flex h-8 items-center gap-1 rounded-full bg-white px-3 text-xs ring-1 ring-slate-200">
                    <span className="font-medium text-slate-700">{kindName(curKey)}</span>
                    <span className={fringeTone(curKey === "a" ? scoreA : scoreB)}>· {t("คราบที่ขอบ", "Edge fringe")} {(curKey === "a" ? scoreA : scoreB).toFixed(1)}%</span>
                  </span>
                ) : null}
                {!(file || a) !== !(fileB || b) && (
                  <button type="button" className={`${small} border-dashed text-blue-700`} onMouseEnter={() => { lastZone.current = file || a ? "b" : "a"; }}
                    onClick={() => (file || a ? fileRefB : fileRef).current?.click()}>
                    <Icon name="plus" /> {t("อัปโหลดอีกแบบ", "Add the other version")} ({file || a ? "B" : "A"})
                  </button>
                )}
                {curKey === "b" && b && part && place && (
                  <div className="inline-flex rounded-full border border-slate-300 bg-white p-0.5" role="group">
                    {(["place", "touch"] as const).map((m) => (
                      <button key={m} type="button" aria-pressed={modeB === m} onClick={() => setModeB(m)}
                        className={`h-7 rounded-full px-3 text-xs ${modeB === m ? "bg-violet-600 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
                        {m === "place" ? t("วางตำแหน่ง", "Position") : t("เก็บขอบ", "Touch up")}
                      </button>
                    ))}
                  </div>
                )}
                <button type="button" className={`${small} ml-auto`} onClick={() => (curKey === "b" ? fileRefB : fileRef).current?.click()}><Icon name="photo" /> {t("เปลี่ยนรูป", "Change image")}</button>
                <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
                <input ref={fileRefB} type="file" accept="image/*" className="sr-only" onChange={(e) => pickB(e.target.files?.[0] ?? null)} />
              </div>
              {loadingText && <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200"><Icon name="refresh" className="animate-spin" /> {loadingText}</div>}
              {/* ตัวเก็บขอบของ A และ B อยู่ค้างไว้ทั้งคู่ (ซ่อนอันที่ไม่ได้ดู) — สลับไปมาแล้วรอยเก็บขอบ/ย้อนกลับไม่หาย */}
              {placing && <PlacePart part={part!} baseSrc={baseSrc} value={place!} initial={PART_PLACE_DEFAULT[cat]} onChange={setPlace} />}
              {a && <div className={curKey === "a" ? "" : "hidden"}><CutEditor layer={a.orig} source={a.source} baseSrc={baseSrc} onChange={setLayer("a")} /></div>}
              {b && <div className={curKey === "b" && !placing ? "" : "hidden"}><CutEditor layer={b.orig} source={b.source} baseSrc={baseSrc} onChange={setLayer("b")} /></div>}
              {!cur && !placing && !loadingText && <div className="py-10 text-center text-sm text-slate-400">{t("ลากรูปมาวาง หรือกด เปลี่ยนรูป", "Drop an image or tap Change image")}</div>}
              {curKey === "b" && modeB === "place" && part && <p className="text-[11px] text-slate-500">{t("วางพอดีแล้วกด เก็บขอบ ด้านบน เพื่อเก็บรายละเอียด", "When it fits, switch to Touch up above to clean the edges.")}</p>}
            </div>
          )}
          {err && <div className="mt-2 flex items-center gap-1 text-xs text-red-600"><Icon name="alert-circle" /> {err}</div>}
        </div>

        {/* ขวา: ตัวอย่างสด · ลองคู่กับ · ชื่อ · ส่ง */}
        <div className="min-w-0 space-y-3">
          <div className="flex flex-col items-center rounded-2xl p-2" style={avatarStageStyle("#f9dde3")}>
            <AvatarView config={previewCfg} extra={previewExtra} className="h-[240px] w-auto" />
          </div>
          <div className="text-center text-[11px] text-slate-500">{cur ? `${t("ตัวอย่างบนตัวละคร", "On the character")} · ${kindName(curKey)}` : t("ใส่รูปแล้วจะเห็นชิ้นใหม่บนตัวละครตรงนี้", "Add an image to see the new part here")}</div>
          {cur && <TryOnStrip cat={cat} g={g} extra={previewExtra} />}
          <div className="space-y-2">
            <input value={nameTh} onChange={(e) => setNameTh(e.target.value)} placeholder={t("ชื่อไทย เช่น ผมหางม้า", "Thai name")} aria-label={t("ชื่อไทย", "Thai name")} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
            <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder={t("ชื่ออังกฤษ เช่น Ponytail (ไม่บังคับ)", "English name, like Ponytail (optional)")} aria-label={t("ชื่ออังกฤษ", "English name")} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100" />
          </div>
          {sendBar(false)}
        </div>
      </div>
      {sendBar(true)}
    </section>
  );
}

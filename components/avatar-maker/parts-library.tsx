"use client";
/**
 * คลังชิ้นส่วนตัวละคร (ของกลาง avatar-maker) — หน้า /profile/avatar-parts
 *   ทุกคน: ส่งชิ้นใหม่ (โหลดตัวเปล่า + คัดลอก prompt → ChatGPT → อัปโหลดรูป → ตัดพื้นอัตโนมัติ → เก็บขอบ → ลองใส่ → ส่ง)
 *   แอดมิน (avatar.parts.manage): อนุมัติ / ไม่ผ่าน / แก้ / ลบ (ถังขยะ) / กู้คืน / ลากเรียงลำดับ
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { useToast } from "@/components/toast";
import { DragHandle, useDragReorder } from "@/components/sortable-list";
import { apiFetch } from "@/lib/api";
import { avatarSrc } from "@/lib/r2-image";
import {
  AVATAR_DEFAULT, AVATAR_DEFAULT_M, AVATAR_GENDERED, AVATAR_PROMPTS, avatarOptions, normalizeAvatar, rowToExtra,
  type AvatarCategory, type AvatarConfig, type AvatarExtraPart, type AvatarGender, type AvatarPartRow,
} from "@/lib/avatar-parts";
import { AvatarPartThumb, AvatarView, avatarStageStyle } from "./index";
import { CutEditor } from "./cut-editor";
import { alignAiImage, cutFromWarped, imageDataToBlob, imageDataToUrl, urlToImageData, type CutResult } from "./cut-run";
import { useAvatarParts } from "./use-parts";

const CATS: AvatarCategory[] = ["hair", "outfit", "eyes", "brows", "mouth", "hat", "facc"];
type Tab = "pending" | "approved" | "rejected" | "trash";
const PREVIEW_ID = "u-preview";

function useCatLabel() {
  const t = useT();
  return (c: AvatarCategory) => ({
    hair: t("ผม", "Hair"), outfit: t("ชุด", "Outfit"), eyes: t("ตา", "Eyes"), brows: t("คิ้ว", "Brows"),
    mouth: t("ปาก", "Mouth"), hat: t("ของบนหัว", "Headwear"), facc: t("ของบนหน้า", "Face"),
  })[c];
}
const baseCfg = (g: AvatarGender): AvatarConfig => normalizeAvatar(g === "m" ? { ...AVATAR_DEFAULT, ...AVATAR_DEFAULT_M } : AVATAR_DEFAULT);
/** ตัวละครตั้งต้นที่ใส่ชิ้นนี้ */
function cfgWith(cat: AvatarCategory, g: AvatarGender, id: string, extra: AvatarExtraPart[], over: Partial<AvatarConfig> = {}) {
  return normalizeAvatar({ ...baseCfg(g), ...over, [cat]: id }, extra);
}

async function call(method: "PATCH" | "POST", body: FormData | Record<string, unknown>) {
  const isForm = body instanceof FormData;
  const res = await apiFetch("/api/avatar-parts", { method, body: isForm ? body : JSON.stringify(body), headers: isForm ? undefined : { "Content-Type": "application/json" } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "error");
  return j.data as AvatarPartRow;
}

/** ตารางลองใส่: ชิ้นใหม่คู่กับหมวก/ทรงผมทุกแบบ */
function TryOnGrid({ cat, g, extra }: { cat: AvatarCategory; g: AvatarGender; extra: AvatarExtraPart[] }) {
  const t = useT();
  const vary: AvatarCategory = cat === "hair" ? "hat" : "hair";
  const opts = avatarOptions(vary, g, extra.filter((e) => e.id !== PREVIEW_ID));
  return (
    <div>
      <div className="mb-1.5 text-xs text-slate-500">{vary === "hat" ? t("ลองคู่กับของบนหัวทุกแบบ", "With every headwear") : t("ลองคู่กับทรงผมทุกแบบ", "With every hairstyle")}</div>
      <div className="flex flex-wrap gap-2">
        {opts.map((o) => (
          <div key={o.id || "none"} className="flex w-[76px] flex-col items-center gap-1">
            <AvatarPartThumb config={cfgWith(cat, g, PREVIEW_ID, extra, { [vary]: o.id })} cat={cat === "hat" ? "hair" : cat} extra={extra} size={68} />
            <span className="line-clamp-1 text-center text-[11px] text-slate-500">{t(o.th, o.en)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 border-t border-slate-100 py-3 first:border-0">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">{n}</span>
      <div className="min-w-0 flex-1 space-y-2"><div className="text-sm font-medium text-slate-800">{title}</div>{children}</div>
    </div>
  );
}

function SubmitPanel({ extra, onDone }: { extra: AvatarExtraPart[]; onDone: () => void }) {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel();
  const [cat, setCat] = useState<AvatarCategory>("hair");
  const [g, setG] = useState<AvatarGender>("f");
  const [file, setFile] = useState<File | null>(null);
  const [aiUrl, setAiUrl] = useState<string | null>(null);
  const [warped, setWarped] = useState<{ g: AvatarGender; px: Uint8ClampedArray } | null>(null);
  const [res, setRes] = useState<CutResult | null>(null);
  const [layer, setLayer] = useState<ImageData | null>(null);
  const [phase, setPhase] = useState<"idle" | "align" | "cut" | "ready">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [brush, setBrush] = useState(false);
  const [solid, setSolid] = useState(false);
  const [clipHair, setClipHair] = useState(true);
  const [nameTh, setNameTh] = useState(""); const [nameEn, setNameEn] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const gendered = AVATAR_GENDERED[cat];
  const gEff = g;   // หมวดไม่แยกเพศ ก็ใช้ตัวเปล่าเพศที่เลือกเป็นฐานวางรูป

  // วางรูปให้ตรง (เมื่อเปลี่ยนไฟล์/เพศ) → ตัด (เมื่อเปลี่ยนหมวด/ตัวเลือก)
  useEffect(() => {
    if (!file) return; let live = true;
    setPhase("align"); setErr(null);
    alignAiImage(file, gEff).then((px) => { if (live) setWarped({ g: gEff, px }); })
      .catch(() => { if (live) { setErr(t("อ่านรูปไม่ได้ ลองไฟล์ PNG/JPG อื่น", "Couldn't read this image. Try another PNG or JPG.")); setPhase("idle"); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, gEff]);
  useEffect(() => {
    if (!warped) return; let live = true;
    setPhase("cut");
    cutFromWarped(warped.px, cat, warped.g, { solid }).then((r) => { if (live) { setRes(r); setLayer(r.layer); setPhase("ready"); } })
      .catch(() => { if (live) { setErr(t("ตัดอัตโนมัติไม่สำเร็จ", "Auto-cut failed")); setPhase("idle"); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warped, cat, solid]);

  const layerUrl = useMemo(() => (layer ? imageDataToUrl(layer) : null), [layer]);
  const previewExtra = useMemo<AvatarExtraPart[]>(() => layerUrl ? [...extra, { id: PREVIEW_ID, cat, g: gendered ? g : null, th: nameTh, en: nameEn, src: layerUrl, clipHair: cat === "hat" && clipHair }] : extra, [extra, layerUrl, cat, g, gendered, nameTh, nameEn, clipHair]);

  const pick = (f: File | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) { setErr(t("ไฟล์ต้องเป็นรูปภาพ", "Choose an image file")); return; }
    setFile(f); setRes(null); setLayer(null); setBrush(false);
    setAiUrl((u) => { if (u) URL.revokeObjectURL(u); return URL.createObjectURL(f); });
  };
  const reset = () => { setFile(null); setWarped(null); setRes(null); setLayer(null); setPhase("idle"); setNameTh(""); setNameEn(""); setBrush(false); if (fileRef.current) fileRef.current.value = ""; };
  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(AVATAR_PROMPTS[cat]); toast.success(t("คัดลอก prompt แล้ว · แก้ข้อความใน [ ] เป็นสิ่งที่อยากได้", "Prompt copied. Replace the [ ] part with what you want.")); }
    catch { toast.error(t("คัดลอกไม่ได้", "Couldn't copy")); }
  };
  const submit = async () => {
    if (!layer || !res) return;
    if (!nameTh.trim()) { setErr(t("กรุณาตั้งชื่อชิ้นส่วน", "Enter a name for this part")); return; }
    setBusy(true); setErr(null);
    try {
      const fd = new FormData();
      fd.append("category", cat); fd.append("gender", g); fd.append("name_th", nameTh.trim()); fd.append("name_en", nameEn.trim());
      fd.append("clip_hair", cat === "hat" && clipHair ? "1" : "0");
      fd.append("file", new File([await imageDataToBlob(layer)], "part.png", { type: "image/png" }));
      fd.append("source", new File([await imageDataToBlob(res.source)], "source.png", { type: "image/png" }));
      await call("POST", fd);
      toast.success(t("ส่งแล้ว · รอแอดมินอนุมัติ", "Sent for admin approval"));
      reset(); onDone();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  const chip = (on: boolean) => `h-8 rounded-full px-3 text-xs ${on ? "bg-blue-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`;
  const btn = "inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50";

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-1 text-sm font-semibold text-slate-800">{t("เพิ่มชิ้นส่วนใหม่", "Add a new part")}</div>
      <Step n={1} title={t("เลือกหมวด", "Choose a category")}>
        <div className="flex flex-wrap gap-1.5">{CATS.map((c) => <button key={c} type="button" className={chip(cat === c)} onClick={() => setCat(c)}>{catLabel(c)}</button>)}</div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(["f", "m"] as const).map((x) => <button key={x} type="button" className={chip(g === x)} onClick={() => setG(x)}>{x === "f" ? t("ผู้หญิง", "Female") : t("ผู้ชาย", "Male")}</button>)}
          {!gendered && <span className="text-[11px] text-slate-400">{t("หมวดนี้ใช้ได้ทั้งสองเพศ · เลือกเพศของตัวเปล่าที่ใช้วาด", "Works for both genders. Pick the base you drew on.")}</span>}
        </div>
      </Step>
      <Step n={2} title={t("ให้ ChatGPT วาด", "Ask ChatGPT to draw it")}>
        <div className="flex flex-wrap gap-1.5">
          <a className={btn} href={`/avatar/src/base_${g}.png`} download={`chibi_base_${g === "f" ? "female" : "male"}.png`}><Icon name="download" /> {t("โหลดตัวเปล่า", "Download base")}</a>
          <button type="button" className={btn} onClick={copyPrompt}><Icon name="copy" /> {t("คัดลอก prompt", "Copy prompt")}</button>
        </div>
        <p className="text-[11px] text-slate-500">{t("แนบรูปตัวเปล่า + วาง prompt ใน ChatGPT แล้วโหลดรูปที่ได้กลับมา", "Attach the base image, paste the prompt in ChatGPT, then save the result.")}</p>
      </Step>
      <Step n={3} title={t("อัปโหลดรูปที่ได้ → ตัดพื้นให้อัตโนมัติ", "Upload the result. The background is cut automatically.")}>
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-3 py-4 text-sm text-slate-500 hover:border-blue-400"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0] ?? null); }}>
          <Icon name="upload" /> {file ? file.name : t("เลือกรูป หรือลากมาวาง", "Choose an image or drop it here")}
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0] ?? null)} />
        </label>
        {(phase === "align" || phase === "cut") && <div className="text-xs text-slate-500">{phase === "align" ? t("กำลังวางรูปให้ตรงตัวเปล่า…", "Lining the image up with the base…") : t("กำลังตัดชิ้นส่วน…", "Cutting out the part…")}</div>}
        {cat === "facc" && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={solid} onChange={(e) => setSolid(e.target.checked)} /> {t("ของทึบ (เช่น หน้ากาก) — ถมด้านในให้เต็ม", "Solid item (like a mask). Fill the inside.")}</label>}
        {cat === "hat" && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={clipHair} onChange={(e) => setClipHair(e.target.checked)} /> {t("หมวกครอบหัว — ซ่อนผมที่โผล่เหนือหมวก", "Covers the head. Hide hair above it.")}</label>}
        {phase === "ready" && layer && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-3">
              {aiUrl && <figure className="text-center text-[11px] text-slate-500">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={aiUrl} alt="" className="h-40 w-auto rounded-lg border border-slate-200" />{t("รูปจาก AI", "AI image")}</figure>}
              {layerUrl && <figure className="text-center text-[11px] text-slate-500">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={layerUrl} alt="" className="h-40 w-auto rounded-lg border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:12px_12px]" />{t("ชิ้นที่ตัดแล้ว", "Cut part")}</figure>}
              <figure className="text-center text-[11px] text-slate-500"><div className="rounded-lg p-1" style={avatarStageStyle("#f9dde3")}><AvatarView config={cfgWith(cat, g, PREVIEW_ID, previewExtra)} extra={previewExtra} className="h-[152px] w-auto" /></div>{t("ใส่บนตัวละคร", "On the character")}</figure>
            </div>
            <button type="button" className={btn} onClick={() => setBrush((b) => !b)}><Icon name="eraser" /> {brush ? t("ปิดพู่กัน", "Close brush") : t("เก็บขอบ (ยางลบ / คืน)", "Touch up (erase / restore)")}</button>
            {brush && <CutEditor layer={res!.layer} source={res!.source} baseSrc={`/avatar/base_${g}.png`} onChange={(d) => setLayer(new ImageData(new Uint8ClampedArray(d.data), d.width, d.height))} />}
            <TryOnGrid cat={cat} g={g} extra={previewExtra} />
          </div>
        )}
      </Step>
      <Step n={4} title={t("ตั้งชื่อแล้วส่ง", "Name it and send")}>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={nameTh} onChange={(e) => setNameTh(e.target.value)} placeholder={t("ชื่อไทย เช่น ผมหางม้า", "Thai name")} className="h-9 rounded-lg border border-slate-300 px-3 text-sm" />
          <input value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder={t("ชื่ออังกฤษ เช่น Ponytail", "English name, like Ponytail")} className="h-9 rounded-lg border border-slate-300 px-3 text-sm" />
        </div>
        {err && <div className="text-xs text-red-600">{err}</div>}
        <div className="flex gap-2">
          <button type="button" onClick={submit} disabled={busy || phase !== "ready"} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
            {busy ? t("กำลังส่ง…", "Sending…") : t("ส่งให้แอดมินอนุมัติ", "Send for approval")}
          </button>
          {file && <button type="button" className={btn} onClick={reset}>{t("เริ่มใหม่", "Start over")}</button>}
        </div>
      </Step>
    </div>
  );
}

/** ป๊อปแก้ชิ้นส่วน (ชื่อ · เพศ · ซ่อนผม · แก้รอยตัด) */
function EditModal({ row, onClose, onSaved }: { row: AvatarPartRow; onClose: () => void; onSaved: () => void }) {
  const t = useT(); const toast = useToast();
  const [nameTh, setNameTh] = useState(row.name_th); const [nameEn, setNameEn] = useState(row.name_en ?? "");
  const [g, setG] = useState<AvatarGender>(row.gender ?? "f");
  const [clip, setClip] = useState(!!row.meta?.clip_hair);
  const [layer, setLayer] = useState<ImageData | null>(null);
  const [orig, setOrig] = useState<{ layer: ImageData; source: ImageData | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = nameTh !== row.name_th || nameEn !== (row.name_en ?? "") || g !== (row.gender ?? "f") || clip !== !!row.meta?.clip_hair || !!layer;
  const openBrush = async () => {
    try {
      const [l, s] = await Promise.all([urlToImageData(avatarSrc(row.image_key)!), row.source_key ? urlToImageData(avatarSrc(row.source_key)!).catch(() => null) : Promise.resolve(null)]);
      setOrig({ layer: l, source: s });
    } catch { toast.error(t("โหลดรูปไม่ได้", "Couldn't load the image")); }
  };
  const save = async () => {
    if (!nameTh.trim()) { toast.error(t("กรุณาตั้งชื่อชิ้นส่วน", "Enter a name for this part")); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("action", "edit"); fd.append("id", row.id); fd.append("name_th", nameTh.trim()); fd.append("name_en", nameEn.trim());
      if (AVATAR_GENDERED[row.category]) fd.append("gender", g);
      if (row.category === "hat") fd.append("clip_hair", clip ? "1" : "0");
      if (layer) fd.append("file", new File([await imageDataToBlob(layer)], "part.png", { type: "image/png" }));
      await call("PATCH", fd);
      toast.success(t("บันทึกแล้ว", "Saved")); onSaved(); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  };
  return (
    <ERPModal open onClose={onClose} title={t("แก้ชิ้นส่วน", "Edit part")} size="lg" hasUnsavedChanges={dirty} defaultExpanded={false} storageKey="avatar-part-edit"
      footer={<div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={save} disabled={busy} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? t("กำลังบันทึก…", "Saving…") : t("บันทึก", "Save")}</button></div>}>
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-slate-600">{t("ชื่อไทย", "Thai name")}<input value={nameTh} onChange={(e) => setNameTh(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
          <label className="text-xs text-slate-600">{t("ชื่ออังกฤษ", "English name")}<input value={nameEn} onChange={(e) => setNameEn(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-300 px-3 text-sm" /></label>
        </div>
        {AVATAR_GENDERED[row.category] && <div className="flex gap-1.5">{(["f", "m"] as const).map((x) => <button key={x} type="button" onClick={() => setG(x)} className={`h-8 rounded-full px-3 text-xs ${g === x ? "bg-blue-600 text-white" : "border border-slate-300"}`}>{x === "f" ? t("ผู้หญิง", "Female") : t("ผู้ชาย", "Male")}</button>)}</div>}
        {row.category === "hat" && <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={clip} onChange={(e) => setClip(e.target.checked)} /> {t("หมวกครอบหัว — ซ่อนผมที่โผล่เหนือหมวก", "Covers the head. Hide hair above it.")}</label>}
        {!orig ? <button type="button" onClick={openBrush} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs"><Icon name="eraser" /> {t("แก้รอยตัด", "Touch up the cut")}</button>
          : <CutEditor layer={orig.layer} source={orig.source} baseSrc={`/avatar/base_${g}.png`} onChange={(d) => setLayer(new ImageData(new Uint8ClampedArray(d.data), d.width, d.height))} />}
      </div>
    </ERPModal>
  );
}

export function AvatarPartsLibrary() {
  const t = useT(); const toast = useToast(); const catLabel = useCatLabel();
  const use = useAvatarParts("use");
  const mg = useAvatarParts(use.canManage ? "manage" : "use");
  const canManage = use.canManage;
  const [tab, setTab] = useState<Tab>("pending");
  const [catF, setCatF] = useState<AvatarCategory | "all">("all");
  const [editing, setEditing] = useState<AvatarPartRow | null>(null);
  const [rejecting, setRejecting] = useState<AvatarPartRow | null>(null);
  const [reason, setReason] = useState("");
  const [trashing, setTrashing] = useState<AvatarPartRow | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const reloadAll = () => { use.reload(); mg.reload(); setOrder(null); };

  const rows = mg.rows;
  const counts: Record<Tab, number> = { pending: 0, approved: 0, rejected: 0, trash: 0 };
  for (const r of rows) counts[r.status]++;
  let list = rows.filter((r) => r.status === tab && (catF === "all" || r.category === catF));
  if (order && tab === "approved") list = [...list].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const canReorder = canManage && tab === "approved" && catF !== "all" && list.length > 1;

  const act = async (row: AvatarPartRow, action: "approve" | "reject" | "trash" | "restore", extraBody: Record<string, unknown> = {}) => {
    try {
      await call("PATCH", { id: row.id, action, ...extraBody });
      reloadAll();
      if (action === "trash" && canManage) toast.undo(t("ย้ายไปถังขยะแล้ว", "Moved to trash"), async () => { await call("PATCH", { id: row.id, action: "restore" }); reloadAll(); });
      else toast.success(action === "approve" ? t("อนุมัติแล้ว · ทุกคนเลือกใช้ได้", "Approved. Everyone can use it now.") : action === "reject" ? t("ตีกลับแล้ว", "Rejected") : action === "restore" ? t("กู้คืนแล้ว", "Restored") : t("ลบแล้ว", "Deleted"));
    } catch (e) { toast.error(e instanceof Error ? e.message : String(e)); }
  };
  const drag = useDragReorder((from, to) => {
    const ids = list.map((r) => r.id); const [m] = ids.splice(from, 1); ids.splice(to, 0, m);
    setOrder(ids);
    void call("PATCH", { action: "reorder", ids }).then(() => { use.reload(); toast.success(t("เรียงลำดับแล้ว", "Order saved")); }).catch((e) => toast.error(e instanceof Error ? e.message : String(e)));
  });

  const tabs: { key: Tab; label: string }[] = [
    { key: "pending", label: t("รออนุมัติ", "Pending") }, { key: "approved", label: t("ใช้งานอยู่", "Approved") },
    { key: "rejected", label: t("ไม่ผ่าน", "Rejected") }, ...(canManage ? [{ key: "trash" as Tab, label: t("ถังขยะ", "Trash") }] : []),
  ];
  const sm = "inline-flex h-7 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs hover:bg-slate-50";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <SubmitPanel extra={use.extra} onDone={reloadAll} />
      <div className="min-w-0 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <ScrollTabs ariaLabel={t("สถานะชิ้นส่วน", "Part status")} activeKey={tab} onChange={(k) => { setTab(k as Tab); setOrder(null); }} items={tabs.map((x) => ({ key: x.key, label: x.label, count: counts[x.key] }))} />
        <div className="flex flex-wrap gap-1">
          {(["all", ...CATS] as const).map((c) => (
            <button key={c} type="button" onClick={() => { setCatF(c); setOrder(null); }} className={`h-7 rounded-full px-2.5 text-xs ${catF === c ? "bg-slate-800 text-white" : "border border-slate-300 text-slate-600"}`}>
              {c === "all" ? t("ทุกหมวด", "All") : catLabel(c)}
            </button>
          ))}
        </div>
        {!canManage && <p className="text-[11px] text-slate-500">{t("รายการที่คุณส่ง + ชิ้นที่อนุมัติแล้ว · แอดมินเป็นคนอนุมัติ", "Your submissions and approved parts. An admin approves new parts.")}</p>}
        {canManage && tab === "approved" && catF === "all" && <p className="text-[11px] text-slate-500">{t("เลือกหมวดก่อน แล้วลากเรียงลำดับได้", "Pick a category to drag and reorder.")}</p>}
        {mg.loading && !rows.length ? <div className="py-6 text-center text-sm text-slate-400">{t("กำลังโหลด…", "Loading…")}</div>
          : mg.error ? <div className="py-6 text-center text-sm text-red-600">{t("โหลดคลังชิ้นส่วนไม่สำเร็จ", "Couldn't load the parts library")} <button type="button" className="underline" onClick={reloadAll}>{t("ลองใหม่", "Retry")}</button></div>
          : !list.length ? <div className="py-6 text-center text-sm text-slate-400">{tab === "pending" ? t("ยังไม่มีชิ้นที่รออนุมัติ", "No parts waiting for approval") : t("ไม่มีรายการ", "Nothing here")}</div>
          : (
            <div>
              {list.map((r, i) => {
                const ex = rowToExtra(r); const g = r.gender ?? "f";
                const mine = !canManage;
                return (
                  <div key={r.id} {...(canReorder ? drag.rowProps(i) : {})} className={`flex items-center gap-3 border-t border-slate-100 py-2 first:border-0 ${canReorder ? drag.rowCls(i) : ""}`}>
                    {canReorder && <DragHandle {...drag.handleProps(i)} title={t("ลากเรียงลำดับ", "Drag to reorder")} />}
                    <AvatarPartThumb config={cfgWith(r.category, g, r.part_key, [...use.extra, ex])} cat={r.category} extra={[...use.extra, ex]} size={56} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-slate-800">{t(r.name_th, r.name_en || r.name_th)}</div>
                      <div className="truncate text-[11px] text-slate-500">
                        {catLabel(r.category)}{r.gender ? ` · ${r.gender === "f" ? t("ผู้หญิง", "Female") : t("ผู้ชาย", "Male")}` : ""}
                        {r.submitted_by_name ? ` · ${t("ส่งโดย", "by")} ${r.submitted_by_name}` : ""} · {new Date(r.created_at).toLocaleDateString()}
                      </div>
                      {r.status === "rejected" && r.reject_reason && <div className="text-[11px] text-red-600">{t("เหตุผล", "Reason")}: {r.reject_reason}</div>}
                      <div className="mt-1 flex flex-wrap gap-1">
                        {canManage && r.status === "pending" && <button type="button" className={`${sm} text-emerald-700`} onClick={() => act(r, "approve")}><Icon name="check" /> {t("อนุมัติ", "Approve")}</button>}
                        {canManage && r.status === "pending" && <button type="button" className={`${sm} text-red-600`} onClick={() => { setRejecting(r); setReason(""); }}><Icon name="x" /> {t("ไม่ผ่าน", "Reject")}</button>}
                        {canManage && r.status === "rejected" && <button type="button" className={`${sm} text-emerald-700`} onClick={() => act(r, "approve")}><Icon name="check" /> {t("อนุมัติ", "Approve")}</button>}
                        {r.status !== "trash" && (canManage || r.status !== "approved") && <button type="button" className={sm} onClick={() => setEditing(r)}><Icon name="edit" /> {t("แก้", "Edit")}</button>}
                        {r.source_key && <a className={sm} href={avatarSrc(r.source_key) ?? "#"} target="_blank" rel="noreferrer"><Icon name="photo" /> {t("รูปต้นฉบับ", "Source")}</a>}
                        {r.status !== "trash" && (canManage || (mine && r.status !== "approved")) && <button type="button" className={`${sm} text-red-600`} onClick={() => setTrashing(r)}><Icon name="trash" /> {t("ลบ", "Delete")}</button>}
                        {canManage && r.status === "trash" && <button type="button" className={sm} onClick={() => act(r, "restore")}><Icon name="arrow-back-up" /> {t("กู้คืน", "Restore")}</button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        <p className="text-[11px] text-slate-400">{t("อนุมัติแล้ว = ทุกคนเห็นในตัวแต่งตัวละครทันที · ลบ = ย้ายไปถังขยะ กู้คืนได้ · ทุกการกดลงประวัติ", "Approved parts show up for everyone right away. Deleting moves a part to trash, where it can be restored. Every action is logged.")}</p>
      </div>
      {editing && <EditModal row={editing} onClose={() => setEditing(null)} onSaved={reloadAll} />}
      <ERPModal open={!!rejecting} onClose={() => setRejecting(null)} title={t("ไม่ผ่าน — บอกเหตุผล", "Reject: add a reason")} size="sm"
        footer={<div className="flex justify-end gap-2"><button type="button" onClick={() => setRejecting(null)} className="h-9 rounded-lg border border-slate-300 px-4 text-sm">{t("ยกเลิก", "Cancel")}</button>
          <button type="button" onClick={() => { const r = rejecting!; setRejecting(null); void act(r, "reject", { reason }); }} className="h-9 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white">{t("ตีกลับ", "Reject")}</button></div>}>
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder={t("เช่น ขอบผมยังมีพื้นขาวติด ลองเก็บขอบอีกนิด", "Like: white edges around the hair, touch it up a bit more")} className="w-full rounded-lg border border-slate-300 p-2 text-sm" />
      </ERPModal>
      <ConfirmDialog open={!!trashing} onClose={() => setTrashing(null)} variant="danger"
        title={t("ลบชิ้นส่วนนี้?", "Delete this part?")}
        message={canManage ? t("ย้ายไปถังขยะ (กู้คืนได้) · คนที่ใช้ชิ้นนี้อยู่จะกลับเป็นแบบเริ่มต้นของหมวด", "It moves to trash and can be restored. People using it go back to the default for that category.")
          : t("ลบชิ้นที่คุณส่ง · กู้คืนเองไม่ได้ (ให้แอดมินกู้คืนได้)", "Deletes your submission. Only an admin can restore it.")}
        confirmText={t("ลบ", "Delete")} onConfirm={() => { const r = trashing!; setTrashing(null); void act(r, "trash"); }} />
    </div>
  );
}

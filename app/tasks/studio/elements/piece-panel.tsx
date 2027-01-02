"use client";

/** 🧩 แผงของชิ้นที่เลือก: ดูใหญ่ · เปลี่ยนสีโลหะ (ต้นฉบับไม่เปลี่ยน) · ใช้ในเทมเพลต · โหลด PNG · แก้ชื่อ 2 ภาษา · ลบ */
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { SaveButton } from "@/components/save-button";
import { CHECKER } from "@/components/sticker-library/art";
import { useToast } from "@/components/toast";
import { r2ImageUrl } from "@/lib/r2-image";
import { pieceLabel } from "@/lib/studio-elements";
import { GOLD_METAL, ROSE_METAL } from "@/lib/studio-lettering-styles";
import { uploadPicture } from "../ps-templates/cut-photo";
import { looksSilver, pieceImage, saveFile, savePiece, type Piece } from "./use-elements";

export const BTN = "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-[13px] text-slate-700 hover:bg-slate-50 disabled:opacity-50";
const IN = "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-800";
const TONES = [{ hex: "", dot: "#b4b8bd", th: "สีเดิม", en: "Original" }, { hex: GOLD_METAL, dot: GOLD_METAL, th: "ทอง", en: "Gold" }, { hex: ROSE_METAL, dot: ROSE_METAL, th: "โรสโกลด์", en: "Rose gold" }];

export function PiecePanel({ piece, setId, can, onUse, onSaved, onAdded, onTrash }: {
  piece: Piece; /** ชุดที่จะเก็บชิ้นสีใหม่ */ setId: string; can: { upload: boolean; edit: boolean; remove: boolean };
  onUse: () => void; onSaved: (p: Piece) => void; onAdded: (id: string) => void; onTrash: () => void;
}) {
  const t = useT(), toast = useToast(), name = pieceLabel(piece), key = piece.r2_key ?? "";
  const [metal, setMetal] = useState(false), [tone, setTone] = useState(""), [shot, setShot] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [th, setTh] = useState(name.th), [en, setEn] = useState(name.en === name.th ? "" : name.en);
  useEffect(() => { let on = true; looksSilver(key).then((v) => { if (on) setMetal(v); }).catch(() => undefined); return () => { on = false; }; }, [key]);
  useEffect(() => {
    if (!tone) { setShot(null); return; }
    let on = true, url = "";
    pieceImage(key, tone, 700).then((b) => { if (on) { url = URL.createObjectURL(b); setShot(url); } }).catch(() => { if (on) { setTone(""); toast.error(t("เปลี่ยนสีชิ้นนี้ไม่ได้ ลองใหม่อีกครั้ง", "Couldn't change the colour, please try again")); } });
    return () => { on = false; if (url) URL.revokeObjectURL(url); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tone]);
  const now = TONES.find((x) => x.hex === tone) ?? TONES[0], label = (l: "th" | "en") => `${name[l]}${tone ? ` ${now[l]}` : ""}`;
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { const m = (e as Error).message; toast.error(/^(image|png|canvas)$/.test(m) ? t("เปิดรูปนี้ไม่ได้ ลองใหม่อีกครั้ง", "Couldn't open this picture, please try again") : m); } finally { setBusy(false); } };
  /** เก็บสีที่เลือกเป็นชิ้นใหม่ · then = ทำต่อหลังเก็บ (กดใช้ในเทมเพลตตอนเลือกสีไว้ → ชุดนั้นต้องมีชิ้นสีนี้ก่อน) */
  const keep = (then?: () => void) => run(async () => {
    const x = await uploadPicture(await pieceImage(key, tone), label("th"), t("เก็บชิ้นใหม่ไม่สำเร็จ", "Couldn't save the new element"), setId);
    if (can.edit) await savePiece(x.id, label("th"), label("en")).catch(() => undefined);
    setTone(""); onAdded(x.id); then?.();
  });
  const rename = async () => {
    const title = th.trim(); if (!title) { toast.warning(t("ใส่ชื่อก่อนบันทึก", "Enter a name first")); return; }
    await run(async () => { await savePiece(piece.id, title, en.trim()); onSaved({ ...piece, title, keywords: en.trim() }); });
  };
  const dirty = th.trim() !== name.th || en.trim() !== (name.en === name.th ? "" : name.en);
  return (
    <div className="space-y-4">
      <div className={`flex aspect-square items-center justify-center rounded-xl border border-slate-200 p-4 ${CHECKER}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={shot ?? r2ImageUrl(key, 800) ?? ""} alt={t(name.th, name.en)} className="max-h-full max-w-full object-contain drop-shadow-[0_0_1px_rgba(15,23,42,.55)]" />
      </div>
      {metal && (
        <div className="space-y-2">
          <div className="text-[13px] font-medium text-slate-700">{t("สีโลหะ", "Metal colour")}</div>
          <div className="flex flex-wrap gap-1.5">
            {TONES.map((x) => <button key={x.hex} type="button" aria-pressed={tone === x.hex} disabled={busy} onClick={() => setTone(x.hex)} className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] ${tone === x.hex ? "border-violet-500 bg-violet-50 text-violet-700" : "border-slate-300 bg-white text-slate-600"}`}><span className="h-3.5 w-3.5 rounded-full" style={{ background: x.dot }} />{t(x.th, x.en)}</button>)}
          </div>
          {tone && can.upload && <button type="button" className={`${BTN} w-full`} disabled={busy} onClick={() => void keep()}><Icon name="plus" /> {busy ? t("กำลังเก็บ…", "Saving…") : t("เก็บสีนี้เป็นชิ้นใหม่", "Save this colour as a new element")}</button>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 text-[13px] font-medium text-white hover:bg-violet-700 disabled:opacity-50" disabled={busy} onClick={() => (tone && can.upload ? void keep(onUse) : onUse())}><Icon name="image" /> {t("ใช้ในเทมเพลต", "Use in a template")}</button>
        <button type="button" className={BTN} disabled={busy} onClick={() => void run(async () => saveFile(await pieceImage(key, tone || null), t(label("th"), label("en"))))}><Icon name="download" /> {t("โหลด PNG", "Get PNG")}</button>
      </div>
      {can.edit && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <label className="block space-y-1 text-[13px] text-slate-600">{t("ชื่อไทย", "Thai name")}<input className={IN} value={th} onChange={(e) => setTh(e.target.value)} /></label>
          <label className="block space-y-1 text-[13px] text-slate-600">{t("ชื่ออังกฤษ", "English name")}<input className={IN} value={en} onChange={(e) => setEn(e.target.value)} /></label>
          {dirty && <SaveButton onSave={rename} saving={busy} block label={t("บันทึกชื่อ", "Save names")} />}
        </div>
      )}
      {can.remove && <button type="button" className="inline-flex items-center gap-1 text-[13px] text-rose-600 hover:underline" disabled={busy} onClick={onTrash}><Icon name="trash" /> {t("ลบชิ้นนี้", "Delete this element")}</button>}
    </div>
  );
}

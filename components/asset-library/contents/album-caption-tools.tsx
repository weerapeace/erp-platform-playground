"use client";

/**
 * เครื่องมือแคปชั่นในป๊อปอัลบั้ม (เจ้าของขอ 2026-12-06 สเปก 3 ข้อ 6-7):
 *   <CaptionFeedback>   ใต้ช่องแคปชั่น: ชอบ / ไม่ชอบ + โน้ตสั้น → ความจำ AI แคปชั่นของแบรนด์ (ป้าย [แพลตฟอร์ม]) · AI ใช้ครั้งหน้า
 *   <ChatGptCopyBar>    คัดลอกรูปรวม (มีเลข) · ดาวน์โหลดรูปรวม · คัดลอกข้อความ (กฎ + ความชอบ + แคปชั่นเก่า) · วางคำตอบทีเดียวแยกลงช่อง
 * ใช้ของกลาง: useAiMemory (components/ai-memory) · makeContactSheet (lib/contact-sheet) · copyBlobToClipboard/downloadBlob (lib/image-clipboard)
 *   splitPastedCaptions (lib/caption-platform-rules) · ERPModal · ERPTextarea
 * ข้อจำกัด: เบราว์เซอร์คัดลอกรูปกับข้อความพร้อมกันไม่ได้ (ChatGPT รับแค่ข้อความ) → แยก 2 ปุ่ม · คัดลอกรูปไม่ได้ = ดาวน์โหลดแทน
 */
import { useState } from "react";
import { ERPModal } from "@/components/modal";
import { ERPTextarea } from "@/components/form";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { type AiMemCall } from "@/components/ai-memory";
import { r2ImageUrl } from "@/lib/r2-image";
import { makeContactSheet } from "@/lib/contact-sheet";
import { canCopyImage, copyBlobToClipboard, downloadBlob } from "@/lib/image-clipboard";
import { platformTag, splitPastedCaptions, type PastedCaption } from "@/lib/caption-platform-rules";

export function CaptionFeedback({ platformLabel, caption, onCall }: { platformLabel: string; caption: string; onCall: AiMemCall }) {
  const t = useT();
  const toast = useToast();
  const [mode, setMode] = useState<"like" | "dislike" | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const tag = platformTag(platformLabel);
  const text = caption.replace(/\s+/g, " ").trim().slice(0, 280);
  if (!text) return null;
  const submit = async () => {
    if (!mode) return;
    setBusy(true);
    const ok = await onCall("add", mode === "like" ? "liked" : "disliked", `${tag} ${text}`);
    const n = note.trim();
    if (ok && n) await onCall("add", "rules", `${tag} ${n}`);
    setBusy(false);
    if (ok) {
      toast.undo(t(`จำไว้แล้ว (${platformLabel}) — AI จะใช้ครั้งหน้า`, `Saved for ${platformLabel} — the AI uses it next time`), async () => {
        await onCall("remove", mode === "like" ? "liked" : "disliked", `${tag} ${text}`);
        if (n) await onCall("remove", "rules", `${tag} ${n}`);
      });
      setMode(null); setNote("");
    }
  };
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
        <span>{t("แคปชั่นนี้", "This caption")}</span>
        <button type="button" onClick={() => setMode(mode === "like" ? null : "like")} aria-pressed={mode === "like"}
          className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border ${mode === "like" ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-slate-200 hover:bg-slate-50"}`}><Icon value="i:thumb-up" />{t("ชอบ", "Like")}</button>
        <button type="button" onClick={() => setMode(mode === "dislike" ? null : "dislike")} aria-pressed={mode === "dislike"}
          className={`inline-flex items-center gap-1 h-6 px-2 rounded-full border ${mode === "dislike" ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 hover:bg-slate-50"}`}><Icon value="i:thumb-down" />{t("ไม่ชอบ", "Dislike")}</button>
      </div>
      {mode && (
        <div className="flex items-center gap-1.5">
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={150} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
            placeholder={mode === "like" ? t("โน้ตสั้น (ไม่ใส่ก็ได้) เช่น ชอบฮุกบรรทัดแรก", "Short note (optional)") : t("โน้ตสั้น เช่น สั้นกว่านี้ · ไม่เอา emoji เยอะ", "Short note, e.g. shorter")}
            className="flex-1 min-w-0 h-7 border border-slate-200 rounded-md px-2 text-xs" />
          <button type="button" onClick={() => void submit()} disabled={busy} className="h-7 px-2.5 rounded-md bg-violet-600 text-white text-xs disabled:opacity-50">{busy ? "…" : t("จำไว้", "Save")}</button>
        </div>
      )}
    </div>
  );
}

export function ChatGptCopyBar({ imageKeys, albumName, loadPrompt, platforms, onApply }: {
  imageKeys: string[];                 // รูปของอัลบั้ม (ตามลำดับ · ที่เลือกใช้ก่อน)
  albumName: string;
  loadPrompt: () => Promise<string>;
  platforms: { code: string; label: string }[];
  onApply: (parsed: Record<string, PastedCaption>) => Promise<void> | void;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [paste, setPaste] = useState<string | null>(null);
  const urls = imageKeys.slice(0, 48).map((k) => r2ImageUrl(k, 480)).filter((u): u is string => !!u);
  const sheet = () => makeContactSheet(urls, { type: "image/png" });

  const copyImage = async () => {
    if (!urls.length) { toast.error(t("อัลบั้มนี้ยังไม่มีรูปที่อ่านได้", "No readable photos yet")); return; }
    setBusy("img");
    try {
      if (!canCopyImage()) throw new Error("no clipboard");
      await copyBlobToClipboard(sheet());   // ส่ง Promise ทันที = คงสิทธิ์คลิก
      toast.success(t(`คัดลอกรูปรวม ${urls.length} รูปแล้ว — ไปวาง (Ctrl+V) ใน ChatGPT แล้วกดคัดลอกข้อความต่อ`, `Copied a sheet of ${urls.length} photos — paste it into ChatGPT, then copy the text`));
    } catch {
      try { downloadBlob(await makeContactSheet(urls, { type: "image/jpeg" }), `${albumName || "album"}-รูปรวม.jpg`); toast.info(t("เบราว์เซอร์นี้คัดลอกรูปไม่ได้ — ดาวน์โหลดเป็นไฟล์ให้แทน ลากไปวางใน ChatGPT ได้", "Couldn't copy — downloaded the sheet instead")); }
      catch (e) { toast.error((e as Error).message); }
    } finally { setBusy(null); }
  };
  const download = async () => {
    if (!urls.length) return;
    setBusy("dl");
    try { downloadBlob(await makeContactSheet(urls, { type: "image/jpeg" }), `${albumName || "album"}-รูปรวม.jpg`); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const copyText = async () => {
    setBusy("txt");
    try {
      // Safari: เขียนคลิปบอร์ดแบบส่ง Promise (คงสิทธิ์คลิกระหว่างรอ prompt จากเซิร์ฟเวอร์)
      const p = loadPrompt();
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({ "text/plain": p.then((s) => new Blob([s], { type: "text/plain" })) })]);
      } else {
        await navigator.clipboard.writeText(await p);
      }
      toast.success(t("คัดลอกข้อความแล้ว — วางต่อจากรูปใน ChatGPT แล้วกด “วางคำตอบ” เมื่อได้ผล", "Copied — paste it after the photo, then use “Paste answer”"));
    } catch (e) { toast.error((e as Error).message || t("คัดลอกไม่สำเร็จ", "Copy failed")); }
    finally { setBusy(null); }
  };
  const parsed = paste ? splitPastedCaptions(paste, platforms) : {};
  const found = platforms.filter((p) => parsed[p.code]);
  const apply = async () => {
    if (!found.length) return;
    await onApply(parsed);
    setPaste(null);
  };

  const btn = "inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] text-slate-500">{t("ส่ง ChatGPT:", "ChatGPT:")}</span>
        <button type="button" className={btn} onClick={() => void copyImage()} disabled={!!busy} title={t("รวมทุกรูปเป็นภาพเดียว มีเลขกำกับ", "All photos as one numbered image")}><Icon value="i:photo" />{busy === "img" ? "…" : t(`1 คัดลอกรูปรวม (${urls.length})`, `1 Copy photo sheet (${urls.length})`)}</button>
        <button type="button" className={btn} onClick={() => void copyText()} disabled={!!busy}><Icon value="i:copy" />{busy === "txt" ? "…" : t("2 คัดลอกข้อความ", "2 Copy text")}</button>
        <button type="button" className={btn} onClick={() => setPaste("")}><Icon value="i:clipboard-text" />{t("3 วางคำตอบ", "3 Paste answer")}</button>
        <button type="button" className={btn} onClick={() => void download()} disabled={!!busy || !urls.length} title={t("ดาวน์โหลดรูปรวมเป็น JPG", "Download the sheet as JPG")}><Icon value="i:download" />{busy === "dl" ? "…" : t("ดาวน์โหลดรูปรวม", "Download sheet")}</button>
      </div>
      <ERPModal open={paste !== null} onClose={() => setPaste(null)} size="md" hasUnsavedChanges={!!paste?.trim()} title={t("วางคำตอบจาก ChatGPT", "Paste ChatGPT's answer")}
        description={t("วางทั้งก้อน ระบบแยกลงช่องตามหัวข้อแพลตฟอร์ม (เช่น ## Instagram) · ช่องที่มีข้อความเดิมจะถูกแทนที่", "Paste it all — split by platform headings (e.g. ## Instagram) · existing text is replaced")}
        footer={<>
          <button onClick={() => setPaste(null)} className="h-9 px-4 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50">{t("ยกเลิก", "Cancel")}</button>
          <button onClick={() => void apply()} disabled={!found.length} className="h-9 px-4 text-sm font-medium text-white bg-violet-600 rounded-lg hover:bg-violet-700 disabled:opacity-50">{t(`ใส่ ${found.length} ช่อง`, `Fill ${found.length} box(es)`)}</button>
        </>}>
        <ERPTextarea rows={10} value={paste ?? ""} onChange={(e) => setPaste(e.target.value)} placeholder={"## Instagram\n...\n#hashtag\n\n## TikTok\n..."} />
        <p className="mt-2 text-xs text-slate-500">
          {paste?.trim() ? (found.length ? t(`เจอ: ${found.map((p) => p.label).join(", ")}`, `Found: ${found.map((p) => p.label).join(", ")}`) : t("ยังหาหัวข้อแพลตฟอร์มไม่เจอ — ให้ ChatGPT ตอบเป็นหัวข้อ ## ชื่อแพลตฟอร์ม", "No platform headings found yet")) : null}
        </p>
      </ERPModal>
    </div>
  );
}

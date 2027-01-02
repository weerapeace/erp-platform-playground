"use client";

/**
 * 🖼 SaveImageButton — ของกลาง: ปุ่ม "บันทึก JPG" วางข้างปุ่ม "พิมพ์ / บันทึก PDF" ในหน้าพิมพ์
 *   ส่ง html เดียวกับที่ใช้พิมพ์ (เอกสารเต็ม) → ได้ไฟล์ .jpg หน้าตาเหมือนพรีวิว (หลายหน้า = รูปยาวม้วนเดียว)
 *   ตัวแปลง = lib/html-to-png htmlDocToImageBlob (ไม่ต้องลงไลบรารี) · ดาวน์โหลด = lib/image-clipboard downloadBlob
 *   ★ 2026-11-06 เจ้าของขอที่หน้าสรุปบิลจีน (/app/china-pay/print) — หน้าพิมพ์อื่นอยากได้ ใส่ปุ่มนี้ 1 บรรทัด
 *   ใช้: <SaveImageButton html={html} fileName="สรุปบิลจีน 6 พ.ย. 69" pageWidthPx={794} />
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { htmlDocToImageBlob, imageFileName } from "@/lib/html-to-png";
import { canCopyImage, copyBlobToClipboard, downloadBlob } from "@/lib/image-clipboard";
import { shortcutKey } from "@/lib/shortcut-key";

export function SaveImageButton({ html, fileName, pageWidthPx = 794, scale, className, label }: {
  html: string | null | undefined;
  fileName: string;
  /** ความกว้างกระดาษบนจอ (px) — A4 ตั้ง 794 · A4 แนวนอน 1123 · A5 559 */
  pageWidthPx?: number;
  /** ความคมชัด (ตั้งต้น 2 เท่า) — 3 = คมชัดสูง (ไฟล์ใหญ่ขึ้น · ใบยาวมากระบบลดให้เอง) */
  scale?: number;
  className?: string;
  label?: string;
}) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!html || busy) return;
    setBusy(true);
    try {
      const blob = await htmlDocToImageBlob(html, { width: pageWidthPx, scale, type: "image/jpeg", quality: 0.92 });
      downloadBlob(blob, imageFileName(fileName));
      toast.success(t("บันทึกรูป JPG แล้ว — ดูในโฟลเดอร์ดาวน์โหลด", "JPG saved — see your Downloads folder"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("สร้างรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't make the image, please try again"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" onClick={() => void run()} disabled={!html || busy} title={t("บันทึกใบนี้เป็นรูป JPG (หน้าตาเหมือนพรีวิว)", "Save as a JPG (looks like the preview)")}
      className={className ?? "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"}>
      <Icon name="image" /> {busy ? t("กำลังสร้างรูป…", "Making image…") : label ?? t("บันทึก JPG", "Save JPG")}
    </button>
  );
}

/**
 * 📋 PrintImageActions — ของกลาง: ปุ่ม "คัดลอกรูป" (PC → วางไลน์ด้วย Ctrl+V) / "แชร์รูปเข้าไลน์" (มือถือ) + "บันทึก JPG"
 *   ★ 2026-12-10 เจ้าของขอที่ใบตีราคาต้นทุน — เลือกใส่ในแถบปุ่มกลาง PrintToolbar (ทุกหน้าพิมพ์เอกสารได้ด้วย)
 *   getHtml = อ่าน html ของใบตอนกด (PrintToolbar อ่านจากกรอบพรีวิว iframe[data-report-print-frame]) · ไม่มีใบ = ปุ่มไม่โผล่
 *   ปุ่มลัด Ctrl+Shift+C = คัดลอกรูป (ฟังทั้งหน้าเว็บและในกรอบพรีวิว)
 *   มือถือ: แชร์ต้องเกิดตอนกดทันที — ถ้าทำรูปนานจนเครื่องไม่ยอมเปิดหน้าแชร์ จะเก็บรูปไว้แล้วบอกให้กดอีกครั้ง
 */
export function PrintImageActions({ getHtml, fileName, pageWidthPx = 794, shortcut = true, showJpg = true }: {
  getHtml: () => string | null | undefined;
  fileName: string;
  pageWidthPx?: number;
  /** เปิดปุ่มลัด Ctrl+Shift+C (ตั้งต้นเปิด) */
  shortcut?: boolean;
  /** ซ่อนปุ่มบันทึก JPG (หน้าที่มีปุ่ม JPG ของตัวเองอยู่แล้ว) */
  showJpg?: boolean;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<"" | "copy" | "share" | "jpg">("");
  const [mode, setMode] = useState<"copy" | "share" | "none">("none");
  const readyShare = useRef<{ html: string; file: File } | null>(null);
  const getRef = useRef(getHtml);
  getRef.current = getHtml;

  useEffect(() => {
    const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
    let share = false;
    try { share = !!touch && typeof navigator.share === "function" && !!navigator.canShare?.({ files: [new File([""], "a.png", { type: "image/png" })] }); } catch { share = false; }
    setMode(share ? "share" : canCopyImage() ? "copy" : "none");
  }, []);

  const copy = useCallback(async () => {
    const html = getRef.current();
    if (!html) { toast.error("ใบยังโหลดไม่เสร็จ ลองใหม่อีกครั้ง"); return; }
    setBusy("copy");
    try {
      // ส่ง Promise เข้าคลิปบอร์ดทันที (คงสิทธิ์การกด ระหว่างแปลงรูป) · คลิปบอร์ดรับ PNG
      await copyBlobToClipboard(htmlDocToImageBlob(html, { width: pageWidthPx, type: "image/png" }));
      toast.success("คัดลอกรูปแล้ว — เปิดไลน์แล้วกด Ctrl+V ได้เลย");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "คัดลอกรูปไม่สำเร็จ ลองบันทึก JPG แทน");
    } finally { setBusy(""); }
  }, [pageWidthPx, toast]);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && shortcutKey(e) === "c") { e.preventDefault(); void copy(); }
    };
    const frames = new Set<Document>();
    const hook = () => {
      document.querySelectorAll<HTMLIFrameElement>("iframe[data-report-print-frame]").forEach((f) => {
        const d = f.contentDocument;
        if (d && !frames.has(d)) { frames.add(d); d.addEventListener("keydown", onKey); }
      });
    };
    window.addEventListener("keydown", onKey);
    hook();
    const t = window.setInterval(hook, 1500);   // กรอบพรีวิวโหลดเอกสารใหม่ทุกครั้งที่ปรับค่า → ติดตัวฟังให้เอกสารใหม่
    return () => { window.removeEventListener("keydown", onKey); window.clearInterval(t); frames.forEach((d) => d.removeEventListener("keydown", onKey)); };
  }, [shortcut, copy]);

  const share = async () => {
    const html = getRef.current();
    if (!html) { toast.error("ใบยังโหลดไม่เสร็จ ลองใหม่อีกครั้ง"); return; }
    let file = readyShare.current?.html === html ? readyShare.current.file : null;
    if (!file) {
      setBusy("share");
      try {
        const blob = await htmlDocToImageBlob(html, { width: pageWidthPx, type: "image/jpeg", quality: 0.92 });
        file = new File([blob], imageFileName(fileName), { type: "image/jpeg" });
        readyShare.current = { html, file };
      } catch (e) {
        setBusy(""); toast.error(e instanceof Error ? e.message : "สร้างรูปไม่สำเร็จ ลองใหม่อีกครั้ง"); return;
      }
      setBusy("");
    }
    try { await navigator.share({ files: [file], title: fileName }); }
    catch (e) {
      const n = (e as Error)?.name;
      if (n === "AbortError") return;
      if (n === "NotAllowedError") { toast.info("รูปพร้อมแล้ว — กด \"แชร์รูปเข้าไลน์\" อีกครั้ง"); return; }
      toast.error("แชร์ไม่สำเร็จ ลองบันทึก JPG แทน");
    }
  };

  const jpg = async () => {
    const html = getRef.current();
    if (!html) { toast.error("ใบยังโหลดไม่เสร็จ ลองใหม่อีกครั้ง"); return; }
    setBusy("jpg");
    try {
      downloadBlob(await htmlDocToImageBlob(html, { width: pageWidthPx, type: "image/jpeg", quality: 0.92 }), imageFileName(fileName));
      toast.success("บันทึกรูป JPG แล้ว — ดูในโฟลเดอร์ดาวน์โหลด");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "สร้างรูปไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally { setBusy(""); }
  };

  const cls = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50";
  return (
    <>
      {mode === "copy" && (
        <button type="button" onClick={() => void copy()} disabled={!!busy} className={cls}
          title="คัดลอกใบนี้เป็นรูป แล้วไปวางในไลน์ด้วย Ctrl+V (ปุ่มลัด Ctrl+Shift+C)">
          <Icon name="copy" /> {busy === "copy" ? "กำลังทำรูป…" : "คัดลอกรูป"}
        </button>
      )}
      {mode === "share" && (
        <button type="button" onClick={() => void share()} disabled={!!busy} className={cls} title="แชร์ใบนี้เป็นรูปเข้าไลน์/แอปอื่น">
          <Icon name="share" /> {busy === "share" ? "กำลังทำรูป…" : "แชร์รูปเข้าไลน์"}
        </button>
      )}
      {showJpg && (
        <button type="button" onClick={() => void jpg()} disabled={!!busy} className={cls} title="บันทึกใบนี้เป็นรูป JPG (หน้าตาเหมือนพรีวิว)">
          <Icon name="image" /> {busy === "jpg" ? "กำลังสร้างรูป…" : "บันทึก JPG"}
        </button>
      )}
    </>
  );
}

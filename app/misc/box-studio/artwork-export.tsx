"use client";
/**
 * 🎨 Box Studio — ปุ่มส่งออกลาย: PDF โรงพิมพ์ (ลาย + เส้นตัด แยกหน้า) · ใบอนุมัติแบบ A4
 *   ใช้ทั้งในแผงเครื่องมือลาย และกล่อง "ส่งออก" ของตัวแก้ · ภาพ 3D ในใบอนุมัติ = ภาพจากช่อง 3D ที่เปิดอยู่
 */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { hasArtwork } from "@/lib/box-artwork";
import { fileSlug } from "@/lib/box-studio-export";
import { downloadText } from "./use-box-studio";
import { fold3dSnapshot } from "./fold-3d";
import type { ArtEditor } from "./artwork-state";

const btn = "inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50 disabled:opacity-40";

export function ArtworkExportButtons({ a, name, version }: { a: Pick<ArtEditor, "doc" | "g" | "sheets" | "art" | "issues">; name: string; version: number }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const ok = hasArtwork(a.doc.artwork) && a.sheets.length > 0;
  const base = `${fileSlug(name)}-v${version}`;
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งออกไม่สำเร็จ", "Export failed")); }
    setBusy(null);
  };
  const print = () => run("print", async () => {
    const [{ buildPrintPdf }, { loadArtAssets }] = await Promise.all([import("@/lib/box-artwork-pdf"), import("@/lib/box-artwork-render")]);
    const assets = await loadArtAssets(a.art);
    const missing = [...assets.images.values()].filter((x) => !x).length;
    downloadText(await buildPrintPdf(a.sheets, a.art, assets, { title: `${name} v${version}` }), `${base}-print.pdf`);
    if (missing) toast.warning(t(`โหลดรูปไม่ได้ ${missing} รูป — ในไฟล์เป็นช่องว่างแทน ลองใหม่อีกครั้ง`, `${missing} images couldn't load — left blank in the file`));
    else toast.success(t("ได้ไฟล์โรงพิมพ์แล้ว: หน้า 1 ลาย · หน้า 2 เส้นตัด/พับ · หน้า 3 ตรวจ", "Print file ready: p1 art · p2 dieline · p3 proof"));
  });
  const approval = () => run("approval", async () => {
    const [{ buildApprovalPdf }, { loadArtAssets }] = await Promise.all([import("@/lib/box-artwork-pdf"), import("@/lib/box-artwork-render")]);
    const assets = await loadArtAssets(a.art);
    const snapshot = fold3dSnapshot.current?.() ?? null;
    downloadText(await buildApprovalPdf(a.doc, a.g, a.sheets, a.art, assets, { name, version, snapshot, issues: a.issues, tx: t }), `${base}-approval.pdf`);
    if (!snapshot) toast.info(t("ใบอนุมัติไม่มีภาพ 3D — เปิดช่อง/แท็บ 3D ก่อนแล้วส่งออกใหม่ถ้าต้องการ", "No 3D picture — open the 3D view first if you want one"));
  });
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1">
        <button type="button" disabled={!ok || !!busy} onClick={() => void print()} className={btn}><Icon value={busy === "print" ? "i:loader-2" : "i:file-type-pdf"} />{t("PDF โรงพิมพ์ (ลาย + เส้นตัด)", "Print PDF (art + dieline)")}</button>
        <button type="button" disabled={!ok || !!busy} onClick={() => void approval()} className={btn}><Icon value={busy === "approval" ? "i:loader-2" : "i:signature"} />{t("ใบอนุมัติแบบ A4", "A4 approval sheet")}</button>
      </div>
      <p className="text-[10px] text-slate-400">
        {ok ? t("ไฟล์โรงพิมพ์: ลาย 300 dpi + ขอบตัดตก หน้าแยกจากเส้นตัด/พับ จุดเริ่มเดียวกัน · พิมพ์ขนาดจริง 100%", "Print file: 300 dpi art + bleed, dieline on its own page at the same origin · print at 100%")
          : t("ยังไม่มีลาย — เปิดโหมด \"ใส่ลาย\" ที่แบบคลี่เพื่อเริ่ม", "No artwork yet — switch the pattern view to \"Artwork\" to start")}
      </p>
    </div>
  );
}

"use client";
/**
 * 🧵 เลือกโลโก้จากคลังไฟล์กลาง (ชุด B · B0 · เจ้าของเลือกแบบ A 2026-12-04)
 *   ใช้ตัวเลือกคลังกลาง AssetPicker (ไม่สร้างตัวเลือกเอง) · จำอัลบั้มล่าสุด · อัลบั้มโปรด key "embroidery_logo"
 *   แบบ A = รับเฉพาะไฟล์ที่แปลงเป็นฝีเข็มได้ตรง: .ai .pdf .svg · รูป PNG ที่มีเวกเตอร์คู่ (ตัวแยกชิ้นเก็บ SVG ไว้) ใช้ SVG นั้นแทน
 *   ได้ File กลับไปเข้าทางเดิม (readLogoFile → เลือกส่วนที่ปัก) + assetId ไว้จด "ใช้ในงานปัก" (B0b · asset_usages module "embroidery" field "logo")
 */
import { AssetPicker } from "@/components/asset-picker";
import type { AssetRow } from "@/app/api/assets/shared";
import { vectorUrl } from "@/lib/svg-recolor";

const VECTOR_EXT = ["ai", "pdf", "svg"];
export type LibraryFile = { file: File; asset: { id: string; title: string } };

/** ไฟล์ในคลัง → File ที่แอปปักอ่านได้ (ไม่ใช่เวกเตอร์ = แจ้งเหตุผลเป็นภาษาคน) */
export async function assetToFile(a: AssetRow): Promise<LibraryFile> {
  const ext = (a.ext || a.file_name.split(".").pop() || "").toLowerCase().replace(/^\./, "");
  const title = a.title || a.file_name;
  let url = a.url, name = a.file_name || `${title}.${ext}`;
  if (!VECTOR_EXT.includes(ext)) {
    if (a.vector_key) { url = vectorUrl(a.vector_key); name = `${title.replace(/\.[a-z0-9]+$/i, "")}.svg`; }
    else if (ext === "eps") throw new Error("ไฟล์ .eps ยังเปิดตรงไม่ได้ — ใช้ปุ่ม ✂️ แยกชิ้นในคลังไฟล์ก่อน (ได้ SVG คู่) หรือ Save As เป็น PDF");
    else throw new Error(`ไฟล์ .${ext || "?"} แปลงเป็นฝีเข็มไม่ได้ — เลือกไฟล์ .ai .pdf หรือ .svg`);
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error("โหลดไฟล์จากคลังไม่สำเร็จ ลองใหม่อีกครั้ง");
  const blob = await res.blob();
  return { file: new File([blob], name, { type: blob.type }), asset: { id: a.id, title } };
}

export function LibraryLogoPicker({ open, onClose, onPick, contextLabel }: {
  open: boolean; onClose: () => void; onPick: (a: AssetRow) => void; contextLabel?: string;
}) {
  return (
    <AssetPicker open={open} onClose={onClose} kinds={["design", "document", "image"]} favoriteKey="embroidery_logo" rememberAlbum
      title="เลือกโลโก้จากคลังไฟล์ (.ai .pdf .svg)" contextLabel={contextLabel ?? "ไฟล์ปัก — รับไฟล์ .ai .pdf .svg หรือรูปที่มีเวกเตอร์คู่"}
      onSelect={(as) => { onClose(); if (as[0]) onPick(as[0]); }} />
  );
}

/** ลิงก์กลับไปไฟล์ต้นฉบับในคลัง */
export const assetHref = (id: string) => `/master/assets?asset=${id}`;

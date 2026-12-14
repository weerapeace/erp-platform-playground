"use client";
/**
 * 🖼 รูปที่เคยโยนเข้าตัวออกแบบการ์ด (แท็บ "รูป") — อ่านจากคลังรูปกลาง อัลบั้มอัตโนมัติตามโฟลเดอร์อัป (เช่น gift-cards = รูปการ์ด)
 * รูปที่มีต้นฉบับใน Google Drive = ไอคอนเมฆมุมรูป กดเปิดไฟล์เต็มใน Drive (เจ้าของเลือก 2026-12-14 "ย่อรูปในการ์ด รอบ 2")
 * กดรูป = ใส่การ์ด · ไม่มีสิทธิ์ดูคลัง = บอกตรง ๆ (ยังโยนรูปใหม่ได้) · ใช้ /api/assets (auto_kind=folder) ไม่ query เอง
 */
import { useEffect, useState } from "react";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { Icon } from "@/components/icon";
import type { AssetRow } from "@/app/api/assets/shared";

const LIMIT = 24;

export function RecentCardImages({ folder, reload, onPick }: { folder: string; reload: number; onPick: (r2Key: string) => void }) {
  const t = useT();
  const [rows, setRows] = useState<AssetRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    let off = false;
    setErr(null);
    const qs = new URLSearchParams({ auto_kind: "folder", auto_folders: folder, type: "image", limit: String(more ? LIMIT * 3 : LIMIT) });
    apiFetch(`/api/assets?${qs}`)
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) throw new Error(t("ไม่มีสิทธิ์ดูคลังรูป — ยังโยนรูปใหม่ได้ตามปกติ", "No permission to view the image library — you can still drop new images"));
        const j = (await r.json().catch(() => null)) as { data?: AssetRow[]; error?: string | null } | null;
        if (!r.ok || !j || j.error) throw new Error(t("โหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load images. Please try again."));
        if (!off) setRows((j.data ?? []).filter((a) => a.r2_key));
      })
      .catch((e: Error) => { if (!off) { setErr(e.message); setRows([]); } });
    return () => { off = true; };
  }, [folder, reload, more, t]);

  if (rows === null) return <div className="grid grid-cols-4 gap-1.5">{Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-square animate-pulse rounded-md bg-slate-100" />)}</div>;
  if (err) return <p className="rounded-md bg-slate-50 p-2 text-[11px] text-slate-500">{err}</p>;
  if (!rows.length) return <p className="rounded-md bg-slate-50 p-2 text-[11px] text-slate-500">{t("ยังไม่มีรูป — โยนรูปแรกด้านบนได้เลย", "No images yet — drop your first image above")}</p>;
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-4 gap-1.5">
        {rows.map((a) => (
          <div key={a.id} className="relative">
            <button type="button" title={a.title || a.file_name} onClick={() => onPick(a.r2_key)}
              className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-md border border-slate-200 p-0.5 hover:border-violet-400 hover:ring-1 hover:ring-violet-300"
              style={{ background: "repeating-conic-gradient(#f1f5f9 0 25%, #fff 0 50%) 0 0 / 10px 10px" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={r2ImageUrl(a.r2_key, 160) ?? ""} alt={a.title || a.file_name} loading="lazy" className="max-h-full max-w-full object-contain" />
            </button>
            {a.drive_file_id && (
              <a href={`https://drive.google.com/file/d/${a.drive_file_id}/view`} target="_blank" rel="noreferrer"
                title={t("ต้นฉบับไฟล์เต็มอยู่ Google Drive — กดเปิด", "Full-size original on Google Drive — open")}
                className="absolute right-0.5 top-0.5 inline-flex h-4 w-4 items-center justify-center rounded bg-white/90 text-sky-600 shadow-sm hover:text-sky-800">
                <Icon value="i:cloud" size={11} />
              </a>
            )}
          </div>
        ))}
      </div>
      {!more && rows.length >= LIMIT && <button type="button" onClick={() => setMore(true)} className="text-[11px] text-violet-600 hover:underline">{t("ดูเพิ่ม", "Show more")}</button>}
    </div>
  );
}

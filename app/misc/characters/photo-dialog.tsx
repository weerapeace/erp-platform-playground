"use client";

/** 🧍 ตัวละคร 3D — รูปที่ถ่าย (PNG พื้นใส): ดาวน์โหลด หรือส่งเข้าคลังไฟล์กลาง (uploadMediaAsset · โฟลเดอร์ characters-3d) */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { uploadMediaAsset } from "@/lib/media-upload";

const FOLDER = "characters-3d";
const toFile = async (url: string, name: string) => new File([await (await fetch(url)).blob()], name, { type: "image/png" });

export function PhotoDialog({ url, name, onClose }: { url: string; name: string; onClose: () => void }) {
  const t = useT(), toast = useToast();
  const [busy, setBusy] = useState(false);
  const file = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "character"}.png`;
  const send = async () => {
    setBusy(true);
    try {
      const r = await uploadMediaAsset(await toFile(url, file), { folder: FOLDER, onNotice: (m) => toast.info(m) });
      if (r.asset) toast.action(r.duplicate ? t("รูปนี้มีในคลังไฟล์กลางอยู่แล้ว", "This picture is already in the file library") : t("ส่งเข้าคลังไฟล์กลางแล้ว", "Sent to the file library"), t("เปิดคลังไฟล์", "Open library"), () => { window.open("/master/assets", "_blank", "noopener"); });
      else toast.warning(t("อัปโหลดรูปแล้ว แต่ยังไม่ขึ้นในคลังไฟล์ ลองส่งใหม่อีกครั้ง", "The picture uploaded but isn't in the library yet. Try sending it again."));
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ส่งรูปไม่สำเร็จ", "Couldn't send the picture")); } finally { setBusy(false); }
  };
  return (
    <ERPModal open size="md" onClose={onClose} title={t("รูปตัวละคร (พื้นใส)", "Character picture (transparent)")} defaultExpanded={false}
      footer={<div className="flex flex-wrap justify-end gap-2">
        <a href={url} download={file} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon name="download" />{t("ดาวน์โหลด", "Download")}</a>
        <button type="button" disabled={busy} onClick={() => void send()} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"><Icon name={busy ? "loading" : "upload"} />{busy ? t("กำลังส่ง…", "Sending…") : t("ส่งเข้าคลังไฟล์กลาง", "Send to file library")}</button>
      </div>}>
      <div className="flex justify-center rounded-xl bg-[repeating-conic-gradient(#e2e8f0_0_25%,#fff_0_50%)] bg-[length:20px_20px]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={name} className="max-h-[60dvh] w-auto max-w-full object-contain" />
      </div>
    </ERPModal>
  );
}

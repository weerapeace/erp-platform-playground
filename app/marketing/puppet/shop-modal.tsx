"use client";
/** ส่งตัวละครเต็มตัวขึ้นหน้าร้าน: บันทึก → ทำชุดภาพ → ใส่ในร่างหน้าแรก (ลูกค้ายังไม่เห็น) */
import { useState } from "react";
import { useT } from "@/components/i18n";
import { MascotShopSend } from "@/components/mascot-shop-send";
import { ERPModal } from "@/components/modal";
import type { Srcs } from "@/lib/puppet2d/images";
import type { PuppetDoc } from "@/lib/puppet2d/types";

export function ShopModal({ id, doc, srcs, save, onClose }: { id: string; doc: PuppetDoc; srcs: Srcs; /** false = บันทึกไม่ผ่าน (แจ้งแล้ว) */ save: () => Promise<boolean>; onClose: () => void }) {
  const t = useT(), [busy, setBusy] = useState(false);
  return (
    <ERPModal open onClose={onClose} title={t("ใส่ในหน้าร้าน", "Put it in a shop")} size="sm" closeOnBackdrop={!busy}>
      <p className="mb-3 text-[13px] text-[var(--ui-text-2)]">{t("ตัวละครจะเล่นชุดท่าวนไปเรื่อย ๆ ลูกค้าแตะแล้วเด้งรับพร้อมคำพูด", "The character loops through your motions. When a customer taps it, it hops and speaks.")}</p>
      <MascotShopSend lines={(doc.says ?? []).map((s) => ({ th: s.th || s.en, en: s.en }))} onBusy={setBusy} prepare={async (step) => {
        step(t("กำลังบันทึก…", "Saving…")); if (!(await save())) return null;
        const { buildPack, publishPuppet } = await import("@/lib/puppet2d/pack");
        step(t("กำลังทำภาพสำหรับเว็บ…", "Preparing the web pictures…")); const form = await buildPack(doc, srcs);
        step(t("กำลังส่งภาพ…", "Uploading…")); return (await publishPuppet(id, form)).ref;
      }} />
    </ERPModal>
  );
}

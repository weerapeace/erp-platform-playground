"use client";

/**
 * คลังชิ้นส่วนตัวละครจิบิ — ทุกคนส่งชิ้นใหม่ได้ · แอดมิน (avatar.parts.manage) อนุมัติ/แก้/ลบ/เรียงลำดับ
 * ใช้ของกลาง components/avatar-maker (AvatarPartsLibrary)
 */
import { LoadingState } from "@/components/state-views";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { AvatarPartsLibrary } from "@/components/avatar-maker/parts-library";

export default function AvatarPartsPage() {
  const { ready } = useAuth();
  const t = useT();
  if (!ready) return <PlaygroundShell><LoadingState /></PlaygroundShell>;
  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        <h1 className="text-2xl font-semibold text-slate-800">{t("คลังชิ้นส่วนตัวละคร", "Character parts library")}</h1>
        <p className="mb-5 mt-0.5 text-sm text-slate-500">{t("ส่งทรงผม ชุด ตา หมวก ฯลฯ ที่ให้ ChatGPT วาด · แอดมินอนุมัติแล้วทุกคนเลือกใช้ได้", "Send hairstyles, outfits, eyes, hats and more drawn by ChatGPT. Once an admin approves, everyone can use them.")}</p>
        <AvatarPartsLibrary />
      </div>
    </PlaygroundShell>
  );
}

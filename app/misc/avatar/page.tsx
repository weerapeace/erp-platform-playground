"use client";

/**
 * /misc/avatar — แต่งตัวละคร (2D/3D) · แอป "งานอื่นๆ"
 *   ใช้การ์ดตัวเดียวกับหน้าโปรไฟล์ (AvatarProfileCard) เปิดตัวแต่ง 3D ให้เลยและกว้างเต็มหน้า · แก้ตัวละครของตัวเองเท่านั้น · คู่มือ docs/avatar-3d.md
 */
import { LoadingState } from "@/components/state-views";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth } from "@/components/auth";
import { useT } from "@/components/i18n";
import { AvatarProfileCard } from "@/components/avatar-maker/profile-card";

export default function MiscAvatarPage() {
  const t = useT();
  const { user, ready, refreshProfile } = useAuth();
  return (
    <PlaygroundShell>
      {!ready || !user ? <LoadingState /> : (
        <div className="mx-auto max-w-6xl px-3 py-4 sm:px-6 sm:py-6">
          <h1 className="text-xl font-semibold text-slate-800">{t("แต่งตัวละคร", "Character creator")}</h1>
          <p className="mb-4 mt-0.5 text-sm text-slate-500">{t("แต่งตัวละครของคุณ แล้วใช้เป็นรูปโปรไฟล์ได้", "Dress up your character and use it as your profile picture.")}</p>
          <AvatarProfileCard key={user.id} userId={user.id} displayName={user.name ?? ""} currentPhoto={user.avatar} onPhotoChanged={() => void refreshProfile()} startOpen />
        </div>
      )}
    </PlaygroundShell>
  );
}

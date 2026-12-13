"use client";
/**
 * ตัวละครของฉันจาง ๆ ทับด้านบนในตัวแต่งชิ้นเต็มจอ (PartEditor overlay) — ใช้ทั้งหน้าคลัง (PartStudio) และป๊อปแก้ (PartEditModal)
 *   ใช้ตัวละครที่ผู้ใช้แต่งไว้ (user_profiles.avatar_config) · ยังไม่เคยแต่ง = ตัวตั้งต้น · ซ่อนหมวดที่กำลังวาง (รูปโปร่ง 1×1)
 */
import { useEffect, useMemo, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { normalizeAvatar, type AvatarCategory, type AvatarExtraPart, type AvatarGender } from "@/lib/avatar-parts";
import { AvatarView } from "./index";
import { baseCfg } from "./parts-common";

const BLANK_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
/** ตัวละครที่ผู้ใช้แต่งไว้ — ไม่มี = null */
export function useMySavedAvatar() {
  const [raw, setRaw] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    void supabaseBrowser.auth.getUser().then(({ data }) => {
      const id = data.user?.id; if (!id || !live) return;
      void supabaseBrowser.from("user_profiles").select("avatar_config").eq("id", id).maybeSingle().then(({ data: p }) => { if (live) setRaw((p as { avatar_config?: unknown } | null)?.avatar_config ?? null); });
    });
    return () => { live = false; };
  }, []);
  return raw;
}
export function PlaceOverlay({ cat, g, extra }: { cat: AvatarCategory; g: AvatarGender; extra: AvatarExtraPart[] }) {
  const saved = useMySavedAvatar();
  const ex = useMemo<AvatarExtraPart[]>(() => [...extra, { id: "u-place-hide", cat, g: null, th: "", en: "", src: BLANK_PNG }], [extra, cat]);
  const cfg = useMemo(() => normalizeAvatar({ ...(saved && typeof saved === "object" ? saved : baseCfg(g)), g, [cat]: "u-place-hide" }, ex), [saved, g, cat, ex]);
  return <AvatarView config={cfg} extra={ex} className="h-full w-full" />;
}

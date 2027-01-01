"use client";

/** 📤 ทำไฟล์ภาพขยับ "กำลังโหลด → เฉลย" — หน้าต่างกลาง ../motion-export.tsx */
import { useT } from "@/components/i18n";
import { loadMusic, loadPromoImage } from "@/lib/promo-video/media";
import type { PromoMusic } from "@/lib/promo-video/types";
import { REVEAL_SIZES, revealDuration, type RevealSet, type RevealSize } from "@/lib/studio-reveal";
import { MotionExport } from "../motion-export";
import { revealGif, revealJpg, revealVideo, type RevealWords } from "./reveal-render";
import { mixReveal, type Sfx } from "./reveal-player";

const SIZES = (Object.keys(REVEAL_SIZES) as RevealSize[]).map((key) => ({ key, th: REVEAL_SIZES[key].th, en: REVEAL_SIZES[key].en }));

export function RevealExport({ name, keys, words, set, music, sfx, albumId, onAlbum, onClose }: {
  name: string; keys: string[]; words: RevealWords; set: RevealSet; music: PromoMusic | null; sfx: Sfx; albumId: string | null; onAlbum: (id: string | null) => void; onClose: () => void;
}) {
  const t = useT();
  return <MotionExport name={name} sizes={SIZES} seconds={revealDuration(set.hold)} stillLabel={t("ภาพนิ่งตอนเฉลย", "Still of the reveal")} albumId={albumId} onAlbum={onAlbum} onClose={onClose}
    prepare={async (kinds) => {
      const imgs = (await Promise.all(keys.map((k) => loadPromoImage(k, 1200)))).map((x) => x.img);
      if (imgs.some((x) => !x)) throw new Error(t("โหลดรูปไม่ครบ ลองใหม่อีกครั้ง", "Some photos didn't load. Try again"));
      let audio: AudioBuffer | null = null;
      if (kinds.includes("video")) {
        const buffer = music ? await loadMusic(music.key).catch(() => { throw new Error(t("โหลดเพลงไม่สำเร็จ ลองใหม่ หรือเอาเพลงออก", "Couldn't load the music. Try again or remove it")); }) : null;
        audio = await mixReveal(set, buffer && music ? { buffer, offset: music.offset, volume: music.volume } : null, sfx);
      }
      return async (size, kind, o) => {
        const src = { size, imgs: imgs as HTMLImageElement[], words, set };
        return kind === "video" ? revealVideo(src, audio, o) : kind === "gif" ? { blob: await revealGif(src, o), ext: "gif" } : { blob: await revealJpg(src), ext: "jpg" };
      };
    }} />;
}

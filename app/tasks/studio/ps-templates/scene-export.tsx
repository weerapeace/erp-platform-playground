"use client";

/** 📤 ทำไฟล์ฉากขยับ — หน้าต่างกลาง ../motion-export.tsx */
import { useT } from "@/components/i18n";
import { loadMusic } from "@/lib/promo-video/media";
import type { PromoMusic } from "@/lib/promo-video/types";
import { SCENE_KEYS, SCENE_SIZES, sceneStill, type SceneDoc } from "@/lib/studio-scene";
import { MotionExport } from "../motion-export";
import { sceneGif, sceneJpg, sceneVideo } from "./motion-files";
import type { Sfx } from "./reveal-player";
import { buildScene, loadScene } from "./scene-render";
import { mixScene } from "./scene-stage";

const SIZES = SCENE_KEYS.map((key) => ({ key, th: SCENE_SIZES[key].th, en: SCENE_SIZES[key].en }));
export function SceneExport({ name, doc, music, sfx, albumId, onAlbum, onClose }: { name: string; doc: SceneDoc; music: PromoMusic | null; sfx: Sfx; albumId: string | null; onAlbum: (id: string | null) => void; onClose: () => void }) {
  const t = useT();
  return <MotionExport name={name} sizes={SIZES} seconds={doc.seconds} stillLabel={t("ภาพนิ่งตอนครบทุกชิ้น", "Still of the full scene")} albumId={albumId} onAlbum={onAlbum} onClose={onClose}
    prepare={async (kinds) => {
      const { art, bad } = await loadScene(doc, 1400), miss = bad.filter((p) => !p.hide);
      if (miss.length) throw new Error(t(`โหลดรูปไม่ได้: ${miss.map((p) => p.th).join(", ")} ลองใหม่ หรือลบชิ้นนี้ออก`, `Couldn't load: ${miss.map((p) => p.en).join(", ")}. Try again or delete that piece`));
      let audio: AudioBuffer | null = null;
      if (kinds.includes("video")) {
        const buffer = music ? await loadMusic(music.key).catch(() => { throw new Error(t("โหลดเพลงไม่สำเร็จ ลองใหม่ หรือเอาเพลงออก", "Couldn't load the music. Try again or remove it")); }) : null;
        audio = await mixScene(doc, buffer && music ? { buffer, offset: music.offset, volume: music.volume } : null, sfx);
      }
      return async (size, kind, o) => {
        const s = buildScene(size, kind === "gif" ? 0.5 : 1, art), r = { W: s.W, H: s.H, draw: (g: CanvasRenderingContext2D, x: number) => s.draw(g, Math.min(x, doc.seconds), doc) };
        return kind === "video" ? sceneVideo(r, doc.seconds, audio, o) : kind === "gif" ? { blob: await sceneGif(r, doc.seconds, o), ext: "gif" } : { blob: await sceneJpg(r, sceneStill(doc)), ext: "jpg" };
      };
    }} />;
}

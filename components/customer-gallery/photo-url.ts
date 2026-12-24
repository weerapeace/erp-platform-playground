import { r2ImageUrl } from "@/lib/r2-image";
import type { GalleryPhoto } from "@/lib/sample-gallery";

export const photoUrl = (p: GalleryPhoto, w: number) => `${r2ImageUrl(p.key, w)}${p.rev ? `&v=${encodeURIComponent(p.rev)}` : ""}`;

"use client";
/** /admin/tv/playlist — รายการวน (ดีไซน์ทีวีโรงงาน 2026-12-08) · เนื้อหาอยู่ที่ components/tv-dashboard/playlist-view.tsx · สิทธิ์ tv.manage */
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { TvPlaylistView } from "@/components/tv-dashboard/playlist-view";

export default function TvPlaylistPage() {
  const { can, permsReady } = useAuth();
  const allowed = can("tv.manage");
  if (permsReady && !allowed) return <PlaygroundShell><AccessDenied message="ต้องมีสิทธิ์ จัดการทีวีโรงงาน (tv.manage)" /></PlaygroundShell>;
  return <PlaygroundShell><TvPlaylistView enabled={permsReady && allowed} /></PlaygroundShell>;
}

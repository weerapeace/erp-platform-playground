"use client";
/**
 * แท็บ "หน้าร้าน" ในปฏิทินคอนเทนต์ — รายการเวอร์ชัน + ตัวแต่งหน้าร้าน อยู่ในหน้าเดียว (เจ้าของเลือก 2026-12-29)
 * ของกลางทั้งหมด: components/storefront-designer (ข้อมูลชุดเดียวกับหน้า /tasks) · อยู่ในด่านโหมดทดลองด้วย
 */
import { useCallback, useState } from "react";
import { StorefrontVersionList } from "@/components/storefront-designer/version-list";
import { StorefrontEditor } from "@/components/storefront-designer/editor";

const fromUrl = () => { try { return new URLSearchParams(window.location.search).get("design"); } catch { return null; } };
export function StorefrontTab({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const [open, setOpen] = useState<{ id: string; history: boolean } | null>(() => { const id = fromUrl(); return id ? { id, history: false } : null; });
  const go = useCallback((id: string | null, history = false) => {
    setOpen(id ? { id, history } : null);
    try { const u = new URL(window.location.href); if (id) u.searchParams.set("design", id); else u.searchParams.delete("design"); window.history.replaceState(null, "", u.toString()); } catch { /* noop */ }
  }, []);
  if (open) return <StorefrontEditor key={open.id} id={open.id} startHistory={open.history} onBack={() => go(null)} onDirty={onDirty} />;
  return <div className="mx-auto max-w-5xl px-2 py-4 sm:px-8"><StorefrontVersionList wide onOpen={go} /></div>;
}

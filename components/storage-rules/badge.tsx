"use client";
/**
 * ป้ายบอกที่เก็บไฟล์ (R2 / Supabase / Google Drive) — ของกลาง แยกไฟล์ออกมาให้หน้าอื่นหยิบได้เบา ๆ
 *   ไม่ดึงหน้าจัดการกฎทั้งหน้า (components/storage-rules/index.tsx) ติดไปด้วย · index.tsx ยัง export ชื่อเดิมให้
 */
import { Icon } from "@/components/icon";
import { STORAGE_PROVIDERS, type StorageProvider } from "@/lib/storage-policy";

export function StorageProviderBadge({ provider, href, title, small }: { provider: StorageProvider; href?: string | null; title?: string; small?: boolean }) {
  const p = STORAGE_PROVIDERS[provider];
  const cls = `inline-flex items-center gap-1 rounded border font-medium whitespace-nowrap ${p.badge} ${small ? "px-1 py-0 text-[10px]" : "px-1.5 py-0.5 text-[11px]"}`;
  const body = <><Icon value={`i:${p.icon}`} />{p.label}</>;
  if (href) return <a href={href} target="_blank" rel="noreferrer" title={title} onClick={(e) => e.stopPropagation()} className={`${cls} hover:underline`}>{body}</a>;
  return <span title={title} className={cls}>{body}</span>;
}

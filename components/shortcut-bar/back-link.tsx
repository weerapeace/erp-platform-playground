"use client";

/**
 * ปุ่ม "← แดชบอร์ดผลิต" (ของกลาง) — ขึ้นเองในแถบหัวกลางของเชลล์ ทุกหน้าที่อยู่ในแถบเมนูลัดของคนนั้น (ไม่ใช่เฉพาะตอนกดมาจากแดชบอร์ด)
 *   เจ้าของเลือก 2026-12-10 · ชุดต่อคน = ของฉัน > ชุดกลางแอดมิน > ค่าในโค้ด (lib/shortcut-scopes)
 *   variant "bar" = จอคอม (ปุ่มมีชื่อ) · "icon" = มือถือ (ลูกศรอย่างเดียว)
 *   เบา: หน้าไหนไม่ใช่หน้าในชุด (เทียบจากค่าที่จำในเครื่อง + ค่าในโค้ด) = ไม่ยิงเซิร์ฟเวอร์เลย
 */
import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useUserPref } from "@/lib/use-user-pref";
import { parseShortcutSet, pickShortcutSet, shortcutPrefKey, type ShortcutItem, type ShortcutSet } from "@/lib/shortcut-set";
import { scopeForPath, shortcutTeamCacheKey, type ShortcutScope } from "@/lib/shortcut-scopes";

const readLs = (k: string): ShortcutSet | null => {
  try { const raw = localStorage.getItem(k); return raw ? parseShortcutSet(JSON.parse(raw)) : null; } catch { return null; }
};
const noop = () => () => undefined;

/** ทุกปุ่มที่อาจอยู่ในชุด (ของฉัน + ชุดกลาง + ค่าในโค้ด) — ใช้คัดหน้าก่อนยิงเซิร์ฟเวอร์ */
function unionSet(s: ShortcutScope): ShortcutItem[] {
  return [...(readLs(`userpref:${shortcutPrefKey(s.scope)}`)?.items ?? []), ...(readLs(shortcutTeamCacheKey(s.scope))?.items ?? []), ...s.defaults];
}

export function ShortcutBackLink({ variant = "bar" }: { variant?: "bar" | "icon" }) {
  const pathname = usePathname() ?? "";
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const maybe = useMemo(() => (hydrated ? scopeForPath(pathname, unionSet) : null), [pathname, hydrated]);
  if (!maybe) return null;
  return <Confirmed scope={maybe} pathname={pathname} variant={variant} />;
}

function Confirmed({ scope, pathname, variant }: { scope: ShortcutScope; pathname: string; variant: "bar" | "icon" }) {
  const t = useT();
  const [mine] = useUserPref<ShortcutSet | null>(shortcutPrefKey(scope.scope), null, parseShortcutSet);
  const team = readLs(shortcutTeamCacheKey(scope.scope));
  const set = pickShortcutSet(mine, team, scope.defaults).items;
  if (!scopeForPath(pathname, (s) => (s.scope === scope.scope ? set : []))) return null;
  const name = t(scope.label, scope.label_en);
  if (variant === "icon") {
    return (
      <Link href={scope.home} aria-label={t(`กลับ${scope.label}`, `Back to ${scope.label_en}`)} title={name}
        className="p-2 rounded hover:bg-slate-100 text-slate-600 shrink-0"><Icon value="i:arrow-left" /></Link>
    );
  }
  return (
    <Link href={scope.home} title={t(`กลับ${scope.label}`, `Back to ${scope.label_en}`)}
      className="shrink-0 inline-flex items-center gap-1 h-8 px-2.5 mr-1 rounded-md border border-slate-200 bg-white text-sm text-slate-700 hover:bg-slate-50">
      <Icon value="i:arrow-left" /><span className="whitespace-nowrap">{name}</span>
    </Link>
  );
}


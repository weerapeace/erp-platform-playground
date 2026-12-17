"use client";

/**
 * 📱 หน้าแรกของแอปพนักงาน (ของกลาง) — ปุ่มเมนูใหญ่ จัดเป็นหัวข้อ · ค้นหาเมนู · ปักโปรด · TH/EN
 * ใช้ที่: แอปเดี่ยว /app/<key> เมื่อแอปเป็น kind='staff' (app/app/[appKey]/page.tsx)
 *        + ตัวอย่างหน้าจอในตัวช่วยสร้าง (components/staff-app-builder · preview = กดแล้วไม่ไปไหน)
 * ปักโปรด = ต่อคน ตามไปทุกเครื่อง (useUserPref · user_ui_prefs) — ไม่ต้องมีตารางใหม่
 *   ("ใช้ล่าสุด" เอาออกแล้ว 2026-12-17 — เจ้าของบอกดูแล้วงง ปุ่มขึ้นซ้ำ 2 ที่)
 * หน้าตาปุ่ม (เจ้าของเลือกแบบ A กล่องสี 2026-12-17): ไอคอนขาวบนกล่องสี · สี/ท่าขยับ/ไอคอน ตั้งรายปุ่มในตัวช่วยสร้าง (lib/staff-app-look)
 *   เปิดหน้า = ไอคอนเด้งขึ้นทีละปุ่ม · ชี้เมาส์ = ปุ่มลอย + ไอคอนขยับตามท่าที่ตั้ง · มือถือขยับตอนแตะ
 *   ตัวเลขงานค้างเพิ่มขึ้นจากครั้งก่อน = ป้ายเด้งเตือน · เครื่องตั้ง "ลดการเคลื่อนไหว" = นิ่งทั้งหมด
 * ข้อความบนหน้าใช้ i18n กลาง (useT) · ชื่อเมนู/หัวข้อ EN มาจากที่แอดมินตั้งในแอปนี้ (lib/staff-apps)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { useUserPref } from "@/lib/use-user-pref";
import { badgeGrew, DEFAULT_HOVER, iconOnColor, itemColor, type HoverAnim } from "@/lib/staff-app-look";

export type StaffHomeItem = {
  id: string; label: string; section: string; icon: string | null; icon_url?: string | null; badge?: number | null;
  /** สีกล่องไอคอน (#rrggbb) · ว่าง = สีประจำปุ่ม */
  color?: string | null;
  /** ท่าขยับตอนชี้/แตะ · ว่าง = เด้ง */
  hover?: HoverAnim | null;
};

const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, 60) : null);

/** ปักโปรด ของแอปนี้ (ต่อคน) */
export function useStaffAppPrefs(appKey: string) {
  const [favs, setFavs] = useUserPref<string[]>(`staffapp:${appKey}:fav`, [], ids);
  const toggleFav = useCallback((id: string) => setFavs(favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id]), [favs, setFavs]);
  return { favs, toggleFav };
}

const CSS = `
.sah-tile{transition:transform .18s ease,box-shadow .18s ease,border-color .18s ease}
@media (hover:hover){.sah-tile:hover{transform:translateY(-4px);box-shadow:0 8px 18px -8px rgba(15,23,42,.25);border-color:var(--sah-c)}
.sah-tile:hover .sah-ic>span{animation:var(--sah-h) .6s ease}}
.sah-tile:active .sah-ic>span{animation:var(--sah-h) .6s ease}
.sah-ic{animation:sah-pop .5s cubic-bezier(.3,1.5,.5,1) both}
.sah-ic>span{display:inline-flex}
.sah-badge-new{animation:sah-badge 1s ease 3}
@keyframes sah-pop{0%{transform:scale(.4);opacity:0}100%{transform:scale(1);opacity:1}}
@keyframes sah-bounce{0%,100%{transform:translateY(0)}40%{transform:translateY(-7px)}70%{transform:translateY(2px)}}
@keyframes sah-wiggle{0%,100%{transform:rotate(0)}25%{transform:rotate(-14deg)}75%{transform:rotate(14deg)}}
@keyframes sah-spin{to{transform:rotate(360deg)}}
@keyframes sah-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.22)}}
@keyframes sah-badge{0%,100%{transform:scale(1)}30%{transform:scale(1.35)}60%{transform:scale(.92)}}
@media (prefers-reduced-motion: reduce){.sah-root *{animation:none!important;transition:none!important}.sah-tile:hover{transform:none!important}}
`;

/** ไอคอนขาวในกล่องสี (แบบ A) */
function ItemIcon({ it, delay }: { it: StaffHomeItem; delay: number }) {
  return (
    <span className="sah-ic flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-sm" style={{ background: itemColor(it), animationDelay: `${delay}ms` }}>
      <span>
        {it.icon_url
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={`/api/r2-image?key=${encodeURIComponent(it.icon_url)}&w=96`} alt="" className="h-8 w-8 rounded-md bg-white/90 object-contain p-0.5" />
          : <span className="text-[26px] leading-none"><Icon value={iconOnColor(it.icon) ?? "i:file"} /></span>}
      </span>
    </span>
  );
}

const SEEN_KEY = (appKey: string) => `staffapp-badge-seen:${appKey}`;

export function StaffAppHome({ items, onOpen, favs = [], onToggleFav, preview = false, notice, appKey }: {
  items: StaffHomeItem[];
  onOpen: (id: string) => void;
  favs?: string[];
  onToggleFav?: (id: string) => void;
  /** ตัวอย่างในตัวช่วยสร้าง — ซ่อนช่องค้นหา/ปักโปรดที่ไม่มีความหมาย */
  preview?: boolean;
  /** กล่องบนสุด (เช่น ประกาศจากหัวหน้า) */
  notice?: React.ReactNode;
  /** ใช้จำตัวเลขงานค้างที่เห็นครั้งก่อน (ป้ายเด้งเมื่อมีงานเพิ่ม) · ไม่ส่ง = ไม่เด้ง */
  appKey?: string;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const byId = useMemo(() => new Map(items.map((it) => [it.id, it])), [items]);
  const query = q.trim().toLowerCase();
  const shown = query ? items.filter((it) => it.label.toLowerCase().includes(query) || it.section.toLowerCase().includes(query)) : items;
  const groups = useMemo(() => {
    const m = new Map<string, StaffHomeItem[]>();
    for (const it of shown) { const k = it.section || ""; const a = m.get(k) ?? []; a.push(it); m.set(k, a); }
    return [...m.entries()];
  }, [shown]);
  const favItems = favs.map((id) => byId.get(id)).filter(Boolean) as StaffHomeItem[];

  // ป้ายตัวเลขที่ "เพิ่มขึ้น" จากครั้งก่อน → เด้งเตือน 3 ครั้ง แล้วจำค่าล่าสุดไว้ (ต่อเครื่อง)
  const badgeSig = items.map((it) => `${it.id}:${it.badge ?? ""}`).join(",");
  const [grew, setGrew] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!appKey || preview) return;
    let seen: Record<string, number> = {};
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY(appKey)) || "{}") as Record<string, number>; } catch { /* noop */ }
    const next = new Set<string>();
    const store: Record<string, number> = { ...seen };
    for (const it of items) {
      if (it.badge == null) continue;
      if (badgeGrew(seen[it.id], it.badge)) next.add(it.id);
      store[it.id] = Number(it.badge) || 0;
    }
    setGrew(next);
    try { localStorage.setItem(SEEN_KEY(appKey), JSON.stringify(store)); } catch { /* noop */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appKey, preview, badgeSig]);

  let order = 0;
  const card = (it: StaffHomeItem) => {
    const fav = favs.includes(it.id);
    const delay = Math.min(order++, 12) * 45;
    const style = { "--sah-c": itemColor(it), "--sah-h": `sah-${it.hover ?? DEFAULT_HOVER}` } as React.CSSProperties;
    return (
      <div key={it.id} className="relative">
        <button type="button" onClick={() => onOpen(it.id)} style={style}
          className="sah-tile flex min-h-[112px] w-full flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 text-center shadow-sm active:scale-[0.98]">
          <ItemIcon it={it} delay={delay} />
          <span className="line-clamp-2 text-sm font-medium leading-tight text-slate-700">{it.label}</span>
        </button>
        {!!it.badge && it.badge > 0 && (
          <span className={`pointer-events-none absolute right-2 top-2 min-w-[22px] rounded-full bg-rose-500 px-1.5 text-center text-xs font-semibold leading-[22px] text-white ${grew.has(it.id) ? "sah-badge-new" : ""}`}>{it.badge > 99 ? "99+" : it.badge}</span>
        )}
        {!preview && onToggleFav && (
          <button type="button" onClick={() => onToggleFav(it.id)} aria-pressed={fav}
            title={fav ? t("เลิกปักโปรด", "Unpin") : t("ปักโปรด", "Pin to favorites")}
            className={`absolute left-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-full text-sm ${fav ? "text-amber-500" : "text-slate-300 hover:text-slate-500"}`}>
            {fav ? "★" : "☆"}
          </button>
        )}
      </div>
    );
  };
  const grid = (list: StaffHomeItem[]) => <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">{list.map(card)}</div>;
  const head = (txt: string) => <h2 className="mb-2 mt-1 px-0.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{txt}</h2>;

  return (
    <div className="sah-root flex-1 overflow-y-auto bg-slate-50">
      <style>{CSS}</style>
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-4 sm:py-6">
        {notice}
        {!preview && items.length > 6 && (
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} type="search"
              placeholder={t("ค้นหาเมนูในแอปนี้…", "Search menus in this app…")}
              className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100" />
          </div>
        )}
        {!query && favItems.length > 0 && <section>{head(`★ ${t("โปรด", "Favorites")}`)}{grid(favItems)}</section>}
        {groups.map(([sec, list]) => (
          <section key={sec || "_"}>{(sec || groups.length > 1) && head(sec || t("ทั่วไป", "General"))}{grid(list)}</section>
        ))}
        {shown.length === 0 && (
          <div className="py-12 text-center text-sm text-slate-500">
            {query ? t("ไม่พบเมนูที่ค้นหา — ลองคำอื่น", "No menu matches — try another word") : t("แอปนี้ยังไม่มีเมนูที่คุณเปิดได้", "No menus available to you in this app yet")}
          </div>
        )}
      </div>
    </div>
  );
}

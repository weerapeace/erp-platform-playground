"use client";

/**
 * 🛠 หน้าแรกแอดมิน (/admin) — รวมทุกหน้าจัดการ/ตั้งค่า แบ่งกลุ่ม + ค้นหา + ปักหมุด + ใช้ล่าสุด
 * (เจ้าของเลือกแบบ A 2026-12-02: เมนูข้างแบ่งกลุ่ม + หน้าแรกแอดมิน)
 *
 * รายการหน้า = เมนูของแอป "ตั้งค่า" ตัวเดียวกับเมนูข้าง (lib/admin-hub · ไม่มีทะเบียนแยก)
 *   → เพิ่ม/ย้ายกลุ่ม/เรียง/ซ่อน/ลบ(ถังขยะ) ทำที่ จัดการเมนู (/admin/menu) แล้วหน้านี้เปลี่ยนตาม
 * สิทธิ์: เข้าหน้านี้ได้ต้องมี app.settings · แต่ละเมนูกรองสิทธิ์/คนเห็นเหมือนเมนูข้าง (visibleAppMenus)
 * ปักหมุด/ใช้ล่าสุด = เก็บในเครื่องผู้ใช้ (lib/recent-picks · RECENT_KEYS.adminPages)
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { cachedGetJson } from "@/lib/shell-cache";
import { visibleAppMenus, type OrbitMenuRow } from "@/lib/app-orbit";
import { ADMIN_APP_KEY, groupAdminMenus, searchAdminGroups, type HubMenu, type HubSectionMeta } from "@/lib/admin-hub";
import { RECENT_KEYS, useRecentPicks } from "@/lib/recent-picks";

type Pick = { id: string; label: string; icon: string | null };
type SectionRow = HubSectionMeta & { app_key: string };

export default function AdminHubPage() {
  const { can, user, permsReady } = useAuth();
  const allowed = can("app.settings");
  const [rows, setRows] = useState<OrbitMenuRow[] | null>(null);
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [showLegacy, setShowLegacy] = useState(false);
  const { recent, favs, remember, toggle } = useRecentPicks<Pick>(RECENT_KEYS.adminPages);

  const load = () => {
    setErr(null);
    Promise.all([
      cachedGetJson<{ data?: OrbitMenuRow[] }>("/api/menu"),
      cachedGetJson<{ data?: SectionRow[] }>("/api/menu/sections").catch(() => ({ data: [] as SectionRow[] })),
    ]).then(([m, s]) => {
      setRows(Array.isArray(m.data) ? m.data : []);
      setSections(Array.isArray(s.data) ? s.data : []);
    }).catch(() => setErr("โหลดรายการหน้าแอดมินไม่สำเร็จ"));
  };
  useEffect(() => { if (allowed) load(); }, [allowed]);

  const groups = useMemo(() => {
    if (!rows) return [];
    const menus = visibleAppMenus(rows, ADMIN_APP_KEY, { can: (p) => can(p as Parameters<typeof can>[0]), user }) as HubMenu[];
    return groupAdminMenus(menus, sections.filter((s) => s.app_key === ADMIN_APP_KEY));
  }, [rows, sections, can, user]);
  const shown = useMemo(() => searchAdminGroups(groups, q), [groups, q]);
  const visibleHrefs = useMemo(() => new Set(groups.flatMap((g) => g.items.map((i) => i.href))), [groups]);
  const searching = q.trim().length > 0;
  const favSet = new Set(favs.map((f) => f.id));

  if (permsReady && !allowed) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  const open = (m: HubMenu) => remember({ id: m.href, label: m.label, icon: m.icon });
  const quick = [...favs, ...recent.filter((r) => !favSet.has(r.id))].filter((p) => visibleHrefs.has(p.id)).slice(0, 8);

  return (
    <PlaygroundShell>
      <div className="max-w-6xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-slate-800 flex items-center gap-2"><Icon value="i:settings" /> แอดมิน</h1>
            <p className="text-sm text-slate-500 mt-0.5">รวมทุกหน้าจัดการระบบ แบ่งเป็นกลุ่ม · ค้นหาได้ · กดดาวเพื่อปักหมุดไว้บนสุด</p>
          </div>
          {can("admin.users") && (
            <Link href="/admin/menu" className="text-sm px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5">
              <Icon value="i:arrows-sort" /> จัดกลุ่ม / เรียง / ซ่อนเมนู
            </Link>
          )}
        </div>

        <input value={q} onChange={(e) => setQ(e.target.value)} autoFocus
          placeholder="ค้นหาหน้าแอดมิน เช่น LINE · สิทธิ์ · เลขที่เอกสาร · deploy"
          className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-200" />

        {err ? <ErrorState title={err} onRetry={load} />
          : !rows ? <LoadingState variant="cards" rows={6} />
          : groups.length === 0 ? <EmptyState title="ยังไม่มีหน้าแอดมินที่คุณเข้าได้" hint="ให้แอดมินเพิ่มเมนูเข้าแอป ตั้งค่า ที่หน้าจัดการเมนู" />
          : <>
            {!searching && quick.length > 0 && (
              <section>
                <div className="text-xs text-slate-500 mb-1.5 flex items-center gap-1"><Icon value="i:pin" /> ปักหมุด / ใช้ล่าสุด</div>
                <div className="flex flex-wrap gap-2">
                  {quick.map((p) => (
                    <Link key={p.id} href={p.id} onClick={() => remember(p)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 hover:border-blue-300 hover:bg-blue-50">
                      <Icon value={p.icon} /> {p.label}
                      {favSet.has(p.id) && <Icon value="i:star#f59e0b" size={12} />}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {shown.length === 0 ? (
              <EmptyState title="ไม่พบหน้าที่ค้นหา" hint="ลองคำอื่น หรือพิมพ์บางส่วนของชื่อ" onClearFilters={() => setQ("")} />
            ) : (
              <div className="grid gap-3 grid-cols-1 md:grid-cols-2 xl:grid-cols-3 items-start">
                {shown.map((g) => {
                  const folded = g.legacy && !showLegacy && !searching;
                  return (
                    <section key={g.name} className={`rounded-xl border bg-white p-3 ${g.legacy ? "border-dashed border-slate-300" : "border-slate-200"}`}>
                      <button type="button" disabled={!g.legacy || searching} onClick={() => setShowLegacy((v) => !v)}
                        className="w-full flex items-center gap-2 text-sm font-semibold text-slate-700 mb-1 disabled:cursor-default">
                        {g.icon && <Icon value={g.icon} />}
                        <span className="flex-1 text-left">{g.name}</span>
                        <span className="text-xs font-normal text-slate-400">{g.items.length}</span>
                        {g.legacy && !searching && <Icon value={folded ? "i:chevron-down" : "i:chevron-up"} />}
                      </button>
                      {!folded && (
                        <ul className="space-y-0.5">
                          {g.items.map((m) => (
                            <li key={m.href} className="group flex items-center gap-1 rounded-lg hover:bg-slate-50">
                              <Link href={m.href} onClick={() => open(m)} className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 text-sm text-slate-700">
                                <span className="text-base leading-none text-slate-500"><Icon value={m.icon} /></span>
                                <span className="truncate">{m.label}</span>
                              </Link>
                              <button type="button" onClick={() => toggle({ id: m.href, label: m.label, icon: m.icon })}
                                title={favSet.has(m.href) ? "เลิกปักหมุด" : "ปักหมุดไว้บนสุด"} aria-label={favSet.has(m.href) ? "เลิกปักหมุด" : "ปักหมุด"}
                                className={`px-2 py-1.5 ${favSet.has(m.href) ? "opacity-100" : "opacity-40 sm:opacity-0 group-hover:opacity-60"}`}>
                                <Icon value={favSet.has(m.href) ? "i:star#f59e0b" : "i:star"} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </>}
      </div>
    </PlaygroundShell>
  );
}

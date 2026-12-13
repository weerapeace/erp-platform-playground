"use client";
/**
 * 🧩 โหมดง่าย ของหน้าดีไซน์แดชบอร์ด (เจ้าของเลือก 2026-12-11) — สำหรับพนักงาน
 *   รายการการ์ดงาน (รูป · ชื่อ · แบรนด์ · สถานะ · วันส่ง) + ค้นหา + แถวโลโก้แบรนด์ (กดกรอง · 2026-12-13 แทนดรอปดาวน์) + ตัวกรอง 4 ปุ่ม + ปุ่ม "+ งานใหม่" ใหญ่
 *   ซ่อน: แคนวาส/ไอเดีย/ปฏิทิน · ตั้งค่าแบรนด์/คอลัมน์/สถานะ/การ์ด · ตัวกรองเยอะ · โหมดเลือกหลายใบ · ธีม
 *   แยกงานตามสถานะเหมือนบอร์ดโหมดเต็ม (2026-12-13): PC = คอลัมน์ต่อสถานะ · มือถือ = แถบสถานะสี (ScrollTabs) กดทีละสถานะ + ปัดซ้าย-ขวา
 *     ซ่อนสถานะที่ไม่มีงาน · ไม่มีลากย้ายสถานะ (กันพลาด — เปลี่ยนสถานะในใบงาน)
 *   กดการ์ด = เปิดใบงาน (ป๊อปเดิม · ในโหมดง่ายเป็นขั้น ๆ) · ข้อมูลชุดเดียวกับโหมดเต็ม
 *   ปุ่ม "จากไลน์ (n)" = กล่องงานจากไลน์ (ป๊อปเตือนอยู่หน้าแม่) · ของกลาง: Icon · useT · dashboard-helpers (CardDue · sheetCoverUrl · daysUntil · isUrgent)
 */
import { useMemo, useRef, useState, type TouchEvent } from "react";
import { ScrollTabs } from "@/components/scroll-tabs";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import type { DesignSheetListItem } from "@/app/api/design-sheets/route";
import type { StatusMeta } from "@/lib/design-sheets-meta";
import { CardDue, LoadingCard, DEFAULT_BRAND_COLOR, brandKeyOf, brandNameOf, daysUntil, isUrgent, safeColor, sheetCoverUrl } from "./dashboard-helpers";
import { useDesignBasicMode } from "@/lib/design-basic-mode";
import { BasicModeAdminButton } from "./basic-mode-settings";
import { LineInboxButton } from "./line-inbox-button";

/** ปุ่มสลับ "โหมดง่าย / โหมดเต็ม" — ใช้ทั้งหัวแดชบอร์ด (ทั้ง 2 โหมด) และหัวใบงาน
 *  ถูกบังคับโหมดง่าย (สิทธิ์ design.basic_only) → โชว์ป้าย "โหมดง่าย" ล็อกไว้แทนปุ่มสลับ */
export function BasicModeToggle({ basic, onChange, compact = false }: { basic: boolean; onChange: (v: boolean) => void; compact?: boolean }) {
  const t = useT();
  const { forced } = useDesignBasicMode();
  if (forced) return (
    <span title={t("ผู้ดูแลตั้งให้ตำแหน่งนี้ใช้โหมดง่าย", "Your admin set this role to Basic mode")}
      className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-500">
      <Icon name="lock" size={13} /> {!compact && t("โหมดง่าย", "Basic")}
    </span>
  );
  return (
    <div role="group" aria-label={t("โหมดหน้าจอ", "Screen mode")} className="inline-flex h-9 shrink-0 items-center rounded-md border border-slate-200 bg-white p-0.5 text-xs shadow-sm">
      {([[true, t("โหมดง่าย", "Basic")], [false, t("โหมดเต็ม", "Full")]] as const).map(([v, label]) => (
        <button key={String(v)} type="button" aria-pressed={basic === v} onClick={() => { if (basic !== v) onChange(v); }}
          title={v ? t("หน้าจอแบบง่าย: เฉพาะปุ่มที่ใช้บ่อย", "Simple screen: only the common actions") : t("หน้าจอเต็ม: ทุกเครื่องมือ", "Full screen: every tool")}
          className={`h-full rounded px-2.5 font-medium ${basic === v ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-50"} ${compact ? "px-2" : ""}`}>{label}</button>
      ))}
    </div>
  );
}

type Filter = "active" | "soon" | "overdue" | "closed";

export function BasicDashboard({ sheets, statusMeta, loading, error, isPhone, onOpen, onAdd, basic, onModeChange, onRefresh, brandLogos = {}, lineInboxCount, onOpenLineInbox }: {
  sheets: DesignSheetListItem[]; statusMeta: StatusMeta; loading: boolean; error: string | null; isPhone: boolean;
  brandLogos?: Record<string, string>;   // brand id → R2 key โลโก้ (จาก /api/brands — ชุดเดียวกับโหมดเต็ม)
  onOpen: (id: string) => void; onAdd: () => void; basic: boolean; onModeChange: (v: boolean) => void; onRefresh: () => void;
  /** ปุ่ม "จากไลน์ (n)" (คนที่เปิดใบงานได้) — ไม่ส่ง = ไม่โชว์ (เจ้าของเลือก 2026-12-13) */
  lineInboxCount?: number; onOpenLineInbox?: () => void;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [brand, setBrand] = useState("");
  const [filter, setFilter] = useState<Filter>("active");

  // แถวโลโก้แบรนด์: เรียงตามจำนวนงานที่เดินอยู่ (มาก → น้อย) แล้วตามชื่อ
  const brands = useMemo(() => {
    const m = new Map<string, { key: string; id: string | null; name: string; color: string; active: number }>();
    for (const s of sheets) {
      const k = brandKeyOf(s);
      const b = m.get(k) ?? { key: k, id: s.brand_id, name: brandNameOf(s), color: safeColor(s.brand_color), active: 0 };
      if (!statusMeta.finished.has(s.status)) b.active += 1;
      m.set(k, b);
    }
    return [...m.values()].sort((a, b) => b.active - a.active || a.name.localeCompare(b.name, "th"));
  }, [sheets, statusMeta]);
  const brandMark = (b: { id: string | null; name: string; color: string } | null, on: boolean) => {
    const logo = b?.id ? brandLogos[b.id] : undefined;
    const ring = on ? "border-2 border-blue-500" : "border border-slate-200";
    if (!b) return <span className={`flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-500 ${ring}`}><Icon name="layout-grid" size={18} /></span>;
    return logo
      ? <img src={`/api/r2-image?key=${encodeURIComponent(logo)}`} alt="" loading="lazy" className={`h-10 w-10 rounded-xl bg-white object-contain p-0.5 ${ring}`} />
      : <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-[11px] font-semibold text-white ${ring}`} style={{ backgroundColor: b.color }}>{b.name.slice(0, 2).toUpperCase()}</span>;
  };

  const scoped = useMemo(() => {
    const k = q.trim().toLowerCase();
    return sheets.filter((s) => (!brand || brandKeyOf(s) === brand) && (!k || `${s.code} ${s.name} ${s.brand_name ?? ""}`.toLowerCase().includes(k)));
  }, [sheets, q, brand]);

  const pass = (s: DesignSheetListItem, f: Filter) => {
    const done = statusMeta.finished.has(s.status);
    if (f === "closed") return done;
    if (done) return false;
    if (f === "soon") return isUrgent(s, statusMeta) && (daysUntil(s.deadline) ?? -1) >= 0;
    if (f === "overdue") return (daysUntil(s.deadline) ?? 0) < 0;
    return true;
  };
  const counts = useMemo(() => ({
    active: scoped.filter((s) => pass(s, "active")).length, soon: scoped.filter((s) => pass(s, "soon")).length,
    overdue: scoped.filter((s) => pass(s, "overdue")).length, closed: scoped.filter((s) => pass(s, "closed")).length,
  }), [scoped, statusMeta]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => scoped.filter((s) => pass(s, filter))
    .sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || b.updated_at.localeCompare(a.updated_at)),
  [scoped, filter, statusMeta]); // eslint-disable-line react-hooks/exhaustive-deps

  // แยกตามสถานะ: ลำดับเดียวกับคอลัมน์โหมดเต็ม (statusMeta.opts) · สถานะที่ไม่รู้จักต่อท้าย · ไม่มีงาน = ไม่โชว์
  const groups = useMemo(() => {
    const by = new Map<string, DesignSheetListItem[]>();
    for (const s of list) { const a = by.get(s.status) ?? []; a.push(s); by.set(s.status, a); }
    const order = [...statusMeta.opts.map(([k]) => k), ...[...by.keys()].filter((k) => !statusMeta.opts.some(([o]) => o === k))];
    return order.filter((k) => by.has(k)).map((k) => ({ key: k, label: statusMeta.map[k]?.label ?? k, color: statusMeta.colorHex[k] ?? DEFAULT_BRAND_COLOR, items: by.get(k)! }));
  }, [list, statusMeta]);
  const [phoneStatus, setPhoneStatus] = useState<string | null>(null);
  const phoneIdx = Math.max(0, groups.findIndex((g) => g.key === phoneStatus));
  const phoneGroup = groups[phoneIdx];
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const onSwipeEnd = (e: TouchEvent) => {
    const st = swipe.current; swipe.current = null;
    if (!st) return;
    const dx = e.changedTouches[0].clientX - st.x, dy = e.changedTouches[0].clientY - st.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const next = groups[phoneIdx + (dx < 0 ? 1 : -1)];
    if (next) setPhoneStatus(next.key);
  };

  const card = (s: DesignSheetListItem, showStatus: boolean) => {
    const cover = sheetCoverUrl(s);
    const st = statusMeta.map[s.status];
    return (
      <button key={s.id} type="button" onClick={() => onOpen(s.id)}
        className="flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-sm hover:border-blue-300 hover:shadow">
        <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 text-slate-300 h-14 w-14`}>
          {cover ? <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Icon name="photo" size={22} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-800">{s.name}</div>
          <div className="truncate text-[11px] text-slate-500">{brandNameOf(s)} · {s.code}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {showStatus && <span className={`rounded-full px-1.5 py-px text-[10px] font-medium ${st?.cls ?? "bg-slate-100 text-slate-600"}`}>{st?.label ?? s.status}</span>}
            <CardDue sheet={s} statusMeta={statusMeta} />
          </div>
        </div>
        {isPhone && <Icon name="chevron-right" className="shrink-0 text-slate-300" />}
      </button>
    );
  };

  const chips: [Filter, string][] = [
    ["active", t("กำลังทำ", "In progress")], ["soon", t("ใกล้ครบ", "Due soon")], ["overdue", t("เลยกำหนด", "Overdue")], ["closed", t("เสร็จแล้ว", "Done")],
  ];

  return (
    <div className={`mx-auto w-full ${isPhone ? "px-3 py-3 pb-24" : "max-w-[1600px] px-6 py-5"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="truncate text-lg font-semibold text-slate-900">{t("งานออกแบบ", "Design jobs")}</h1>
          <p className="truncate text-xs text-slate-500">{counts.active} {t("งานเดินอยู่", "active")}{counts.soon + counts.overdue > 0 ? <> · <span className="text-rose-600">{counts.soon + counts.overdue} {t("ต้องรีบ", "need attention")}</span></> : null}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <BasicModeAdminButton compact={isPhone} />
          <BasicModeToggle basic={basic} onChange={onModeChange} compact={isPhone} />
          {onOpenLineInbox && <LineInboxButton count={lineInboxCount ?? 0} onClick={onOpenLineInbox} className={isPhone ? "px-2" : "h-10"} />}
          {!isPhone && (
            <button type="button" onClick={onAdd} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm hover:bg-slate-800">
              <Icon name="plus" /> {t("งานใหม่", "New job")}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่องาน / รหัส / แบรนด์", "Search job name / code / brand")}
            className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 text-sm outline-none focus:border-blue-400" />
        </div>
        <button type="button" onClick={onRefresh} title={t("รีเฟรช", "Refresh")} aria-label={t("รีเฟรช", "Refresh")}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50"><Icon value="i:refresh" /></button>
      </div>

      {brands.length > 1 && (
        <div role="group" aria-label={t("แบรนด์", "Brand")} className="mt-2 flex gap-1 overflow-x-auto pb-1">
          {[null, ...brands].map((b) => {
            const on = b ? brand === b.key : !brand;
            return (
              <button key={b?.key ?? "__all__"} type="button" aria-pressed={on} title={b ? b.name : t("ทุกแบรนด์", "All brands")}
                onClick={() => setBrand(b && brand !== b.key ? b.key : "")}
                className="flex w-[60px] shrink-0 flex-col items-center gap-1 rounded-lg py-1 hover:bg-slate-50">
                {brandMark(b, on)}
                <span className={`w-full truncate text-center text-[11px] leading-tight ${on ? "font-semibold text-blue-700" : "text-slate-500"}`}>{b ? b.name : t("ทั้งหมด", "All")}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
        {chips.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
            className={`h-8 shrink-0 rounded-full border px-3 text-[13px] ${filter === k ? "border-blue-300 bg-blue-50 font-semibold text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}
              ${k === "overdue" && counts.overdue > 0 && filter !== k ? "text-rose-600" : ""}`}>
            {label} <span className="tabular-nums opacity-70">{counts[k]}</span>
          </button>
        ))}
      </div>

      {error && <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{t("โหลดข้อมูลไม่สำเร็จ", "Couldn't load data")}: {error}</div>}

      {loading && sheets.length === 0 ? (
        <div className={`mt-3 grid gap-2 ${isPhone ? "grid-cols-1" : "grid-cols-3"}`}>{Array.from({ length: 3 }).map((_, i) => <LoadingCard key={i} />)}</div>
      ) : list.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-slate-200 bg-white py-10 text-center text-sm text-slate-500">
          {q || brand ? t("ไม่พบงาน ลองเปลี่ยนคำค้นหรือแบรนด์", "No jobs found. Try another search or brand.") : t("ยังไม่มีงานในกลุ่มนี้", "No jobs in this group yet")}
          <div className="mt-3"><button type="button" onClick={onAdd} className="h-9 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white">+ {t("งานใหม่", "New job")}</button></div>
        </div>
      ) : isPhone ? (
        <div className="mt-3">
          <ScrollTabs variant="color" activeKey={phoneGroup?.key} onChange={setPhoneStatus} ariaLabel={t("สถานะ", "Status")}
            items={groups.map((g) => ({ key: g.key, label: g.label, count: g.items.length, color: g.color }))} />
          <div className="mt-2 flex flex-col gap-2" onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }} onTouchEnd={onSwipeEnd}>
            {phoneGroup?.items.map((s) => card(s, false))}
          </div>
          {groups.length > 1 && <p className="mt-3 text-center text-[11px] text-slate-400">{t("ปัดซ้าย-ขวาตรงรายการ = ดูสถานะถัดไป", "Swipe the list left/right to see the next status")}</p>}
        </div>
      ) : (
        <div className="mt-3 flex items-start gap-3 overflow-x-auto pb-2">
          {groups.map((g) => (
            <section key={g.key} className="flex w-[280px] shrink-0 flex-col gap-2 rounded-xl bg-slate-50 p-2">
              <h2 className="flex items-center gap-1.5 px-1 text-[13px] font-semibold text-slate-700">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: g.color }} />
                <span className="truncate">{g.label}</span>
                <span className="font-normal tabular-nums text-slate-400">{g.items.length}</span>
              </h2>
              {g.items.map((s) => card(s, false))}
            </section>
          ))}
        </div>
      )}

      {isPhone && (
        <button type="button" onClick={onAdd} className="fixed bottom-5 left-4 right-4 z-[60] flex h-12 items-center justify-center gap-1.5 rounded-xl bg-slate-900 text-base font-semibold text-white shadow-lg shadow-slate-900/30 active:scale-[0.99]">
          <Icon name="plus" /> {t("งานใหม่", "New job")}
        </button>
      )}
    </div>
  );
}

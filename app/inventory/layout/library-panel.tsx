"use client";

/**
 * แผงคลังวัตถุ 3 โหมด ของผังคลัง 3D (เจ้าของเลือก 2026-12-10 "คลังวัตถุแบบใหม่ รอบ 2 · แบบ AB")
 *   คลังวัตถุ / ประตู·หน้าต่าง / ไฟ — แต่ละโหมดมีแถบหมวด · ค้นหาไทย+อังกฤษ · ใช้ล่าสุด · รายการโปรด (ติดดาว จำต่อคน ตามไปทุกเครื่อง)
 * ของชิ้นไหนอยู่หมวดไหน = lib/warehouse-library.ts (แผงนี้แค่วาด) · การวางของ = api.hold เดิม (หยิบ → คลิกพื้น)
 * PC 3 คอลัมน์ · มือถือ (แผงล่างที่ลากขยายได้) 4 คอลัมน์
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLibThumb, libEntryObject, libThumbKey } from "@/components/warehouse-3d/lib-thumbs";
import { loadThree, type Three } from "@/lib/three-loader";
import { useAuth } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { ScrollTabRow, ScrollTabs } from "@/components/scroll-tabs";
import { useT } from "@/components/i18n";
import { useUserPref } from "@/lib/use-user-pref";
import { PartGlyph } from "./part-style-glyph";
import type { EditApi, HoldSpec } from "./panels";
import type { PlanData } from "@/lib/shop-planner";
import nextDynamic from "next/dynamic";
import { loadModels3d, useSignedRefs } from "@/components/model-library/shared";
import { ModelThumb } from "@/components/model-library/card";
import type { Model3d } from "@/lib/models3d";
const ModelPicker = nextDynamic(() => import("@/components/model-library/picker").then((m) => m.ModelPicker), { ssr: false });
// ตัวดูหมุนได้ของคลังโมเดลกลาง — โหลดตอนชี้ค้างครั้งแรกเท่านั้น · ใช้ตัวเดียวทั้งแผง
const ModelViewer = nextDynamic(() => import("@/components/model-library/model-viewer").then((m) => m.ModelViewer), { ssr: false });
type Peek = { e: LibEntry; label: string; x: number; y: number };
import { useToast } from "@/components/toast";
import {
  libraryEntries, libraryCats, searchLibrary, pushLibRecent, toggleLibFav, parseIdList, isLibMode, LIB_CATS, modelEntry, planEntry, planToGroup,
  type LibEntry, type LibMode,
} from "@/lib/warehouse-library";
import { presetToGroup } from "@/lib/warehouse-presets";

const MODE_LABEL: Record<LibMode, [string, string, string]> = {
  obj: ["คลังวัตถุ", "Objects", "box"],
  open: ["ประตู·หน้าต่าง", "Doors · windows", "door"],
  light: ["ไฟ", "Lights", "bulb"],
};

/** โหมดที่เปิดอยู่ (จำต่อคน) — แถบหมวดบนสุดของแผงจัดผังก็สลับโหมดได้ */
export function useLibMode(): [LibMode, (m: LibMode) => void] {
  return useUserPref<LibMode>("warehouse3d_lib_mode", "obj", (v) => (isLibMode(v) ? v : null));
}

const toHold = (e: LibEntry, name?: string): HoldSpec | null =>
  e.act.t === "item" ? { kind: "item", key: e.act.kind, over: e.act.over, name } : e.act.t === "part" ? { kind: "part", key: e.act.kind, style: e.act.style } : null;

/** ผังร้านที่บันทึกไว้ในแอปจัดร้าน (หมวด "แผนร้านทั้งชุด") — รายการเบา ๆ ไม่มีผังเต็ม · ผังเต็มโหลดตอนกด */
function useShopPlans(on: boolean): LibEntry[] {
  const [list, setList] = useState<LibEntry[]>([]);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    apiFetch("/api/shop-planner").then((r) => (r.ok ? r.json() : null)).then((j: { data?: { id: string; name: string; item_count?: number; total_price?: number }[] } | null) => {
      if (alive && Array.isArray(j?.data)) setList(j!.data.filter((p) => p.id && p.name && (p.item_count ?? 1) > 0).map(planEntry));
    }).catch(() => { /* ไม่มีสิทธิ์/เน็ตหลุด = ไม่มีหมวดนี้ */ });
    return () => { alive = false; };
  }, [on]);
  return list;
}

/** คลังโมเดลของแอปจัดร้าน (หมวด "โมเดลของฉัน") — โหลดเฉพาะคนที่มีสิทธิ์แอปจัดร้าน และเปิดโหมดคลังวัตถุ */
/** คลังโมเดล 3D กลาง (/api/models3d · สิทธิ์ models3d.view) — หมวด "โมเดลของฉัน" + ราคาโมเดลในการ์ดงบ (ราคามาเฉพาะคนมีสิทธิ์) */
export function useShopModels(on: boolean): LibEntry[] {
  const [list, setList] = useState<LibEntry[]>([]);
  useEffect(() => {
    if (!on) return;
    let alive = true;
    void loadModels3d().then((rows) => {
      if (alive && rows) setList(rows.filter((m) => m.model_ref && m.name).map((m) => modelEntry(m)));
    }).catch(() => { /* ไม่มีสิทธิ์/เน็ตหลุด = ไม่มีหมวดนี้ */ });
    return () => { alive = false; };
  }, [on]);
  return list;
}

export function LibraryPanel({ api, mode, onMode, counts }: { api: EditApi; mode: LibMode; onMode: (m: LibMode) => void; counts: Record<LibMode, number> }) {
  const t = useT();
  const [peek, setPeek] = useState<Peek | null>(null);   // ชี้ค้าง/กดค้างการ์ด = ดูโมเดลหมุน (ตัวดูเดียวทั้งแผง)
  const { can, permsReady } = useAuth();
  const shopOk = permsReady && can("shop_planner.view");
  const m3dOk = permsReady && (can("models3d.view") || shopOk);
  const models = useShopModels(m3dOk && mode === "obj");
  const [pickerOpen, setPickerOpen] = useState(false);
  const placeModel = (m: Model3d) => { const e = modelEntry(m); setRecent(pushLibRecent(recent, e.id)); const h = toHold(e, t(m.name, m.name_en || m.name)); if (h) api.hold(h); };
  const plans = useShopPlans(shopOk && mode === "obj");
  const all = useMemo(() => libraryEntries([...models, ...plans]), [models, plans]);
  const toast = useToast();
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const holdPlan = async (e: LibEntry, id: string) => {
    // ผังเต็มโหลดตอนกด → แปลงเป็นกลุ่ม → ถือไปวาง
    setLoadingPlan(e.id);
    try {
      const r = await apiFetch(`/api/shop-planner/${id}`);
      const j = (await r.json().catch(() => null)) as { data?: { id: string; name: string; data: PlanData | null }; error?: string } | null;
      if (!r.ok || !j?.data) { toast.error(j?.error || t("เปิดผังร้านไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't open the shop plan — try again")); return; }
      const g = planToGroup(j.data);
      if (!g) { toast.warning(t("ผังนี้ยังไม่มีของ — ไปวางของในแอปจัดร้านก่อน", "This plan has no items yet")); return; }
      api.hold({ kind: "group", g, id: e.id });
    } catch { toast.error(t("เน็ตหลุด — เปิดผังร้านไม่สำเร็จ", "Network error — couldn't open the plan")); }
    finally { setLoadingPlan(null); }
  };
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [recent, setRecent] = useUserPref<string[]>("warehouse3d_lib_recent", [], parseIdList);
  const [favs, setFavs] = useUserPref<string[]>("warehouse3d_lib_favs", [], parseIdList);

  const inMode = all.filter((e) => e.mode === mode);
  const byId = new Map(all.map((e) => [e.id, e]));
  const favList = favs.map((id) => byId.get(id)).filter((e): e is LibEntry => !!e && e.mode === mode);
  const recentList = recent.map((id) => byId.get(id)).filter((e): e is LibEntry => !!e && e.mode === mode);
  const cats = libraryCats(mode, all);
  const curCat = cat === "fav" && !favList.length ? "all" : cat === "recent" && !recentList.length ? "all" : cat !== "all" && cat !== "fav" && cat !== "recent" && !cats.some((c) => c.key === cat) ? "all" : cat;
  const searching = q.trim().length > 0;
  const shown = searching ? searchLibrary(inMode, q) : curCat === "fav" ? favList : curCat === "recent" ? recentList : curCat === "all" ? inMode : inMode.filter((e) => e.cat === curCat);
  const mThumbs = useSignedRefs(shown.map((e) => e.model?.thumb_ref ?? "").filter(Boolean));   // รูปตัวอย่างโมเดลของฉัน (ขอลิงก์ทีเดียวทั้งหน้าจอ)
  const elsewhere = searching ? searchLibrary(all.filter((e) => e.mode !== mode), q) : [];

  const pick = (e: LibEntry) => {
    setRecent(pushLibRecent(recent, e.id));
    if (e.act.t === "wallStyle") { api.setWallStyle(e.act.style); return; }
    if (e.act.t === "preset") {
      if (api.held === e.id) { api.hold(null); return; }
      const g = presetToGroup(e.act.key, t);
      if (g) api.hold({ kind: "group", g, id: e.id });
      return;
    }
    if (e.act.t === "plan") { if (api.held === e.id) api.hold(null); else if (!loadingPlan) void holdPlan(e, e.act.id); return; }
    const h = toHold(e, t(e.th, e.en));
    if (h) api.hold(h);
  };
  const isOn = (e: LibEntry) => (e.act.t === "wallStyle" ? api.wallStyle === e.act.style : api.held === e.id);
  const catName = (k: string) => { const c = LIB_CATS.find((x) => x.key === k); return c ? t(c.th, c.en) : k; };

  const chips: { key: string; label: string; icon?: string }[] = [
    ...(favList.length ? [{ key: "fav", label: t(`โปรด ${favList.length}`, `Favourites ${favList.length}`), icon: "star" }] : []),
    ...(recentList.length ? [{ key: "recent", label: t("ล่าสุด", "Recent"), icon: "clock" }] : []),
    { key: "all", label: t("ทั้งหมด", "All") },
    ...cats.map((c) => ({ key: c.key, label: t(c.th, c.en), icon: c.icon })),
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3">
      <ScrollTabs fill activeKey={mode} onChange={(k) => { if (isLibMode(k)) { onMode(k); setCat("all"); } }} ariaLabel={t("โหมดคลังวัตถุ", "Library mode")}
        items={(["obj", "open", "light"] as LibMode[]).map((m) => ({ key: m, label: t(MODE_LABEL[m][0], MODE_LABEL[m][1]), icon: MODE_LABEL[m][2], count: counts[m] || null }))} />

      <div className="relative mt-2">
        <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" size={15} /></span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นหา เช่น ตู้ / locker / ประตู", "Search e.g. cabinet / ตู้ / door")}
          className="h-8 w-full rounded-lg border border-slate-200 pl-7 pr-7 text-sm outline-none focus:border-blue-400" aria-label={t("ค้นหาในคลังวัตถุ", "Search the library")} />
        {searching && <button type="button" onClick={() => setQ("")} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700" aria-label={t("ล้างคำค้น", "Clear search")}><Icon name="x" size={15} /></button>}
      </div>

      {!searching && (
        <ScrollTabRow activeKey={curCat} className="mt-2 pb-1" role="tablist" ariaLabel={t("หมวด", "Categories")}>
          {chips.map((c) => (
            <button key={c.key} type="button" role="tab" data-tab-key={c.key} aria-selected={curCat === c.key} onClick={() => setCat(c.key)}
              className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs ${curCat === c.key ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-violet-300"}`}>
              {c.icon && <Icon name={c.icon} size={13} />}{c.label}
            </button>
          ))}
        </ScrollTabRow>
      )}

      <p className="mb-1.5 mt-1 text-[11px] leading-snug text-slate-500">
        {mode === "obj" && t("แตะ (หรือกดค้างลากออกมา) → คลิกพื้นตรงที่จะวาง · R หมุน · Shift วางต่อ · Esc ยกเลิก · ของชิ้นเล็กวางบนโต๊ะได้ · ☆ = ติดดาวไว้ใช้บ่อย",
          "Tap (or press-and-drag out) → click the floor to place · R rotate · Shift keep placing · Esc cancel · small things sit on desks · ☆ = favourite")}
        {mode === "open" && t("ประตู/หน้าต่าง: เลื่อนไปที่ผนัง ดูดติดเอง → คลิกวาง · ผนังพิเศษ = แบบผนังที่จะวาด (W) · บันไดเชื่อมชั้นบนให้เอง",
          "Doors/windows snap to the nearest wall → click to place · special walls = style for the wall tool (W) · stairs link to the floor above")}
        {mode === "light" && t("โคมติดเพดานเอง ไม่กันพื้น · เลือกโคมแล้วตั้งวัตต์/สีแสง/สวิตช์ได้ · เปิดแผง \"แสง\" เพื่อดูแสงจริง",
          "Lamps mount on the ceiling and don't block the floor · set watts / colour / switch after placing · open the Light panel to preview")}
      </p>

      {!searching && m3dOk && curCat === "mymodel" && (
        <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <button type="button" onClick={() => setPickerOpen(true)} className="inline-flex items-center gap-1 rounded-md border border-indigo-200 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50"><Icon name="cube" size={12} />{t("เปิดคลังโมเดล 3D", "Open 3D model library")}</button>
          <a href="/master/assets?source=models3d" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline"><Icon name="external-link" size={12} />{t("อัปโหลด/แก้โมเดลในคลังไฟล์กลาง", "Upload / edit in the file library")}</a>
        </div>
      )}
      <ModelPicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={placeModel} />
      {!searching && shopOk && (curCat === "shop" || curCat === "shopplan") && (
        <a href="/misc/shop-planner" target="_blank" rel="noreferrer" className="mb-1.5 inline-flex items-center gap-1 text-[11px] text-blue-700 hover:underline">
          <Icon name="external-link" size={12} />{curCat === "shopplan" ? t("วางทั้งผังเป็นกลุ่มเดียว — จัด/แก้ผังในแอปจัดร้าน", "Place a whole plan as one group — edit plans in Shop planner") : t("ของชุดเดียวกับแอปจัดร้าน — เปิดแอป", "Same catalogue as Shop planner — open app")}
        </a>
      )}
      {searching && <div className="mb-1 text-[11px] text-slate-500">{t(`พบ ${shown.length} ชิ้น`, `${shown.length} found`)}</div>}
      {shown.length > 0 ? (
        <div className="grid grid-cols-4 gap-1.5 lg:grid-cols-3">
          {shown.map((e) => <Tile key={e.id} e={e} on={isOn(e)} fav={favs.includes(e.id)} label={t(e.th, e.en)} sub={searching || curCat === "fav" || curCat === "recent" ? catName(e.cat) : undefined}
            onPick={() => pick(e)} onFav={() => setFavs(toggleLibFav(favs, e.id))} api={api} thumb={e.model?.thumb_ref ? mThumbs[e.model.thumb_ref] : undefined} onPeek={setPeek} />)}
        </div>
      ) : (
        <div className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-500">
          {searching ? t("ไม่พบในโหมดนี้", "Nothing in this mode") : t("ยังไม่มีของในหมวดนี้", "Nothing here yet")}
        </div>
      )}
      {peek && <PeekViewer peek={peek} onClose={() => setPeek(null)} />}
      {elsewhere.length > 0 && (
        <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
          {t("เจอในโหมดอื่นด้วย:", "Also found in:")}{" "}
          {(["obj", "open", "light"] as LibMode[]).filter((m) => m !== mode && elsewhere.some((e) => e.mode === m)).map((m) => (
            <button key={m} type="button" className="mr-1 underline decoration-dotted hover:text-blue-700" onClick={() => onMode(m)}>
              {t(MODE_LABEL[m][0], MODE_LABEL[m][1])} ({elsewhere.filter((e) => e.mode === m).length})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** ตัวดูโมเดลหมุน (ชี้ค้างการ์ด PC / กดค้างมือถือ) — ใช้ ModelViewer ของคลังโมเดลกลาง · ตัวเดียวทั้งแผง */
function PeekViewer({ peek, onClose }: { peek: Peek; onClose: () => void }) {
  const [obj, setObj] = useState<Three | null>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    let alive = true;
    setObj(null);
    void loadThree().then((T) => { if (alive) { const o = libEntryObject(T, peek.e); if (o) setObj(o); else close.current(); } }).catch(() => close.current());
    return () => { alive = false; };
  }, [peek.e]);
  const W = 200;
  const x = typeof window === "undefined" ? peek.x : Math.max(8, Math.min(window.innerWidth - W - 8, peek.x));
  const y = typeof window === "undefined" ? peek.y : Math.max(8, Math.min(window.innerHeight - 240, peek.y));
  return (
    <div className="pointer-events-none fixed z-[80] w-[200px] rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg" style={{ left: x, top: y }} role="tooltip">
      <div className="overflow-hidden rounded-lg bg-gradient-to-b from-slate-100 to-slate-200">{obj ? <ModelViewer object={obj} height={170} /> : <div className="flex h-[170px] items-center justify-center text-[11px] text-slate-400">…</div>}</div>
      <div className="truncate px-1 pt-1 text-center text-[11px] text-slate-600">{peek.label}</div>
    </div>
  );
}

function Tile({ e, on, fav, label, sub, onPick, onFav, api, thumb, onPeek }: { e: LibEntry; on: boolean; fav: boolean; label: string; sub?: string; onPick: () => void; onFav: () => void; api: EditApi; thumb?: string | null; onPeek: (p: Peek | null) => void }) {
  const t = useT();
  const h = toHold(e, label);
  const ref = useRef<HTMLButtonElement>(null);
  const pic = useLibThumb(e, ref);   // รูปโมเดล 3D ของชิ้นนี้ (null = ไอคอนเดิม)
  const timer = useRef<number | null>(null);
  const can3d = !!libThumbKey(e);
  const stop = () => { if (timer.current) { window.clearTimeout(timer.current); timer.current = null; } onPeek(null); };
  const startPeek = (delay: number) => {
    if (!can3d) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = ref.current?.getBoundingClientRect(); if (!r) return;
      const edge = ref.current?.closest(".grid")?.getBoundingClientRect().right ?? r.right;   // วางนอกแผง ไม่บังการ์ดข้าง ๆ
      onPeek({ e, label, x: edge + 12, y: r.top - 20 });
    }, delay);
  };
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  return (
    <div className="relative">
      <button ref={ref} type="button" onClick={() => { stop(); onPick(); }} aria-pressed={on} title={label}
        onPointerEnter={(ev) => { if (ev.pointerType === "mouse" && ev.buttons === 0) startPeek(450); }}
        onPointerDown={(ev) => { if (ev.pointerType !== "mouse") startPeek(500); }}
        onPointerUp={(ev) => { if (ev.pointerType !== "mouse") stop(); }}
        onContextMenu={(ev) => { if (can3d) ev.preventDefault(); }}
        onPointerLeave={(ev) => { stop(); if (h && ev.pointerType === "mouse" && ev.buttons === 1 && api.held !== e.id) api.hold(h); }}
        className={`flex w-full select-none flex-col items-center gap-1 rounded-lg border px-1 pb-1.5 pt-2 text-center text-[11px] leading-tight ${on ? "border-blue-400 bg-blue-50 text-blue-700 ring-2 ring-blue-200" : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50"}`}>
        {e.model ? (
          <ModelThumb m={e.model} signed={e.model.thumb_ref ? thumb : undefined} compact className="h-9 w-9 overflow-hidden rounded-md bg-slate-100" />
        ) : pic ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={pic} alt="" draggable={false} className="h-10 w-10 rounded-md bg-slate-100 object-contain" />
        ) : e.glyph ? (
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-100"><PartGlyph k={e.glyph} size={20} /></span>
        ) : (
          <span className="flex h-7 w-7 items-center justify-center rounded-md" style={{ background: (e.color ?? "#B4B2A9") + "33", color: e.color === "#2C2C2A" ? "#2C2C2A" : undefined }}><Icon name={e.icon ?? "box"} size={17} /></span>
        )}
        <span className="line-clamp-2">{label}</span>
        {sub && <span className="text-[10px] text-slate-400">{sub}</span>}
      </button>
      <button type="button" onClick={onFav} aria-pressed={fav} title={fav ? t("เอาออกจากรายการโปรด", "Remove from favourites") : t("ติดดาว (รายการโปรด)", "Add to favourites")}
        aria-label={fav ? t("เอาออกจากรายการโปรด", "Remove from favourites") : t("ติดดาว", "Add to favourites")}
        className={`absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded ${fav ? "text-amber-500" : "text-slate-300 hover:text-amber-400"}`}>
        <Icon name="star" size={13} />
      </button>
    </div>
  );
}

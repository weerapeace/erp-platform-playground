"use client";

/**
 * 📦 ของของฉัน — หน้าแอป (เจ้าของเลือก 2026-12-20: 3 มุมมองในแอปเดียว + ตัวเลือกแนะนำ 5 ข้อ)
 *   มุมมอง (ScrollTabs fill · จำต่อคนทุกเครื่องด้วย useViewPref): กริดรูป · แยกตามกล่อง · เปิดทีละกล่อง
 *   ?view=grid|boxes|box · ?box=<id> (QR ติดกล่อง) · ?item=<id> (ลิงก์จากแชต เปิดฟอร์มของชิ้นนั้น)
 *   ค้นหา (ทุกคำ ไม่สนลำดับ) · กรองสถานะ · เพิ่ม/แก้/ย้าย/ลบ (ถังขยะ) ทุกอย่างมีปุ่มย้อนกลับ · TH/EN
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth";
import { useLang, useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { ScrollTabs } from "@/components/scroll-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { useViewPref } from "@/lib/use-view-pref";
import {
  STUFF_PERM, STUFF_VIEWS, countBy, searchStuff, stuffName,
  type StuffBox, type StuffItem, type StuffStatus, type StuffView,
} from "@/lib/stuff";
import { useStuffData, useStuffWrite } from "./use-stuff";
import { BoxQrModal, ItemForm, ManageDrawer } from "./stuff-forms";
import { colorHex, photoUrl, StatusChip } from "./stuff-ui";

export function StuffApp() {
  const { can, user, permsReady } = useAuth();
  const t = useT();
  const { lang } = useLang();
  const { all, active, trash, loading, error, reload } = useStuffData();
  const write = useStuffWrite(reload);
  const { view, setView, saveDefault } = useViewPref<StuffView>("misc_stuff_view", STUFF_VIEWS, "grid");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string | "all">("all");
  const [openBox, setOpenBox] = useState<string | null>(null);
  const [form, setForm] = useState<{ item: StuffItem | null; boxId?: string | null } | null>(null);
  const [manage, setManage] = useState<null | "boxes" | "statuses" | "trash">(null);
  const [qrBox, setQrBox] = useState<StuffBox | null>(null);
  const [deepItem, setDeepItem] = useState<string | null>(null);

  // ลิงก์จาก QR / แชต: ?view= ?box= ?item=
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const v = sp.get("view");
    if (v && (STUFF_VIEWS as readonly string[]).includes(v)) setView(v as StuffView);
    const b = sp.get("box");
    if (b) { setOpenBox(b); if (!v) setView("box"); }
    const it = sp.get("item");
    if (it) setDeepItem(it);
  }, [setView]);
  useEffect(() => {
    if (!deepItem || loading) return;
    const it = all.items.find((x) => x.id === deepItem);
    if (it) setForm({ item: it });
    setDeepItem(null);
  }, [deepItem, loading, all.items]);

  const changeView = useCallback((v: string) => {
    const nv = v as StuffView;
    setView(nv); saveDefault(nv);   // จำมุมมองล่าสุดต่อคน (ทุกเครื่อง)
  }, [setView, saveDefault]);

  const boxById = useMemo(() => new Map(all.boxes.map((b) => [b.id, b])), [all.boxes]);
  const statusById = useMemo(() => new Map(all.statuses.map((s) => [s.id, s])), [all.statuses]);
  const shown = useMemo(() => {
    const list = searchStuff(active, query, lang);
    return statusFilter === "all" ? list : list.filter((i) => (statusFilter === "none" ? !i.status_id : i.status_id === statusFilter));
  }, [active, query, lang, statusFilter]);
  const perBox = useMemo(() => countBy(active.items, "box_id"), [active.items]);
  const firstBox = active.boxes[0]?.id ?? null;
  const currentBox = openBox && active.boxes.some((b) => b.id === openBox) ? openBox : openBox === "none" ? "none" : firstBox;

  if (!user || !permsReady) return <LoadingState variant="cards" rows={4} />;
  if (!can(STUFF_PERM)) return <EmptyState icon={<Icon name="box" />} title={t("ยังไม่มีสิทธิ์ใช้แอปของของฉัน", "You don't have access to My stuff yet")} hint={t("ขอให้แอดมินเปิดสิทธิ์ “ใช้แอปของของฉัน” ที่ ตั้งค่าแอป → สิทธิ์ตามเมนู", "Ask an admin to turn on “My stuff” in App settings → Menu permissions")} />;

  const tabs = [
    { key: "grid", label: t("กริดรูป", "Photo grid"), icon: "layout-grid" },
    { key: "boxes", label: t("แยกตามกล่อง", "By box"), icon: "list-details" },
    { key: "box", label: t("เปิดทีละกล่อง", "One box"), icon: "box" },
  ];

  const card = (it: StuffItem, big: boolean) => (
    <ItemCard key={it.id} item={it} big={big} box={boxById.get(it.box_id ?? "")} status={statusById.get(it.status_id ?? "")} onOpen={() => setForm({ item: it })} />
  );
  const noBoxItems = shown.filter((i) => !i.box_id || !active.boxes.some((b) => b.id === i.box_id));

  let body: React.ReactNode;
  if (loading) body = <LoadingState variant="cards" rows={4} />;
  else if (error) body = <ErrorState title={t("โหลดของไม่ได้", "Couldn't load your stuff")} hint={error} onRetry={() => void reload()} />;
  else if (!active.items.length && !query) body = (
    <EmptyState icon={<Icon name="box" />} title={t("เริ่มจดของชิ้นแรก", "Add your first item")}
      hint={t("ถ่ายรูป ตั้งชื่อ บอกว่าเก็บกล่องไหน — หรือบอกผู้ช่วยในแชตว่า “เจอสายไฟ PC เก็บกล่อง A”", "Snap a photo, name it, pick a box — or tell the chat assistant “found a PC power cable, put it in box A”")}
      onCreate={() => setForm({ item: null })} createLabel={t("เพิ่มของ", "Add item")} />
  );
  else if (!shown.length) body = <EmptyState icon={<Icon name="search" />} title={t("ไม่เจอของที่ค้น", "Nothing matches")} onClearFilters={() => { setQuery(""); setStatusFilter("all"); }} />;
  else if (view === "grid") body = <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{shown.map((it) => card(it, true))}</div>;
  else if (view === "boxes") body = (
    <div className="space-y-4">
      {[...active.boxes.map((b) => ({ id: b.id, box: b as StuffBox | null })), { id: "none", box: null }].map(({ id, box }) => {
        const list = id === "none" ? noBoxItems : shown.filter((i) => i.box_id === id);
        if (!list.length) return null;
        return (
          <section key={id}>
            <h3 className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
              <Icon name="box" />{box ? stuffName(box, lang) : t("ยังไม่ระบุที่เก็บ", "No box yet")}
              <span className="font-normal text-slate-400">· {list.length} {t("ชิ้น", "items")}</span>
              {box && <button type="button" onClick={() => setQrBox(box)} className="ml-auto rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" title={t("ป้าย QR ติดกล่อง", "Box QR label")}><Icon name="qrcode" /></button>}
            </h3>
            <div className="grid gap-1.5 sm:grid-cols-2">{list.map((it) => card(it, false))}</div>
          </section>
        );
      })}
    </div>
  );
  else {
    const list = currentBox === "none" ? noBoxItems : shown.filter((i) => i.box_id === currentBox);
    const box = currentBox && currentBox !== "none" ? boxById.get(currentBox) : undefined;
    body = (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {active.boxes.map((b) => (
            <button key={b.id} type="button" onClick={() => setOpenBox(b.id)}
              className={`flex flex-col items-start gap-0.5 rounded-xl border bg-white p-2.5 text-left transition hover:border-slate-300 ${currentBox === b.id ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200"}`}>
              <Icon name="box" size={20} className="text-slate-500" />
              <span className="w-full truncate text-sm font-medium text-slate-800">{stuffName(b, lang)}</span>
              <span className="text-xs text-slate-500">{perBox.get(b.id) ?? 0} {t("ชิ้น", "items")}</span>
            </button>
          ))}
          <button type="button" onClick={() => setManage("boxes")} className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 p-2.5 text-xs text-slate-500 hover:bg-slate-50">
            <Icon name="plus" size={18} />{t("กล่องใหม่", "New box")}
          </button>
        </div>
        {currentBox ? (
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold text-slate-700">{box ? t(`ใน${stuffName(box, lang)}`, `In ${stuffName(box, lang)}`) : t("ยังไม่ระบุที่เก็บ", "No box yet")}</span>
              {box && <>
                <button type="button" onClick={() => setQrBox(box)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="qrcode" />{t("ป้าย QR", "QR label")}</button>
                <button type="button" onClick={() => setForm({ item: null, boxId: box.id })} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-0.5 text-xs text-slate-600 hover:bg-slate-50"><Icon name="plus" />{t("เพิ่มของในกล่องนี้", "Add to this box")}</button>
              </>}
            </div>
            {list.length ? <div className="grid gap-1.5 sm:grid-cols-2">{list.map((it) => card(it, false))}</div>
              : <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">{t("กล่องนี้ยังว่าง", "This box is empty")}</p>}
          </div>
        ) : <p className="rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">{t("ยังไม่มีกล่อง — กด “กล่องใหม่”", "No boxes yet — tap “New box”")}</p>}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-3 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="flex flex-1 items-center gap-2 text-lg font-semibold text-slate-800"><Icon name="box" />{t("ของของฉัน", "My stuff")}</h1>
        <div className="relative order-3 w-full sm:order-none sm:w-64">
          <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("ค้น: สายไฟ, กล่อง A", "Search: cable, box A")}
            className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-2 text-sm outline-none focus:border-blue-400" />
        </div>
        <button type="button" onClick={() => setManage("boxes")} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-600 hover:bg-slate-50" title={t("จัดการกล่อง สถานะ ถังขยะ", "Boxes, statuses, trash")}>
          <Icon name="settings" /><span className="hidden sm:inline">{t("จัดการ", "Manage")}</span>
          {trash.items.length + trash.boxes.length + trash.statuses.length > 0 && <span className="rounded-full bg-slate-100 px-1.5 text-[11px] text-slate-500">{trash.items.length + trash.boxes.length + trash.statuses.length}</span>}
        </button>
        <button type="button" onClick={() => setForm({ item: null, boxId: view === "box" && currentBox !== "none" ? currentBox : null })}
          className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700">
          <Icon name="camera" />{t("เพิ่มของ", "Add item")}
        </button>
      </div>

      <ScrollTabs items={tabs} activeKey={view} onChange={changeView} fill ariaLabel={t("มุมมอง", "View")} />

      <div className="flex flex-wrap gap-1.5">
        {[{ id: "all", label: t("ทุกสถานะ", "All") }, ...active.statuses.map((s) => ({ id: s.id, label: stuffName(s, lang), color: s.color })), { id: "none", label: t("ไม่มีสถานะ", "No status") }].map((s) => {
          const on = statusFilter === s.id;
          const hex = "color" in s ? colorHex(s.color) : null;
          return (
            <button key={s.id} type="button" onClick={() => setStatusFilter(s.id)} aria-pressed={on}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-blue-500 bg-blue-50 text-blue-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}>
              {hex && <span className="h-1.5 w-1.5 rounded-full" style={{ background: hex }} />}{s.label}
            </button>
          );
        })}
        <button type="button" onClick={() => setManage("statuses")} className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-2.5 py-0.5 text-xs text-slate-500 hover:bg-slate-50"><Icon name="plus" />{t("สถานะใหม่", "New status")}</button>
      </div>

      {body}

      {form && <ItemForm item={form.item} defaultBoxId={form.boxId ?? null} data={active} write={write} onClose={() => setForm(null)} onManage={(w) => setManage(w)} />}
      {manage && <ManageDrawer tab={manage} onTab={setManage} active={active} trash={trash} write={write} onClose={() => setManage(null)} onQr={setQrBox} />}
      {qrBox && <BoxQrModal box={qrBox} onClose={() => setQrBox(null)} />}
    </div>
  );
}

function ItemCard({ item, box, status, big, onOpen }: { item: StuffItem; box?: StuffBox; status?: StuffStatus; big: boolean; onOpen: () => void }) {
  const { lang } = useLang();
  const t = useT();
  const src = photoUrl(item.photo_keys[0], big ? 400 : 120);
  const img = src
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />
    : <Icon name={item.ai_guess ? "sparkles" : "photo"} size={big ? 28 : 18} className="text-slate-300" />;
  const sub = lang === "en" ? item.name : item.name_en;
  if (big) return (
    <button type="button" onClick={onOpen} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-slate-300 hover:shadow-sm">
      <div className="flex aspect-square w-full items-center justify-center bg-slate-50">{img}</div>
      <div className="space-y-1 p-2">
        <div className="line-clamp-2 text-sm font-medium text-slate-800">{stuffName(item, lang)}{item.qty !== 1 && <span className="font-normal text-slate-400"> ×{item.qty}</span>}</div>
        <div className="flex flex-wrap gap-1">
          <span className="inline-flex max-w-full items-center gap-0.5 truncate rounded-full bg-blue-50 px-2 py-0.5 text-[11px] text-blue-700"><Icon name="box" />{box ? stuffName(box, lang) : t("ไม่ระบุ", "None")}</span>
          <StatusChip status={status} />
        </div>
      </div>
    </button>
  );
  return (
    <button type="button" onClick={onOpen} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 text-left transition hover:border-slate-300">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-md bg-slate-50">{img}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-slate-800">{stuffName(item, lang)}{item.qty !== 1 && <span className="text-slate-400"> ×{item.qty}</span>}</div>
        {sub && <div className="truncate text-xs text-slate-500">{sub}</div>}
      </div>
      <StatusChip status={status} />
    </button>
  );
}

"use client";

// ============================================================
// CardTemplatePicker — ป๊อปเลือกแม่แบบการ์ดแบบตารางรูป (ของกลาง · เจ้าของเลือก widget 2026-12-14 + ข้อเสนอ 2)
//   • ตารางรูปตัวอย่างการ์ดทุกใบ (ใส่ข้อความจริงของออเดอร์ให้ถ้ามี) · การ์ดที่เลือกอยู่มีติ๊ก
//   • แถบกลุ่มด้านบน (ของกลาง Choice use="section"): ทั้งหมด · ล่าสุด · กลุ่มที่ตั้งไว้ (การ์ดเรียบ / วันเกิด / …)
//   • ช่องค้นชื่อแม่แบบ/ชื่อกลุ่ม · พิมพ์ค้น = ค้นทุกกลุ่ม
//   • กดการ์ด = เลือก + ปิดป๊อป · "ล่าสุด" จำในเครื่อง (ของกลาง lib/recent-picks · RECENT_KEYS.giftCardTemplates)
// ใช้: ป๊อปคำสั่งพิเศษ › กล่องการ์ด (app/order-ops/command-boxes.tsx · ปุ่มใหญ่ "ใส่ข้อความ" / "การ์ดสำเร็จรูป" + "เปลี่ยนแบบ")
// ไม่ใช่: ออกแบบแม่แบบ (CardDesigner) · จัดการ/เรียงแม่แบบ (ตั้งค่า › แม่แบบการ์ด) — ป๊อปนี้แค่เลือก ไม่แก้ไม่ลบอะไร
// รายการที่ส่งเข้ามา = กรองแล้ว (เช่น เฉพาะแม่แบบกรอกได้ / สำเร็จรูป) · ไม่ยิง API เอง
// ============================================================

import { useEffect, useMemo, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { Choice, type ChoiceOption } from "@/components/choice";
import { useT } from "@/components/i18n";
import { RECENT_KEYS, useRecentPicks } from "@/lib/recent-picks";
import { acceptsMessage, faceDoc, fillTexts, foldLine, groupTemplates, isFolded, type CardDoc } from "@/lib/gift-card-design";
import { CardPreview } from "./preview";

export type PickableCardTemplate = {
  id: string; name: string; doc: CardDoc;
  builtin?: boolean; group?: string | null; sort_order?: number | null; replaces_builtin?: string | null;
};

/** ชื่อกลุ่มของแม่แบบที่ไม่ได้ตั้งกลุ่ม (ค่าจาก groupTemplates — แปลแค่ตอนแสดง) */
const NO_GROUP = "ไม่มีกลุ่ม";
const ALL = "__all";
const RECENT = "__recent";

export function CardTemplatePicker<T extends PickableCardTemplate>({
  open, onClose, title, templates, value, onPick, message, emptyHint, recentKey = RECENT_KEYS.giftCardTemplates, zIndex = 70,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** แม่แบบที่เลือกได้ (กรองมาแล้ว) */
  templates: T[];
  /** id แม่แบบที่เลือกอยู่ */
  value?: string | null;
  onPick: (tpl: T) => void;
  /** ข้อความจริงของออเดอร์ — ใส่ในรูปตัวอย่าง (ว่าง = คำว่า "ข้อความ") */
  message?: string;
  /** ข้อความตอนไม่มีแม่แบบเลย (บอกว่าไปสร้างที่ไหน) */
  emptyHint?: string;
  /** ที่จำ "ล่าสุด" (ค่าเริ่ม = ทุกหน้าที่เลือกแม่แบบการ์ดแชร์กัน) */
  recentKey?: string;
  zIndex?: number;
}) {
  const t = useT();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<string>(ALL);
  const { recent, remember } = useRecentPicks<{ id: string; name: string }>(recentKey, open);
  useEffect(() => { if (open) { setQ(""); setTab(ALL); } }, [open]);

  const groups = useMemo(() => groupTemplates(templates.filter((x) => !x.builtin), templates.filter((x) => x.builtin)), [templates]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  // ล่าสุด: เอากลับไปหาตัวจริงในรายการตอนนี้ (กันแม่แบบที่ถูกลบ/คนละชนิด)
  const recentItems = useMemo(() => { const m = new Map(flat.map((x) => [x.id, x])); return recent.map((r) => m.get(r.id)).filter((x): x is T => !!x); }, [recent, flat]);
  const sample = message?.trim() || t("ข้อความ", "Message");
  // ใส่ข้อความเฉพาะแม่แบบที่มีช่องข้อความลูกค้า (fillTexts เพิ่มช่องให้เองถ้าไม่มี → การ์ดสำเร็จรูปจะมีคำงอกขึ้นมา)
  const docs = useMemo(() => new Map(flat.map((x) => [x.id, faceDoc(acceptsMessage(x.doc) ? fillTexts(x.doc, { message: sample }) : x.doc, "out")])), [flat, sample]);
  const groupName = (g: string) => (g === NO_GROUP ? t("ไม่มีกลุ่ม", "No group") : g);

  const tabs: ChoiceOption[] = [
    { key: ALL, label: `ทั้งหมด (${flat.length})`, label_en: `All (${flat.length})` },
    ...(recentItems.length ? [{ key: RECENT, label: "ล่าสุด", label_en: "Recent", icon: "i:clock" }] : []),
    ...(groups.length > 1 ? groups.map((g) => ({ key: g.group, label: `${g.group} (${g.items.length})`, label_en: `${groupName(g.group)} (${g.items.length})` })) : []),
  ];
  const activeTab = tabs.some((x) => x.key === tab) ? tab : ALL;

  const needle = q.trim().toLowerCase();
  const found = needle ? flat.filter((x) => `${x.name} ${x.group ?? ""}`.toLowerCase().includes(needle)) : [];
  // ทั้งหมด (ไม่ค้น) = แยกหัวข้อ: ล่าสุด แล้วตามกลุ่ม · เลือกกลุ่ม = เฉพาะกลุ่มนั้น · ค้น = ทุกกลุ่มรวมกัน
  const sections: { key: string; head: string | null; items: T[] }[] = needle
    ? [{ key: "found", head: null, items: found }]
    : activeTab === RECENT ? [{ key: RECENT, head: null, items: recentItems }]
      : activeTab !== ALL ? [{ key: activeTab, head: null, items: groups.find((g) => g.group === activeTab)?.items ?? [] }]
        : [
          ...(recentItems.length ? [{ key: RECENT, head: t("ล่าสุด", "Recent"), items: recentItems }] : []),
          ...groups.map((g) => ({ key: g.group, head: groups.length > 1 || recentItems.length ? groupName(g.group) : null, items: g.items })),
        ];

  const pick = (x: T) => { remember({ id: x.id, name: x.name }); onPick(x); onClose(); };

  return (
    <ERPModal open={open} onClose={onClose} title={title} size="xl" storageKey="card-template-picker" zIndex={zIndex}
      footer={<div className="flex w-full items-center gap-2 text-[12px] text-slate-500"><span className="flex-1">{t("กดการ์ดเพื่อเลือก", "Click a card to pick it")}</span><button type="button" onClick={onClose} className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">{t("ปิด", "Close")}</button></div>}>
      {!flat.length ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-[13px] text-amber-800">{emptyHint ?? t("ยังไม่มีแม่แบบการ์ด", "No card templates yet")}</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              {tabs.length > 1 && <Choice use="section" options={tabs} value={needle ? null : activeTab} onChange={(k) => { setQ(""); setTab(k); }} />}
            </div>
            <label className="relative block w-full sm:w-56">
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"><Icon value="i:search" size={14} /></span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นชื่อแบบ…", "Search by name…")} aria-label={t("ค้นชื่อแบบ", "Search by name")}
                className="h-9 w-full rounded-lg border border-slate-200 pl-8 pr-8 text-sm focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-100" />
              {q && <button type="button" onClick={() => setQ("")} aria-label={t("ล้างคำค้น", "Clear search")} className="absolute right-1.5 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600"><Icon value="i:x" size={13} /></button>}
            </label>
          </div>
          {needle && !found.length ? (
            <div className="rounded-lg bg-slate-50 px-3 py-6 text-center text-[13px] text-slate-500">
              {t(`ไม่เจอแบบที่ชื่อมี "${q.trim()}"`, `No design named "${q.trim()}"`)}
              <button type="button" onClick={() => setQ("")} className="ml-2 text-sky-700 hover:underline">{t("ล้างคำค้น", "Clear search")}</button>
            </div>
          ) : sections.map((s) => (
            <section key={s.key}>
              {s.head && <h3 className="mb-1.5 flex items-center gap-1 text-[12px] font-semibold text-slate-600">{s.key === RECENT && <Icon value="i:clock" size={13} className="text-slate-400" />}{s.head}<span className="font-normal text-slate-400">· {s.items.length}</span></h3>}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {s.items.map((x) => {
                  const on = x.id === value;
                  const d = docs.get(x.id) ?? x.doc;
                  return (
                    <button key={`${s.key}:${x.id}`} type="button" onClick={() => pick(x)} aria-pressed={on} title={x.group ? `${x.name} · ${groupName(x.group)}` : x.name}
                      className={`relative min-w-0 rounded-xl border bg-white p-2 text-left transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${on ? "border-sky-500 ring-2 ring-sky-200" : "border-slate-200 hover:border-sky-300 hover:shadow-sm"}`}>
                      <div className="flex h-28 items-center justify-center overflow-hidden rounded-lg bg-slate-50 p-1.5">
                        <CardPreview doc={d} maxHeight={100} fold={foldLine(x.doc)} className="w-full" />
                      </div>
                      <div className="mt-1.5 flex items-center gap-1">
                        <span className={`min-w-0 flex-1 truncate text-[12px] ${on ? "font-semibold text-sky-800" : "font-medium text-slate-700"}`}>{x.name}</span>
                        {isFolded(x.doc) && <span className="shrink-0 rounded bg-sky-50 px-1 text-[10px] text-sky-700">{t("พับ", "Folded")}</span>}
                      </div>
                      {on && <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-sky-600 text-white shadow" aria-hidden><Icon value="i:check" size={12} /></span>}
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </ERPModal>
  );
}

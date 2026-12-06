"use client";
/**
 * แผงข้างภาพ 3D ของชั้นหนังสือ — ดูเล่มในชั้น/กล่องที่เลือก (เจ้าของเลือก 2026-12-06 แบบ A + ข้อเสนอ 1-6)
 *   เล่มที่มีรูปสัน = โชว์สันเรียงกัน · ไม่มีรูปสัน = ปกซ้อนกันให้แน่นที่สุด · ใต้แต่ละกลุ่ม = ป้ายชื่อเรื่องที่ขอบชั้น
 *   ลากเล่มสลับลำดับในชั้นได้ (เมาส์) · กดเล่ม = เมนู (เปิดดู · รูปสัน · เลื่อนซ้าย/ขวา · ย้าย · เอาออก) — มือถือใช้เมนูแทนการลาก
 *   กดป้ายขอบชั้น = ทำทั้งชุด (ย้าย / เอาออก)
 */
import { useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { r2ImageUrl } from "@/lib/r2-image";
import { seriesTone, type ShelfBook } from "@/lib/book-places";

export type BookAction = "open" | "spine" | "spine_remove" | "left" | "right" | "move" | "unplace";

type Seg = { key: string; name: string; books: ShelfBook[] };
function segments(list: ShelfBook[]): Seg[] {
  const out: Seg[] = [];
  for (const b of list) {
    const name = b.series || b.title;
    const last = out[out.length - 1];
    if (last && last.name === name) last.books.push(b);
    else out.push({ key: `${name}:${b.id}`, name, books: [b] });
  }
  return out;
}
const range = (bs: ShelfBook[]) => {
  const v = bs.map((b) => b.volume).filter(Boolean);
  if (!v.length) return "";
  return v.length === 1 ? `เล่ม ${v[0]}` : `เล่ม ${v[0]}-${v[v.length - 1]}`;
};

export function ShelfStrip({ books, canEdit, hits, onReorder, onBook, onSeries }: {
  books: ShelfBook[];
  canEdit: boolean;
  hits: Set<string>;
  onReorder: (ids: string[]) => void;
  onBook: (b: ShelfBook, a: BookAction) => void;
  onSeries: (bs: ShelfBook[], a: "move" | "unplace") => void;
}) {
  const [menu, setMenu] = useState<string | null>(null);
  const [segMenu, setSegMenu] = useState<string | null>(null);
  const drag = useRef<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  if (!books.length) return <div className="rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">ยังไม่มีหนังสือ{canEdit ? " — กด \"ใส่หนังสือ\"" : ""}</div>;

  const drop = (targetId: string) => {
    const from = drag.current; drag.current = null; setOver(null);
    if (!from || from === targetId) return;
    const ids = books.map((b) => b.id).filter((x) => x !== from);
    ids.splice(ids.indexOf(targetId), 0, from);
    onReorder(ids);
  };

  return (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-4 rounded-lg bg-[#F4EFE6] px-2 pt-3">
      {segments(books).map((seg) => {
        const spineAll = seg.books.every((b) => b.spine_r2_key);
        return (
          <div key={seg.key} className="relative flex min-w-0 max-w-full flex-col">
            <div className="flex items-end overflow-x-auto pb-0.5" style={{ scrollbarWidth: "thin" }}>
              {seg.books.map((b, i) => {
                const spine = r2ImageUrl(b.spine_r2_key, 160);
                const cover = r2ImageUrl(b.cover_r2_key, 160);
                const hit = hits.has(`b:${b.id}`);
                const tone = seriesTone(b.series || b.title);
                return (
                  <div key={b.id} className="relative shrink-0"
                    style={spine || spineAll ? undefined : { marginLeft: i === 0 ? 0 : -26 }}
                    draggable={canEdit}
                    onDragStart={() => { drag.current = b.id; }}
                    onDragOver={(e) => { if (drag.current) { e.preventDefault(); setOver(b.id); } }}
                    onDragLeave={() => setOver((o) => (o === b.id ? null : o))}
                    onDrop={(e) => { e.preventDefault(); drop(b.id); }}>
                    {over === b.id && <span className="absolute -left-1 bottom-0 top-0 z-20 w-0.5 rounded bg-blue-600" />}
                    <button type="button" onClick={() => setMenu(menu === b.id ? null : b.id)}
                      title={`${b.title}${b.volume ? ` · เล่ม ${b.volume}` : ""}`}
                      className={`block overflow-hidden rounded-[2px] shadow-[1px_0_0_rgba(255,255,255,.7)] ${hit ? "ring-2 ring-amber-500" : ""} ${menu === b.id ? "ring-2 ring-blue-600" : ""}`}>
                      {spine ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={spine} alt={b.title} className="h-[150px] w-auto max-w-[44px] object-cover" loading="lazy" />
                      ) : cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cover} alt={b.title} className="h-[104px] w-[72px] object-cover" loading="lazy" />
                      ) : (
                        <span className="flex h-[104px] w-[72px] items-end justify-center pb-1 text-[11px] font-medium text-white" style={{ background: tone }}>{b.volume || "—"}</span>
                      )}
                    </button>
                    {!spine && (cover || !b.volume) && b.volume && <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-black/60 px-1 text-[10px] text-white">{b.volume}</span>}
                    {menu === b.id && (
                      <div className="absolute bottom-full left-0 z-30 mb-1 w-44 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
                        <div className="truncate px-3 py-1 text-xs text-slate-500">{b.title}{b.volume ? ` · เล่ม ${b.volume}` : ""}</div>
                        {([["open", "eye", "เปิดดูหนังสือ"], ...(canEdit ? [
                          ["spine", "photo", b.spine_r2_key ? "เปลี่ยนรูปสัน" : "ใส่รูปสัน"],
                          ...(b.spine_r2_key ? [["spine_remove", "trash-x", "ลบรูปสัน"]] : []),
                          ["left", "arrow-left", "เลื่อนไปซ้าย"], ["right", "chevron-right", "เลื่อนไปขวา"],
                          ["move", "arrows-exchange", "ย้ายไปที่อื่น"], ["unplace", "logout", "เอาออกจากที่นี่"],
                        ] : [])] as [BookAction, string, string][]).map(([a, ic, label]) => (
                          <button key={a} type="button" onClick={() => { setMenu(null); onBook(b, a); }}
                            className={`flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-slate-50 ${a === "unplace" || a === "spine_remove" ? "text-rose-600" : "text-slate-700"}`}>
                            <Icon name={ic} />{label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {/* ขอบชั้น + ชื่อเรื่อง */}
            <div className="relative -mx-1 h-2 rounded-sm bg-[#B79A72]" />
            <button type="button" disabled={!canEdit} onClick={() => setSegMenu(segMenu === seg.key ? null : seg.key)}
              className="truncate px-1 pb-1.5 pt-0.5 text-left text-[11px] text-slate-600 enabled:hover:text-blue-700">
              {seg.name} <span className="text-slate-400">{range(seg.books)}</span>
            </button>
            {segMenu === seg.key && (
              <div className="absolute left-0 top-full z-30 w-48 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
                <button type="button" onClick={() => { setSegMenu(null); onSeries(seg.books, "move"); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-slate-700 hover:bg-slate-50"><Icon name="arrows-exchange" />ย้ายทั้งกลุ่มนี้ ({seg.books.length})</button>
                <button type="button" onClick={() => { setSegMenu(null); onSeries(seg.books, "unplace"); }} className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-rose-600 hover:bg-slate-50"><Icon name="logout" />เอาทั้งกลุ่มออก</button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

"use client";

/**
 * 🛋️ แอปจัดร้าน — แผงข้างของตัวแก้ผัง
 *   CatalogPanel  = คลังเฟอร์นิเจอร์ (ค้นหา · แบ่งหมวด · กดเพิ่ม)
 *   ItemPanel     = ชิ้นที่เลือก: ชื่อ ขนาด สูงจากพื้น สี ราคา โน้ต ตำแหน่ง · หมุน/สำเนา/ลบ
 *   RoomPanel     = ไม่ได้เลือกชิ้น: ขนาดห้อง + ประตู/หน้าต่าง (เพิ่ม/แก้/ลบ)
 *   SummaryPanel / ChecklistPanel / WarningPanel = แท็บล่าง
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import {
  CATALOG_GROUPS, SHOP_CATALOG, WALL_LABEL, areaStats, canHoldGoods, checklistStatus, goodsPerLevel, planSummary, wallGaps,
  type Opening, type PlanData, type PlanItem, type PlanWarning, type Wall,
} from "@/lib/shop-planner";
import { fmtBaht } from "./use-shop-planner";
import { loadCatalogThumbs } from "./plan-3d";

/** รูปเฟอร์นิเจอร์ในคลัง (วาดจากทรง 3D) — ยังโหลดไม่เสร็จ/เครื่องไม่รองรับ 3D = {} (โชว์ช่องสีแทน) */
import { useT } from "@/components/i18n";
import { homeByKey, homeGroups } from "@/lib/shop-home";
export function useCatalogThumbs(): Record<string, string> {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => { loadCatalogThumbs().then((m) => alive && setThumbs(m)).catch(() => {}); }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, []);
  return thumbs;
}

const inputCls = "h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-sm focus:border-indigo-400 focus:outline-none disabled:bg-slate-50 disabled:text-slate-500";

/** ช่องตัวเลข: พิมพ์ได้อิสระ ส่งค่าตอนออกจากช่อง/กด Enter (กันประวัติย้อนกลับเก็บทีละตัวอักษร) */
export function NumField({ label, value, onCommit, min = 0, max = 100000, suffix = "ซม.", disabled }: {
  label: string; value: number; onCommit: (v: number) => void; min?: number; max?: number; suffix?: string; disabled?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    setDraft(null);
    if (Number.isFinite(n) && n !== value) onCommit(Math.min(max, Math.max(min, Math.round(n * 10) / 10)));
  };
  // ชี้ช่องแล้วหมุนลูกกลิ้ง = เพิ่ม/ลดทีละ 1 (Shift = 10) — หยุดหมุนแล้วบันทึกเป็น 1 ขั้น (เจ้าของขอ 2026-12-02)
  const inputRef = useRef<HTMLInputElement>(null);
  const live = useRef({ draft, value, min, max, onCommit }); live.current = { draft, value, min, max, onCommit };
  useEffect(() => {
    const el = inputRef.current;
    if (!el || disabled) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onWheel = (e: WheelEvent) => {

      e.preventDefault();
      const L = live.current;
      const cur = Number(L.draft ?? L.value);
      const step = e.shiftKey ? 10 : 1;
      const next = Math.min(L.max, Math.max(L.min, Math.round(((Number.isFinite(cur) ? cur : L.value) + (e.deltaY < 0 ? step : -step)) * 10) / 10));
      setDraft(String(next));
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { const v = live.current; setDraft(null); if (next !== v.value) v.onCommit(next); }, 350);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => { el.removeEventListener("wheel", onWheel); if (timer) clearTimeout(timer); };
  }, [disabled]);
  return (
    <label className="block">
      <span className="text-[11px] text-slate-500">{label}</span>
      <div className="relative">
        <input ref={inputRef} type="text" inputMode="decimal" className={`${inputCls} pr-8 tabular-nums`} title={`${label} ${value} ${suffix} · ชี้แล้วหมุนลูกกลิ้ง = เพิ่ม/ลด (Shift = ทีละ 10)`} value={draft ?? String(value)} disabled={disabled}
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9.]/g, ""))} onFocus={(e) => e.target.select()} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">{suffix}</span>
      </div>
    </label>
  );
}

function TextField({ label, value, onCommit, disabled, multiline }: { label: string; value: string; onCommit: (v: string) => void; disabled?: boolean; multiline?: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => { if (draft !== null && draft !== value) onCommit(draft); setDraft(null); };
  return (
    <label className="block">
      <span className="text-[11px] text-slate-500">{label}</span>
      {multiline
        ? <textarea className={`${inputCls} h-16 py-1`} value={draft ?? value} disabled={disabled} onChange={(e) => setDraft(e.target.value)} onBlur={commit} />
        : <input className={inputCls} value={draft ?? value} disabled={disabled} onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />}
    </label>
  );
}

export function PanelTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="mb-2 flex items-center gap-2"><div className="flex-1 text-xs font-medium text-slate-500">{children}</div>{right}</div>;
}

// ─── คลังเฟอร์นิเจอร์ ────────────────────────────────────────────────────

export function CatalogPanel({ onAdd, disabled, extra }: { onAdd: (key: string) => void; disabled?: boolean; extra?: ReactNode }) {
  const [q, setQ] = useState("");
  const t=useT();
  const thumbs = useCatalogThumbs();
  const [open, setOpen] = useState<string | null>("living");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? SHOP_CATALOG.filter((c) => c.key !== "custom-model" && (c.name+" "+(homeByKey.get(c.key)?.en??"")).toLowerCase().includes(s)) : null;
  }, [q]);
  const row = (c: (typeof SHOP_CATALOG)[number]) => (
    <button key={c.key} type="button" disabled={disabled} onClick={() => onAdd(c.key)} title={c.hint ?? `เพิ่ม ${c.name}`}
      className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-indigo-50 disabled:opacity-50">
      {thumbs[c.key]
        ? <img src={thumbs[c.key]} alt="" width={40} height={40} className="h-10 w-10 flex-none rounded-md border border-slate-100 bg-slate-50 object-contain" />
        : <span className="flex h-10 w-10 flex-none items-center justify-center rounded-md border border-slate-100 bg-slate-50"><span className="h-4 w-4 rounded border border-black/10" style={{ background: c.color }} /></span>}
      <span className="min-w-0 flex-1">
        <span className="block truncate">{t(c.name,homeByKey.get(c.key)?.en??c.name)}</span>
        <span className="block text-[11px] text-slate-400">{c.w}×{c.d}×{c.h} ซม.{c.price ? ` · ~${c.price.toLocaleString("th-TH")}฿` : ""}</span>
      </span>
      <Icon value="i:plus" className="flex-none text-slate-300 group-hover:text-indigo-500" />
    </button>
  );
  return (
    <div>
      <PanelTitle>{t("คลังเฟอร์นิเจอร์","Furniture")} ({SHOP_CATALOG.length - 1})</PanelTitle>
      <input className={`${inputCls} mb-2`} placeholder="ค้นหา เช่น ชั้นวาง กระจก" value={q} onChange={(e) => setQ(e.target.value)} />
      {extra}
      {list ? (list.length ? list.map(row) : <div className="px-2 py-4 text-center text-xs text-slate-400">ไม่พบ — ลองคำอื่น หรือใช้ "กล่องทำเอง" ในหมวดโครงสร้างห้อง</div>)
        : CATALOG_GROUPS.map((g) => {
          const items = SHOP_CATALOG.filter((c) => c.group === g.key && c.key !== "custom-model");
          const isOpen = open === g.key;
          return (
            <div key={g.key} className="border-b border-slate-100 last:border-0">
              <button type="button" onClick={() => setOpen(isOpen ? null : g.key)} className="flex w-full items-center gap-2 px-1 py-2 text-left text-sm font-medium text-slate-700">
                <Icon value={`i:${g.icon}`} className="text-slate-400" />
                <span className="flex-1">{t(g.label,homeGroups.find(a=>a[0]===g.key)?.[2]??g.label)}</span>
                <span className="text-[11px] text-slate-400">{items.length}</span>
                <Icon value={isOpen ? "i:chevron-up" : "i:chevron-down"} className="text-slate-400" />
              </button>
              {isOpen && <div className="pb-2">{items.map(row)}</div>}
            </div>
          );
        })}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">ขนาด/ราคาเป็นค่ามาตรฐานโดยประมาณ — วางแล้วแก้ให้ตรงของจริงได้ทุกช่อง</p>
    </div>
  );
}

// ─── ชิ้นที่เลือก ─────────────────────────────────────────────────────────

export function ItemPanel({ it, room, readOnly, onPatch, onRotate, onDuplicate, onDelete, onClose, onGoods, modelSlot }: {
  it: PlanItem; room: PlanData["room"]; readOnly?: boolean;
  onPatch: (patch: Partial<PlanItem>) => void; onRotate: () => void; onDuplicate: () => void; onDelete: () => void; onClose: () => void;
  /** เปิดป๊อปจัดของบนชั้น */
  onGoods?: () => void;
  /** ช่องโมเดล 3D (.glb) */
  modelSlot?: ReactNode;
}) {
  const levels = canHoldGoods(it) ? goodsPerLevel(it) : [];
  const g = wallGaps(it, room);
  return (
    <div className="space-y-2">
      <PanelTitle right={<button type="button" onClick={onClose} className="text-xs text-slate-400 hover:text-slate-600">ตั้งค่าห้อง</button>}>ชิ้นที่เลือก</PanelTitle>
      <TextField label="ชื่อ" value={it.name} disabled={readOnly} onCommit={(v) => onPatch({ name: v.trim() || it.name })} />
      <div className="grid grid-cols-3 gap-1.5">
        <NumField label="กว้าง" value={it.w} min={1} max={2000} disabled={readOnly} onCommit={(v) => onPatch({ w: v })} />
        <NumField label="ลึก" value={it.d} min={1} max={2000} disabled={readOnly} onCommit={(v) => onPatch({ d: v })} />
        <NumField label="สูง" value={it.h} min={1} max={2000} disabled={readOnly} onCommit={(v) => onPatch({ h: v })} />
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <NumField label="สูงจากพื้น" value={it.elev} max={room.h} disabled={readOnly} onCommit={(v) => onPatch({ elev: v })} />
        <label className="block">
          <span className="text-[11px] text-slate-500">สี</span>
          <input type="color" value={it.color} disabled={readOnly} onChange={(e) => onPatch({ color: e.target.value })} className="h-8 w-full cursor-pointer rounded-md border border-slate-200 bg-white p-0.5" />
        </label>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        <NumField label="จุดกลาง ห่างผนังซ้าย" value={it.x} min={-500} max={room.w + 500} disabled={readOnly} onCommit={(v) => onPatch({ x: v })} />
        <NumField label="จุดกลาง ห่างผนังบน" value={it.y} min={-500} max={room.d + 500} disabled={readOnly} onCommit={(v) => onPatch({ y: v })} />
      </div>
      <div className="rounded-md bg-slate-50 px-2 py-1.5 text-[11px] leading-relaxed text-slate-500">
        ห่างผนัง: ซ้าย {g.w} · ขวา {g.e} · บน {g.n} · หน้าร้าน {g.s} ซม. · หมุน {it.rot}°
      </div>
      {levels.length > 0 && (
        <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-2">
          <div className="flex items-center gap-1.5 text-sm font-medium text-violet-900"><Icon value="i:shopping-bag" /> ของบนชั้น <span className="ml-auto text-xs font-normal text-violet-700">{it.goods?.length ?? 0} ใบ</span></div>
          {!!it.goods?.length && (
            <div className="mt-1 text-[11px] leading-relaxed text-violet-800">{levels.filter((l) => l.count).map((l) => `${l.level.label} ${l.count}`).join(" · ")}</div>
          )}
          {onGoods && <button type="button" onClick={onGoods} className="mt-1.5 w-full rounded-md bg-violet-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-violet-700">{readOnly ? "ดูของบนชั้น" : "จัดกระเป๋าบนชั้น (ขนาดจริง)"}</button>}
        </div>
      )}
      {modelSlot}
      <NumField label="ราคาประมาณ/ชิ้น" value={it.price} max={10_000_000} suffix="บาท" disabled={readOnly} onCommit={(v) => onPatch({ price: v })} />
      <TextField label="โน้ต (ร้านที่สั่ง / วัสดุ)" value={it.note ?? ""} multiline disabled={readOnly} onCommit={(v) => onPatch({ note: v.trim() || undefined })} />
      {!readOnly && (
        <div className="flex gap-1.5 pt-1">
          <button type="button" onClick={onRotate} className="flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs hover:bg-slate-50" title="หมุน 90° (R)"><Icon value="i:refresh" /> หมุน 90°</button>
          <button type="button" onClick={onDuplicate} className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs hover:bg-slate-50" title="ทำสำเนา (Ctrl+D)"><Icon value="i:copy" /> สำเนา</button>
          <button type="button" onClick={onDelete} className="flex items-center justify-center rounded-md border border-rose-200 bg-white px-2 py-1.5 text-xs text-rose-600 hover:bg-rose-50" title="เอาออก (Delete)" aria-label="เอาชิ้นนี้ออก"><Icon value="i:trash" /></button>
        </div>
      )}
    </div>
  );
}

// ─── ห้อง + ประตู/หน้าต่าง ─────────────────────────────────────────────────

export function RoomPanel({ data, readOnly, onRoom, onOpenings, onOpenWalls }: {
  data: PlanData; readOnly?: boolean;
  onRoom: (room: PlanData["room"]) => void; onOpenings: (next: Opening[]) => void;
  onOpenWalls: (next: Wall[]) => void;
}) {
  const open = new Set(data.openWalls ?? []);
  const toggleWall = (w: Wall) => onOpenWalls((Object.keys(WALL_LABEL) as Wall[]).filter((x) => (x === w ? !open.has(x) : open.has(x))));
  const { room } = data;
  const a = areaStats(data);
  const patchOpening = (id: string, p: Partial<Opening>) => onOpenings(data.openings.map((o) => (o.id === id ? { ...o, ...p } : o)));
  const add = (kind: Opening["kind"]) => onOpenings([...data.openings, {
    id: `o${Date.now().toString(36)}`, kind, wall: kind === "door" ? "s" : "e",
    offset: 50, width: kind === "door" ? 90 : 120, height: kind === "door" ? 210 : 120, sill: kind === "door" ? 0 : 90,
  }]);
  return (
    <div className="space-y-2">
      <PanelTitle>ขนาดห้อง</PanelTitle>
      <div className="grid grid-cols-3 gap-1.5">
        <NumField label="กว้าง" value={room.w} min={100} max={5000} disabled={readOnly} onCommit={(v) => onRoom({ ...room, w: v })} />
        <NumField label="ลึก" value={room.d} min={100} max={5000} disabled={readOnly} onCommit={(v) => onRoom({ ...room, d: v })} />
        <NumField label="สูงเพดาน" value={room.h} min={200} max={1000} disabled={readOnly} onCommit={(v) => onRoom({ ...room, h: v })} />
      </div>
      <div className="rounded-md bg-slate-50 px-2 py-1.5 text-[11px] text-slate-500">พื้นที่ {a.room} ตร.ม. · ของตั้งพื้นกิน {a.used} ตร.ม. ({a.pct}%) {a.pct > 45 ? "· แน่นไป ควรเหลือที่เดินมากกว่านี้" : ""}</div>

      <PanelTitle right={!readOnly && (
        <button type="button" onClick={() => onOpenWalls(open.size === 4 ? [] : ["n", "s", "e", "w"])} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] hover:bg-slate-50">{open.size === 4 ? "ใส่ผนังครบ" : "เอาผนังออกหมด"}</button>
      )}>ผนัง</PanelTitle>
      <div className="grid grid-cols-2 gap-1">
        {(["n", "s", "w", "e"] as Wall[]).map((w) => (
          <label key={w} className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs ${open.has(w) ? "border-dashed border-slate-300 text-slate-400" : "border-slate-200 bg-white text-slate-700"}`}>
            <input type="checkbox" checked={!open.has(w)} disabled={readOnly} onChange={() => toggleWall(w)} className="accent-indigo-600" />
            {WALL_LABEL[w].replace(" (หน้าร้าน)", "")}
          </label>
        ))}
      </div>
      {open.size > 0 && <div className="text-[11px] text-slate-500">ไม่ติ๊ก = พื้นที่โล่ง (เช่น บูธป๊อปอัปในห้าง) · ประตู/หน้าต่างบนผนังนั้นจะไม่แสดง</div>}

      <PanelTitle right={!readOnly && (
        <span className="flex gap-1">
          <button type="button" onClick={() => add("door")} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] hover:bg-slate-50">+ ประตู</button>
          <button type="button" onClick={() => add("window")} className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] hover:bg-slate-50">+ หน้าต่าง</button>
        </span>
      )}>ประตู / หน้าต่าง</PanelTitle>
      {data.openings.length === 0 && <div className="text-xs text-slate-400">ยังไม่มี — กด + ประตู</div>}
      {data.openings.map((o) => (
        <div key={o.id} className="space-y-1.5 rounded-lg border border-slate-200 p-2">
          <div className="flex items-center gap-1.5">
            <Icon value={o.kind === "door" ? "i:door" : "i:layout-board"} className="text-slate-400" />
            <span className="flex-1 text-sm">{o.kind === "door" ? "ประตู" : "หน้าต่าง"}</span>
            {!readOnly && <button type="button" onClick={() => onOpenings(data.openings.filter((x) => x.id !== o.id))} className="text-slate-400 hover:text-rose-600" aria-label="ลบช่องนี้"><Icon value="i:trash" /></button>}
          </div>
          <select className={inputCls} value={o.wall} disabled={readOnly} onChange={(e) => patchOpening(o.id, { wall: e.target.value as Wall })}>
            {(Object.keys(WALL_LABEL) as Wall[]).map((w) => <option key={w} value={w}>{WALL_LABEL[w]}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-1.5">
            <NumField label={o.wall === "n" || o.wall === "s" ? "ห่างมุมซ้าย" : "ห่างมุมบน"} value={o.offset} disabled={readOnly} onCommit={(v) => patchOpening(o.id, { offset: v })} />
            <NumField label="กว้าง" value={o.width} min={30} max={1000} disabled={readOnly} onCommit={(v) => patchOpening(o.id, { width: v })} />
            <NumField label="สูง" value={o.height} min={20} max={1000} disabled={readOnly} onCommit={(v) => patchOpening(o.id, { height: v })} />
            {o.kind === "window" && <NumField label="ขอบล่างสูงจากพื้น" value={o.sill} disabled={readOnly} onCommit={(v) => patchOpening(o.id, { sill: v })} />}
          </div>
        </div>
      ))}
      <p className="text-[11px] leading-relaxed text-slate-400">เสา / ผนังกั้น เพิ่มจากคลัง หมวด "โครงสร้างห้อง"</p>
    </div>
  );
}

// ─── สรุป / เช็กลิสต์ / คำเตือน ─────────────────────────────────────────────

export function SummaryPanel({ data }: { data: PlanData }) {
  const s = useMemo(() => planSummary(data), [data]);
  if (!s.rows.length) return <div className="py-6 text-center text-sm text-slate-400">ยังไม่มีเฟอร์นิเจอร์ — เลือกจากคลังทางซ้ายเพื่อเริ่มจัดร้าน</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-sm">
        <thead><tr className="border-b border-slate-200 text-left text-[11px] text-slate-500">
          <th className="py-1.5 font-normal">รายการ</th><th className="font-normal">ขนาด (ก×ล×ส ซม.)</th><th className="text-right font-normal">จำนวน</th><th className="text-right font-normal">ราคา/ชิ้น</th><th className="text-right font-normal">รวม</th>
        </tr></thead>
        <tbody>
          {s.rows.map((r) => (
            <tr key={r.key} className="border-b border-slate-100">
              <td className="py-1.5"><span className="block">{r.name}</span><span className="text-[11px] text-slate-400">{r.group}</span></td>
              <td className="text-slate-600">{r.size}</td>
              <td className="text-right">{r.qty}</td>
              <td className="text-right text-slate-600">{r.unitPrice.toLocaleString("th-TH")}</td>
              <td className="text-right">{r.total.toLocaleString("th-TH")}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="text-sm font-medium"><td className="py-2">รวม</td><td /><td className="text-right">{s.totalQty}</td><td /><td className="text-right">{fmtBaht(s.totalPrice)}</td></tr></tfoot>
      </table>
      <p className="mt-1 text-[11px] text-slate-400">ราคาประมาณการ — แก้ราคาแต่ละชิ้นได้ในแผงชิ้นที่เลือก · ไม่นับเสา/โครงสร้างที่ราคา 0</p>
    </div>
  );
}

export function ChecklistPanel({ data, readOnly, onToggleSkip, onAdd }: { data: PlanData; readOnly?: boolean; onToggleSkip: (key: string) => void; onAdd: (catKey: string) => void }) {
  const rows = useMemo(() => checklistStatus(data), [data]);
  const must = rows.filter((r) => r.level === "must");
  const okMust = must.filter((r) => r.state === "ok" || r.state === "skip").length;
  const badge = (r: (typeof rows)[number]) => r.state === "ok" ? <span className="rounded bg-emerald-50 px-1.5 text-[11px] text-emerald-700">มีแล้ว {r.count}</span>
    : r.state === "few" ? <span className="rounded bg-amber-50 px-1.5 text-[11px] text-amber-700">มี {r.count} ควร ≥ {r.min}</span>
    : r.state === "skip" ? <span className="rounded bg-slate-100 px-1.5 text-[11px] text-slate-500">ไม่ต้องมี</span>
    : <span className={`rounded px-1.5 text-[11px] ${r.level === "must" ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-600"}`}>ยังไม่มี</span>;
  return (
    <div>
      <div className="mb-2 text-sm">ของจำเป็นครบ <b className="font-medium">{okMust}/{must.length}</b> ข้อ</div>
      <div className="grid gap-x-4 md:grid-cols-2">
        {rows.map((r) => (
          <div key={r.key} className="flex items-start gap-2 border-b border-slate-100 py-1.5">
            <Icon value={r.state === "ok" || r.state === "skip" ? "i:circle-check" : r.level === "must" ? "i:alert-circle" : "i:circle-dashed"}
              className={`mt-0.5 flex-none ${r.state === "ok" ? "text-emerald-500" : r.state === "skip" ? "text-slate-300" : r.level === "must" ? "text-rose-500" : "text-slate-400"}`} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 text-sm">{r.label} {r.level === "should" && <span className="text-[11px] text-slate-400">(ควรมี)</span>} {badge(r)}</div>
              <div className="text-[11px] text-slate-400">{r.why}</div>
            </div>
            {!readOnly && (
              <div className="flex flex-none flex-col items-end gap-0.5">
                {r.state !== "ok" && r.state !== "skip" && <button type="button" onClick={() => onAdd(r.cats[0])} className="text-[11px] text-indigo-600 hover:underline">+ เพิ่ม</button>}
                <button type="button" onClick={() => onToggleSkip(r.key)} className="text-[11px] text-slate-400 hover:underline">{r.state === "skip" ? "ต้องมี" : "ไม่ต้องมี"}</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function WarningPanel({ warnings, onPick }: { warnings: PlanWarning[]; onPick: (id: string) => void }) {
  if (!warnings.length) return <div className="flex items-center gap-2 py-4 text-sm text-emerald-700"><Icon value="i:circle-check" /> ไม่มีชิ้นชนกัน ทางเดินกว้างพอ ไม่บังประตู</div>;
  return (
    <ul className="space-y-1">
      {warnings.map((w, i) => (
        <li key={i}>
          <button type="button" onClick={() => onPick(w.ids[0])} className="flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-50">
            <Icon value={w.level === "danger" ? "i:alert-octagon" : "i:alert-triangle"} className={`mt-0.5 flex-none ${w.level === "danger" ? "text-rose-500" : "text-amber-500"}`} />
            <span className="flex-1">{w.text}</span>
            <span className="text-[11px] text-slate-400">ไปที่ชิ้น</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

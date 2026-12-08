"use client";

/**
 * ชิ้นส่วนหน้า "หนี้" /bank-debts ตามดีไซน์ภาพ 1 (สเปกการเงิน 7) — ใช้เฉพาะหน้านี้ (ไม่ใช่ของกลาง)
 *   AttentionBox   กล่อง "ต้องจัดการก่อน" 3 ช่อง (เกินกำหนดแล้ว / ขาดตารางผ่อน / บัตรเครดิตข้อมูลเก่า) กดแล้วกรองรายการ
 *   UpcomingCard   การ์ด "ครบกำหนดเร็วๆ นี้" (ป้ายวันที่ · ชื่อ · ประเภท · อีกกี่วัน · ยอด)
 *   WhereBar       "หนี้อยู่ที่ไหนบ้าง" แถบสัดส่วน + คำอธิบาย (ยอด · %)
 *   DebtSection    ตารางแต่ละหมวด (ขอบซ้ายสีตามหมวด) — คอลัมน์ตามหมวด
 * ตัวเลขทั้งหมดมาจาก /api/bank-debts (DebtItem) — ไม่คำนวณยอดเอง นอกจากรวม/จัดกลุ่ม
 */
import { Icon } from "@/components/icon";
import type { DebtCategory, DebtItem } from "@/app/api/bank-debts/route";
import { RESTRUCTURE_KIND_LABEL, type RestructureKind } from "@/lib/debt-restructure";

export const THB = (n: number) => "฿" + Math.round(n).toLocaleString("th-TH");
/** ฿18.96 ล้าน · ต่ำกว่าล้าน = เต็ม */
export const shortTHB = (n: number) => (Math.abs(n) >= 1_000_000 ? `฿${(n / 1_000_000).toFixed(2)} ล้าน` : THB(n));
const isoParts = (iso: string) => iso.slice(0, 10).split("-").map(Number);
/** 9 ม.ค. 68 */
export const thShort = (iso: string | null | undefined) => {
  if (!iso) return "—";
  const [y, m, d] = isoParts(iso);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" });
};
const thMonth = (iso: string) => { const [y, m] = isoParts(iso); return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("th-TH", { month: "short", timeZone: "UTC" }); };
export const daysFrom = (today: string, iso: string) => {
  const [a, b, c] = isoParts(today), [x, y, z] = isoParts(iso);
  return Math.round((Date.UTC(x, y - 1, z) - Date.UTC(a, b - 1, c)) / 86400000);
};

/** หมวด → ชื่อ/สี (สีบริษัทน้ำเงิน #1F4E79 ตามดีไซน์ · คนรู้จักส้ม · OD เขียวอมฟ้า · บัตรม่วง) */
export const CATEGORY: Record<DebtCategory, { title: string; legend: string; color: string; bar: string }> = {
  bank:   { title: "เงินกู้ธนาคารและสถาบัน", legend: "เงินกู้ธนาคาร/สถาบัน", color: "#1F4E79", bar: "linear-gradient(90deg,#1F4E79,#2F5F8C)" },
  person: { title: "เงินกู้คนรู้จัก", legend: "เงินกู้คนรู้จัก", color: "#D08A2E", bar: "linear-gradient(90deg,#D08A2E,#E8C9A0)" },
  od:     { title: "วงเงิน OD", legend: "OD", color: "#3C9A87", bar: "#8CC5B8" },
  card:   { title: "บัตรเครดิต / บัตรกดเงินสด", legend: "บัตร", color: "#7E57C2", bar: "#B39DDB" },
};
export const CATEGORY_ORDER: DebtCategory[] = ["bank", "person", "od", "card"];

// ---------- ป้ายสถานะ 1 ป้ายต่อแถว (ดีไซน์) — เลือกเรื่องที่ต้องทำก่อน ----------
const PRIMARY_ORDER = ["overdue", "expired", "no_schedule", "negotiating", "bad_balance", "draft", "due_soon", "renew_soon", "near_limit", "unpaid", "paid", "restructured", "ok"];
const CHIP: Record<string, string> = {
  good: "bg-[#E3F4EA] text-[#1E7B4A]",
  warn: "bg-[#FDF0D5] text-[#8A5A00]",
  bad:  "bg-[#FDE8E6] text-[#B42318]",
  grey: "bg-[#EFEDE8] text-slate-600",
  od:   "bg-violet-50 text-violet-700",
};
export function primaryFlag(it: DebtItem) {
  const fl = it.flags.filter((f) => f.key !== "od");
  return [...fl].sort((a, b) => rank(a.key) - rank(b.key))[0] ?? null;
}
const rank = (k: string) => { const i = PRIMARY_ORDER.indexOf(k); return i < 0 ? 50 : i; };
export function StatusChip({ it }: { it: DebtItem }) {
  const f = primaryFlag(it);
  const others = it.flags.filter((x) => x.key !== "od" && x.key !== f?.key).map((x) => x.label);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {f && <span title={others.length ? `อื่น ๆ: ${others.join(" · ")}` : undefined} className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${CHIP[f.tone]}`}>{f.label}</span>}
      {it.restructure_kinds.map((k) => (
        <span key={k} className="inline-block whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700">{RESTRUCTURE_KIND_LABEL[k as RestructureKind] ?? k}</span>
      ))}
    </span>
  );
}

// ---------- ต้องจัดการก่อน ----------
export type Focus = "overdue" | "no_schedule" | "card_stale";
export const FOCUS_LABEL: Record<Focus, string> = { overdue: "เกินกำหนดแล้ว", no_schedule: "ขาดตารางผ่อน", card_stale: "บัตรเครดิตข้อมูลเก่า" };
export const matchFocus = (it: DebtItem, f: Focus) =>
  f === "card_stale" ? it.checks.some((c) => c.key === "card_stale") : it.flags.some((x) => x.key === f);

export function AttentionBox({ items, focus, onFocus }: { items: DebtItem[]; focus: Focus | null; onFocus: (f: Focus | null) => void }) {
  const overdue = items.filter((i) => matchFocus(i, "overdue"));
  const noSched = items.filter((i) => matchFocus(i, "no_schedule")).sort((a, b) => b.outstanding - a.outstanding);
  const stale = items.filter((i) => matchFocus(i, "card_stale"));
  const top = noSched.slice(0, 2).map((i) => `${i.lender} ${shortTHB(i.outstanding)}`);
  const months = [...new Set(stale.map((i) => i.statement_date).filter(Boolean).sort().map((d) => thMonth(d!)))];
  const cards: { key: Focus; n: number; title: string; sub: string; tone: string }[] = [
    { key: "overdue", n: overdue.length, title: "เกินกำหนดแล้ว", sub: "ยังไม่ได้บันทึกจ่าย หรือค้างจริง", tone: "text-[#C0392B]" },
    { key: "no_schedule", n: noSched.length, title: "ขาดตารางผ่อน", sub: top.length ? `รวมก้อน${top.join(" และ")}` : "ทุกก้อนมีตารางผ่อนแล้ว", tone: "text-[#B26A00]" },
    { key: "card_stale", n: stale.length, title: "บัตรเครดิตข้อมูลเก่า", sub: months.length ? `ใบแจ้งยอดล่าสุดเดือน ${months.length > 1 ? `${months[0]}–${months[months.length - 1]}` : months[0]}` : "ใบแจ้งยอดเป็นรอบล่าสุดทุกใบ", tone: "text-[#B26A00]" },
  ];
  return (
    <section className="rounded-2xl border border-[#F2D9A6] bg-[#FFF4DF] p-4 md:p-5">
      <h2 className="mb-3 text-base font-bold text-[#7A4B00]">ต้องจัดการก่อน</h2>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {cards.map((c) => {
          const on = focus === c.key;
          return (
            <button key={c.key} type="button" onClick={() => onFocus(on ? null : c.key)} aria-pressed={on}
              title={on ? "กดอีกครั้งเพื่อดูทั้งหมด" : `กดเพื่อดูเฉพาะ "${c.title}"`}
              className={`flex min-h-[72px] items-center gap-4 rounded-xl border bg-white px-4 py-3 text-left transition hover:border-[#E0B868] ${on ? "border-[#1F4E79] ring-2 ring-[#1F4E79]/30" : "border-[#EEDDB8]"}`}>
              <span className={`w-10 shrink-0 text-center text-2xl font-bold tabular-nums ${c.n > 0 ? c.tone : "text-slate-300"}`}>{c.n}</span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-slate-900">{c.title}</span>
                <span className="mt-0.5 block text-xs leading-snug text-slate-500">{c.sub}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ---------- ครบกำหนดเร็วๆ นี้ ----------
type Upcoming = { key: string; date: string; title: string; amount: number; muted: boolean; id?: string; module?: DebtItem["module"] };
export function buildUpcoming(items: DebtItem[], today: string, horizon = 60): Upcoming[] {
  const out: Upcoming[] = [];
  const inWin = (d: string | null) => !!d && d >= today && daysFrom(today, d) <= horizon;
  const lumpGroups = new Map<string, DebtItem[]>();
  for (const it of items) {
    if (it.kind === "od") {
      if (inWin(it.end_date)) out.push({ key: it.id, date: it.end_date!, title: `OD ${lenderShort(it.lender)} · วงเงินหมดอายุ ต้องต่ออายุ`, amount: it.outstanding, muted: true, id: it.id, module: it.module });
      continue;
    }
    if (!inWin(it.next_due_date)) continue;
    if (it.kind === "loan" && it.lump_sum && it.category === "person") {
      const k = it.next_due_date!;
      if (!lumpGroups.has(k)) lumpGroups.set(k, []);
      lumpGroups.get(k)!.push(it);
      continue;
    }
    const what = it.kind === "card" ? (it.product || "บัตรเครดิต") : it.lump_sum ? "คืนก้อนเดียว" : "งวดเงินกู้";
    out.push({ key: it.id, date: it.next_due_date!, title: `${it.kind === "loan" && it.category === "bank" ? lenderShort(it.lender) : it.name} · ${what}`, amount: it.lump_sum ? it.outstanding : it.next_due_amount, muted: false, id: it.id, module: it.module });
  }
  for (const [date, list] of lumpGroups) {
    const sum = list.reduce((s, i) => s + Math.max(0, i.outstanding), 0);
    out.push(list.length === 1
      ? { key: list[0].id, date, title: `${list[0].name} · คืนก้อนเดียว`, amount: sum, muted: false, id: list[0].id, module: list[0].module }
      : { key: `lump-${date}`, date, title: `เงินกู้คนรู้จัก ${list.length} ก้อน · คืนก้อนเดียว`, amount: sum, muted: false });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
/** "ธนาคารเกียรตินาคินภัทร (KKP)" → "KKP เกียรตินาคินภัทร" · "ธนาคารกสิกรไทย (Kasikornbank)" → "กสิกรไทย" */
export function lenderShort(s: string) {
  const abbr = /\(([A-Z]{2,5})\)/.exec(s)?.[1];
  const base = s.replace(/\(.*?\)/g, "").replace(/^ธนาคาร|^บริษัท/, "").replace(/จำกัด.*$/, "").trim();
  return abbr ? `${abbr} ${base}` : base;
}

export function UpcomingCard({ items, today, onOpen }: { items: DebtItem[]; today: string; onOpen: (u: { id: string; module: DebtItem["module"] }) => void }) {
  const list = buildUpcoming(items, today).slice(0, 4);
  return (
    <section className="rounded-2xl border border-[#ECE7DA] bg-white p-4 md:p-5">
      <h2 className="border-b border-[#ECE7DA] pb-3 text-base font-bold text-slate-900">ครบกำหนดเร็วๆ นี้</h2>
      {list.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">ไม่มีหนี้ครบกำหนดใน 60 วันข้างหน้า</p>
      ) : list.map((u) => {
        const d = daysFrom(today, u.date);
        const [y, m, dd] = isoParts(u.date);
        const mon = new Date(Date.UTC(y, m - 1, dd)).toLocaleDateString("th-TH", { month: "short", timeZone: "UTC" });
        const tone = d <= 1 ? "bg-[#FDE8E6] text-[#B42318]" : d <= 30 ? "bg-[#FDF0D5] text-[#8A5A00]" : "bg-[#EFEDE8] text-slate-600";
        const rel = d === 0 ? "วันนี้" : d === 1 ? "พรุ่งนี้" : `อีก ${d} วัน`;
        const relTone = d <= 1 ? "text-[#B42318]" : d <= 30 ? "text-[#B26A00]" : "text-slate-500";
        const body = (
          <>
            <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-lg leading-tight ${tone}`}>
              <span className="text-center"><span className="block text-lg font-bold tabular-nums">{dd}</span><span className="block text-[10px]">{mon}</span></span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-slate-900">{u.title}</span>
              <span className={`block text-xs font-semibold ${relTone}`}>{rel}</span>
            </span>
            <span className={`shrink-0 tabular-nums ${u.muted ? "text-xs text-slate-500" : "text-sm font-bold text-slate-900"}`}>{u.muted ? shortTHB(u.amount) : THB(u.amount)}</span>
          </>
        );
        return u.id && u.module ? (
          <button key={u.key} type="button" onClick={() => onOpen({ id: u.id!, module: u.module! })} className="flex min-h-[44px] w-full items-center gap-3 border-b border-[#F1EDE3] py-3 text-left last:border-b-0 hover:bg-slate-50">{body}</button>
        ) : (
          <div key={u.key} className="flex items-center gap-3 border-b border-[#F1EDE3] py-3 last:border-b-0">{body}</div>
        );
      })}
    </section>
  );
}

// ---------- หนี้อยู่ที่ไหนบ้าง ----------
export function WhereBar({ items }: { items: DebtItem[] }) {
  const sums = CATEGORY_ORDER.map((c) => ({ c, v: items.filter((i) => i.category === c).reduce((s, i) => s + Math.max(0, i.outstanding), 0) }));
  const total = sums.reduce((s, x) => s + x.v, 0);
  return (
    <section className="rounded-2xl border border-[#ECE7DA] bg-white p-4 md:p-5">
      <h2 className="mb-3 text-base font-bold text-slate-900">หนี้อยู่ที่ไหนบ้าง</h2>
      <div className="flex h-5 w-full overflow-hidden rounded-md bg-slate-100" role="img" aria-label="สัดส่วนหนี้แต่ละหมวด">
        {total > 0 && sums.filter((x) => x.v > 0).map((x) => (
          <div key={x.c} style={{ width: `${(x.v / total) * 100}%`, background: CATEGORY[x.c].bar }} className="h-full border-r-2 border-white last:border-r-0" title={`${CATEGORY[x.c].legend} ${shortTHB(x.v)}`} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-700">
        {sums.filter((x) => x.v > 0).map((x) => (
          <span key={x.c} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: CATEGORY[x.c].color }} />
            {CATEGORY[x.c].legend} {shortTHB(x.v)} · {Math.round((x.v / total) * 100)}%
          </span>
        ))}
      </div>
    </section>
  );
}

// ---------- ตารางต่อหมวด ----------
type Cols = { c3: string; c4: string; amt: string };
const COLS: Record<DebtCategory | "mixed", Cols> = {
  bank:   { amt: "คงเหลือ", c3: "ต่อเดือน", c4: "งวดถัดไป" },
  person: { amt: "คงเหลือ", c3: "วิธีชำระ", c4: "งวดถัดไป" },
  od:     { amt: "ใช้ไป", c3: "ดอกเบี้ยเดือนนี้", c4: "ต่ออายุวงเงิน" },
  card:   { amt: "ยอดค้าง", c3: "ขั้นต่ำ / ต้องจ่าย", c4: "ครบกำหนด" },
  mixed:  { amt: "คงเหลือ", c3: "ต่อเดือน", c4: "งวดถัดไป" },
};
const GRID = "md:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,0.9fr)]";

export function DebtSection({ title, sub, total, color, rows, variant, today, onOpen }: {
  title: string; sub: string; total: number; color: string; rows: DebtItem[];
  variant: DebtCategory | "mixed"; today: string; onOpen: (it: DebtItem) => void;
}) {
  const cols = COLS[variant];
  return (
    <section className="overflow-hidden rounded-2xl border border-[#ECE7DA] bg-white" style={{ borderLeft: `4px solid ${color}` }}>
      <header className="flex items-start justify-between gap-3 px-4 py-4 md:px-5">
        <div className="min-w-0">
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{sub}</p>
        </div>
        <div className="shrink-0 text-xl font-bold tabular-nums text-slate-900">{shortTHB(total)}</div>
      </header>
      <div className={`hidden ${GRID} gap-3 border-y border-[#ECE7DA] bg-[#F7F5F0] px-5 py-2 text-[11px] text-slate-500 md:grid`}>
        <span>รายการ</span><span className="text-right">{cols.amt}</span><span className="text-right">{cols.c3}</span><span>{cols.c4}</span><span>สถานะ</span>
      </div>
      {rows.map((it) => <Row key={it.id} it={it} variant={variant} cols={cols} today={today} onOpen={onOpen} />)}
    </section>
  );
}

function Row({ it, variant, cols, today, onOpen }: { it: DebtItem; variant: DebtCategory | "mixed"; cols: Cols; today: string; onOpen: (it: DebtItem) => void }) {
  const subParts = [it.code, it.company_name || "ยังไม่เลือกบริษัท", it.rate != null && it.rate > 0 ? `${it.rate}%` : ""];
  if (variant === "person" && !it.lump_sum && it.progress != null) subParts.push(`ผ่อนแล้ว ${it.progress}%`);
  if (variant === "mixed") subParts.unshift(it.lender);
  const c3 = it.kind === "od" ? (it.monthly > 0 ? THB(it.monthly) : "—")
    : it.kind === "card" ? (it.monthly > 0 ? THB(it.monthly) : "—")
    : variant === "person" ? (it.lump_sum ? "คืนก้อนเดียว" : it.monthly > 0 ? `${THB(it.monthly)} / เดือน` : "—")
    : it.lump_sum ? "คืนก้อนเดียว" : it.monthly > 0 ? THB(it.monthly) : "—";
  const dueIso = it.kind === "od" ? it.end_date : it.next_due_date;
  const c4 = dueIso ? thShort(dueIso) : it.kind === "loan" && !it.has_schedule ? "— ยังไม่มีตาราง" : "—";
  const late = !!dueIso && dueIso < today && it.kind !== "od";
  return (
    <button type="button" onClick={() => onOpen(it)}
      className={`grid w-full grid-cols-2 gap-x-3 gap-y-1 border-b border-[#F1EDE3] px-4 py-3 text-left last:border-b-0 hover:bg-[#FAF8F3] md:items-center md:px-5 ${GRID}`}>
      <span className="col-span-2 min-w-0 md:col-span-1">
        <span className="block truncate text-sm font-semibold text-slate-900">{it.name}</span>
        <span className="block truncate text-xs text-slate-500">{subParts.filter(Boolean).join(" · ")}</span>
      </span>
      <span className="md:text-right">
        <span className="block text-[11px] text-slate-400 md:hidden">{cols.amt}</span>
        <span className={`text-sm font-semibold tabular-nums ${it.outstanding < 0 ? "text-red-600" : "text-slate-900"}`}>{THB(it.outstanding)}</span>
      </span>
      <span className="text-right">
        <span className="block text-[11px] text-slate-400 md:hidden">{cols.c3}</span>
        <span className={`text-sm tabular-nums ${c3 === "—" ? "text-slate-400" : "text-slate-800"}`} title={it.monthly_source === "stated" ? "ยอดตามสัญญาที่กรอกไว้ (ยังไม่มีตารางผ่อน)" : undefined}>{c3}</span>
      </span>
      <span>
        <span className="block text-[11px] text-slate-400 md:hidden">{cols.c4}</span>
        <span className={`text-sm ${late ? "font-semibold text-[#B42318]" : c4.startsWith("—") ? "text-slate-500" : "text-slate-800"}`}>{c4}</span>
      </span>
      <span className="flex items-center md:block"><StatusChip it={it} /></span>
    </button>
  );
}

export function FocusChip({ focus, count, onClear }: { focus: string; count: number; onClear: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#1F4E79]/30 bg-[#EEF4FA] px-3 py-1 text-[#1F4E79]">
        <Icon name="filter" />กรองเฉพาะ: <b>{focus}</b> · {count} ก้อน
      </span>
      <button type="button" onClick={onClear} className="inline-flex h-9 items-center gap-1 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100"><Icon name="x" />ดูทั้งหมด</button>
    </div>
  );
}

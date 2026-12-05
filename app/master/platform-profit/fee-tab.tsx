"use client";

/**
 * แท็บ "ค่าธรรมเนียมแยกตามแพลตฟอร์ม" — หน้า /master/platform-profit
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 3.2 · กราฟแท่งซ้อน + ข้อเสนอ 4 LINE · 6 เทียบช่วงก่อน · 7 กดตัวเลข → ออเดอร์)
 *   ตอบคำถาม "แต่ละแพลตฟอร์มหักอะไรเท่าไร" — แถว = ประเภท · คอลัมน์ = Shopee / Lazada / TikTok / LINE SHOPPING · ฿ + % ของยอดขาย
 *   ช่วงปัจจุบัน = รวมแถวต่อร้านจาก /api/platform-profit (ไม่โหลดซ้ำ) · ช่วงก่อนหน้า = /api/platform-profit/fees (โหลดตอนเปิดแท็บ)
 *   ป้ายความน่าเชื่อถือต่อแพลตฟอร์ม (FeeBadges) · Export Excel = DataTable ของกลาง · กดตัวเลข = onPick → แท็บต่อออเดอร์กรองเฉพาะใบนั้น
 *   กราฟแท่งซ้อนแนวนอนเล็ก ๆ ในไฟล์นี้ (ยังไม่มีของกลางแบบแนวนอน 100% — components/charts ของหน้าสินค้าที่ขายได้ยังไม่ขึ้น · ถ้าขึ้นแล้วย้ายไปใช้ได้)
 */
import { useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { apiFetch } from "@/lib/api";
import { Icon } from "@/components/icon";
import { PlatformIcon } from "@/components/platform-icon";
import { DataTable } from "@/components/data-table";
import type { DedCat } from "@/lib/order-profit-calc";
import { FeeBadges } from "./agg-breakdown";
import { baht, bahtShort, num, pct, type Cat, type OrderPick, type PlatformOpt, type ShopAgg } from "./types";

/** ยอดรวมต่อแพลตฟอร์ม (เฉพาะช่องที่แท็บนี้ใช้) */
type PfAgg = {
  key: string; orders: number; sales: number; ded: number; dedReal: number; salesReal: number; byCat: Record<DedCat, number>;
  feeReal: number; feeEst: number; feeUnknown: number; feePending: number; feePartial: number; dedEst: number; otherPrice: number; otherUnexplained: number;
};
const NUM_KEYS = ["orders", "sales", "ded", "dedReal", "salesReal", "feeReal", "feeEst", "feeUnknown", "feePending", "feePartial", "dedEst", "otherPrice", "otherUnexplained"] as const;
function byPlatform(shops: readonly (Omit<PfAgg, "key"> & { platform?: string; key: string })[], keyOf: (s: { platform?: string; key: string }) => string): Map<string, PfAgg> {
  const m = new Map<string, PfAgg>();
  for (const s of shops) {
    const k = keyOf(s);
    const g = m.get(k) ?? ({ key: k, byCat: {} as Record<DedCat, number>, ...Object.fromEntries(NUM_KEYS.map((n) => [n, 0])) } as PfAgg);
    for (const n of NUM_KEYS) g[n] += Number(s[n]) || 0;
    for (const [c, v] of Object.entries(s.byCat ?? {})) g.byCat[c as DedCat] = (g.byCat[c as DedCat] ?? 0) + (Number(v) || 0);
    m.set(k, g);
  }
  return m;
}

type Kind = OrderPick["kind"];
type Row = { id: string; kind: Kind | "total"; label: string; color: string | null } & Record<string, unknown>;
const EST_COLOR = "#cbd5e1";

export function FeeTab({ shops, cats, platforms, query, canSettings, onOpenSettings, onPick, tiktokFinance, isWide }: {
  shops: ShopAgg[]; cats: Cat[]; platforms: PlatformOpt[]; query: string;
  canSettings: boolean; onOpenSettings: () => void; onPick: (p: OrderPick) => void; tiktokFinance: boolean | null | undefined; isWide: boolean;
}) {
  const cur = useMemo(() => byPlatform(shops, (s) => s.platform ?? s.key.split("|")[0]), [shops]);
  const [prev, setPrev] = useState<Map<string, PfAgg> | null>(null);
  const [prevRange, setPrevRange] = useState<{ from: string; to: string } | null>(null);
  const [prevErr, setPrevErr] = useState(false);
  useEffect(() => {
    let alive = true; setPrev(null); setPrevErr(false);
    (async () => {
      try {
        const r = await apiFetch(`/api/platform-profit/fees?${query}`); const j = await r.json();
        if (!r.ok || j.error) throw new Error(j.error);
        if (alive) { setPrev(byPlatform(j.platforms as PfAgg[], (s) => s.key)); setPrevRange(j.prev); }
      } catch { if (alive) setPrevErr(true); }
    })();
    return () => { alive = false; };
  }, [query]);

  // คอลัมน์ = ช่องทางขายในตัวกรอง (Shopee/Lazada/TikTok/LINE SHOPPING เสมอ) + ช่องทางอื่นที่มีออเดอร์ในช่วงนี้
  const cols = useMemo(() => platforms.filter((p) => ["shopee", "lazada", "tiktok", "line_shopping"].includes(p.code) || cur.has(p.code)), [platforms, cur]);
  const known = (a: PfAgg | undefined) => !!a && a.feeReal + a.feeEst > 0;

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const add = (id: string, kind: Row["kind"], label: string, color: string | null, val: (a: PfAgg) => number, base: (a: PfAgg) => number) => {
      const r: Row = { id, kind, label, color };
      let any = false;
      for (const p of cols) {
        const a = cur.get(p.code);
        const v = a ? val(a) : 0, b = a ? base(a) : 0;
        r[`${p.code}_amt`] = Math.round(v); r[`${p.code}_pct`] = b > 0 ? Math.round((v / b) * 1000) / 10 : null;
        const pa = prev?.get(p.code);
        const pb = pa ? base(pa) : 0;
        r[`${p.code}_prev`] = pa && pb > 0 ? (val(pa) / pb) * 100 : null;
        if (Math.abs(v) >= 0.5) any = true;
      }
      if (any || kind === "total") out.push(r);
    };
    for (const c of cats) if (c.key !== "other") add(c.key, c.key, c.label, c.color, (a) => a.byCat[c.key] ?? 0, (a) => a.salesReal);
    add("priceDiff", "priceDiff", "ราคาในรายการไม่ตรงกับที่ร้านคิด", "#d6d3d1", (a) => a.otherPrice, (a) => a.salesReal);
    add("unexplained", "unexplained", "อื่น ๆ ที่ร้านไม่บอกรายละเอียด", "#a8a29e", (a) => a.otherUnexplained, (a) => a.salesReal);
    add("estimate", "estimate", "ประมาณ (ยังไม่แยกประเภท)", EST_COLOR, (a) => a.dedEst, (a) => Math.max(0, a.sales - a.salesReal));
    add("total", "total", "รวมร้านหัก", null, (a) => a.ded, (a) => a.sales);
    return out;
  }, [cats, cols, cur, prev]);

  const columns = useMemo<ColumnDef<Row>[]>(() => [
    { accessorKey: "label", header: "ประเภท", cell: ({ row }) => (
      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap ${row.original.kind === "total" ? "font-semibold" : ""}`}>
        {row.original.color && <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: row.original.color }} />}{row.original.label}
      </span>
    ) },
    ...cols.map<ColumnDef<Row>>((p) => ({
      accessorKey: `${p.code}_amt`,
      header: () => <span className="inline-flex items-center gap-1 whitespace-nowrap"><PlatformIcon code={p.code} iconKey={p.icon_key ?? null} size={15} /> {p.name_th}</span>,
      cell: ({ row }) => {
        const r = row.original; const a = cur.get(p.code);
        if (!known(a)) {
          if (r.kind !== "total") return <span className="text-slate-300">—</span>;
          return <span className="text-xs text-slate-400">{a?.orders ? `ยังไม่รู้ (${num(a.orders)} ใบ)` : "ไม่มีออเดอร์"}{canSettings && a?.orders ? <> · <button type="button" onClick={onOpenSettings} className="text-violet-700 underline">ตั้ง %</button></> : null}</span>;
        }
        const amt = Number(r[`${p.code}_amt`]) || 0, pc = r[`${p.code}_pct`] as number | null, pv = r[`${p.code}_prev`] as number | null;
        if (r.kind !== "total" && Math.abs(amt) < 0.5) return <span className="text-slate-300">—</span>;
        const delta = pc != null && pv != null ? pc - pv : null;
        const body = (
          <span className="inline-block text-right tabular-nums">
            <span className={r.kind === "total" ? "font-semibold text-rose-600" : amt < 0 ? "text-emerald-600" : "text-slate-800"}>{amt < 0 ? "+" : ""}{baht(Math.abs(amt))}</span>
            {pc != null && <span className="ml-1 text-xs text-slate-400">{pc.toFixed(1)}%</span>}
            {delta != null && Math.abs(delta) >= 0.1 && <span className={`block text-[11px] ${delta > 0 ? "text-rose-500" : "text-emerald-600"}`}>{delta > 0 ? "▲" : "▼"}{Math.abs(delta).toFixed(1)} จุด</span>}
          </span>
        );
        return <button type="button" onClick={(e) => { e.stopPropagation(); onPick({ platform: p.code, kind: r.kind === "total" ? "all" : r.kind, label: `${p.name_th} · ${r.label}` }); }}
          className="rounded px-1 hover:bg-violet-50 hover:underline decoration-dotted" title="ดูออเดอร์ที่ประกอบเป็นตัวเลขนี้">{body}</button>;
      },
    })),
  ], [cols, cur, canSettings, onOpenSettings, onPick]);

  const anyUnknownPf = cols.filter((p) => (cur.get(p.code)?.orders ?? 0) > 0 && !known(cur.get(p.code)));
  const ttOrders = cur.get("tiktok")?.orders ?? 0;

  return (
    <div className="space-y-4">
      {/* กราฟแท่งซ้อน: แต่ละแพลตฟอร์มหักกี่ % ของยอดขาย แยกประเภท */}
      <div className="space-y-2">
        {cols.map((p) => {
          const a = cur.get(p.code);
          const ok = known(a) && a!.sales > 0;
          const segs = ok ? [...cats.filter((c) => c.key !== "other").map((c) => ({ k: c.key, label: c.label, color: c.color, v: Math.max(0, a!.byCat[c.key] ?? 0) })),
            { k: "other", label: "อื่น ๆ", color: "#a8a29e", v: Math.max(0, (a!.byCat.other ?? 0)) }, { k: "est", label: "ประมาณ", color: EST_COLOR, v: Math.max(0, a!.dedEst) }].filter((s) => s.v > 0) : [];
          const scale = 60;   // แกน 0–60% ของยอดขาย
          return (
            <div key={p.code} className="flex items-center gap-2 text-xs">
              <span className={`inline-flex shrink-0 items-center gap-1 ${isWide ? "w-36" : "w-24"}`}><PlatformIcon code={p.code} iconKey={p.icon_key ?? null} size={15} /> <span className="truncate">{p.name_th}</span></span>
              <div className="relative h-4 flex-1 overflow-hidden rounded bg-slate-100" role="img" aria-label={ok ? `${p.name_th} ร้านหัก ${pct(a!.ded / a!.sales, 1)} ของยอดขาย` : `${p.name_th} ยังไม่รู้ร้านหัก`}>
                <div className="flex h-full">
                  {segs.map((s) => <span key={s.k} title={`${s.label} ${baht(s.v)} (${pct(s.v / a!.sales, 1)})`} style={{ width: `${(s.v / a!.sales) * 100 / scale * 100}%`, background: s.color }}
                    className={s.k === "est" ? "bg-[repeating-linear-gradient(45deg,transparent_0_3px,rgba(255,255,255,.6)_3px_6px)]" : ""} />)}
                </div>
              </div>
              <span className="w-24 shrink-0 text-right tabular-nums">{ok ? <><b className="font-semibold text-slate-800">{pct(a!.ded / a!.sales, 1)}</b> <span className="text-slate-400">{bahtShort(a!.ded)}</span></> : <span className="text-slate-400">{a?.orders ? "ยังไม่รู้" : "—"}</span>}</span>
            </div>
          );
        })}
        <p className="text-[11px] text-slate-400">ความยาวแท่ง = % ของยอดขาย (เต็มแท่ง = 60%) · ลายเส้น = ประมาณ · ชี้ที่สีเพื่อดูยอด</p>
      </div>

      {/* ป้ายความน่าเชื่อถือแยกแพลตฟอร์ม */}
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600">
        {cols.map((p) => { const a = cur.get(p.code); return a ? <span key={p.code} className="inline-flex items-center gap-1"><PlatformIcon code={p.code} iconKey={p.icon_key ?? null} size={14} /> <FeeBadges a={a} /></span> : null; })}
      </div>

      {tiktokFinance !== true && (ttOrders > 0 || tiktokFinance === false) && (
        <div className="flex gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <Icon name="info" className="mt-0.5 shrink-0" />
          <span>
            TikTok ยังดึงค่าธรรมเนียมจริงไม่ได้ — แอปที่เชื่อมไว้ยังไม่มีสิทธิ์ดูการเงิน · วิธีเปิด: TikTok Partner Center › App &amp; Service › แอปของเรา › จัดการ API › ติ๊ก <b>Finance</b> แล้วกดเผยแพร่ → กลับมาที่ระบบ กด &quot;ตัดการเชื่อมต่อ&quot; แล้วเชื่อมต่อ TikTok ใหม่ (หน้าบัญชีแพลตฟอร์ม) · หลังจากนั้นระบบดึงให้เองทุก 30 นาที
            {canSettings && <> · ระหว่างนี้ <button type="button" onClick={onOpenSettings} className="underline">ตั้ง % ประมาณ</button></>}
          </span>
        </div>
      )}

      <DataTable<Row> key={`f-${isWide}`} stickyMode="page" tableId="platform-profit-fees" data={rows} columns={columns} pageSize={30}
        exportFilename="ค่าธรรมเนียมแยกแพลตฟอร์ม" exportEntityType="platform_profit" emptyMessage="ไม่มีออเดอร์ในช่วงนี้"
        enableCards defaultViewMode={isWide ? "table" : "cards"}
        cardConfig={{ primary: "label", metrics: cols.slice(0, 2).map((p) => `${p.code}_amt`), lines: cols.slice(2).map((p) => `${p.code}_amt`), layout: "compact" }} />
      <p className="px-1 text-xs text-slate-400">
        % ของแต่ละประเภท = เทียบยอดขายของใบที่ร้านส่งค่าจริงแล้ว · แถว &quot;ประมาณ&quot; = เทียบยอดของใบที่ยังไม่รู้ค่าจริง · แถวรวม = เทียบยอดขายทั้งหมด
        {prevRange ? <> · ▲▼ = เทียบช่วงก่อน ({prevRange.from} – {prevRange.to}) หน่วยเป็นจุด %</> : prevErr ? " · โหลดช่วงก่อนหน้าไม่สำเร็จ" : " · กำลังโหลดช่วงก่อนหน้า…"}
        {anyUnknownPf.length > 0 && <> · {anyUnknownPf.map((p) => p.name_th).join(", ")} ยังไม่รู้ร้านหัก</>}
      </p>
    </div>
  );
}

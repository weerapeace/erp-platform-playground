"use client";

/**
 * 👷 ดูสูตรตามบทบาท — /master/bom/view?bom=<id> | ?code=<รหัสสูตร> | ?sku=<รหัสสินค้า>  (&role=cut|buy &qty=<จำนวนผลิต>)
 *   ช่างตัด: รูปวัสดุ · ชิ้น · ขนาดตัด · จำนวนชิ้น · ห้ามหมุน · ปริมาณต่อใบ (ไม่โชว์รหัส/ราคา) · ปุ่มพิมพ์ใบตัด A4
 *   จัดซื้อ: รหัส · ชื่อ · หน่วย · ยอดรวมตามจำนวนผลิต (รวมรหัสซ้ำ) · ราคาเฉพาะคนมีสิทธิ์ดูต้นทุน · ส่งออก Excel
 *   ข้อมูลสูตรชุดเดียว (GET /api/bom/role-view) · อ่านอย่างเดียว — แก้สูตรที่หน้า /master/bom · กติกา lib/bom-role-view
 *   ของกลาง: PlaygroundShell · MiniTable · HoverPreview · state-views · r2ImageUrl
 */
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { HoverPreview } from "@/components/hover-image";
import { Icon } from "@/components/icon";
import { EmptyState, ErrorState, LoadingState } from "@/components/state-views";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { useMediaQuery } from "@/lib/use-media-query";
import { buyerRows, buyerTotal, cutterRows, type BuyRow, type CutRow, type RoleViewLine } from "@/lib/bom-role-view";

type Header = { id: string; bom_code: string; product_sku: string | null; product_name: string | null; version: string | null; status: string | null; is_active: boolean | null; product_image: string | null };
type Role = "cut" | "buy";
const ROLE_KEY = "bom-view-role";

const img = (k: string | null, w: number) => (!k ? null : k.startsWith("http") ? k : r2ImageUrl(k, w));
const fq = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("th-TH", { maximumFractionDigits: 4 }));
const baht = (n: number | null | undefined) => (n == null ? "—" : `฿${n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);

function Thumb({ k, size = 44 }: { k: string | null; size?: number }) {
  return (
    <HoverPreview url={img(k, 640)} previewW={360}>
      <div className="shrink-0 overflow-hidden rounded-md border border-slate-100 bg-white flex items-center justify-center" style={{ width: size, height: size }}>
        {k ? <img src={img(k, 120) ?? ""} alt="" className="max-h-full max-w-full object-contain" loading="lazy" /> : <Icon value="i:photo" className="text-slate-200" />}
      </div>
    </HoverPreview>
  );
}

function Inner() {
  const sp = useSearchParams();
  const router = useRouter();
  const canView = usePermission("products.view");
  const phone = useMediaQuery("(max-width: 767px)");
  const bom = sp.get("bom") ?? ""; const code = sp.get("code") ?? ""; const sku = sp.get("sku") ?? "";
  const [role, setRoleState] = useState<Role>(() => {
    const r = sp.get("role");
    if (r === "cut" || r === "buy") return r;
    try { const v = localStorage.getItem(ROLE_KEY); if (v === "cut" || v === "buy") return v; } catch { /* ไม่มีที่จำ */ }
    return "cut";
  });
  const setRole = (r: Role) => { setRoleState(r); try { localStorage.setItem(ROLE_KEY, r); } catch { /* ไม่เป็นไร */ } };
  const [qty, setQty] = useState<number>(() => Math.max(1, Number(sp.get("qty")) || 100));
  const [data, setData] = useState<{ header: Header; lines: RoleViewLine[]; can_cost: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [lookup, setLookup] = useState("");

  const param = bom ? `bom=${encodeURIComponent(bom)}` : code ? `code=${encodeURIComponent(code)}` : sku ? `sku=${encodeURIComponent(sku)}` : "";
  const load = async () => {
    if (!param) return;
    setLoading(true); setErr(null);
    try {
      const res = await apiFetch(`/api/bom/role-view?${param}`); const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่"); }
    finally { setLoading(false); }
  };
  useEffect(() => { if (canView) void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [canView, param]);

  const cut = useMemo(() => (data ? cutterRows(data.lines) : []), [data]);
  const buy = useMemo(() => (data ? buyerRows(data.lines, qty) : []), [data, qty]);
  const total = useMemo(() => buyerTotal(buy), [buy]);

  if (!canView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับผู้มีสิทธิ์ดูสินค้า (products.view)" /></PlaygroundShell>;

  const cutCols: MiniColumn<CutRow>[] = [
    { key: "mat", header: "วัสดุ", width: "2fr", sortValue: (r) => r.material, cell: (r) => (
      <div className="flex min-w-0 items-center gap-2">
        <Thumb k={r.image_key} />
        <div className="min-w-0"><div className="truncate text-[13px] text-slate-800">{r.material}</div><div className="truncate text-[11px] text-slate-400">{r.material_type ?? ""}{r.optional ? " · ไม่บังคับ" : ""}</div></div>
      </div>) },
    { key: "piece", header: "ชิ้น", width: "8rem", sortValue: (r) => r.piece ?? "", cell: (r) => <span className="text-[12.5px] text-slate-600">{r.piece ?? "—"}</span> },
    { key: "size", header: "ขนาดตัด", width: "9rem", cell: (r) => <span className="text-[12.5px] text-slate-700">{r.size ?? "—"}{r.no_rotate && <span className="ml-1 text-[11px] text-amber-700">ห้ามหมุน</span>}</span> },
    { key: "pcs", header: "จำนวนชิ้น", align: "right", width: "6rem", cell: (r) => <span className="tabular-nums text-[12.5px]">{r.pieces == null ? "—" : fq(r.pieces)}</span> },
    { key: "qty", header: "ใช้ต่อใบ", align: "right", width: "7rem", cell: (r) => <span className="tabular-nums text-[12.5px]">{fq(r.qty)} <span className="text-[11px] text-slate-400">{r.uom ?? ""}</span></span> },
  ];
  const cutCard = (r: CutRow) => (
    <div className="flex gap-2.5 p-2.5">
      <Thumb k={r.image_key} size={56} />
      <div className="min-w-0 flex-1">
        <div className="text-[13.5px] font-medium text-slate-800 break-words">{r.material}</div>
        {r.piece && <div className="text-[12px] text-slate-600">ชิ้น: {r.piece}</div>}
        <div className="text-[12px] text-slate-600">{r.size ? `ตัด ${r.size} · ${fq(r.pieces)} ชิ้น` : "ไม่มีขนาดตัด"}{r.no_rotate ? " · ห้ามหมุน" : ""}</div>
        <div className="text-[12px] text-slate-500">ใช้ {fq(r.qty)} {r.uom ?? ""} ต่อใบ{r.optional ? " · ไม่บังคับ" : ""}</div>
      </div>
    </div>
  );
  const buyCols: MiniColumn<BuyRow>[] = [
    { key: "code", header: "รหัส", width: "9rem", sortValue: (r) => r.code ?? "", cell: (r) => <span className="font-mono text-[12px] text-slate-700">{r.code ?? "—"}</span> },
    { key: "name", header: "ชื่อวัตถุดิบ", width: "2fr", sortValue: (r) => r.name, cell: (r) => <div className="min-w-0"><div className="truncate text-[12.5px] text-slate-800">{r.name}</div><div className="truncate text-[11px] text-slate-400">{r.material_type ?? ""}{r.lines > 1 ? ` · รวม ${r.lines} บรรทัด` : ""}</div></div> },
    { key: "per", header: "ต่อใบ", align: "right", width: "6.5rem", sortValue: (r) => r.per_unit, exportValue: (r) => r.per_unit, cell: (r) => <span className="tabular-nums text-[12.5px] text-slate-600">{fq(r.per_unit)}</span> },
    { key: "total", header: `ยอดรวม (${qty.toLocaleString("th-TH")} ใบ)`, align: "right", width: "9rem", sortValue: (r) => r.total, exportValue: (r) => r.total,
      cell: (r) => <span className="tabular-nums text-[13px] font-medium text-slate-800">{fq(r.total)}</span> },
    { key: "uom", header: "หน่วย", width: "5rem", sortValue: (r) => r.uom ?? "", cell: (r) => <span className="text-[12.5px] text-slate-600">{r.uom ?? "—"}</span> },
    ...(data?.can_cost ? [
      { key: "price", header: "ราคา/หน่วย", align: "right", width: "7rem", sortValue: (r: BuyRow) => r.unit_price ?? 0, exportValue: (r: BuyRow) => r.unit_price, exportPermission: "products.cost.view",
        cell: (r: BuyRow) => <span className="tabular-nums text-[12.5px] text-slate-500">{baht(r.unit_price)}</span> } satisfies MiniColumn<BuyRow>,
      { key: "amount", header: "เป็นเงิน", align: "right", width: "8rem", sortValue: (r: BuyRow) => r.amount ?? 0, exportValue: (r: BuyRow) => r.amount, exportPermission: "products.cost.view",
        cell: (r: BuyRow) => <span className="tabular-nums text-[12.5px] text-slate-700">{baht(r.amount)}</span> } satisfies MiniColumn<BuyRow>,
    ] : []),
  ];
  const buyCard = (r: BuyRow) => (
    <div className="p-2.5">
      <div className="flex items-baseline justify-between gap-2"><span className="font-mono text-[12px] text-slate-600">{r.code ?? "—"}</span><span className="tabular-nums text-[14px] font-medium text-slate-800">{fq(r.total)} {r.uom ?? ""}</span></div>
      <div className="text-[13px] text-slate-800 break-words">{r.name}</div>
      <div className="text-[12px] text-slate-500">ต่อใบ {fq(r.per_unit)}{data?.can_cost && r.amount != null ? ` · ${baht(r.amount)}` : ""}</div>
    </div>
  );
  const segBtn = (on: boolean) => `h-8 rounded-lg border px-3 text-[13px] ${on ? "border-blue-500 bg-blue-50 text-blue-700 font-medium" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`;

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-[1100px] space-y-4 p-3 sm:p-5">
        {!param ? (
          <div className="space-y-3">
            <h1 className="text-lg font-semibold text-slate-800">ดูสูตรตามบทบาท</h1>
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const v = lookup.trim(); if (v) router.push(`/master/bom/view?${v.toUpperCase().startsWith("BOM-") ? "code" : "sku"}=${encodeURIComponent(v)}`); }}>
              <input value={lookup} onChange={(e) => setLookup(e.target.value)} placeholder="รหัสสินค้า เช่น TML07-01 หรือรหัสสูตร BOM-…" className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm" />
              <button type="submit" className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700">เปิดสูตร</button>
            </form>
            <EmptyState title="เลือกสูตรที่จะดู" hint="พิมพ์รหัสสินค้าหรือรหัสสูตร หรือกด &quot;ดูแบบช่าง/จัดซื้อ&quot; จากหน้าตรวจสุขภาพ BOM / ใช้ที่ไหน" />
          </div>
        ) : loading && !data ? <LoadingState label="กำลังโหลดสูตร…" />
          : err ? <ErrorState title="เปิดสูตรไม่สำเร็จ" hint={err} onRetry={() => void load()} />
          : data && (<>
            <div className="flex flex-wrap items-center gap-3">
              <Thumb k={data.header.product_image} size={56} />
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-lg font-semibold text-slate-800">{data.header.product_sku ?? data.header.bom_code}{data.header.version ? <span className="ml-2 text-sm font-normal text-slate-500">{data.header.version}</span> : null}</h1>
                <div className="truncate text-sm text-slate-500">{data.header.product_name ?? ""} · {data.header.bom_code}{data.header.is_active === false ? " · สูตรปิดใช้แล้ว" : ""}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={segBtn(role === "cut")} onClick={() => setRole("cut")}>ช่างตัด</button>
                <button type="button" className={segBtn(role === "buy")} onClick={() => setRole("buy")}>จัดซื้อ</button>
              </div>
            </div>

            {role === "cut" ? (
              <MiniTable rows={cut} columns={cutCols} rowKey={(r) => r.key} countUnit="รายการ"
                title={<span className="text-[13px] font-medium text-slate-700">วัสดุและชิ้นที่ต้องตัด (ต่อ 1 ใบ)</span>}
                actions={<a href={`/print/bom-cut-sheet?bom=${encodeURIComponent(data.header.id)}&qty=${qty}`} target="_blank" rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] text-slate-700 hover:bg-slate-50"><Icon value="i:printer" />พิมพ์ใบตัด</a>}
                layout="cards" renderCard={cutCard} cardGrid="repeat(auto-fill,minmax(300px,1fr))"
                hideToolbar emptyText="สูตรนี้ยังไม่มีวัตถุดิบ" footnote="ไม่แสดงรหัสและราคา · ปริมาณต่อใบรวมค่าเผื่อเสียตามสูตรแล้ว" />
            ) : (<>
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <label htmlFor="produce-qty">จำนวนที่จะผลิต</label>
                <input id="produce-qty" type="number" min={1} step={1} value={qty}
                  onChange={(e) => setQty(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                  className="h-9 w-28 rounded-lg border border-slate-200 px-2 text-right tabular-nums" />
                <span>ใบ</span>
                {data.can_cost && total != null && <span className="ml-auto rounded-full bg-slate-100 px-3 py-1 text-[13px] text-slate-700">รวมค่าวัตถุดิบ {baht(total)}</span>}
              </div>
              <MiniTable rows={buy} columns={buyCols} rowKey={(r) => r.key} countUnit="รหัส" dense
                searchText={(r) => `${r.code ?? ""} ${r.name}`} searchPlaceholder="ค้นรหัส / ชื่อวัตถุดิบ…"
                renderCard={buyCard} layout={phone ? "cards" : "table"}
                exportOpts={{ filename: `วัตถุดิบ-${data.header.product_sku ?? data.header.bom_code}-${qty}ใบ`, entityType: "bom_purchase_view" }}
                emptyText="สูตรนี้ยังไม่มีวัตถุดิบ"
                footnote={`ยอดรวม = ใช้ต่อใบ × ${qty.toLocaleString("th-TH")} ใบ (สูตรเดียวกับตอนเปิดใบสั่งผลิต) · รหัสเดียวกันรวมเป็นแถวเดียว${data.can_cost ? " · ราคา = ราคาซื้อในข้อมูลวัตถุดิบ" : " · ราคาเห็นเฉพาะผู้มีสิทธิ์ดูต้นทุน"}`} />
            </>)}
          </>)}
      </div>
    </PlaygroundShell>
  );
}

export default function BomRoleViewPage() {
  return <Suspense fallback={<LoadingState />}><Inner /></Suspense>;
}

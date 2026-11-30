"use client";

// ============================================================
// DealerView — หน้าสั่งซื้อของตัวแทนในไลน์บริษัท (LIFF /a?me=dealer) · เจ้าของเลือก 2026-11-30 ข้อ 1,2,3,4
//   ร้านมาจาก id_token ของ LINE ทุกครั้ง (ต้องผูกร้าน + เปิดเป็นตัวแทนที่ /sales/dealers)
//   ราคา = ราคาตัวแทนของร้าน · สต็อก = ป้าย (ไม่บอกเลข) · สั่งแล้ว = รอยืนยัน → ร้านยกเลิกเองได้จนกว่าจะยืนยัน
//   ตะกร้าจำไว้ในเครื่อง (ปิดไลน์แล้วกลับมาได้) · API /api/line-company/dealer · กติกา lib/dealer-portal.ts
// ============================================================
import { useCallback, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icon";
import { initLiffIdToken, type LiffSdk } from "@/lib/liff-client";
import { DEALER_ORDER_STATUS_TEXT, STOCK_BADGE_TEXT, lineSum, type StockBadge } from "@/lib/dealer-portal";
import type { CatalogParent, CatalogSku, DealerOrder, LineDealerResult } from "@/lib/dealer-portal-server";
import { Box, Skeleton } from "./liff-parts";

const GATE_TEXT: Record<"not_linked" | "pending" | "blocked" | "not_dealer", { title: string; body: string }> = {
  not_linked: { title: "ไลน์นี้ยังไม่ได้ผูกกับร้าน", body: "สแกน QR ร้านที่ได้จากพนักงานขาย แล้วเปิดหน้านี้ใหม่ · หรือพิมพ์ถามในแชตได้เลย" },
  pending: { title: "รอพนักงานยืนยันร้าน", body: "ได้รับคำขอผูกไลน์แล้ว พนักงานจะยืนยันร้านให้เร็วที่สุด" },
  blocked: { title: "ไลน์นี้ถูกระงับการใช้งาน", body: "พิมพ์ติดต่อพนักงานในแชตได้เลย" },
  not_dealer: { title: "ร้านนี้ยังไม่ได้เปิดสั่งซื้อแบบตัวแทน", body: "ถ้าต้องการสั่งซื้อราคาส่ง พิมพ์ขอเปิดสิทธิ์ตัวแทนในแชตได้เลย" },
};
const BADGE_CLS: Record<StockBadge, string> = {
  ok: "bg-emerald-50 text-emerald-700", low: "bg-amber-50 text-amber-700", out: "bg-rose-50 text-rose-700", unknown: "bg-slate-100 text-slate-600",
};
const STATUS_CLS: Record<DealerOrder["status"], string> = {
  pending: "bg-amber-50 text-amber-700", confirmed: "bg-emerald-50 text-emerald-700", rejected: "bg-rose-50 text-rose-700", cancelled: "bg-slate-100 text-slate-500",
};
const baht = (v: number) => `฿${v.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
const when = (d: string) => new Date(d).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
type Cart = Record<string, number>;
const CART_KEY = "erp.dealerCart.v1";
const readCart = (): Cart => { try { return JSON.parse(localStorage.getItem(CART_KEY) || "{}") as Cart; } catch { return {}; } };
const saveCart = (c: Cart) => { try { localStorage.setItem(CART_KEY, JSON.stringify(c)); } catch { /* เครื่องไม่ให้จำ — ไม่เป็นไร */ } };

export function DealerView() {
  const [liff, setLiff] = useState<LiffSdk | null>(null);
  const [idToken, setIdToken] = useState("");
  const [data, setData] = useState<LineDealerResult | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"shop" | "orders">("shop");
  const [cart, setCart] = useState<Cart>({});
  const [q, setQ] = useState("");
  const [showCart, setShowCart] = useState(false);
  const [note, setNote] = useState("");
  const [placed, setPlaced] = useState<{ order_no: string; total: number } | null>(null);

  useEffect(() => { setCart(readCart()); }, []);
  useEffect(() => {
    let alive = true;
    initLiffIdToken()
      .then((r) => { if (r && alive) { setLiff(r.liff); setIdToken(r.idToken); } })
      .catch((e: Error) => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, []);

  const call = useCallback(async (body: Record<string, unknown>) => {
    if (!idToken) return null;
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/line-company/dealer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id_token: idToken, ...body }) });
      const j = await r.json().catch(() => ({ error: "เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่" }));
      if (!r.ok || j.error) throw new Error(j.error || "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
      setData(j.data as LineDealerResult);
      return j.data as LineDealerResult;
    } catch (e) { setErr(e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ"); return null; }
    finally { setBusy(false); }
  }, [idToken]);
  useEffect(() => { void call({ action: "load" }); }, [call]);

  const ok = data && data.gate === "ok" ? data : null;
  const skuMap = useMemo(() => new Map((ok?.catalog ?? []).flatMap((p) => p.skus.map((s) => [s.id, { ...s, parent: p.name }] as const))), [ok]);
  const setQty = (id: string, qty: number) => setCart((c) => {
    const nx = { ...c };
    if (qty > 0) nx[id] = Math.min(9999, Math.floor(qty)); else delete nx[id];
    saveCart(nx); return nx;
  });
  // ตะกร้าเฉพาะตัวที่ยังขายอยู่ (ตัวที่ปิดขาย/หมดไปแล้วไม่นับ)
  const cartLines = useMemo(() => Object.entries(cart).flatMap(([id, qty]) => {
    const s = skuMap.get(id);
    return s && s.price !== null ? [{ s, qty, unit_price: s.price }] : [];
  }), [cart, skuMap]);
  const total = lineSum(cartLines.map((l) => ({ qty: l.qty, unit_price: l.unit_price })));
  const stale = Object.keys(cart).length - cartLines.length;

  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!ok) return [];
    if (!k) return ok.catalog;
    return ok.catalog.map((p) => ({ ...p, skus: p.name.toLowerCase().includes(k) || p.code.toLowerCase().includes(k) ? p.skus : p.skus.filter((s) => `${s.code} ${s.name} ${s.color ?? ""}`.toLowerCase().includes(k)) })).filter((p) => p.skus.length);
  }, [ok, q]);

  async function submit() {
    if (!cartLines.length) return;
    const outs = cartLines.filter((l) => l.s.badge === "out");
    if (outs.length) { setErr(`${outs.map((l) => l.s.code).join(", ")} หมดแล้ว เอาออกจากตะกร้าก่อน`); return; }
    if (!window.confirm(`ส่งคำสั่งซื้อ ${cartLines.length} รายการ รวม ${baht(total)} ?\nร้านจะยืนยันอีกครั้งก่อนจัดส่ง`)) return;
    const r = await call({ action: "submit", lines: cartLines.map((l) => ({ sku_id: l.s.id, qty: l.qty })), note });
    if (r && r.gate === "ok" && r.placed) { setPlaced(r.placed); setCart({}); saveCart({}); setNote(""); setShowCart(false); setTab("orders"); }
  }
  async function cancel(o: DealerOrder) {
    if (!window.confirm(`ยกเลิกคำสั่งซื้อ ${o.order_no} ?`)) return;
    await call({ action: "cancel", order_id: o.id });
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-slate-50 pb-28 md:max-w-3xl">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 px-4 pt-4 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900">สั่งซื้อสินค้า (ตัวแทน)</h1>
            {ok && <p className="truncate text-xs text-slate-500">{ok.shop}{ok.tier_name ? ` · ระดับ ${ok.tier_name}` : ""}</p>}
          </div>
          {liff?.closeWindow && <button type="button" onClick={() => liff.closeWindow?.()} className="h-9 rounded-lg border border-slate-200 px-3 text-xs text-slate-600">ปิด</button>}
        </div>
        <nav className="mt-3 grid grid-cols-2 gap-1">
          {([["shop", "cart", "สั่งซื้อ"], ["orders", "receipt", "คำสั่งซื้อของฉัน"]] as const).map(([k, ic, label]) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={`flex h-10 items-center justify-center gap-1 border-b-2 text-sm ${tab === k ? "border-emerald-600 font-semibold text-emerald-700" : "border-transparent text-slate-500"}`}>
              <Icon name={ic} /> {label}
            </button>
          ))}
        </nav>
      </header>

      <div className="space-y-3 p-4">
        {err && <Box tone="danger" title="ทำรายการไม่สำเร็จ" body={err} action={idToken ? { label: "โหลดใหม่", onClick: () => void call({ action: "load" }) } : undefined} />}
        {!data ? (!err && <Skeleton />) : data.gate !== "ok" ? (
          <Box tone={data.gate === "pending" ? "warning" : "muted"} title={GATE_TEXT[data.gate].title} body={GATE_TEXT[data.gate].body} />
        ) : tab === "shop" ? (
          <>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นรหัส / ชื่อ / สี" className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-sm" />
            </div>
            {filtered.length === 0 ? (
              <Box tone="muted" title={q ? "ไม่พบสินค้าที่ค้น" : "ยังไม่มีสินค้าที่เปิดให้สั่ง"} body={q ? "ลองค้นด้วยรหัสสินค้าหรือคำอื่น" : "ร้านยังไม่ได้เปิดสินค้าให้ตัวแทน พิมพ์ถามในแชตได้เลย"} />
            ) : filtered.map((p) => <ParentCard key={p.id} p={p} cart={cart} setQty={setQty} />)}
          </>
        ) : (
          <>
            {placed && <Box tone="success" title={`ส่งคำสั่งซื้อ ${placed.order_no} แล้ว`} body={`ยอด ${baht(placed.total)} · ร้านจะยืนยันและแจ้งกลับ ระหว่างนี้ยกเลิกเองได้`} />}
            {ok!.orders.length === 0 ? <Box tone="muted" title="ยังไม่มีคำสั่งซื้อ" body="เลือกสินค้าในแท็บสั่งซื้อ แล้วกดส่งคำสั่งซื้อ" /> : ok!.orders.map((o) => (
              <div key={o.id} className="rounded-2xl border border-slate-200 bg-white p-3">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{o.order_no}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${STATUS_CLS[o.status]}`}>{DEALER_ORDER_STATUS_TEXT[o.status]}</span>
                  <span className="ml-auto text-xs text-slate-500">{when(o.created_at)}</span>
                </div>
                <ul className="mt-2 space-y-1 text-sm text-slate-700">
                  {o.lines.map((l, i) => <li key={i} className="flex gap-2"><span className="min-w-0 flex-1 truncate">{l.sku_code} {l.name}</span><span className="shrink-0">× {l.qty}</span><span className="w-20 shrink-0 text-right">{baht(l.qty * l.unit_price)}</span></li>)}
                </ul>
                <div className="mt-2 flex items-center border-t border-slate-100 pt-2 text-sm">
                  <span className="font-semibold">รวม {baht(o.total)}</span>
                  {o.bill_no && <span className="ml-2 text-xs text-slate-500">ใบขาย {o.bill_no}</span>}
                  {o.status === "pending" && <button type="button" disabled={busy} onClick={() => void cancel(o)} className="ml-auto h-8 rounded-lg border border-rose-200 px-3 text-xs text-rose-700">ยกเลิก</button>}
                </div>
                {o.reject_reason && <p className="mt-1 text-xs text-rose-700">เหตุผล: {o.reject_reason}</p>}
                {o.note && <p className="mt-1 text-xs text-slate-500">หมายเหตุ: {o.note}</p>}
              </div>
            ))}
          </>
        )}
      </div>

      {ok && tab === "shop" && cartLines.length > 0 && !showCart && (
        <button type="button" onClick={() => setShowCart(true)} className="fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-md items-center gap-2 bg-emerald-700 px-4 py-4 text-white md:max-w-3xl">
          <Icon name="cart" /> {cartLines.length} รายการ · {baht(total)} <span className="ml-auto font-semibold">ดูตะกร้า ›</span>
        </button>
      )}

      {showCart && ok && (
        <div className="fixed inset-0 z-30 flex items-end bg-black/40" onClick={() => setShowCart(false)}>
          <div className="mx-auto max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 md:max-w-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center"><h2 className="text-base font-bold">ตะกร้า</h2><button type="button" onClick={() => setShowCart(false)} className="ml-auto h-9 px-3 text-sm text-slate-500">ปิด</button></div>
            {stale > 0 && <p className="mt-1 text-xs text-amber-700">มี {stale} รายการที่ปิดขายไปแล้ว ระบบเอาออกจากยอดให้</p>}
            <ul className="mt-2 divide-y divide-slate-100">
              {cartLines.map(({ s, qty }) => (
                <li key={s.id} className="flex items-center gap-2 py-2 text-sm">
                  <div className="min-w-0 flex-1"><div className="truncate font-medium">{s.code} {s.color ?? ""}</div><div className="text-xs text-slate-500">{baht(s.price ?? 0)} / ชิ้น {s.badge !== "ok" && <span className={`ml-1 rounded px-1 ${BADGE_CLS[s.badge]}`}>{STOCK_BADGE_TEXT[s.badge]}</span>}</div></div>
                  <Stepper qty={qty} onChange={(v) => setQty(s.id, v)} />
                  <button type="button" aria-label="เอาออก" onClick={() => setQty(s.id, 0)} className="h-9 w-9 text-slate-400"><Icon name="delete" /></button>
                </li>
              ))}
            </ul>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="หมายเหตุถึงร้าน (ไม่บังคับ) เช่น ต้องการรับภายในวันศุกร์" className="mt-2 h-16 w-full rounded-lg border border-slate-200 p-2 text-sm" />
            <div className="mt-2 flex items-center text-base font-bold">รวม <span className="ml-auto">{baht(total)}</span></div>
            <button type="button" disabled={busy || !cartLines.length} onClick={() => void submit()} className="mt-3 h-12 w-full rounded-xl bg-emerald-700 text-sm font-semibold text-white disabled:opacity-50">{busy ? "กำลังส่ง…" : "ส่งคำสั่งซื้อ"}</button>
            <p className="mt-2 text-center text-xs text-slate-500">ส่งแล้วร้านจะยืนยันอีกครั้ง · ยกเลิกเองได้ก่อนร้านยืนยัน</p>
          </div>
        </div>
      )}
    </main>
  );
}

function Stepper({ qty, onChange }: { qty: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <button type="button" aria-label="ลด" onClick={() => onChange(qty - 1)} className="h-9 w-9 rounded-lg border border-slate-200 text-lg leading-none">−</button>
      <input inputMode="numeric" value={qty} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, "")) || 0)} className="h-9 w-12 rounded-lg border border-slate-200 text-center text-sm" />
      <button type="button" aria-label="เพิ่ม" onClick={() => onChange(qty + 1)} className="h-9 w-9 rounded-lg border border-slate-200 text-lg leading-none">+</button>
    </div>
  );
}

function ParentCard({ p, cart, setQty }: { p: CatalogParent; cart: Cart; setQty: (id: string, q: number) => void }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-3">
        {p.image_url ? <img src={p.image_url} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" /> : <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><Icon name="package" /></div>}
        <div className="min-w-0"><div className="truncate font-semibold text-slate-900">{p.name}</div><div className="text-xs text-slate-500">{p.code} · {p.skus.length} แบบ</div></div>
      </div>
      <ul className="mt-2 divide-y divide-slate-100">
        {p.skus.map((s: CatalogSku) => (
          <li key={s.id} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm">{s.color || s.code}</div>
              <div className="flex flex-wrap items-center gap-1 text-xs">
                {s.list_price && s.price !== null && s.list_price > s.price && <s className="text-slate-400">{baht(s.list_price)}</s>}
                <b className="text-slate-900">{baht(s.price ?? 0)}</b>
                <span className={`rounded px-1.5 py-0.5 ${BADGE_CLS[s.badge]}`}>{STOCK_BADGE_TEXT[s.badge]}</span>
              </div>
            </div>
            {s.badge === "out" ? <span className="text-xs text-slate-400">หมด</span>
              : cart[s.id] ? <Stepper qty={cart[s.id]} onChange={(v) => setQty(s.id, v)} />
              : <button type="button" onClick={() => setQty(s.id, 1)} className="h-9 rounded-lg border border-emerald-600 px-3 text-sm text-emerald-700">+ ใส่ตะกร้า</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

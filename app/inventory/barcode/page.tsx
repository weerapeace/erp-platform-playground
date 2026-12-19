"use client";

/**
 * พิมพ์บาร์โค้ด (/inventory/barcode) — 2026-12-19
 *   เลือก SKU (ตัวเลือกหลาย SKU กลาง · ยิง/พิมพ์รหัสแล้ว Enter · วางหลายรหัสทีเดียว) ใส่ตะกร้า → พิมพ์ทีละตัว / ทั้งหมด
 *   จำนวนดวง: ตามยอดคงเหลือ / 1 ดวง / ใส่เอง (ของกลาง qty-mode) · แก้รายตัวได้ในตะกร้า
 *   พิมพ์ผ่านหน้าพิมพ์กลาง /print/barcode-labels (แม่แบบ ⭐ · เครื่องรีดร้อน · ประวัติการพิมพ์ + พิมพ์ซ้ำ) — ไม่มีระบบพิมพ์ใหม่
 *   ตะกร้าจำในเครื่อง (refresh ไม่หาย) · ล้างตะกร้า/เอาออก ย้อนกลับได้
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { PlaygroundShell } from "@/components/playground-shell";
import { usePermission, AccessDenied } from "@/components/auth";
import { useToast } from "@/components/toast";
import { useT } from "@/components/i18n";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { openLabelPrint } from "@/components/barcode-print/open";
import { LabelQtyModePicker, useLabelQtyMode } from "@/components/barcode-print/qty-mode";
import { BarcodePrintHistoryButton } from "@/components/barcode-print/print-history";
import type { SkuPickerValue } from "@/components/pickers";

const SkuMultiPickerModal = dynamic(() => import("@/components/sku-multi-picker").then((m) => m.SkuMultiPickerModal), { ssr: false });

type CartItem = { id: string; code: string; name: string; image_key: string | null; stock: number | null; qty: number | null };
const CART_KEY = "barcode_print_cart";
const img = (k: string) => `/api/r2-image?key=${encodeURIComponent(k)}&w=96`;

export default function BarcodePrintPage() {
  const t = useT();
  const toast = useToast();
  const canStock = usePermission("stock.view");
  const canProd = usePermission("products.view");
  const qm = useLabelQtyMode();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [picker, setPicker] = useState(false);
  const [scan, setScan] = useState("");
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  useEffect(() => { try { const raw = localStorage.getItem(CART_KEY); if (raw) setCart(JSON.parse(raw) as CartItem[]); } catch { /* ignore */ } loaded.current = true; }, []);
  useEffect(() => { if (loaded.current) { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* ignore */ } } }, [cart]);

  /** ยอดคงเหลือ (ของกลาง /api/inventory/sku-stock?ids=) — ไว้พิมพ์ "ตามยอดคงเหลือ" */
  const withStock = useCallback(async (items: CartItem[]) => {
    const ids = items.filter((x) => x.stock == null).map((x) => x.id);
    if (!ids.length) return items;
    try {
      const res = await apiFetch(`/api/inventory/sku-stock?ids=${ids.slice(0, 200).join(",")}`);
      const j = await res.json();
      const m = new Map(((j.data ?? []) as { sku_id: string; qty_on_hand: number }[]).map((r) => [r.sku_id, Number(r.qty_on_hand) || 0]));
      return items.map((x) => (m.has(x.id) ? { ...x, stock: m.get(x.id)! } : x));
    } catch { return items; }
  }, []);

  const add = useCallback(async (skus: SkuPickerValue[]) => {
    const fresh = skus.filter((s) => !cart.some((c) => c.id === s.id)).map((s): CartItem => ({ id: s.id, code: s.code, name: s.name, image_key: s.image_key ?? null, stock: null, qty: null }));
    const dup = skus.length - fresh.length;
    if (dup) toast.info(t(`${dup} รายการอยู่ในตะกร้าแล้ว`, `${dup} already in the list`));
    if (!fresh.length) return;
    const filled = await withStock(fresh);
    setCart((c) => [...c, ...filled.filter((f) => !c.some((x) => x.id === f.id))]);
  }, [cart, withStock, toast, t]);

  // ยิงบาร์โค้ด / พิมพ์รหัส (หลายรหัสคั่นด้วยเว้นวรรค , ;) แล้ว Enter — หาด้วยรหัสหรือบาร์โค้ด
  const onScan = async () => {
    const codes = scan.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
    if (!codes.length || busy) return;
    setBusy(true);
    try {
      const res = await apiFetch("/api/pickers/skus", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes }) });
      const j = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || `(${res.status})`);
      await add((j.data ?? []) as SkuPickerValue[]);
      const missing = (j.missing ?? []) as string[];
      if (missing.length) toast.warning(t(`ไม่พบรหัส: ${missing.join(", ")}`, `Not found: ${missing.join(", ")}`));
      setScan("");
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ค้นไม่สำเร็จ", "Search failed")); }
    finally { setBusy(false); }
  };

  const qtyOf = (c: CartItem) => c.qty ?? qm.qtyFor(c.stock);
  const total = useMemo(() => cart.reduce((s, c) => s + qtyOf(c), 0), [cart, qm]); // eslint-disable-line react-hooks/exhaustive-deps
  const print = (items: CartItem[]) => { if (items.length) openLabelPrint(items.map((c) => ({ skuId: c.id, qty: qtyOf(c) }))); };
  const setQty = (id: string, v: string) => setCart((cs) => cs.map((c) => (c.id === id ? { ...c, qty: v === "" ? null : Math.max(1, Math.min(999, Math.floor(Number(v) || 1))) } : c)));
  const removeOne = (c: CartItem) => {
    const idx = cart.findIndex((x) => x.id === c.id);
    setCart((cs) => cs.filter((x) => x.id !== c.id));
    toast.undo(t(`เอา ${c.code} ออกแล้ว`, `Removed ${c.code}`), () => setCart((cs) => (cs.some((x) => x.id === c.id) ? cs : [...cs.slice(0, idx), c, ...cs.slice(idx)])));
  };
  const clearAll = () => {
    const before = cart;
    setCart([]);
    toast.undo(t(`ล้างตะกร้า ${before.length} รายการแล้ว`, `Cleared ${before.length} items`), () => setCart(before));
  };

  if (!canStock && !canProd) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-5xl space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/inventory" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label={t("กลับคลังสินค้า", "Back to inventory")}><Icon name="arrow-left" /></Link>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold text-slate-800">{t("พิมพ์บาร์โค้ด", "Print barcodes")}</h1>
            <p className="text-xs text-slate-500">{t("เลือกสินค้าใส่รายการ แล้วพิมพ์ฉลากบาร์โค้ด/QR — ใช้แม่แบบและเครื่องพิมพ์เดียวกับหน้านับสต๊อก", "Add products to the list, then print barcode/QR labels — same templates and printer as stock count")}</p>
          </div>
          <BarcodePrintHistoryButton className="h-9 rounded-lg border border-slate-200 px-3 text-sm text-slate-600 hover:bg-slate-50" />
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
          <form onSubmit={(e) => { e.preventDefault(); void onScan(); }} className="flex min-w-[14rem] flex-1 gap-2">
            <input value={scan} onChange={(e) => setScan(e.target.value)} autoFocus
              placeholder={t("ยิงบาร์โค้ด หรือพิมพ์รหัส แล้ว Enter (หลายรหัสได้)", "Scan or type codes, then Enter (several OK)")}
              className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 px-3 text-sm outline-none focus:border-blue-400" />
            <button type="submit" disabled={busy} className="h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50">{busy ? t("กำลังหา…", "Finding…") : t("เพิ่ม", "Add")}</button>
          </form>
          <button type="button" onClick={() => setPicker(true)} className="h-10 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"><Icon name="plus" /> {t("เลือกสินค้า", "Pick products")}</button>
        </div>

        {cart.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
            {t("ยังไม่มีรายการ — ยิงบาร์โค้ด พิมพ์รหัส หรือกด \"เลือกสินค้า\"", "No items yet — scan, type a code, or press \"Pick products\"")}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-2">
              <LabelQtyModePicker state={qm} countLabel={t("ตามยอดคงเหลือ", "By stock")} />
              <span className="flex-1" />
              <button type="button" onClick={clearAll} className="h-8 rounded-lg px-2.5 text-xs text-slate-500 hover:bg-slate-100"><Icon name="trash" /> {t("ล้างรายการ", "Clear")}</button>
              <button type="button" onClick={() => print(cart)} className="h-8 rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700">
                <Icon name="printer" /> {t(`พิมพ์ทั้งหมด (${cart.length} รายการ · ${total} ดวง)`, `Print all (${cart.length} items · ${total} labels)`)}
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {cart.map((c) => (
                <div key={c.id} className="flex items-center gap-2 px-2 py-2 sm:gap-3">
                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">{c.image_key && <img src={img(c.image_key)} alt="" className="h-full w-full object-contain" />}</div>
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-sm text-slate-800">{c.code}</div>
                    <div className="truncate text-xs text-slate-500">{c.name || "—"} · {t("คงเหลือ", "Stock")} {c.stock == null ? "—" : c.stock.toLocaleString("th-TH")}</div>
                  </div>
                  <label className="flex items-center gap-1 text-xs text-slate-500">
                    <input type="number" min={1} max={999} value={c.qty ?? ""} placeholder={String(qm.qtyFor(c.stock))} onChange={(e) => setQty(c.id, e.target.value)}
                      aria-label={t(`จำนวนดวง ${c.code}`, `Labels for ${c.code}`)} className="h-9 w-16 rounded-lg border border-slate-200 px-2 text-center text-sm tabular-nums" />
                    <span className="hidden sm:inline">{t("ดวง", "pcs")}</span>
                  </label>
                  <button type="button" onClick={() => print([c])} aria-label={t(`พิมพ์ ${c.code}`, `Print ${c.code}`)} title={t("พิมพ์รายการนี้", "Print this item")} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"><Icon name="printer" /></button>
                  <button type="button" onClick={() => removeOne(c)} aria-label={t(`เอา ${c.code} ออก`, `Remove ${c.code}`)} className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"><Icon name="x" /></button>
                </div>
              ))}
            </div>
            <div className="px-3 py-2 text-[11px] text-slate-400">{t("ช่องจำนวนว่าง = ใช้ตามตัวเลือกด้านบน · พิมพ์แล้วแก้จำนวน/แม่แบบต่อได้บนหน้าพิมพ์", "Empty count = use the option above · counts and template can still be changed on the print page")}</div>
          </div>
        )}
      </div>

      {picker && <SkuMultiPickerModal open onClose={() => setPicker(false)} onConfirm={(s) => void add(s)} excludeIds={cart.map((c) => c.id)}
        title={t("เลือกสินค้าที่จะพิมพ์ฉลาก", "Pick products to label")} />}
    </PlaygroundShell>
  );
}

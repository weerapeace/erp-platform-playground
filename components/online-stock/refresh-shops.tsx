"use client";

/**
 * ปุ่ม "ดึงยอดจากร้าน" (ข้อเสนอ 4) — ⚠️ อ่านจากร้านอย่างเดียว ไม่ส่ง/แก้อะไรบนร้าน
 *   เปิดป๊อปรายชื่อร้านที่เชื่อมอยู่ → ติ๊กร้าน → ดึงทีละร้าน โชว์ความคืบหน้าต่อร้าน
 *   Lazada/Shopee = เฉพาะตัวที่เปลี่ยน · LINE = ทั้งร้าน (POST /api/online-stock/refresh → ตัวเดียวกับตัวตั้งเวลาทุกชั่วโมง)
 *   TikTok = /api/tiktok-shop/sync-products ต่อกันจนครบ (ตัวเดียวกับปุ่มดึงในหน้าสินค้าบนแพลตฟอร์ม)
 * ของกลาง: ERPModal · Icon · apiFetch
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { STOCK_SHOP_LABEL, isStockShop } from "@/lib/online-stock";

type Shop = { platform: "lazada" | "shopee" | "line_shopping" | "tiktok"; brand_id: string; brand_name: string | null };
type State = { status: "idle" | "running" | "done" | "error"; note: string };
const keyOf = (s: Shop) => `${s.platform}:${s.brand_id}`;

async function pullTiktok(brandId: string, onNote: (t: string) => void): Promise<string> {
  let token = "", run = "", skipped = 0, got = 0, retried = false;
  for (let round = 0; round < 80; round++) {
    onNote(`กำลังดึง… ${got.toLocaleString()} ตัว`);
    const r = await apiFetch("/api/tiktok-shop/sync-products", { method: "POST", body: JSON.stringify({ brand_id: brandId, page_token: token || undefined, run_started_at: run || undefined, skipped_so_far: token ? skipped : undefined }) });
    const j = (await r.json().catch(() => ({ error: `ระบบตอบผิดพลาด (HTTP ${r.status})` }))) as { error?: string | null; stop_reason?: string | null; run_started_at?: string; skipped_so_far?: number; fetched?: number; next_page_token?: string | null; done?: boolean };
    if (j.run_started_at) run = j.run_started_at;
    if (typeof j.skipped_so_far === "number") skipped = j.skipped_so_far;
    got += j.fetched ?? 0;
    if (typeof j.next_page_token === "string" && j.next_page_token) token = j.next_page_token;
    if (j.done) return `ครบแล้ว ${got.toLocaleString()} ตัว`;
    const stop = j.error || j.stop_reason;
    if (stop) {
      if (!retried) { retried = true; await new Promise((res) => setTimeout(res, 4000)); continue; }
      throw new Error(`ได้ ${got.toLocaleString()} ตัว แล้ว TikTok ตอบผิดพลาด: ${stop}`);
    }
    retried = false;
  }
  return `ได้ ${got.toLocaleString()} ตัว (ยังไม่ครบ กดอีกครั้งเพื่อดึงต่อ)`;
}

export function RefreshShops({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [state, setState] = useState<Record<string, State>>({});
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!open || shops) return;
    apiFetch("/api/online-stock/refresh").then(async (r) => {
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดรายชื่อร้านไม่สำเร็จ");
      const list = (j.shops ?? []) as Shop[];
      setShops(list); setPicked(new Set(list.map(keyOf)));
    }).catch((e) => setErr(e instanceof Error ? e.message : "โหลดรายชื่อร้านไม่สำเร็จ"));
  }, [open, shops]);

  const set = (k: string, s: State) => setState((m) => ({ ...m, [k]: s }));
  const run = async () => {
    if (!shops) return;
    setRunning(true);
    let any = false;
    for (const s of shops.filter((x) => picked.has(keyOf(x)))) {
      const k = keyOf(s);
      set(k, { status: "running", note: "กำลังดึง…" });
      try {
        if (s.platform === "tiktok") {
          const note = await pullTiktok(s.brand_id, (t) => set(k, { status: "running", note: t }));
          set(k, { status: "done", note }); any = true;
        } else {
          const r = await apiFetch("/api/online-stock/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: s.platform, brand_id: s.brand_id }) });
          const j = await r.json().catch(() => ({ error: `ระบบตอบผิดพลาด (HTTP ${r.status})` }));
          if (j.error && !j.saved) throw new Error(j.error);
          set(k, { status: "done", note: `อัปเดต ${Number(j.saved || 0).toLocaleString()} ตัว${j.done ? "" : " (ยังไม่ครบ — ตัวตั้งเวลาจะดึงต่อเอง)"}` }); any = true;
        }
      } catch (e) { set(k, { status: "error", note: e instanceof Error ? e.message : "ดึงไม่สำเร็จ" }); }
    }
    setRunning(false);
    if (any) onDone();
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">
        <Icon value="i:refresh" />ดึงยอดจากร้าน
      </button>
      <ERPModal open={open} onClose={() => !running && setOpen(false)} title="ดึงยอดล่าสุดจากร้าน" size="sm" closeOnBackdrop={!running}
        description="อ่านจากร้านอย่างเดียว ไม่ส่งหรือแก้อะไรบนร้าน · ปกติระบบดึงเองทุกชั่วโมง (Lazada/Shopee/LINE)"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" disabled={running} onClick={() => setOpen(false)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50 disabled:opacity-50">ปิด</button>
            <button type="button" disabled={running || !picked.size} onClick={() => void run()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{running ? "กำลังดึง…" : `ดึง ${picked.size} ร้าน`}</button>
          </div>
        }>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        {!shops && !err && <p className="text-sm text-slate-500">กำลังโหลดรายชื่อร้าน…</p>}
        {shops && !shops.length && <p className="text-sm text-slate-500">ยังไม่มีร้านที่เชื่อมไว้</p>}
        {shops && shops.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
            {shops.map((s) => {
              const k = keyOf(s); const st = state[k];
              return (
                <li key={k} className="flex items-center gap-2 px-3 py-2">
                  <input type="checkbox" checked={picked.has(k)} disabled={running} aria-label={`เลือก ${s.brand_name ?? ""} ${s.platform}`}
                    onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />
                  <span className="w-16 shrink-0 text-slate-500">{isStockShop(s.platform) ? STOCK_SHOP_LABEL[s.platform] : s.platform}</span>
                  <span className="min-w-0 flex-1 truncate">{s.brand_name ?? "—"}</span>
                  {st && <span className={`shrink-0 text-xs ${st.status === "error" ? "text-rose-600" : st.status === "done" ? "text-emerald-700" : "text-slate-500"}`}>{st.note}</span>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-slate-400">TikTok ดึงทั้งร้าน ใช้เวลา 1–3 นาที</p>
      </ERPModal>
    </>
  );
}

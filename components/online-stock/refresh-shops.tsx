"use client";

/**
 * ปุ่ม "ดึงยอดจากร้าน" (ข้อเสนอ 4) — ⚠️ อ่านจากร้านอย่างเดียว ไม่ส่ง/แก้อะไรบนร้าน
 *   เปิดป๊อปรายชื่อร้านที่เชื่อมอยู่ → ติ๊กร้าน → ดึงทีละร้าน โชว์ความคืบหน้าต่อร้าน
 *   Lazada/Shopee = เฉพาะตัวที่เปลี่ยน · LINE = ทั้งร้าน (POST /api/online-stock/refresh → ตัวเดียวกับตัวตั้งเวลาทุกชั่วโมง)
 *   TikTok = /api/tiktok-shop/sync-products ต่อกันจนครบ (ตัวเดียวกับปุ่มดึงในหน้าสินค้าบนแพลตฟอร์ม)
 *   2 ภาษา (useT / tr) · 2026-12-16
 * ของกลาง: ERPModal · Icon · apiFetch
 */
import { useEffect, useState } from "react";
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import { STOCK_SHOP_LABEL, isStockShop } from "@/lib/online-stock";

type Shop = { platform: "lazada" | "shopee" | "line_shopping" | "tiktok"; brand_id: string; brand_name: string | null };
type State = { status: "idle" | "running" | "done" | "error"; note: string };
const keyOf = (s: Shop) => `${s.platform}:${s.brand_id}`;

async function pullTiktok(brandId: string, onNote: (t: string) => void): Promise<string> {
  let token = "", run = "", skipped = 0, got = 0, retried = false;
  for (let round = 0; round < 80; round++) {
    onNote(tr(`กำลังดึง… ${got.toLocaleString()} ตัว`, `Pulling… ${got.toLocaleString()} items`));
    const r = await apiFetch("/api/tiktok-shop/sync-products", { method: "POST", body: JSON.stringify({ brand_id: brandId, page_token: token || undefined, run_started_at: run || undefined, skipped_so_far: token ? skipped : undefined }) });
    const j = (await r.json().catch(() => ({ error: tr(`ระบบตอบผิดพลาด (HTTP ${r.status})`, `Server error (HTTP ${r.status})`) }))) as { error?: string | null; stop_reason?: string | null; run_started_at?: string; skipped_so_far?: number; fetched?: number; next_page_token?: string | null; done?: boolean };
    if (j.run_started_at) run = j.run_started_at;
    if (typeof j.skipped_so_far === "number") skipped = j.skipped_so_far;
    got += j.fetched ?? 0;
    if (typeof j.next_page_token === "string" && j.next_page_token) token = j.next_page_token;
    if (j.done) return tr(`ครบแล้ว ${got.toLocaleString()} ตัว`, `Done — ${got.toLocaleString()} items`);
    const stop = j.error || j.stop_reason;
    if (stop) {
      if (!retried) { retried = true; await new Promise((res) => setTimeout(res, 4000)); continue; }
      throw new Error(tr(`ได้ ${got.toLocaleString()} ตัว แล้ว TikTok ตอบผิดพลาด: ${stop}`, `Got ${got.toLocaleString()} items, then TikTok returned an error: ${stop}`));
    }
    retried = false;
  }
  return tr(`ได้ ${got.toLocaleString()} ตัว (ยังไม่ครบ กดอีกครั้งเพื่อดึงต่อ)`, `Got ${got.toLocaleString()} items (not finished — press again to continue)`);
}

export function RefreshShops({ onDone }: { onDone: () => void }) {
  const t = useT();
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
      if (!r.ok || j.error) throw new Error(j.error || tr("โหลดรายชื่อร้านไม่สำเร็จ", "Couldn't load shops"));
      const list = (j.shops ?? []) as Shop[];
      setShops(list); setPicked(new Set(list.map(keyOf)));
    }).catch((e) => setErr(e instanceof Error ? e.message : tr("โหลดรายชื่อร้านไม่สำเร็จ", "Couldn't load shops")));
  }, [open, shops]);

  const set = (k: string, s: State) => setState((m) => ({ ...m, [k]: s }));
  const run = async () => {
    if (!shops) return;
    setRunning(true);
    let any = false;
    for (const s of shops.filter((x) => picked.has(keyOf(x)))) {
      const k = keyOf(s);
      set(k, { status: "running", note: t("กำลังดึง…", "Pulling…") });
      try {
        if (s.platform === "tiktok") {
          const note = await pullTiktok(s.brand_id, (t) => set(k, { status: "running", note: t }));
          set(k, { status: "done", note }); any = true;
        } else {
          const r = await apiFetch("/api/online-stock/refresh", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: s.platform, brand_id: s.brand_id }) });
          const j = await r.json().catch(() => ({ error: t(`ระบบตอบผิดพลาด (HTTP ${r.status})`, `Server error (HTTP ${r.status})`) }));
          if (j.error && !j.saved) throw new Error(j.error);
          set(k, { status: "done", note: t(`อัปเดต ${Number(j.saved || 0).toLocaleString()} ตัว${j.done ? "" : " (ยังไม่ครบ — ตัวตั้งเวลาจะดึงต่อเอง)"}`, `Updated ${Number(j.saved || 0).toLocaleString()} items${j.done ? "" : " (not finished — the scheduler will continue)"}`) }); any = true;
        }
      } catch (e) { set(k, { status: "error", note: e instanceof Error ? e.message : t("ดึงไม่สำเร็จ", "Pull failed") }); }
    }
    setRunning(false);
    if (any) onDone();
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">
        <Icon value="i:refresh" />{t("ดึงยอดจากร้าน", "Pull from shops")}
      </button>
      <ERPModal open={open} onClose={() => !running && setOpen(false)} title={t("ดึงยอดล่าสุดจากร้าน", "Pull latest stock from shops")} size="sm" closeOnBackdrop={!running}
        description={t("อ่านจากร้านอย่างเดียว ไม่ส่งหรือแก้อะไรบนร้าน · ปกติระบบดึงเองทุกชั่วโมง (Lazada/Shopee/LINE)", "Read-only — nothing is sent or changed on the shops · normally pulled automatically every hour (Lazada/Shopee/LINE)")}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" disabled={running} onClick={() => setOpen(false)} className="h-9 rounded-lg border border-slate-200 px-4 text-sm hover:bg-slate-50 disabled:opacity-50">{t("ปิด", "Close")}</button>
            <button type="button" disabled={running || !picked.size} onClick={() => void run()} className="h-9 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">{running ? t("กำลังดึง…", "Pulling…") : t(`ดึง ${picked.size} ร้าน`, `Pull ${picked.size} shops`)}</button>
          </div>
        }>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        {!shops && !err && <p className="text-sm text-slate-500">{t("กำลังโหลดรายชื่อร้าน…", "Loading shops…")}</p>}
        {shops && !shops.length && <p className="text-sm text-slate-500">{t("ยังไม่มีร้านที่เชื่อมไว้", "No shops connected yet")}</p>}
        {shops && shops.length > 0 && (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
            {shops.map((s) => {
              const k = keyOf(s); const st = state[k];
              return (
                <li key={k} className="flex items-center gap-2 px-3 py-2">
                  <input type="checkbox" checked={picked.has(k)} disabled={running} aria-label={t(`เลือก ${s.brand_name ?? ""} ${s.platform}`, `Select ${s.brand_name ?? ""} ${s.platform}`)}
                    onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />
                  <span className="w-16 shrink-0 text-slate-500">{isStockShop(s.platform) ? STOCK_SHOP_LABEL[s.platform] : s.platform}</span>
                  <span className="min-w-0 flex-1 truncate">{s.brand_name ?? "—"}</span>
                  {st && <span className={`shrink-0 text-xs ${st.status === "error" ? "text-rose-600" : st.status === "done" ? "text-emerald-700" : "text-slate-500"}`}>{st.note}</span>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-slate-400">{t("TikTok ดึงทั้งร้าน ใช้เวลา 1–3 นาที", "TikTok pulls the whole shop — takes 1–3 minutes")}</p>
      </ERPModal>
    </>
  );
}

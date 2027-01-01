"use client";

// ============================================================
// มือถือ: หน้าคำสั่งพิเศษ & การ์ด (แบบ A + ข้อ 1-4 · เจ้าของเลือก 2027-01-01) — docs/order-gift-cards.md
//   useJobProducts = สินค้า + รูปของงานที่เห็นบนจอ (โหลดแยกทีหลัง รายการขึ้นก่อนเสมอ · จอคอมไม่เรียก)
//   PhoneJobSheet  = แผ่นรายละเอียดงาน (แตะการ์ด) · ใช้ BottomSheet + ImageThumbnail กลาง
// ============================================================

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { BottomSheet } from "@/components/modal/bottom-sheet";
import { ImageThumbnail } from "@/components/image-manager/thumbnail";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";

export type JobProduct = { sku_code: string | null; name: string | null; color: string | null; qty: number; image_key: string | null };
/** id = ออเดอร์ (หรือ ins:<คำสั่ง> ที่ไม่ผูกออเดอร์) · sku = รหัสที่กรอกไว้ในคำสั่ง ใช้เฉพาะแถวที่ไม่ผูกออเดอร์ */
export type JobRef = { id: string; sku: string | null };

const CHUNK = 40;

/**
 * สินค้าของการ์ดที่วาดอยู่ (เฉพาะหน้าปัจจุบัน) — การ์ดแจ้งตัวเองผ่าน <JobSeen> แล้วรวมถามเป็นชุด
 * จำไว้ตลอดที่เปิดหน้า ไม่ถามซ้ำ · โหลดไม่ได้ = ไม่มีรูป หน้ายังใช้ได้
 */
export function useJobProducts(): { products: Record<string, JobProduct[]>; see: (r: JobRef) => void } {
  const [map, setMap] = useState<Record<string, JobProduct[]>>({});
  const asked = useRef(new Set<string>());
  const queue = useRef<JobRef[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    timer.current = null;
    const need = queue.current; queue.current = [];
    for (let i = 0; i < need.length; i += CHUNK) {
      const part = need.slice(i, i + CHUNK);
      const orders = part.filter((r) => !r.id.startsWith("ins:"));
      const loose = part.filter((r) => r.id.startsWith("ins:"));
      const q = new URLSearchParams({ view: "products" });
      if (orders.length) q.set("orders", orders.map((r) => r.id).join(","));
      if (loose.length) q.set("skus", [...new Set(loose.map((r) => r.sku as string))].join(","));
      void apiFetch(`/api/order-gift-cards?${q}`).then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const j = (await res.json()) as { orders?: Record<string, JobProduct[]>; skus?: Record<string, JobProduct> };
        setMap((m) => {
          const next = { ...m, ...(j.orders ?? {}) };
          for (const r of loose) { const hit = j.skus?.[r.sku as string]; if (hit) next[r.id] = [hit]; }
          return next;
        });
      }).catch(() => {
        // ไม่มีรูปก็ทำงานต่อได้ → แสดงเป็นไม่มีรายการ แทนค้างที่ "กำลังโหลด" · เข้าหน้าใหม่ = ลองใหม่
        setMap((m) => ({ ...Object.fromEntries(part.map((r) => [r.id, [] as JobProduct[]])), ...m }));
      });
    }
  }, []);
  useEffect(() => {
    if (queue.current.length) timer.current ??= setTimeout(flush, 30);
    return () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  }, [flush]);
  const see = useCallback((r: JobRef) => {
    if (asked.current.has(r.id) || r.id.startsWith("card:") || (r.id.startsWith("ins:") && !r.sku)) return;
    asked.current.add(r.id);
    queue.current.push(r);
    timer.current ??= setTimeout(flush, 30);
  }, [flush]);
  return { products: map, see };
}

/** วางในการ์ด — แจ้งว่างานนี้กำลังแสดงอยู่ ให้โหลดสินค้า/รูป */
export function JobSeen({ id, sku, see }: JobRef & { see: (r: JobRef) => void }) {
  useEffect(() => { see({ id, sku }); }, [id, sku, see]);
  return null;
}

/**
 * ปิดแผ่นล่างก่อน แล้วค่อยทำต่อ — แผ่นปิดด้วยการถอยประวัติ 1 ก้าว (useBackClose) ซึ่งมาช้ากว่า
 * ถ้าเปิดป๊อป/เปลี่ยนที่อยู่ทันที ก้าวถอยนั้นจะไปปิดของใหม่แทน
 */
export function runAfterClose(close: () => void, fn: () => void) {
  close();
  let done = false;
  const run = () => { if (done) return; done = true; window.removeEventListener("popstate", run); setTimeout(fn, 0); };
  window.addEventListener("popstate", run);
  setTimeout(run, 400);
}

export type JobAction = { key: string; icon: string; label: string; on?: () => void; href?: string; newTab?: boolean; danger?: boolean };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="border-t border-slate-100 py-3 first:border-t-0 first:pt-1"><h3 className="mb-1.5 text-[12px] font-medium text-slate-500">{title}</h3>{children}</section>;
}

export type PhoneJob = {
  title: ReactNode; subtitle?: ReactNode;
  /** ป้ายสถานะ · กำหนดส่ง · ช่องที่ยังขาด */
  status: ReactNode;
  /** undefined = กำลังโหลด/ไม่มีข้อมูล */
  products: JobProduct[] | undefined; expectProducts: boolean;
  message: ReactNode; instructions: ReactNode;
  actions: JobAction[];
  primary: { label: string; icon: string; on: () => void; ask?: boolean } | null;
  edit: { label: string; on: () => void } | null;
};

/** ต้องวางไว้ในหน้าตลอด (job = null คือปิด) — ห้ามใส่เงื่อนไขครอบ ไม่งั้นก้าวประวัติของ BottomSheet ปิดแผ่นเองตอนเพิ่งเปิด */
export function PhoneJobSheet({ job, onClose }: { job: PhoneJob | null; onClose: () => void }) {
  const t = useT();
  if (!job) return <BottomSheet open={false} onClose={onClose} backKey="job-detail">{null}</BottomSheet>;
  const { title, subtitle, status, products, expectProducts, message, instructions, actions, primary, edit } = job;
  const then = (fn: () => void) => runAfterClose(onClose, fn);
  const row = "flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-1 text-left text-sm active:bg-slate-100";
  return (
    <BottomSheet open onClose={onClose} title={title} subtitle={subtitle} backKey="job-detail"
      footer={primary || edit ? (
        <div className="flex gap-2">
          {edit && <button type="button" onClick={() => then(edit.on)} className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 active:bg-slate-50 ${primary ? "" : "flex-1"}`}><Icon value="i:pencil" /> {edit.label}</button>}
          {primary && <button type="button" onClick={() => then(primary.on)} className={`inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-medium ${primary.ask ? "border border-rose-300 bg-white text-rose-700 active:bg-rose-50" : "bg-sky-600 text-white active:bg-sky-700"}`}><Icon value={primary.icon} /> {primary.label}</button>}
        </div>
      ) : undefined}>
      <Section title={t("สถานะ", "Status")}>{status}</Section>
      <Section title={t("ข้อความจากลูกค้า", "Customer message")}>{message}</Section>
      {expectProducts && (
        <Section title={t("สินค้าในออเดอร์", "Products in this order")}>
          {!products ? <p className="text-[13px] text-slate-400">{t("กำลังโหลดสินค้า…", "Loading products…")}</p>
            : !products.length ? <p className="text-[13px] text-slate-400">{t("ไม่มีรายการสินค้า", "No products")}</p>
            : <ul className="space-y-2">{products.map((p, i) => (
              <li key={i} className="flex items-center gap-3">
                <ImageThumbnail url={r2ImageUrl(p.image_key)} size={56} alt={p.sku_code ?? ""} enlargeable />
                <div className="min-w-0 flex-1">
                  <div className="break-all font-mono text-[13px] font-medium text-slate-900">{p.sku_code ?? "—"}</div>
                  <div className="line-clamp-2 text-[12px] text-slate-500">{[p.color, p.name].filter(Boolean).join(" · ")}</div>
                </div>
                <span className={`shrink-0 text-sm font-medium ${p.qty > 1 ? "text-rose-700" : "text-slate-600"}`}>×{p.qty}</span>
              </li>))}</ul>}
        </Section>
      )}
      {instructions && <Section title={t("คำสั่งพิเศษ", "Special instructions")}>{instructions}</Section>}
      {actions.length > 0 && (
        <Section title={t("อื่น ๆ", "More")}>
          {actions.map((a) => a.href
            ? <a key={a.key} href={a.href} {...(a.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={`${row} text-slate-700`}><Icon value={a.icon} /> {a.label}</a>
            : <button key={a.key} type="button" onClick={() => then(() => a.on?.())} className={`${row} ${a.danger ? "text-rose-700" : "text-slate-700"}`}><Icon value={a.icon} /> {a.label}</button>)}
        </Section>
      )}
    </BottomSheet>
  );
}

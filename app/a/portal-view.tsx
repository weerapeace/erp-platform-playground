"use client";

// ============================================================
// PortalView — พอร์ทัลลูกค้า (LIFF /a?me=portal[&tab=status|order|images|samples|bills] · เว็บ isgtrading.com/portal)
//   แบบ A ที่เจ้าของเลือก 2026-12-03: มือถือ = แถบล่าง 5 ปุ่ม เปิดมาเจอ "สถานะงาน"
//   จอกว้าง (≥1024px) = เมนูซ้าย + เนื้อหาเต็มจอ (ข้อ 4 รอบเข้าด้วยรหัสลูกค้า)
//   ตัวตน 3 ทาง (ตรวจที่ server ทุกครั้ง ไม่ส่งรหัสร้านจากหน้าเว็บ):
//     - LINE: id_token (LIFF) · แอดมินในไลน์ = ช่อง "ดูแทนร้าน" (อ่านอย่างเดียว)
//     - web: คุกกี้เข้าด้วยรหัสลูกค้า (หน้า app/portal) — ไม่มี LIFF
//     - preview: พนักงานดูแทนลูกค้า → /api/admin/customer-portal (ล็อกอิน ERP · อ่านอย่างเดียว) · layout บังคับ PC/มือถือได้
//   หน้าแต่ละส่วน = app/a/portal/<section>.tsx · กติกา lib/customer-portal.ts · หลังบ้าน lib/customer-portal-server.ts
// ============================================================
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import { Icon } from "@/components/icon";
import { apiFetch } from "@/lib/api";
import { initLiffIdToken, liffParam, type LiffSdk } from "@/lib/liff-client";
import { LINE_CUSTOMER_GATE_TEXT } from "@/lib/line-customer-view";
import {
  PORTAL_DEFAULT_SECTION, PORTAL_SECTIONS, PORTAL_SECTION_META, isPortalSection,
  type PortalHead, type PortalSection,
} from "@/lib/customer-portal";
import { Box, Skeleton } from "./liff-parts";
import { StatusSection } from "./portal/status";
import { OrderSection } from "./portal/order";
import { ImagesSection } from "./portal/images";
import { SamplesSection } from "./portal/samples";
import { BillsSection } from "./portal/bills";
import type { PortalSectionProps } from "./portal/types";

const SECTION_VIEW: Record<PortalSection, ComponentType<PortalSectionProps>> = {
  status: StatusSection, order: OrderSection, images: ImagesSection, samples: SamplesSection, bills: BillsSection,
};

type AdminPick = { shops: { id: string; name: string }[]; partner_id: string | null };
type Gate = "not_linked" | "pending" | "blocked";
type Resp =
  | { gate: "ok"; head: PortalHead; section: PortalSection; op: string; data: unknown; admin?: AdminPick }
  | { gate: Gate; admin?: AdminPick }
  | { gate: "need_login" };

/** จอกว้างพอใช้เมนูซ้ายไหม (ติดตามตอนย่อ/ขยายหน้าต่าง) */
function useWide(minPx = 1024): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${minPx}px)`);
    const on = () => setWide(mq.matches);
    on(); mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [minPx]);
  return wide;
}

export type PortalLayout = "auto" | "pc" | "phone";

/**
 * preview = พนักงานดูแทนร้านนี้ (ค่าเริ่ม layout มือถือ) · web = เข้าด้วยรหัสลูกค้า (คุกกี้) · ไม่ส่งทั้งคู่ = LINE (LIFF)
 * layout: auto = ตามความกว้างจอ · pc/phone = บังคับ (ใช้ในหน้าพนักงานสลับดู)
 */
export function PortalView({ preview, web, layout = preview ? "phone" : "auto" }: {
  preview?: { partnerId: string };
  web?: { onLogout: () => void; onNeedLogin: () => void };
  layout?: PortalLayout;
}) {
  const [section, setSection] = useState<PortalSection>(() => {
    if (preview) return PORTAL_DEFAULT_SECTION;
    const tab = liffParam("tab");
    return isPortalSection(tab) ? tab : PORTAL_DEFAULT_SECTION;
  });
  const [asPartner, setAsPartner] = useState("");
  const [liff, setLiff] = useState<LiffSdk | null>(null);
  const [idToken, setIdToken] = useState("");
  const [resp, setResp] = useState<Resp | null>(null);
  const [head, setHead] = useState<PortalHead | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const autoWide = useWide();
  const wide = layout === "pc" || (layout === "auto" && autoWide);
  const viaLine = !preview && !web;

  useEffect(() => {
    if (!viaLine) return;
    let alive = true;
    initLiffIdToken()
      .then((r) => { if (r && alive) { setLiff(r.liff); setIdToken(r.idToken); } })
      .catch((e: Error) => { if (alive) { setErr(e.message); setLoading(false); } });
    return () => { alive = false; };
  }, [viaLine]);

  /** เรียก API พอร์ทัล 1 ครั้ง (LINE = id_token · เว็บ = คุกกี้ · พนักงาน = ERP) */
  const request = useCallback(async (sec: PortalSection, op: string, body?: Record<string, unknown>): Promise<Resp> => {
    const payload = { section: sec, op, ...(body ? { body } : {}) };
    const r = preview
      ? await apiFetch("/api/admin/customer-portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, partner_id: preview.partnerId }) })
      : await fetch("/api/customer-portal", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, ...(web ? {} : { id_token: idToken }), ...(asPartner ? { as_partner: asPartner } : {}) }) });
    const j = await r.json().catch(() => ({ error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }));
    if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ กรุณาลองใหม่");
    return j.data as Resp;
  }, [preview, web, idToken, asPartner]);

  const load = useCallback(async (sec: PortalSection) => {
    if (viaLine && !idToken) return;
    const my = ++seq.current;
    setLoading(true); setErr("");
    try {
      const d = await request(sec, "list");
      if (my !== seq.current) return;
      if (d.gate === "need_login") { web?.onNeedLogin(); return; }
      setResp(d);
      if (d.gate === "ok") {
        setHead(d.head);
        // ส่วนที่ขอไม่ได้เปิดให้คนนี้ → server ส่งส่วนแรกที่เปิดมาแทน
        if (d.section !== sec) setSection(d.section);
      }
    } catch (e) {
      if (my !== seq.current) return;
      setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่");
    } finally { if (my === seq.current) setLoading(false); }
  }, [viaLine, idToken, request, web]);
  useEffect(() => { void load(section); }, [load, section]);

  const call = useCallback(async (op: string, body?: Record<string, unknown>) => {
    const d = await request(section, op, body);
    if (d.gate === "need_login") { web?.onNeedLogin(); throw new Error("หมดเวลาเข้าใช้ กรุณาเข้าสู่ระบบใหม่"); }
    if (d.gate !== "ok") throw new Error(LINE_CUSTOMER_GATE_TEXT[d.gate].title);
    return d.data;
  }, [request, section, web]);

  const tabs = useMemo(() => (head ? PORTAL_SECTIONS.filter((s) => head.sections.includes(s)) : [...PORTAL_SECTIONS]), [head]);
  const adminPick = resp && "admin" in resp ? resp.admin ?? null : null;
  const readOnly = head?.read_only ?? !!preview;
  const View = SECTION_VIEW[section];
  const ok = resp && resp.gate === "ok" && resp.section === section ? resp : null;
  const meta = PORTAL_SECTION_META[section];
  const showNav = (!!head || !resp) && tabs.length > 1;

  const shopLine = head && !adminPick && (
    <p className="truncate text-xs text-slate-500">
      {head.shop}{head.brands.length ? ` · ${head.brands.map((b) => b.name).join(", ")}` : ""}{head.contact_name ? ` · ${head.contact_name}` : ""}
    </p>
  );
  const adminPicker = adminPick && (
    <label className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/60 px-2.5 py-1.5 text-xs text-indigo-700">
      <Icon name="view" /> <span className="shrink-0">ดูแทนร้าน</span>
      <select value={adminPick.partner_id ?? ""} disabled={loading} onChange={(e) => setAsPartner(e.target.value)}
        className="h-8 min-w-0 flex-1 rounded-md border border-indigo-200 bg-white px-2 text-sm text-slate-800">
        {adminPick.shops.length === 0 && <option value="">ยังไม่มีร้านที่มีงาน</option>}
        {adminPick.shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </label>
  );
  const readOnlyNote = readOnly && head && <p className="mt-2 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-700">โหมดดูแทนลูกค้า — เห็นเหมือนลูกค้าทุกอย่าง แต่กดทำรายการไม่ได้</p>;
  const closeBtn = viaLine && liff?.closeWindow && <button type="button" onClick={() => liff.closeWindow?.()} className="h-9 shrink-0 rounded-lg border border-slate-200 px-3 text-xs text-slate-600">ปิด</button>;
  const logoutBtn = web && <button type="button" onClick={web.onLogout} className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600"><Icon name="logout" /> ออกจากระบบ</button>;

  const body = err ? (
    <Box tone="danger" title="เปิดไม่สำเร็จ" body={err} action={idToken || !viaLine ? { label: "ลองใหม่", onClick: () => void load(section) } : undefined} />
  ) : loading && !ok ? <Skeleton /> : !resp ? null : resp.gate === "need_login" ? <Skeleton /> : resp.gate !== "ok" ? (
    <Box tone={resp.gate === "pending" ? "warning" : "muted"} title={LINE_CUSTOMER_GATE_TEXT[resp.gate].title} body={LINE_CUSTOMER_GATE_TEXT[resp.gate].body} />
  ) : !ok || !head ? <Skeleton /> : (
    <View data={ok.data} head={head} readOnly={readOnly} call={call} reload={() => void load(section)} />
  );

  // ---------- จอกว้าง: เมนูซ้าย ----------
  if (wide) {
    return (
      <main className={`flex bg-slate-50 ${preview ? "h-[720px]" : "min-h-screen"}`}>
        <aside className={`flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white ${preview ? "" : "sticky top-0 h-screen"}`}>
          <div className="border-b border-slate-100 px-4 py-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><Icon name="building-store" /> พอร์ทัลลูกค้า</div>
            {head && !adminPick && <div className="mt-1 text-xs font-medium text-slate-700">{head.shop}</div>}
            {head && !adminPick && head.brands.length > 0 && <div className="text-[11px] text-slate-500">{head.brands.map((b) => b.name).join(", ")}</div>}
            {adminPicker}
          </div>
          {showNav && (
            <nav className="flex-1 space-y-0.5 p-2">
              {tabs.map((s) => (
                <button key={s} type="button" onClick={() => setSection(s)} aria-current={s === section ? "page" : undefined}
                  className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${s === section ? "bg-emerald-50 font-semibold text-emerald-700" : "text-slate-600 hover:bg-slate-50"}`}>
                  <Icon name={PORTAL_SECTION_META[s].icon} size={18} /> {PORTAL_SECTION_META[s].label}
                </button>
              ))}
            </nav>
          )}
          {(logoutBtn || closeBtn) && <div className="border-t border-slate-100 p-3">{logoutBtn}{closeBtn}</div>}
        </aside>
        <div className={`min-w-0 flex-1 ${preview ? "overflow-y-auto" : ""}`}>
          <header className="border-b border-slate-200 bg-white px-6 py-4">
            <h1 className="text-xl font-bold text-slate-900">{meta.label}</h1>
            <p className="text-xs text-slate-500">{meta.hint}</p>
            {readOnlyNote}
          </header>
          <div className="mx-auto max-w-6xl space-y-3 p-6">{body}</div>
        </div>
      </main>
    );
  }

  // ---------- มือถือ: แถบล่าง (แบบ A) ----------
  return (
    <main className={`relative mx-auto flex flex-col bg-slate-50 ${preview ? "h-[640px] max-w-md" : "min-h-screen max-w-md md:max-w-3xl"}`}>
      <header className={`${preview ? "" : "sticky top-0"} z-10 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur`}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900">{meta.label}</h1>
            {shopLine}
          </div>
          {closeBtn}{logoutBtn}
        </div>
        {adminPicker}
        {readOnlyNote}
      </header>

      <div className={`flex-1 space-y-3 p-4 ${preview ? "overflow-y-auto" : "pb-24"}`}>{body}</div>

      {showNav && (
        <nav className={`${preview ? "sticky" : "fixed md:sticky"} bottom-0 left-0 right-0 z-10 mx-auto grid max-w-md border-t border-slate-200 bg-white md:max-w-3xl`}
          style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`, paddingBottom: preview ? 0 : "env(safe-area-inset-bottom)" }}>
          {tabs.map((s) => (
            <button key={s} type="button" onClick={() => setSection(s)} aria-current={s === section ? "page" : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${s === section ? "font-semibold text-emerald-700" : "text-slate-500"}`}>
              <Icon name={PORTAL_SECTION_META[s].icon} size={20} />
              {PORTAL_SECTION_META[s].short}
            </button>
          ))}
        </nav>
      )}
    </main>
  );
}

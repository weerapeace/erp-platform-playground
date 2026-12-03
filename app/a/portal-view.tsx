"use client";

// ============================================================
// PortalView — พอร์ทัลลูกค้า (LIFF /a?me=portal[&tab=status|order|images|samples|bills])
//   แบบ A ที่เจ้าของเลือก 2026-12-03: แถบล่าง 5 ปุ่ม · เปิดมาเจอ "สถานะงาน"
//   ตัวตน = LINE id_token ตรวจที่ server ทุกครั้ง (ไม่ส่งรหัสร้านจากหน้าเว็บ) · แอดมินในไลน์ = ช่อง "ดูแทนร้าน" (อ่านอย่างเดียว)
//   preview = พนักงานดูแทนลูกค้าบน PC (ข้อ 4) → /api/admin/customer-portal (ล็อกอิน ERP · อ่านอย่างเดียว)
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
type Resp =
  | { gate: "ok"; head: PortalHead; section: PortalSection; op: string; data: unknown; admin?: AdminPick }
  | { gate: "not_linked" | "pending" | "blocked"; admin?: AdminPick };

/** preview = พนักงานดูแทนร้านนี้บน PC */
export function PortalView({ preview }: { preview?: { partnerId: string } }) {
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

  useEffect(() => {
    if (preview) return;
    let alive = true;
    initLiffIdToken()
      .then((r) => { if (r && alive) { setLiff(r.liff); setIdToken(r.idToken); } })
      .catch((e: Error) => { if (alive) { setErr(e.message); setLoading(false); } });
    return () => { alive = false; };
  }, [preview]);

  /** เรียก API พอร์ทัล 1 ครั้ง (ลูกค้า/แอดมินไลน์ = LINE · พนักงาน = ERP) */
  const request = useCallback(async (sec: PortalSection, op: string, body?: Record<string, unknown>): Promise<Resp> => {
    const payload = { section: sec, op, ...(body ? { body } : {}) };
    const r = preview
      ? await apiFetch("/api/admin/customer-portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, partner_id: preview.partnerId }) })
      : await fetch("/api/customer-portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, id_token: idToken, ...(asPartner ? { as_partner: asPartner } : {}) }) });
    const j = await r.json().catch(() => ({ error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }));
    if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ กรุณาลองใหม่");
    return j.data as Resp;
  }, [preview, idToken, asPartner]);

  const load = useCallback(async (sec: PortalSection) => {
    if (!idToken && !preview) return;
    const my = ++seq.current;
    setLoading(true); setErr("");
    try {
      const d = await request(sec, "list");
      if (my !== seq.current) return;
      setResp(d);
      if (d.gate === "ok") {
        setHead(d.head);
        // ส่วนที่ขอไม่ได้เปิดให้คนนี้ → server ส่งส่วนแรกที่เปิดมาแทน
        if (d.section !== sec) setSection(d.section);
      }
    } catch (e) {
      if (my !== seq.current) return;
      const msg = e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่";
      setErr(msg);
    } finally { if (my === seq.current) setLoading(false); }
  }, [idToken, preview, request]);
  useEffect(() => { void load(section); }, [load, section]);

  const call = useCallback(async (op: string, body?: Record<string, unknown>) => {
    const d = await request(section, op, body);
    if (d.gate !== "ok") throw new Error(LINE_CUSTOMER_GATE_TEXT[d.gate].title);
    return d.data;
  }, [request, section]);

  const tabs = useMemo(() => (head ? PORTAL_SECTIONS.filter((s) => head.sections.includes(s)) : [...PORTAL_SECTIONS]), [head]);
  const adminPick = resp?.admin ?? null;
  const readOnly = head?.read_only ?? !!preview;
  const View = SECTION_VIEW[section];
  const ok = resp && resp.gate === "ok" && resp.section === section ? resp : null;
  const meta = PORTAL_SECTION_META[section];

  return (
    <main className={`relative mx-auto flex flex-col bg-slate-50 ${preview ? "h-[640px] max-w-md" : "min-h-screen max-w-md md:max-w-3xl"}`}>
      <header className={`${preview ? "" : "sticky top-0"} z-10 border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur`}>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-slate-900">{meta.label}</h1>
            {head && !adminPick && (
              <p className="truncate text-xs text-slate-500">
                {head.shop}{head.brands.length ? ` · ${head.brands.map((b) => b.name).join(", ")}` : ""}{head.contact_name ? ` · ${head.contact_name}` : ""}
              </p>
            )}
          </div>
          {!preview && liff?.closeWindow && <button type="button" onClick={() => liff.closeWindow?.()} className="h-9 shrink-0 rounded-lg border border-slate-200 px-3 text-xs text-slate-600">ปิด</button>}
        </div>
        {adminPick && (
          <label className="mt-2 flex items-center gap-2 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/60 px-2.5 py-1.5 text-xs text-indigo-700">
            <Icon name="view" /> <span className="shrink-0">ดูแทนร้าน</span>
            <select value={adminPick.partner_id ?? ""} disabled={loading} onChange={(e) => setAsPartner(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-md border border-indigo-200 bg-white px-2 text-sm text-slate-800">
              {adminPick.shops.length === 0 && <option value="">ยังไม่มีร้านที่มีงาน</option>}
              {adminPick.shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        )}
        {readOnly && head && <p className="mt-2 rounded-md bg-amber-50 px-2 py-1 text-[11px] text-amber-700">โหมดดูแทนลูกค้า — เห็นเหมือนลูกค้าทุกอย่าง แต่กดทำรายการไม่ได้</p>}
      </header>

      <div className={`flex-1 space-y-3 p-4 ${preview ? "overflow-y-auto" : "pb-24"}`}>
        {err ? (
          <Box tone="danger" title="เปิดไม่สำเร็จ" body={err} action={idToken || preview ? { label: "ลองใหม่", onClick: () => void load(section) } : undefined} />
        ) : loading && !ok ? <Skeleton /> : !resp ? null : resp.gate !== "ok" ? (
          <Box tone={resp.gate === "pending" ? "warning" : "muted"} title={LINE_CUSTOMER_GATE_TEXT[resp.gate].title} body={LINE_CUSTOMER_GATE_TEXT[resp.gate].body} />
        ) : !ok || !head ? <Skeleton /> : (
          <View data={ok.data} head={head} readOnly={readOnly} call={call} reload={() => void load(section)} />
        )}
      </div>

      {(head || !resp) && tabs.length > 1 && (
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

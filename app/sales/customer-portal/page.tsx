"use client";

// ============================================================
// พอร์ทัลลูกค้า (/sales/customer-portal) — ทางเข้าเดียวของพนักงาน (เจ้าของเลือก 2026-12-03 แบบ A + ข้อ 1, 2, 3)
//   ซ้าย = ร้าน (ร้านประจำแบรนด์ + ร้านที่ผูก/ขอผูกไลน์ + ร้านที่มีงาน) · กลาง = ลิงก์สั้น + QR (สแกน = เพิ่มเพื่อน + ผูกร้าน + เปิดพอร์ทัล)
//   + เช็กลิสต์พร้อมใช้ + คนที่ผูก (เปิดห้องแชตเพื่อส่งลิงก์) · ขวา = ลูกค้าเห็นแบบนี้ (พอร์ทัลจริง อ่านอย่างเดียว)
//   มือถือ: รายการร้าน → แตะร้าน → รายละเอียด (ปุ่มย้อนกลับ)
//   API /api/admin/customer-portal/hub · กติกา lib/customer-portal-hub.ts · สิทธิ์ so.view
// ============================================================
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, AccessDenied } from "@/components/auth";
import { LoadingState } from "@/components/state-views";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { QrCode, useQrDataUrl } from "@/components/qr-code";
import { apiFetch } from "@/lib/api";
import { ERPModal } from "@/components/modal";
import { askConfirm } from "@/components/modal/ask-dialog";
import { absoluteUrl } from "@/lib/app-url";
import { PORTAL_WEB_PATH, type PortalAccessInfo } from "@/lib/customer-portal-access";
import { PORTAL_SECTION_META, type PortalSection } from "@/lib/customer-portal";
import { groupShopsByBrand, readyCount, shopReadiness, type HubGlobal, type HubShop } from "@/lib/customer-portal-hub";

const PortalView = dynamic(() => import("@/app/a/portal-view").then((m) => m.PortalView), { ssr: false, loading: () => <div className="py-10 text-center text-sm text-slate-400">กำลังโหลด…</div> });

type Links = { link: string; short: string | null; shop_name: string };
const STATUS_TEXT: Record<string, { label: string; cls: string }> = {
  linked: { label: "ผูกแล้ว", cls: "bg-emerald-50 text-emerald-700" },
  pending: { label: "รอยืนยัน", cls: "bg-amber-50 text-amber-700" },
  blocked: { label: "ระงับ", cls: "bg-rose-50 text-rose-700" },
};

export default function CustomerPortalHubPage() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const mayView = can("so.view");
  const mayPrintQr = can("admin.users");
  const maySetPin = can("so.edit");   // ตั้งรหัส/ปิดการเข้าใช้ = so.edit (API เช็กซ้ำ)
  const [shownPin, setShownPin] = useState<{ partnerId: string; code: string; pin: string } | null>(null);
  const [accessBusy, setAccessBusy] = useState(false);
  const [pcPreview, setPcPreview] = useState(false);   // หน้าพิมพ์ QR ใช้ API ศูนย์ LINE (admin.users) — คนอื่นบันทึกรูป QR แทน
  const [shops, setShops] = useState<HubShop[] | null>(null);
  const [global, setGlobal] = useState<HubGlobal | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [pickId, setPickId] = useState<string | null>(null);
  const [links, setLinks] = useState<Record<string, Links>>({});
  const [linkBusy, setLinkBusy] = useState(false);
  /** กลุ่มแบรนด์ที่ผู้ใช้กดพับ/กางเอง (ไม่กด = กลุ่มเกิน 6 สาขาพับไว้ก่อน · กำลังค้น = กางหมด) */
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setErr(null);
    try {
      const r = await apiFetch("/api/admin/customer-portal/hub"); const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "โหลดไม่สำเร็จ");
      setShops(j.shops as HubShop[]); setGlobal(j.global as HubGlobal);
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่"); }
  }, []);
  useEffect(() => { if (permsReady && mayView) void load(); }, [permsReady, mayView, load]);

  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (shops ?? []).filter((s) => !k || `${s.name} ${s.code} ${s.brands.map((b) => b.name).join(" ")} ${s.people.map((p) => p.name).join(" ")}`.toLowerCase().includes(k));
  }, [shops, q]);
  const shop = shops?.find((s) => s.id === pickId) ?? null;
  const groups = useMemo(() => groupShopsByBrand(filtered), [filtered]);

  // ลิงก์ของร้านที่เลือก (สร้างครั้งแรก = ลิงก์สั้นใหม่ · ครั้งต่อไปใช้ของเดิม)
  useEffect(() => {
    if (!shop || links[shop.id]) return;
    let alive = true;
    setLinkBusy(true);
    apiFetch("/api/admin/customer-portal/hub", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partner_id: shop.id }) })
      .then(async (r) => { const j = await r.json(); if (!r.ok || j.error) throw new Error(j.error || "สร้างลิงก์ไม่สำเร็จ"); if (alive) setLinks((m) => ({ ...m, [shop.id]: j as Links })); })
      .catch((e: Error) => { if (alive) toast.error(e.message); })
      .finally(() => { if (alive) setLinkBusy(false); });
    return () => { alive = false; };
  }, [shop, links, toast]);

  /** ตั้งรหัส / ปิด / เปิด การเข้าด้วยรหัสลูกค้า */
  const accessAction = async (partnerId: string, action: "set_pin" | "disable" | "enable", hasPin: boolean) => {
    if (action === "set_pin" && hasPin && !(await askConfirm({ title: "ตั้งรหัสผ่านใหม่?", message: "รหัสผ่านเดิมจะใช้ไม่ได้ทันที และเครื่องที่ลูกค้าจำไว้จะต้องเข้าใหม่", confirmText: "ตั้งใหม่" }))) return;
    if (action === "disable" && !(await askConfirm({ title: "ปิดการเข้าด้วยรหัสลูกค้า?", message: "ลูกค้าจะหลุดออกทันที (เปิดกลับได้ทีหลัง — รหัสเดิมใช้ได้อีก) · การเข้าด้วย LINE ไม่ถูกปิด", confirmText: "ปิดการเข้าใช้", variant: "danger" }))) return;
    setAccessBusy(true);
    try {
      const r = await apiFetch("/api/admin/customer-portal/access", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partner_id: partnerId, action }) });
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || "บันทึกไม่สำเร็จ");
      const access = j.access as PortalAccessInfo;
      setShops((list) => list?.map((x) => (x.id === partnerId ? { ...x, access } : x)) ?? list);
      if (action === "set_pin") setShownPin({ partnerId, code: access.login_code, pin: j.pin as string });
      else if (action === "disable") toast.undo("ปิดการเข้าใช้แล้ว", () => void accessAction(partnerId, "enable", true));
      else toast.success("เปิดการเข้าใช้แล้ว");
    } catch (e) { toast.error(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ"); }
    finally { setAccessBusy(false); }
  };
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success("คัดลอกลิงก์แล้ว ส่งให้ลูกค้าได้เลย"); }
    catch { toast.info(text); }
  };

  if (permsReady && !mayView) return <PlaygroundShell><AccessDenied message="หน้านี้สำหรับคนที่ดูใบสั่งขายได้ (so.view)" /></PlaygroundShell>;

  const shopRow = (s: HubShop) => {
    const steps = global ? shopReadiness(s, global) : [];
    const linked = s.people.filter((p) => p.status === "linked").length;
    const pending = s.people.filter((p) => p.status === "pending").length;
    return (
      <button key={s.id} type="button" onClick={() => setPickId(s.id)} title={s.name}
        className={`flex w-full items-center gap-2 py-2.5 pl-6 pr-3 text-left hover:bg-slate-50 ${s.id === pickId ? "bg-indigo-50/70" : ""}`}>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-slate-800">{s.name}</div>
          <div className="truncate text-[11px] text-slate-500">งานค้าง {s.open_orders}{s.open_bills ? ` · บิลรอชำระ ${s.open_bills}` : ""}</div>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${linked ? "bg-emerald-50 text-emerald-700" : pending ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500"}`}>
          {linked ? `ผูก ${linked} คน` : pending ? `รอยืนยัน ${pending}` : "ยังไม่ผูก"}
        </span>
        {steps.length > 0 && <span className="shrink-0 text-[11px] text-slate-400">{readyCount(steps)}/{steps.length}</span>}
      </button>
    );
  };
  const list = (
    <div className="space-y-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นร้าน / แบรนด์ / ชื่อคน…" className="h-10 w-full rounded-lg border border-slate-200 px-3 text-sm" />
      {filtered.length === 0 && <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">{shops?.length ? "ไม่พบร้านที่ค้น" : "ยังไม่มีร้าน — ตั้งลูกค้าประจำแบรนด์ หรือส่ง QR ให้ลูกค้าก่อน"}</div>}
      {groups.map((g) => {
        const open = q.trim() ? true : openGroups[g.key] ?? (g.shops.length <= 6 || g.shops.some((x) => x.id === pickId));
        return (
          <div key={g.key} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <button type="button" onClick={() => setOpenGroups((m) => ({ ...m, [g.key]: !open }))} aria-expanded={open}
              className="flex w-full items-center gap-2 bg-slate-50 px-3 py-2 text-left hover:bg-slate-100">
              <Icon name={open ? "chevron-down" : "chevron-right"} className="shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{g.name}</span>
              <span className="shrink-0 text-[11px] text-slate-500">{g.shops.length} สาขา</span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] ${g.linked ? "bg-emerald-50 text-emerald-700" : g.pending ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500"}`}>
                {g.linked ? `ผูก ${g.linked} คน` : g.pending ? `รอยืนยัน ${g.pending}` : "ยังไม่ผูก"}
              </span>
            </button>
            {open && <div className="divide-y divide-slate-100 border-t border-slate-100">{g.shops.map(shopRow)}</div>}
          </div>
        );
      })}
    </div>
  );

  const detail = shop && global && (() => {
    const steps = shopReadiness(shop, global);
    const l = links[shop.id];
    const shareUrl = l?.short ?? l?.link ?? null;
    return (
      <div className="space-y-4">
        <div>
          <button type="button" onClick={() => setPickId(null)} className="mb-2 inline-flex items-center gap-1 text-xs text-indigo-700 lg:hidden"><Icon name="arrow-left" /> รายชื่อร้าน</button>
          <h2 className="text-lg font-bold text-slate-900">{shop.name}</h2>
          <p className="text-xs text-slate-500">{shop.brands.length ? shop.brands.map((b) => b.name).join(", ") : "ยังไม่ตั้งแบรนด์"} · งานค้าง {shop.open_orders} · บิลรอชำระ {shop.open_bills}</p>
        </div>

        <section className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="text-sm font-semibold text-slate-800">ลิงก์ / QR ของร้านนี้</div>
          <p className="text-[11px] text-slate-500">ลูกค้าสแกนหรือแตะครั้งเดียว: เพิ่มเพื่อนไลน์บริษัท → ผูกกับร้านนี้ทันที → เปิดพอร์ทัล</p>
          {linkBusy && !l ? <div className="py-6 text-center text-sm text-slate-400">กำลังสร้างลิงก์…</div> : shareUrl ? (
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <QrCode text={shareUrl} size={132} className="rounded-lg border border-slate-200" alt={`QR พอร์ทัล ${shop.name}`} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="break-all rounded-md bg-slate-50 px-2 py-1.5 font-mono text-xs text-slate-700">{shareUrl}</div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => void copy(shareUrl)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs text-white"><Icon name="copy" /> คัดลอกลิงก์</button>
                  <QrDownload text={shareUrl} name={shop.name} />
                  {mayPrintQr && <button type="button" onClick={() => window.open(`/print/line-company-qr?shop=${shop.id}`, "_blank", "noopener")} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-700"><Icon name="print" /> พิมพ์ QR</button>}
                </div>
                {!l?.short && <p className="text-[11px] text-amber-700">ย่อลิงก์ไม่สำเร็จ — ใช้ลิงก์ยาวได้เหมือนกัน</p>}
              </div>
            </div>
          ) : <div className="py-4 text-sm text-rose-600">สร้างลิงก์ไม่สำเร็จ ลองเลือกร้านใหม่อีกครั้ง</div>}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-semibold text-slate-800"><Icon name="key" /> เข้าด้วยรหัสลูกค้า (บนคอม/มือถือ ไม่ต้องใช้ LINE)</div>
            {shop.access && <span className={`rounded-full px-2 py-0.5 text-[11px] ${!shop.access.enabled ? "bg-slate-100 text-slate-500" : shop.access.locked ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{!shop.access.enabled ? "ปิดอยู่" : shop.access.locked ? "ล็อกชั่วคราว" : "เปิดใช้"}</span>}
          </div>
          <p className="text-[11px] text-slate-500">ลูกค้าเข้าที่ <span className="font-mono">{absoluteUrl(PORTAL_WEB_PATH)}</span> แล้วกรอกรหัสลูกค้า + รหัสผ่าน 6 หลัก</p>
          {shop.access ? (
            <div className="mt-2 space-y-1 text-xs text-slate-700">
              <div>รหัสลูกค้า: <b className="font-mono text-sm">{shop.access.login_code}</b></div>
              <div className="text-slate-500">รหัสผ่านตั้งเมื่อ {shop.access.pin_set_at ? new Date(shop.access.pin_set_at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "-"}{shop.access.pin_set_by ? ` โดย ${shop.access.pin_set_by}` : ""} · เข้าล่าสุด {shop.access.last_login_at ? new Date(shop.access.last_login_at).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" }) : "ยังไม่เคย"}</div>
            </div>
          ) : <p className="mt-2 text-xs text-slate-500">ยังไม่ได้ตั้ง — กด &ldquo;ตั้งรหัส&rdquo; ระบบจะออกรหัสลูกค้าและรหัสผ่านให้</p>}
          {shownPin?.partnerId === shop.id && (
            <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 text-sm text-emerald-900">
              <div>รหัสผ่านใหม่: <b className="font-mono text-lg tracking-widest">{shownPin.pin}</b></div>
              <div className="text-[11px] text-emerald-800">เห็นครั้งเดียว — ปิดหน้านี้แล้วดูอีกไม่ได้ (ลืม = ตั้งใหม่)</div>
              <button type="button" onClick={() => void copy(`เข้าดูงานของร้าน ${shop.name}\n${absoluteUrl(PORTAL_WEB_PATH)}\nรหัสลูกค้า: ${shownPin.code}\nรหัสผ่าน: ${shownPin.pin}`)}
                className="mt-1.5 inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-xs text-white"><Icon name="copy" /> คัดลอก (ลิงก์ + รหัส) ส่งลูกค้า</button>
            </div>
          )}
          {maySetPin ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button type="button" disabled={accessBusy} onClick={() => void accessAction(shop.id, "set_pin", !!shop.access?.has_pin)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-700 disabled:opacity-40"><Icon name="refresh" /> {shop.access?.has_pin ? "ตั้งรหัสผ่านใหม่" : "ตั้งรหัส"}</button>
              {shop.access?.enabled && <button type="button" disabled={accessBusy} onClick={() => void accessAction(shop.id, "disable", true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-3 text-xs text-rose-700 disabled:opacity-40"><Icon name="lock" /> ปิดการเข้าใช้</button>}
              {shop.access && !shop.access.enabled && <button type="button" disabled={accessBusy} onClick={() => void accessAction(shop.id, "enable", true)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 px-3 text-xs text-emerald-700 disabled:opacity-40"><Icon name="lock-open" /> เปิดการเข้าใช้</button>}
            </div>
          ) : <p className="mt-2 text-[11px] text-slate-400">ตั้งรหัสได้เฉพาะคนที่แก้ใบสั่งขายได้ (so.edit)</p>}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-1 text-sm font-semibold text-slate-800">พร้อมใช้ไหม ({readyCount(steps)}/{steps.length})</div>
          <ul className="space-y-1.5">
            {steps.map((st) => (
              <li key={st.key} className="flex items-start gap-2 text-sm">
                <Icon name={st.done ? "circle-check" : "alert-circle"} className={`mt-0.5 shrink-0 ${st.done ? "text-emerald-600" : "text-amber-500"}`} />
                <div className="min-w-0">
                  <div className="text-slate-800">{st.label}</div>
                  {st.hint && <div className="text-[11px] text-slate-500">{st.hint}
                    {st.key === "brand" && <> · <Link href="/master/brands" className="text-indigo-700 underline">ไปหน้าแบรนด์</Link></>}
                    {st.key === "menu" && <> · <Link href="/admin/line" className="text-indigo-700 underline">ไปหน้าจัดการ LINE</Link></>}
                  </div>}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-3">
          <div className="mb-1 text-sm font-semibold text-slate-800">คนที่ผูกไลน์ ({shop.people.length})</div>
          {shop.people.length === 0 ? <p className="text-xs text-slate-500">ยังไม่มี — ส่งลิงก์/QR ด้านบนให้ลูกค้า</p> : (
            <div className="divide-y divide-slate-100">
              {shop.people.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-2 py-1.5 text-xs">
                  <span className="min-w-[120px] flex-1 truncate text-slate-800">{p.name}{p.role && <span className="ml-1 rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">{p.role}</span>}</span>
                  <span className="text-[11px] text-slate-500">{p.sections?.length ? p.sections.map((x) => PORTAL_SECTION_META[x as PortalSection]?.short ?? x).join(" · ") : "เห็นทุกส่วน"}</span>
                  <span className={`rounded px-1.5 py-0.5 ${STATUS_TEXT[p.status]?.cls ?? ""}`}>{STATUS_TEXT[p.status]?.label ?? p.status}</span>
                  {p.conversation_id && <Link href={`/chat?c=${p.conversation_id}`} className="inline-flex h-6 items-center gap-1 rounded border border-emerald-200 px-2 text-emerald-700"><Icon name="message" /> เปิดแชต / ส่งลิงก์</Link>}
                </div>
              ))}
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-400">ตั้งบทบาท/ส่วนที่เห็น · ระงับ · ถอนผูก ได้ที่หน้าจัดการ LINE แท็บร้านค้า</p>
        </section>
      </div>
    );
  })();

  return (
    <PlaygroundShell>
      <div className="mx-auto max-w-7xl space-y-3 p-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Icon name="building-store" /> พอร์ทัลลูกค้า</h1>
            <p className="text-sm text-slate-500">ส่งลิงก์ให้ลูกค้าเปิดดูงานของร้านตัวเองในไลน์ — สถานะงาน · สั่งของ · รูปสินค้า · งานตัวอย่าง · ยอดค้าง</p>
          </div>
          <div className="flex gap-2">
            <Link href="/sales/portal-orders" className="inline-flex h-9 items-center gap-1 rounded-lg border border-emerald-200 px-3 text-xs text-emerald-700 hover:bg-emerald-50"><Icon name="shopping-cart" /> คำสั่งซื้อจากลูกค้า</Link>
            <button type="button" onClick={() => void load()} className="h-9 rounded-lg border border-slate-200 px-3 text-xs text-slate-600 hover:bg-slate-50"><Icon name="refresh" /> รีเฟรช</button>
          </div>
        </div>
        {global && !global.menu_ready && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <Icon name="alert-circle" /> <span className="flex-1">เมนูไลน์ของลูกค้ายังไม่มีปุ่ม &ldquo;ร้านของฉัน&rdquo; — ลูกค้าเข้าได้จากลิงก์/QR แต่หาในเมนูไม่เจอ</span>
            <Link href="/admin/line" className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs">ไปกดสร้างเมนูในไลน์</Link>
          </div>
        )}
        {err ? (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700"><span className="flex-1">{err}</span><button type="button" onClick={() => void load()} className="h-7 rounded-lg border border-rose-200 bg-white px-2.5 text-xs">ลองใหม่</button></div>
        ) : !shops || !global ? <LoadingState /> : (
          <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)_380px]">
            <div className={shop ? "hidden lg:block" : ""}>{list}</div>
            <div className={shop ? "" : "hidden lg:block"}>
              {detail ?? <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">เลือกร้านทางซ้าย เพื่อดูลิงก์ QR และเช็กว่าพร้อมใช้หรือยัง</div>}
            </div>
            <div className={shop ? "" : "hidden lg:block"}>
              <div className="mb-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>ลูกค้าเห็นแบบนี้ (ดูอย่างเดียว)</span>
                {shop && <button type="button" onClick={() => setPcPreview(true)} className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="device-desktop" /> ดูแบบ PC</button>}
              </div>
              {shop ? <div className="overflow-hidden rounded-2xl border border-slate-200"><PortalView key={shop.id} preview={{ partnerId: shop.id }} /></div>
                : <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-xs text-slate-400">เลือกร้านก่อน</div>}
            </div>
          </div>
        )}
      </div>
      <ERPModal open={pcPreview && !!shop} onClose={() => setPcPreview(false)} size="xl" title={shop ? `ลูกค้าเห็นแบบ PC · ${shop.name}` : ""}>
        {shop && <div className="overflow-hidden rounded-xl border border-slate-200"><PortalView key={`pc-${shop.id}`} preview={{ partnerId: shop.id }} layout="pc" /></div>}
      </ERPModal>
    </PlaygroundShell>
  );
}

/** บันทึกรูป QR (ใช้ตัวสร้าง QR กลาง) — ส่งรูปให้ลูกค้าทางแชต/อีเมลได้ */
function QrDownload({ text, name }: { text: string; name: string }) {
  const src = useQrDataUrl(text, { width: 600, margin: 2 });
  if (!src) return null;
  return <a href={src} download={`QR-พอร์ทัล-${name.replace(/[\/:*?"<>|]/g, "").slice(0, 40)}.png`} className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-700"><Icon name="download" /> บันทึกรูป QR</a>;
}

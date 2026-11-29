"use client";

/**
 * จัดการเมนู (Menu Manager) — ของกลาง · ออกแบบใหม่แบบ "รายแอป"
 * แนวคิด: เลือกแอปก่อน → จัดเมนูของแอปนั้น (ลากเรียง + กางตั้งค่าเพิ่ม + ตัวอย่างสด)
 * โหมด "ทุกเมนู" = จัดการรวม (ผูกเมนูเข้าแอป/ลบ/แก้ข้ามแอป)
 * เก็บความสามารถเดิมครบ: app+PWA, sidebar/launcher, โมดูล, สิทธิ์, เปิด/ปิด, ค้นหา, นำเข้าเริ่มต้น
 */
import { LoadingState } from "@/components/state-views";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { ImageInput } from "@/components/image-input";
import { DEFAULT_MENU_ITEMS, type MenuRow, type AppGroup as BaseAppGroup } from "@/components/playground-shell";
import { AppAccessModal } from "./app-access-modal";
import { appHeaderStyle } from "@/lib/app-header-theme";
import type { MenuSection } from "@/app/api/menu/sections/route";
import { AnimatedIcon, isLottieKey } from "@/components/animated-icon";
import { ConfirmDialog } from "@/components/modal";
import { canHardDelete } from "@/lib/app-menu-membership";
import { Icon } from "@/components/icon";
import { IconField } from "@/components/icon/icon-field";
import { isLegacyIconValue } from "@/lib/icon-registry";
import { MenuBuilder } from "@/components/menu-builder";

type AppGroup = BaseAppGroup & { icon_url?: string | null; theme_color?: string | null; theme_color2?: string | null; header_image?: string | null; header_style?: string | null; default_href?: string | null };
const ALL = "__all__";

// ไอคอน (รูปอัปโหลด icon_url > ไอคอนกลาง/อีโมจิเดิม — วาดผ่าน <Icon> เสมอ)
function Ico({ icon, iconUrl, size = 18 }: { icon?: string | null; iconUrl?: string | null; size?: number }) {
  if (iconUrl) {
    // ไฟล์ Lottie (.json) = ไอคอนเคลื่อนไหวกลาง (ตัวอย่างในหน้าตั้งค่า = ขยับตลอด)
    if (isLottieKey(iconUrl)) return <AnimatedIcon src={iconUrl} size={size} play="loop" className="shrink-0" />;
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/r2-image?key=${encodeURIComponent(iconUrl)}`} alt="" className="rounded object-contain shrink-0" style={{ width: size, height: size }} />;
  }
  return <span className="shrink-0 leading-none inline-flex" style={{ fontSize: size }}><Icon value={icon || "i:file-text"} /></span>;
}

/**
 * หน้า /admin/menu — ค่าเริ่มต้น = จัดเมนูแบบลากวาง (components/menu-builder · เจ้าของเลือก 2026-11-29)
 * ?classic=1 = หน้าแบบเดิม (เก็บไว้ก่อน — ฟีเจอร์ที่ยังไม่ย้าย เช่น ตั้งค่า PWA/ลิงก์/สิทธิ์ของเมนู)
 */
export default function MenuManagerPage() {
  const allowed = usePermission("admin.users");
  const [view, setView] = useState<"new" | "classic" | null>(null);
  useEffect(() => { setView(new URLSearchParams(window.location.search).get("classic") === "1" ? "classic" : "new"); }, []);
  if (view === null) return <PlaygroundShell><LoadingState /></PlaygroundShell>;
  if (view === "classic") return <ClassicMenuManager />;
  if (!allowed) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;
  return <PlaygroundShell><MenuBuilder /></PlaygroundShell>;
}

function ClassicMenuManager() {
  const allowed = usePermission("admin.users");
  const canRoles = usePermission("admin.roles");
  const { user } = useAuth();
  const [rows, setRows] = useState<MenuRow[]>([]);
  const [apps, setApps] = useState<AppGroup[]>([]);
  const [sections, setSections] = useState<MenuSection[]>([]);   // หมวด (ไอคอน/ลำดับ ต่อแอป)
  const [modules, setModules] = useState<{ key: string; label: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<string>(ALL);          // app key ที่เลือก หรือ "__all__"
  const [showAppCfg, setShowAppCfg] = useState(false);  // กางตั้งค่าแอป (PWA)
  const [expanded, setExpanded] = useState<string | null>(null);  // เมนูที่กางตั้งค่าเพิ่ม
  const [editingSection, setEditingSection] = useState<string | null>(null);  // หมวดที่กำลังแก้ชื่อ
  const [editingSecIcon, setEditingSecIcon] = useState<string | null>(null);  // หมวดที่กำลังแก้ไอคอน
  const [uploadingSec, setUploadingSec] = useState(false);   // กำลังอัปโหลดรูปไอคอนหมวด
  const [dropSection, setDropSection] = useState<string | null>(null);  // หมวดที่กำลังลากของมาวาง (ไฮไลต์)
  const [addOpen, setAddOpen] = useState(false);        // เปิดตัวเพิ่มเมนูเข้าแอป
  const [addNew, setAddNew] = useState(false);          // สลับโหมดสร้างเมนูใหม่ในป๊อปอัป
  const [showAddApp, setShowAddApp] = useState(false);
  const [accessApp, setAccessApp] = useState<AppGroup | null>(null);   // ป๊อปอัป "ใครเข้าแอปได้"
  const [accessMenu, setAccessMenu] = useState<{ id: string; label: string; href: string; permission_key: string | null } | null>(null);   // ป๊อปอัป "ใครเห็นเมนู"
  const [uploadingApp, setUploadingApp] = useState(false);
  const [origin, setOrigin] = useState("");
  const dragId = useRef<string | null>(null);
  const dragSection = useRef<string | null>(null);   // หมวดที่กำลังลากเพื่อเรียงลำดับ
  const sectionEscRef = useRef(false);   // กด Escape ตอนแก้ชื่อหมวด = ยกเลิก (ไม่ commit ตอน blur)
  // ---------- ร่าง (draft) : การแก้ฟิลด์เมนูจะเก็บไว้ก่อน รอกด "บันทึก" ----------
  const pending = useRef<Map<string, Partial<MenuRow>>>(new Map());  // id → ฟิลด์ที่แก้ค้างไว้ (ยังไม่บันทึก)
  const [dirtyCount, setDirtyCount] = useState(0);   // จำนวนเมนูที่มีร่างค้าง (ขับ Save bar)
  const [saving, setSaving] = useState(false);
  const [dataVer, setDataVer] = useState(0);   // เพิ่มค่าเมื่อโหลดใหม่ — ใช้ key รีเซ็ตช่องกรอก (uncontrolled) ตอนกดยกเลิก

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2000); };
  useEffect(() => { setOrigin(window.location.origin); }, []);

  // เก็บฟิลด์ที่แก้ลงร่าง (ไม่ยิง API) — ใช้ร่วมทุกจุดที่แก้ฟิลด์เมนู
  const stageEdit = useCallback((id: string, p: Partial<MenuRow>) => {
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));
    const cur = pending.current.get(id) ?? {};
    pending.current.set(id, { ...cur, ...p });
    setDirtyCount(pending.current.size);
  }, []);

  // เตือนก่อนปิด/รีเฟรชหน้า ถ้ายังมีร่างค้าง
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (pending.current.size) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try {
      const [m, a, mod, sec] = await Promise.all([
        apiFetch("/api/menu?all=1").then((r) => r.json()),
        apiFetch("/api/menu/apps").then((r) => r.json()),
        apiFetch("/api/admin/modules").then((r) => r.json()),
        apiFetch("/api/menu/sections").then((r) => r.json()),
      ]);
      if (m.error) throw new Error(m.error);
      setRows(m.data as MenuRow[]);
      setApps((a.data ?? []) as AppGroup[]);
      setModules(Array.isArray(mod.data) ? (mod.data as { key: string; label: string }[]) : []);
      setSections(Array.isArray(sec.data) ? (sec.data as MenuSection[]) : []);
      setDataVer((v) => v + 1);
    } catch (e) { setErr(String(e)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (allowed) load(); }, [allowed, load]);

  // โหลดใหม่จากเซิร์ฟเวอร์ แต่ทับร่างที่ยังไม่บันทึกกลับเข้าไป (กันการเพิ่ม/ลบแอป-เมนู ไปล้างร่างเมนูที่แก้ค้าง)
  const reloadKeepDraft = useCallback(async () => {
    await load();
    if (pending.current.size) setRows((rs) => rs.map((r) => { const p = pending.current.get(r.id!); return p ? { ...r, ...p } : r; }));
  }, [load]);

  // บันทึกร่างทั้งหมด (ยิง PATCH ทีละเมนูที่แก้ค้าง)
  const saveDraft = async () => {
    if (pending.current.size === 0) return;
    setSaving(true); setErr(null);
    const entries = [...pending.current.entries()];
    try {
      for (const [id, p] of entries) {
        const j = await apiFetch("/api/menu", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, patch: p }) }).then((r) => r.json());
        if (j.error) throw new Error(j.error);
      }
      pending.current.clear(); setDirtyCount(0);
      flash(`บันทึก ${entries.length} เมนูแล้ว`);
    } catch (e) { setErr(`บันทึกไม่สำเร็จ: ${String(e)} — กดบันทึกอีกครั้ง`); }
    finally { setSaving(false); }
  };
  // ยกเลิกร่าง — ดึงค่าจริงจากเซิร์ฟเวอร์กลับมา
  const cancelDraft = async () => {
    if (pending.current.size === 0) return;
    if (!confirm("ยกเลิกการแก้ไขที่ยังไม่บันทึกทั้งหมด?")) return;
    pending.current.clear(); setDirtyCount(0);
    await load();
  };

  // ---------- App (โมดูลใหญ่ / PWA) ----------
  const [naApp, setNaApp] = useState({ key: "", label: "", icon: "i:package" });
  // ---- ตั้งค่าแอป: แก้แบบ "ร่าง" แล้วกดบันทึกทีเดียว (ชื่อ/ไอคอน/สี/หน้าแรก) ----
  const [appForm, setAppForm] = useState({ label: "", icon: "", icon_url: null as string | null, theme_color: null as string | null, theme_color2: null as string | null, header_image: null as string | null, header_style: "gradient" as string, default_href: null as string | null });
  const [appDelText, setAppDelText] = useState("");   // พิมพ์รหัสแอปยืนยันก่อนลบ (กันเผลอ)
  const [appDelOpen, setAppDelOpen] = useState(false); // เปิด "โซนอันตราย" ลบแอป
  // sync ร่างจากแอปที่เลือก (รีเซ็ตเมื่อสลับแอป / โหลด apps ใหม่ เช่นหลังบันทึก)
  useEffect(() => {
    const a = apps.find((x) => x.key === sel);
    if (a) setAppForm({ label: a.label, icon: a.icon ?? "", icon_url: a.icon_url ?? null, theme_color: a.theme_color ?? null, theme_color2: a.theme_color2 ?? null, header_image: a.header_image ?? null, header_style: a.header_style ?? "gradient", default_href: a.default_href ?? null });
    setAppDelText(""); setAppDelOpen(false);
  }, [sel, apps]);

  const patchApp = async (id: string, p: Partial<AppGroup>) => {
    setApps((as) => as.map((a) => (a.id === id ? { ...a, ...p } : a)));
    const j = await apiFetch("/api/menu/apps", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, patch: p }) }).then((r) => r.json());
    if (j.error) { setErr(j.error); await reloadKeepDraft(); }
  };
  // อัปโหลดไอคอน → เก็บลงร่างก่อน (รอกดบันทึก) ไม่ยิงทันที
  const uploadAppIcon = async (file: File) => {
    setUploadingApp(true); setErr(null);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("folder", "app-icons");
      const j = await apiFetch("/api/admin/upload", { method: "POST", body: fd }).then((r) => r.json());
      if (j.error || !j.r2_key) throw new Error(j.error || "อัปโหลดไม่สำเร็จ");
      setAppForm((f) => ({ ...f, icon_url: j.r2_key }));
      flash("อัปโหลดไอคอนแล้ว — กดบันทึกเพื่อใช้");
    } catch (e) { setErr(String(e)); } finally { setUploadingApp(false); }
  };
  // อัปโหลดรูปพื้นหลังแถบบน (โหมด image) → เก็บลงร่าง (รอกดบันทึก)
  const uploadHeaderImage = async (file: File) => {
    setUploadingApp(true); setErr(null);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("folder", "app-headers");
      const j = await apiFetch("/api/admin/upload", { method: "POST", body: fd }).then((r) => r.json());
      if (j.error || !j.r2_key) throw new Error(j.error || "อัปโหลดไม่สำเร็จ");
      setAppForm((f) => ({ ...f, header_image: j.r2_key, header_style: "image" }));
      flash("อัปโหลดรูปแถบแล้ว — กดบันทึกเพื่อใช้");
    } catch (e) { setErr(String(e)); } finally { setUploadingApp(false); }
  };
  // A2: ซ่อน/โชว์แอป (is_active) — บันทึกทันที
  const toggleAppActive = async (a: AppGroup) => {
    await patchApp(a.id!, { is_active: !(a.is_active !== false) });
  };
  // A1: ลากเรียงลำดับแอป (sort_order) — reassign แล้ว persist เฉพาะที่เปลี่ยน
  const dragAppId = useRef<string | null>(null);
  const moveApp = async (fromId: string, toId: string) => {
    if (!fromId || fromId === toId) return;
    const orig = new Map(apps.map((a) => [a.id, a.sort_order]));
    const arr = [...apps];
    const fi = arr.findIndex((a) => a.id === fromId), ti = arr.findIndex((a) => a.id === toId);
    if (fi < 0 || ti < 0) return;
    const [moved] = arr.splice(fi, 1); arr.splice(ti, 0, moved);
    const reordered = arr.map((a, i) => ({ ...a, sort_order: (i + 1) * 10 }));
    setApps(reordered);   // optimistic
    await Promise.all(reordered.filter((a) => orig.get(a.id) !== a.sort_order)
      .map((a) => apiFetch("/api/menu/apps", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: a.id, patch: { sort_order: a.sort_order } }) })))
      .catch(() => reloadKeepDraft());
  };
  const addApp = async () => {
    if (!naApp.key.trim() || !naApp.label.trim()) { setErr("กรอกรหัส (key) + ชื่อแอป"); return; }
    const j = await apiFetch("/api/menu/apps", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: { key: naApp.key.trim().toLowerCase(), label: naApp.label.trim(), icon: naApp.icon || "i:package", sort_order: (apps.length + 1) * 10, permission_key: null, is_active: true } }) }).then((r) => r.json());
    if (j.error) { setErr(j.error); return; }
    setNaApp({ key: "", label: "", icon: "i:package" }); setShowAddApp(false); flash("เพิ่มแอปแล้ว"); await reloadKeepDraft();
  };
  // ลบแอป — ป้องกันเผลอลบด้วยการพิมพ์รหัสแอปยืนยันที่ UI (ไม่ใช้ confirm ธรรมดา)
  const delApp = async (id: string) => {
    const j = await apiFetch(`/api/menu/apps?id=${id}`, { method: "DELETE" }).then((r) => r.json());
    if (j.error) { setErr(j.error); return; }
    setAppDelText(""); setAppDelOpen(false); setSel(ALL); flash("ลบแอปแล้ว"); await reloadKeepDraft();
  };
  const copyShareLink = async (key: string) => {
    try { await navigator.clipboard.writeText(`${origin}/app/${key}`); flash("คัดลอกลิงก์แล้ว"); }
    catch { setErr("คัดลอกไม่สำเร็จ — ก๊อปลิงก์เองจากช่อง"); }
  };

  // ---------- Menu items ----------
  // แก้ฟิลด์เมนู = เก็บลงร่าง (ยังไม่บันทึกจนกว่าจะกดปุ่ม "บันทึก")
  const patch = (id: string, p: Partial<MenuRow>) => stageEdit(id, p);
  // ลบถาวร (ทุกแอป · ย้อนไม่ได้) — เฉพาะเมนูในถังขยะ (ปิดแล้ว / ไม่อยู่แอปไหน · เซิร์ฟเวอร์ก็กันไว้) → กล่องยืนยันกลาง + พิมพ์ชื่อเมนู · มีประวัติ menu.delete
  //   เมนูที่ยังใช้อยู่ → เสนอ "ปิดเมนู (ย้ายไปถังขยะ)" แทน (ร่าง รอกดบันทึก) แล้วลบถาวรได้ที่ /admin/app-manager → ถังขยะ
  const [delAsk, setDelAsk] = useState<MenuRow | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const del = (it: MenuRow) => setDelAsk(it);
  const doDel = async () => {
    const it = delAsk;
    if (!it?.id || delBusy) return;
    setDelBusy(true);
    try {
      const j = await apiFetch(`/api/menu?id=${it.id}`, { method: "DELETE" }).then((r) => r.json());
      if (j.error) { setErr(j.error); return; }
      setRows((rs) => rs.filter((r) => r.id !== it.id));
      if (pending.current.delete(it.id)) setDirtyCount(pending.current.size);
      setDelAsk(null); flash("ลบเมนูแล้ว");
    } finally { setDelBusy(false); }
  };
  const toggleItemApp = (it: MenuRow, appKey: string) => {
    const cur = it.app_keys ?? [];
    const next = cur.includes(appKey) ? cur.filter((k) => k !== appKey) : [...cur, appKey];
    stageEdit(it.id!, { app_keys: next });
  };
  const importDefaults = async () => {
    if (!confirm("นำเข้าเมนูเริ่มต้นทั้งหมด? (ของที่มีอยู่จะไม่ถูกทับ)")) return;
    setBusy(true); setErr(null);
    try {
      const j = await apiFetch("/api/menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: DEFAULT_MENU_ITEMS }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      flash(`นำเข้า ${j.inserted ?? 0} เมนู`); await load();
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  };

  // สร้างเมนูใหม่ (ในป๊อปอัป) → เพิ่มเข้าแอปที่เลือกให้เลย
  const [na, setNa] = useState({ section: "", label: "", href: "", icon: "i:file-text" });
  const addItem = async () => {
    if (!na.label.trim() || !na.href.trim()) { setErr("กรอกชื่อ + ลิงก์"); return; }
    setBusy(true); setErr(null);
    try {
      const item: MenuRow = {
        section: na.section.trim() || "อื่น ๆ", section_order: 999, sort_order: 999,
        icon: na.icon || "i:file-text", label: na.label.trim(), href: na.href.trim(),
        show_in_sidebar: true, show_in_launcher: true, permission_key: null, is_active: true,
        app_keys: sel === ALL ? [] : [sel],
      };
      const j = await apiFetch("/api/menu", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ item }) }).then((r) => r.json());
      if (j.error) throw new Error(j.error);
      setNa({ section: "", label: "", href: "", icon: "i:file-text" }); setAddNew(false); setAddOpen(false);
      flash("เพิ่มเมนูแล้ว"); await reloadKeepDraft();
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  };

  // ---------- มุมมอง ----------
  const selectedApp = apps.find((a) => a.key === sel) ?? null;
  // ตั้งค่าแอปมีการแก้ที่ยังไม่บันทึกไหม
  const appDirty = !!selectedApp && (
    appForm.label !== selectedApp.label
    || appForm.icon !== (selectedApp.icon ?? "")
    || appForm.icon_url !== (selectedApp.icon_url ?? null)
    || appForm.theme_color !== (selectedApp.theme_color ?? null)
    || appForm.theme_color2 !== (selectedApp.theme_color2 ?? null)
    || appForm.header_image !== (selectedApp.header_image ?? null)
    || appForm.header_style !== (selectedApp.header_style ?? "gradient")
    || appForm.default_href !== (selectedApp.default_href ?? null)
  );
  const saveApp = async () => {
    if (!selectedApp) return;
    if (!appForm.label.trim()) { setErr("กรอกชื่อแอป"); return; }
    await patchApp(selectedApp.id!, {
      label: appForm.label.trim(), icon: appForm.icon || null, icon_url: appForm.icon_url,
      theme_color: appForm.theme_color, theme_color2: appForm.theme_color2, header_image: appForm.header_image, header_style: appForm.header_style,
      default_href: appForm.default_href,
    });
    flash("บันทึกตั้งค่าแอปแล้ว");
  };
  const cancelApp = () => {
    if (!selectedApp) return;
    setAppForm({ label: selectedApp.label, icon: selectedApp.icon ?? "", icon_url: selectedApp.icon_url ?? null, theme_color: selectedApp.theme_color ?? null, theme_color2: selectedApp.theme_color2 ?? null, header_image: selectedApp.header_image ?? null, header_style: selectedApp.header_style ?? "gradient", default_href: selectedApp.default_href ?? null });
    setAppDelText(""); setAppDelOpen(false);
  };
  const sectionNames = useMemo(() => [...new Set(rows.map((r) => r.section))], [rows]);

  // ---------- เมนูแม่-ลูก (nested / dropdown) ----------
  // แม่ → ลูกทั้งหมด (จัดตาม parent_id) · lookup ป้ายชื่อจาก id
  const childrenByParent = useMemo(() => {
    const m = new Map<string, MenuRow[]>();
    for (const r of rows) if (r.parent_id) { const a = m.get(r.parent_id) ?? []; a.push(r); m.set(r.parent_id, a); }
    return m;
  }, [rows]);
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  // เมนูที่เลือกเป็น "แม่" ได้: เมนูหลัก (ยังไม่มีแม่) ในแอปเดียวกัน ไม่ใช่ตัวเอง — กันซ้อนเกิน 2 ชั้น
  const eligibleParents = useCallback((it: MenuRow) => rows.filter((r) =>
    r.id !== it.id && !r.parent_id && (sel === ALL || (r.app_keys ?? []).includes(sel))
  ), [rows, sel]);

  // หมวด (ไอคอน/ลำดับ) ของแอปที่เลือก → map ตามชื่อหมวด (เฉพาะเมื่อเลือกแอป ไม่ใช่ "ทุกเมนู")
  const secByName = useMemo(() => {
    const m = new Map<string, MenuSection>();
    if (sel !== ALL) for (const s of sections) if (s.app_key === sel) m.set(s.name, s);
    return m;
  }, [sections, sel]);

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase();
    let visible = rows;
    if (sel !== ALL) visible = visible.filter((r) => (r.app_keys ?? []).includes(sel));
    if (s) visible = visible.filter((r) =>
      r.label.toLowerCase().includes(s) || (r.href ?? "").toLowerCase().includes(s) || (r.section ?? "").toLowerCase().includes(s));
    const m = new Map<string, { order: number; items: MenuRow[] }>();
    // ลำดับหมวด: ใช้ sort_order จากทะเบียนหมวด (ต่อแอป) ถ้ามี ไม่งั้น fallback section_order ของ item
    for (const r of visible) { const ord = secByName.get(r.section)?.sort_order ?? r.section_order; const g = m.get(r.section) ?? { order: ord, items: [] }; g.items.push(r); m.set(r.section, g); }
    return [...m.entries()].sort((a, b) => a[1].order - b[1].order)
      .map(([section, g]) => ({ section, items: g.items.sort((a, b) => a.sort_order - b.sort_order) }));
  }, [rows, q, sel, secByName]);
  const matchCount = useMemo(() => groups.reduce((n, g) => n + g.items.length, 0), [groups]);

  const notInApp = useMemo(() => {
    if (sel === ALL) return [];
    const s = q.trim().toLowerCase();
    return rows.filter((r) => !(r.app_keys ?? []).includes(sel))
      .filter((r) => !s || r.label.toLowerCase().includes(s) || (r.href ?? "").toLowerCase().includes(s));
  }, [rows, sel, q]);

  // เขียน DB อย่างเดียว (อัปเดต state เองไปแล้ว — ใช้ตอนลาก/วาง/เปลี่ยนชื่อหมวด)
  const patchSilently = (id: string, p: Partial<MenuRow>) =>
    void apiFetch("/api/menu", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, patch: p }) })
      .then((r) => r.json()).then((j) => { if (j.error) { setErr(j.error); void load(); } });

  // ลาก/วาง: ภายในหมวดเดียว = เรียงลำดับ · ข้ามหมวด = ย้ายไปหมวดใหม่ (อัปเดต section + section_order + sort_order)
  const handleDrop = (targetSection: string, targetId?: string) => {
    const dId = dragId.current; dragId.current = null; setDropSection(null);
    if (!dId) return;
    const dragged = rows.find((r) => r.id === dId);
    if (!dragged) return;
    const destItems = [...(groups.find((g) => g.section === targetSection)?.items ?? [])];
    const destOrder = destItems[0]?.section_order ?? dragged.section_order;

    if (dragged.section === targetSection) {
      // เรียงภายในหมวดเดิม
      if (!targetId || dId === targetId) return;
      const from = destItems.findIndex((r) => r.id === dId);
      const to = destItems.findIndex((r) => r.id === targetId);
      if (from < 0 || to < 0) return;
      const re = [...destItems]; const [mv] = re.splice(from, 1); re.splice(to, 0, mv);
      const updates = re.map((r, i) => ({ id: r.id!, sort_order: (i + 1) * 10 })).filter((u, i) => re[i].sort_order !== u.sort_order);
      setRows((rs) => rs.map((r) => { const u = updates.find((x) => x.id === r.id); return u ? { ...r, sort_order: u.sort_order } : r; }));
      updates.forEach((u) => patchSilently(u.id, { sort_order: u.sort_order }));
    } else {
      // ย้ายข้ามหมวด — แทรกก่อนรายการที่วางทับ (ถ้ามี) ไม่งั้นต่อท้าย
      const without = destItems.filter((r) => r.id !== dId);
      const at = targetId ? without.findIndex((r) => r.id === targetId) : -1;
      without.splice(at < 0 ? without.length : at, 0, dragged);
      const orderById = new Map(without.map((r, i) => [r.id!, (i + 1) * 10]));
      setRows((rs) => rs.map((r) => {
        if (r.id === dId) return { ...r, section: targetSection, section_order: destOrder, sort_order: orderById.get(r.id!) ?? r.sort_order };
        const so = orderById.get(r.id!); return so != null && so !== r.sort_order ? { ...r, sort_order: so } : r;
      }));
      patchSilently(dId, { section: targetSection, section_order: destOrder, sort_order: orderById.get(dId) ?? 10 });
      without.forEach((r) => { if (r.id !== dId) { const so = orderById.get(r.id!); if (so != null && so !== r.sort_order) patchSilently(r.id!, { sort_order: so }); } });
      flash(`ย้ายไปหมวด “${targetSection}” แล้ว`);
    }
  };

  // เปลี่ยนชื่อหมวดในที่เดียว — แก้ทุกเมนูที่อยู่ในหมวดนี้ (เฉพาะที่เห็นในแอปที่เลือก) + ทะเบียนหมวด (ไอคอน/ลำดับตามไปด้วย)
  const renameSection = (group: { section: string; items: MenuRow[] }, raw: string) => {
    const newName = raw.trim();
    setEditingSection(null);
    if (!newName || newName === group.section) return;
    const ids = new Set(group.items.map((r) => r.id));
    setRows((rs) => rs.map((r) => (ids.has(r.id) ? { ...r, section: newName } : r)));
    group.items.forEach((it) => patchSilently(it.id!, { section: newName }));
    if (sel !== ALL) {
      setSections((ss) => ss.map((s) => (s.app_key === sel && s.name === group.section ? { ...s, name: newName } : s)));
      void apiFetch("/api/menu/sections", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "rename", app_key: sel, name: group.section, rename: newName }) })
        .then((r) => r.json()).then((j) => { if (j.error) setErr(j.error); });
    }
    flash("เปลี่ยนชื่อหมวดแล้ว");
  };

  // ---------- ทะเบียนหมวด (ไอคอน + ลำดับ ต่อแอป) ----------
  // ตั้งไอคอน/ลำดับของหมวด (upsert) — เฉพาะตอนเลือกแอป
  const setSecMeta = (name: string, patch: Partial<Pick<MenuSection, "icon" | "icon_url" | "sort_order">>) => {
    if (sel === ALL) return;
    setSections((ss) => {
      const i = ss.findIndex((s) => s.app_key === sel && s.name === name);
      if (i >= 0) { const c = [...ss]; c[i] = { ...c[i], ...patch }; return c; }
      return [...ss, { app_key: sel, name, icon: null, icon_url: null, sort_order: 100, ...patch }];
    });
    void apiFetch("/api/menu/sections", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ app_key: sel, name, patch }) })
      .then((r) => r.json()).then((j) => { if (j.error) setErr(j.error); });
  };

  const uploadSecIcon = async (name: string, file: File) => {
    setUploadingSec(true); setErr(null);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("folder", "section-icons");
      const j = await apiFetch("/api/admin/upload", { method: "POST", body: fd }).then((r) => r.json());
      if (j.error || !j.r2_key) throw new Error(j.error || "อัปโหลดไม่สำเร็จ");
      setSecMeta(name, { icon_url: j.r2_key });
      flash("อัปโหลดไอคอนหมวดแล้ว");
    } catch (e) { setErr(String(e)); } finally { setUploadingSec(false); }
  };

  // ลากเรียงลำดับหมวด (เฉพาะตอนเลือกแอป) — เซ็ต sort_order ใหม่ทั้งแอป
  const reorderSections = (targetSection: string) => {
    const src = dragSection.current; dragSection.current = null; setDropSection(null);
    if (!src || src === targetSection || sel === ALL) return;
    const order = groups.map((g) => g.section);
    const from = order.indexOf(src), to = order.indexOf(targetSection);
    if (from < 0 || to < 0) return;
    const re = [...order]; const [mv] = re.splice(from, 1); re.splice(to, 0, mv);
    setSections((ss) => {
      const others = ss.filter((s) => s.app_key !== sel);
      const cur = new Map(ss.filter((s) => s.app_key === sel).map((s) => [s.name, s]));
      const updated: MenuSection[] = re.map((name, i) => { const ex = cur.get(name); return ex ? { ...ex, sort_order: (i + 1) * 10 } : { app_key: sel, name, icon: null, icon_url: null, sort_order: (i + 1) * 10 }; });
      return [...others, ...updated];
    });
    void apiFetch("/api/menu/sections", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "reorder", app_key: sel, order: re }) })
      .then((r) => r.json()).then((j) => { if (j.error) setErr(j.error); });
    flash("เรียงลำดับหมวดแล้ว");
  };

  // ตัวอย่างเมนูที่ผู้ใช้เห็น (sidebar ของแอปที่เลือก) — จัดกลุ่มตามหมวด + ไอคอน + ลำดับ
  const previewGroups = useMemo(() => {
    if (sel === ALL) return [] as { name: string; meta?: MenuSection; items: MenuRow[] }[];
    const items = rows.filter((r) => r.is_active && r.show_in_sidebar && (r.app_keys ?? []).includes(sel));
    const m = new Map<string, MenuRow[]>();
    for (const r of items) { const arr = m.get(r.section) ?? []; arr.push(r); m.set(r.section, arr); }
    return [...m.entries()]
      .map(([name, its]) => ({ name, meta: secByName.get(name), items: its.sort((a, b) => a.sort_order - b.sort_order) }))
      .sort((a, b) => (a.meta?.sort_order ?? a.items[0]?.section_order ?? 999) - (b.meta?.sort_order ?? b.items[0]?.section_order ?? 999));
  }, [rows, sel, secByName]);

  const appMenuForDefault = selectedApp
    ? rows.filter((r) => r.is_active && (r.app_keys ?? []).includes(selectedApp.key)).sort((a, b) => a.sort_order - b.sort_order)
    : [];

  const pill = (on: boolean) =>
    `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-sm transition-colors ${on ? "border-blue-400 bg-blue-50 text-blue-700 font-medium border-2" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`;

  if (!allowed) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div className="max-w-6xl mx-auto px-6 py-6">
        <div className="flex items-center justify-between mb-1">
          <h1 className="text-2xl font-semibold text-slate-800">จัดการเมนู</h1>
          <div className="flex items-center gap-2">
            <a href="/admin/menu" className="h-9 px-3 inline-flex items-center gap-1.5 text-sm bg-violet-600 text-white rounded-lg hover:bg-violet-700">แบบลากวาง (ใหม่)</a>
            <a href="/admin/app-manager" className="h-9 px-3 inline-flex items-center gap-1.5 text-sm border border-violet-200 bg-violet-50 rounded-lg text-violet-700 hover:bg-violet-100" title="จัดการทุกแอปจากหน้าเดียว: เพิ่ม/เอาออกเมนู · ใครเห็น · ดูแบบคนนี้ · ถังขยะเมนู">จัดการแอป · ถังขยะ</a>
            <a href="/admin/icons" className="h-9 px-3 inline-flex items-center gap-1.5 text-sm border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50" title="เปลี่ยนอีโมจิเป็นไอคอน / เปลี่ยนไอคอนทั้งระบบ">🔣 ไอคอนทั้งระบบ</a>
            {msg && <span className="text-xs text-emerald-600">✓ {msg}</span>}
            {rows.length === 0 && !loading && (
              <button onClick={importDefaults} disabled={busy} className="h-9 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">⬇ นำเข้าเมนูเริ่มต้น</button>
            )}
          </div>
        </div>
        <p className="text-sm text-slate-500 mb-4">เลือกแอป → จัดเมนูของแอปนั้น (ลากเรียง · <b>ลากข้ามหมวด</b> · <b>✏️ แก้ชื่อ</b> · <b>🎨 ไอคอนหมวด</b> · <b>⠿ ลากเรียงหมวด</b> · ซ่อน/แสดง · เพิ่มเมนู) · เลือก “ทุกเมนู” เพื่อจัดการรวม</p>

        {err && <div className="mb-4 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between gap-2">⚠ {err}<button onClick={() => setErr(null)} className="text-red-400 hover:text-red-700">✕</button></div>}

        {/* 1. เลือกแอป */}
        <div className="text-xs font-medium text-slate-500 mb-1.5">เลือกแอปที่จะจัดเมนู</div>
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <button onClick={() => { setSel(ALL); setShowAppCfg(false); setExpanded(null); }} className={pill(sel === ALL)}>📋 ทุกเมนู</button>
          {apps.map((a) => {
            const hidden = a.is_active === false;
            return (
              <button key={a.id} draggable
                onDragStart={() => { dragAppId.current = a.id ?? null; }}
                onDragEnd={() => { dragAppId.current = null; }}
                onDragOver={(e) => { if (dragAppId.current && dragAppId.current !== a.id) e.preventDefault(); }}
                onDrop={(e) => { e.preventDefault(); const from = dragAppId.current; dragAppId.current = null; if (from && a.id) void moveApp(from, a.id); }}
                onClick={() => { setSel(a.key); setShowAppCfg(false); setExpanded(null); }}
                title={hidden ? "ซ่อนอยู่ · ลากเพื่อเรียง" : "ลากเพื่อเรียง"}
                className={`${pill(sel === a.key)} ${hidden ? "opacity-40" : ""} cursor-grab active:cursor-grabbing`}>
                <Ico icon={a.icon} iconUrl={a.icon_url} size={16} /> {a.label}{hidden && " 🚫"}
              </button>
            );
          })}
          <button onClick={() => setShowAddApp((s) => !s)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 text-sm text-slate-500 hover:bg-slate-50">＋ เพิ่มแอป</button>
        </div>
        {showAddApp && (
          <div className="mb-4 flex flex-wrap items-end gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5">
            <div><label className="block text-[11px] text-slate-500">ไอคอน</label><IconField value={naApp.icon} onChange={(v) => setNaApp((s) => ({ ...s, icon: v }))} suggestFrom={naApp.label} title="เลือกไอคอนแอป" className="!h-8" /></div>
            <div><label className="text-[11px] text-slate-500">รหัส (key)</label><input value={naApp.key} onChange={(e) => setNaApp({ ...naApp, key: e.target.value })} placeholder="purchasing" className="block w-28 h-8 px-2 text-xs font-mono border border-slate-200 rounded" /></div>
            <div><label className="text-[11px] text-slate-500">ชื่อแอป</label><input value={naApp.label} onChange={(e) => setNaApp({ ...naApp, label: e.target.value })} placeholder="จัดซื้อ" className="block w-36 h-8 px-2 text-sm border border-slate-200 rounded" /></div>
            <button onClick={addApp} className="h-8 px-3 text-sm font-medium bg-emerald-600 text-white rounded hover:bg-emerald-700">＋ เพิ่มแอป</button>
          </div>
        )}

        {/* 2. แถบแอปที่เลือก + ตั้งค่าแอป (PWA) */}
        {selectedApp && (
          <div className="mb-4 bg-white border border-slate-200 rounded-xl p-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <Ico icon={selectedApp.icon} iconUrl={selectedApp.icon_url} size={22} />
                <span>กำลังจัดเมนูของแอป <b>{selectedApp.label}</b></span>
                <code className="text-[10px] text-slate-400">/app/{selectedApp.key}</code>
              </div>
              <div className="flex items-center gap-2">
                <a href={`/app/${selectedApp.key}`} target="_blank" rel="noopener noreferrer" className="h-8 px-3 leading-8 text-xs font-medium bg-white border border-slate-200 rounded hover:border-blue-300 hover:text-blue-700">เปิดแอป ↗</a>
                <button onClick={() => setShowAppCfg((s) => !s)} className={`h-8 px-3 text-xs font-medium rounded border ${showAppCfg ? "bg-blue-50 border-blue-300 text-blue-700" : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"}`}>⚙️ ตั้งค่าแอป</button>
              </div>
            </div>

            {showAppCfg && (
              <div className="mt-3 border border-blue-200 bg-blue-50/40 rounded-lg p-3 space-y-3">
                {/* ชื่อ + ไอคอน + สี (แก้ค้างไว้ รอกดบันทึก) */}
                <div className="flex flex-wrap items-end gap-4">
                  <div className="flex items-center gap-2">
                    <div className="w-12 h-12 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden text-2xl shrink-0">
                      <Ico icon={appForm.icon} iconUrl={appForm.icon_url} size={appForm.icon_url ? 48 : 28} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className={`h-7 px-2.5 leading-7 text-xs font-medium rounded cursor-pointer text-center ${uploadingApp ? "bg-slate-200 text-slate-400" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
                        {uploadingApp ? "กำลังอัป…" : "⬆ อัปโหลดรูป"}
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploadingApp}
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadAppIcon(f); e.target.value = ""; }} />
                      </label>
                      {appForm.icon_url
                        ? <button onClick={() => setAppForm((f) => ({ ...f, icon_url: null }))} className="text-[11px] text-rose-500 hover:text-rose-700">ลบรูป (ใช้ไอคอนเส้น)</button>
                        : <IconField value={appForm.icon} onChange={(v) => setAppForm((f) => ({ ...f, icon: v }))} suggestFrom={appForm.label} size="sm" title="เลือกไอคอนแอป" />}
                    </div>
                  </div>
                  <label className="text-xs text-slate-500">ชื่อแอป <span className="text-slate-400">(ใช้ในระบบ + ตอนติดตั้งแอปเดี่ยว)</span>
                    <input value={appForm.label} onChange={(e) => setAppForm((f) => ({ ...f, label: e.target.value }))} placeholder="เช่น เงินเดือน (Payroll)" className="mt-1 block w-56 h-8 px-2 text-sm border border-slate-200 rounded" />
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">สีแอป</span>
                    <input type="color" value={appForm.theme_color || "#2563eb"} onChange={(e) => setAppForm((f) => ({ ...f, theme_color: e.target.value }))} className="w-9 h-8 p-0 border border-slate-200 rounded cursor-pointer" />
                  </div>
                  {/* ทางลัดธีมกลาง (เฟส 3) — ตั้งธีมของแอปที่หน้าคลังธีม (ข้อมูลชุดเดียวกัน ไม่ทำซ้ำที่นี่) */}
                  <a href={`/admin/themes?tab=apps&app=${encodeURIComponent(selectedApp.key)}`}
                    className="h-8 px-3 rounded border border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5">
                    <Icon name="design" /> ธีมของแอปนี้
                  </a>
                </div>

                {/* แถบบนของแอป (App shell header) — 3 โหมด: สีเดียว / ไล่สี / รูป */}
                <div className="pt-2 border-t border-blue-100 space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500 whitespace-nowrap">🎨 แถบบนของแอป</span>
                    {(["solid", "gradient", "image"] as const).map((m) => (
                      <button key={m} type="button" onClick={() => setAppForm((f) => ({ ...f, header_style: m }))}
                        className={`h-7 px-2.5 text-xs rounded border ${appForm.header_style === m ? "bg-blue-600 text-white border-blue-600" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"}`}>
                        {m === "solid" ? "สีเดียว" : m === "gradient" ? "ไล่สี" : "รูป"}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 flex-wrap">
                    {(appForm.header_style === "solid" || appForm.header_style === "gradient") && (
                      <label className="flex items-center gap-1 text-xs text-slate-500">สีเริ่ม
                        <input type="color" value={appForm.theme_color || "#2563eb"} onChange={(e) => setAppForm((f) => ({ ...f, theme_color: e.target.value }))} className="w-8 h-7 p-0 border border-slate-200 rounded cursor-pointer" /></label>
                    )}
                    {appForm.header_style === "gradient" && (
                      <label className="flex items-center gap-1 text-xs text-slate-500">สีปลาย
                        <input type="color" value={appForm.theme_color2 || appForm.theme_color || "#4f46e5"} onChange={(e) => setAppForm((f) => ({ ...f, theme_color2: e.target.value }))} className="w-8 h-7 p-0 border border-slate-200 rounded cursor-pointer" /></label>
                    )}
                    {appForm.header_style === "image" && (
                      <>
                        <label className={`h-7 px-2.5 leading-7 text-xs font-medium rounded cursor-pointer ${uploadingApp ? "bg-slate-200 text-slate-400" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
                          {uploadingApp ? "กำลังอัป…" : appForm.header_image ? "เปลี่ยนรูป" : "⬆ อัปรูปพื้นหลัง"}
                          <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={uploadingApp}
                            onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadHeaderImage(f); e.target.value = ""; }} />
                        </label>
                        {appForm.header_image && <button type="button" onClick={() => setAppForm((f) => ({ ...f, header_image: null }))} className="text-[11px] text-rose-500 hover:underline">ล้างรูป</button>}
                      </>
                    )}
                    {/* พรีวิวแถบ */}
                    <div className="h-8 flex-1 min-w-[140px] rounded-md border border-slate-200 overflow-hidden flex items-center px-2.5 gap-1.5 text-xs text-white font-semibold" style={appHeaderStyle(appForm)}>
                      <Ico icon={appForm.icon} iconUrl={appForm.icon_url} size={16} /> {appForm.label || "ตัวอย่างแถบ"}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 whitespace-nowrap">🔗 ลิงก์ส่งให้คนอื่น</span>
                  <input readOnly value={`${origin}/app/${selectedApp.key}`} onFocus={(e) => e.currentTarget.select()} className="flex-1 h-8 px-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-600" />
                  <button type="button" onClick={() => void copyShareLink(selectedApp.key)} className="h-8 px-3 text-xs font-medium bg-blue-600 text-white rounded hover:bg-blue-700 whitespace-nowrap">📋 คัดลอก</button>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-blue-100">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 whitespace-nowrap">🔒 ใครเข้าแอปได้</span>
                    <button onClick={() => setAccessApp(selectedApp)}
                      className="h-8 px-3 text-xs font-medium rounded border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700">
                      ตั้งสิทธิ์ (role / รายคน) →
                    </button>
                    <span className={`text-[11px] px-2 py-0.5 rounded-full border ${selectedApp.permission_key ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
                      {selectedApp.permission_key ? "🔒 ล็อก" : "🌐 ทุกคน"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 whitespace-nowrap">🏠 หน้าแรก</span>
                    <select value={appForm.default_href ?? ""} onChange={(e) => setAppForm((f) => ({ ...f, default_href: e.target.value || null }))} className="w-48 h-8 px-1 text-xs border border-slate-200 rounded bg-white">
                      <option value="">— เมนูแรกของแอป —</option>
                      {appMenuForDefault.map((m) => <option key={m.id} value={m.href}>{isLegacyIconValue(m.icon) ? `${m.icon} ` : ""}{m.label}</option>)}
                    </select>
                  </div>
                  {/* A2: ซ่อน/โชว์แอป (บันทึกทันที) */}
                  <button onClick={() => void toggleAppActive(selectedApp)}
                    className={`h-8 px-3 text-xs font-medium rounded border ${selectedApp.is_active === false ? "bg-slate-100 text-slate-500 border-slate-200" : "bg-emerald-50 text-emerald-700 border-emerald-200"}`}>
                    {selectedApp.is_active === false ? "🚫 ซ่อนอยู่ (กดเพื่อแสดง)" : "👁 แสดงอยู่ (กดเพื่อซ่อน)"}
                  </button>
                </div>

                {/* บันทึก / ยกเลิก (รวมชื่อ/ไอคอน/สี/หน้าแรก) */}
                <div className="flex items-center gap-2 pt-2 border-t border-blue-100">
                  <button onClick={() => void saveApp()} disabled={!appDirty} className="h-8 px-4 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-slate-100 disabled:text-slate-400">💾 บันทึกตั้งค่าแอป</button>
                  {appDirty && <button onClick={cancelApp} className="h-8 px-3 text-xs font-medium rounded border border-slate-200 text-slate-600 hover:bg-slate-50">ยกเลิก</button>}
                  {appDirty && <span className="text-[11px] text-amber-600">● มีการแก้ที่ยังไม่บันทึก</span>}
                </div>

                {/* โซนอันตราย (ลบแอป) — ซ่อนไว้ กดปุ่มถึงเปิด แล้วพิมพ์รหัสยืนยัน */}
                <div className="pt-2 border-t border-slate-100">
                  {!appDelOpen ? (
                    <button onClick={() => setAppDelOpen(true)} className="h-8 px-3 text-xs font-medium rounded border border-rose-200 text-rose-600 hover:bg-rose-50">⚠️ โซนอันตราย (ลบแอป)</button>
                  ) : (
                    <div className="space-y-2 rounded-lg border border-rose-300 bg-rose-50/60 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-rose-700">⚠️ โซนอันตราย — ลบแอป “{selectedApp.label}”</span>
                        <button onClick={() => { setAppDelOpen(false); setAppDelText(""); }} className="text-[11px] text-slate-400 hover:text-slate-600">ปิด ✕</button>
                      </div>
                      <p className="text-[11px] text-slate-500">ลบแล้วเอาคืนไม่ได้ · เมนูไม่ถูกลบ แค่หลุดจากแอปนี้</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] text-slate-600">พิมพ์รหัส <code className="text-rose-600 font-mono">{selectedApp.key}</code> เพื่อยืนยัน</span>
                        <input value={appDelText} onChange={(e) => setAppDelText(e.target.value)} placeholder={selectedApp.key} autoFocus className="h-8 w-32 px-2 text-xs font-mono border border-rose-200 rounded" />
                        <button onClick={() => void delApp(selectedApp.id!)} disabled={appDelText.trim() !== selectedApp.key}
                          className="h-8 px-3 text-xs font-semibold rounded bg-rose-600 text-white hover:bg-rose-700 disabled:bg-slate-100 disabled:text-slate-400 disabled:cursor-not-allowed">🗑 ลบแอปนี้ถาวร</button>
                      </div>
                    </div>
                  )}
                </div>

                <p className="text-[11px] text-slate-400">ไอคอนแนะนำสี่เหลี่ยมจัตุรัส ≥ 512×512px (PNG) · ตั้ง “ใครเข้าได้” เพื่อล็อกไม่ให้คนไม่เกี่ยวเข้า (พิมพ์ URL ตรงก็เข้าไม่ได้)</p>
              </div>
            )}
          </div>
        )}

        {/* 3. เครื่องมือ: ค้นหา + เพิ่มเมนู */}
        {!loading && rows.length > 0 && (
          <div className="mb-4 flex items-center gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">🔍</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาเมนู — ชื่อ / ลิงก์ / หมวด…"
                className="w-full h-9 pl-9 pr-9 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-400" />
              {q && <button onClick={() => setQ("")} title="ล้างคำค้น" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-600">✕</button>}
            </div>
            {q && <span className="text-xs text-slate-500 whitespace-nowrap">พบ {matchCount}</span>}
            {sel !== ALL && <button onClick={() => { setAddOpen(true); setAddNew(false); }} className="h-9 px-3 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 whitespace-nowrap">＋ เพิ่มเมนู</button>}
          </div>
        )}

        {/* 4. รายการเมนู + ตัวอย่าง */}
        {loading ? <LoadingState /> : rows.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-sm">ยังไม่มีเมนูในทะเบียน — ระบบใช้ “เมนูเริ่มต้น” อยู่<br />กด <b>นำเข้าเมนูเริ่มต้น</b> เพื่อเริ่มจัดการเอง</div>
        ) : (
          <div className={`grid grid-cols-1 gap-5 ${sel !== ALL ? "lg:grid-cols-[1fr_260px]" : ""}`}>
            <div className="space-y-5">
              {groups.length === 0 && (
                <div className="py-12 text-center text-slate-400 text-sm">
                  {sel !== ALL && !q ? <>แอปนี้ยังไม่มีเมนู — กด <b>＋ เพิ่มเมนู</b> ด้านบน</> : <>ไม่พบเมนูที่ตรงกับ “{q}”</>}
                </div>
              )}
              {groups.map((g) => (
                <div key={g.section}
                  onDragOver={(e) => { e.preventDefault(); if (dropSection !== g.section) setDropSection(g.section); }}
                  onDrop={(e) => { e.preventDefault(); handleDrop(g.section); }}
                  className={`bg-white border rounded-xl overflow-hidden ${dropSection === g.section ? "border-blue-400 ring-1 ring-blue-200" : "border-slate-200"}`}>
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-100 text-sm font-semibold text-slate-700 flex items-center gap-2"
                    onDragOver={(e) => { if (dragSection.current) { e.preventDefault(); if (dropSection !== g.section) setDropSection(g.section); } }}
                    onDrop={(e) => { if (dragSection.current) { e.preventDefault(); e.stopPropagation(); reorderSections(g.section); } }}>
                    {sel !== ALL && (
                      <span draggable onDragStart={(e) => { dragSection.current = g.section; e.stopPropagation(); }} onDragEnd={() => { dragSection.current = null; setDropSection(null); }}
                        className="cursor-grab text-slate-300 hover:text-slate-500 select-none" title="ลากเพื่อเรียงลำดับหมวด">⠿</span>
                    )}
                    {sel !== ALL && <Ico icon={secByName.get(g.section)?.icon} iconUrl={secByName.get(g.section)?.icon_url} size={16} />}
                    {editingSection === g.section ? (
                      <input autoFocus defaultValue={g.section}
                        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); else if (e.key === "Escape") { sectionEscRef.current = true; setEditingSection(null); } }}
                        onBlur={(e) => { if (sectionEscRef.current) { sectionEscRef.current = false; return; } renameSection(g, e.target.value); }}
                        className="h-7 px-2 text-sm font-normal border border-blue-300 rounded w-56" />
                    ) : (
                      <>
                        <span className="cursor-pointer hover:text-blue-700" onClick={() => setEditingSection(g.section)} title="กดเพื่อแก้ชื่อหมวด">{g.section}</span>
                        <span className="text-slate-400 font-normal">({g.items.length})</span>
                        <button onClick={() => setEditingSection(g.section)} title="แก้ชื่อหมวด" className="text-slate-300 hover:text-blue-600">✏️</button>
                        {sel !== ALL && <button onClick={() => setEditingSecIcon((e) => (e === g.section ? null : g.section))} title="ไอคอนหมวด" className={`${editingSecIcon === g.section ? "text-blue-600" : "text-slate-300"} hover:text-blue-600`}>🎨</button>}
                      </>
                    )}
                  </div>
                  {sel !== ALL && editingSecIcon === g.section && (
                    <div className="px-4 py-2 bg-blue-50/40 border-b border-blue-100 flex items-center gap-3 flex-wrap">
                      <div className="w-9 h-9 rounded border border-slate-200 bg-white flex items-center justify-center overflow-hidden">
                        <Ico icon={secByName.get(g.section)?.icon} iconUrl={secByName.get(g.section)?.icon_url} size={secByName.get(g.section)?.icon_url ? 34 : 20} />
                      </div>
                      <span className="text-xs text-slate-600 flex items-center gap-1">ไอคอน
                        <IconField value={secByName.get(g.section)?.icon ?? ""} onChange={(v) => setSecMeta(g.section, { icon: v || null })} suggestFrom={g.section} size="sm" title="เลือกไอคอนหมวด" /></span>
                      <label className={`h-7 px-2.5 leading-7 text-xs font-medium rounded cursor-pointer ${uploadingSec ? "bg-slate-200 text-slate-400" : "bg-blue-600 text-white hover:bg-blue-700"}`}>
                        {uploadingSec ? "กำลังอัป…" : "⬆ อัปรูป"}
                        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/json,.json" className="hidden" disabled={uploadingSec}
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadSecIcon(g.section, f); e.target.value = ""; }} /></label>
                      {secByName.get(g.section)?.icon_url && <button onClick={() => setSecMeta(g.section, { icon_url: null })} className="text-[11px] text-rose-500 hover:text-rose-700">ลบรูป</button>}
                      <span className="text-[11px] text-slate-400">รูปจะชนะไอคอนเส้น · แนะนำ ≥128px · ไอคอนขยับ: Lottie (.json) / GIF</span>
                      <button onClick={() => setEditingSecIcon(null)} className="ml-auto text-xs text-slate-500 hover:text-slate-800">เสร็จ</button>
                    </div>
                  )}
                  <div className="divide-y divide-slate-100 min-h-[10px]">
                    {g.items.map((it) => (
                      <div key={it.id}>
                        <div draggable onDragStart={() => { dragId.current = it.id!; }} onDragEnd={() => setDropSection(null)}
                          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); handleDrop(g.section, it.id!); }}
                          className={`flex items-center gap-2.5 px-3 py-2 ${it.is_active ? "" : "opacity-55"}`}>
                          <span className="cursor-grab text-slate-300 hover:text-slate-500 select-none" title="ลากเพื่อเรียงลำดับ">⠿</span>
                          <Ico icon={it.icon} iconUrl={it.icon_url} size={18} />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm text-slate-800 truncate flex items-center gap-1.5 flex-wrap">{it.label}
                              {!it.is_active && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-400">พักไว้</span>}
                              {childrenByParent.has(it.id!) && <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 whitespace-nowrap">▾ เมนูแม่ · {childrenByParent.get(it.id!)!.length}</span>}
                              {it.parent_id && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 whitespace-nowrap">↳ ใต้ {rowById.get(it.parent_id)?.label ?? "—"}</span>}
                            </div>
                            <code className="text-[10px] text-slate-400">{it.href}</code>
                            {sel === ALL && apps.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {apps.map((a) => {
                                  const on = (it.app_keys ?? []).includes(a.key);
                                  return <button key={a.key} onClick={() => toggleItemApp(it, a.key)} title="แสดงในแอปนี้"
                                    className={`px-1.5 py-0.5 text-[10px] rounded border ${on ? "bg-blue-100 border-blue-300 text-blue-700" : "bg-white border-slate-200 text-slate-400 hover:border-slate-300"}`}><Ico icon={a.icon} iconUrl={a.icon_url} size={11} /> {a.label}</button>;
                                })}
                              </div>
                            )}
                          </div>
                          <button onClick={() => patch(it.id!, { is_active: !it.is_active })} title={it.is_active ? "กำลังใช้งาน — กดเพื่อพัก" : "พักอยู่ — กดเพื่อใช้งาน"}
                            className={`w-8 h-8 rounded-lg flex items-center justify-center ${it.is_active ? "text-emerald-600 hover:bg-emerald-50" : "text-slate-300 hover:bg-slate-100"}`}>{it.is_active ? "👁" : "🚫"}</button>
                          <button onClick={() => setExpanded((e) => (e === it.id ? null : it.id!))} title="ตั้งค่าเพิ่ม"
                            className={`w-8 h-8 rounded-lg flex items-center justify-center ${expanded === it.id ? "bg-slate-100 text-slate-700" : "text-slate-400 hover:bg-slate-100"}`}>⋯</button>
                        </div>

                        {/* ตั้งค่าเพิ่ม (กาง) */}
                        {expanded === it.id && (
                          <div key={`cfg-${it.id}-${dataVer}`} className="px-4 pb-3 pt-1 bg-slate-50/60 border-t border-slate-100 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                            <label className="flex items-center gap-1.5 text-slate-600">ชื่อเมนู
                              <input defaultValue={it.label} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== it.label) patch(it.id!, { label: v }); }} className="w-44 h-7 px-2 border border-slate-200 rounded" /></label>
                            <div className="flex items-center gap-1.5 text-slate-600">ไอคอน
                              <ImageInput compact value={it.icon_url ?? null} onChange={(key) => patch(it.id!, { icon_url: key })} folder="menu-icons" />
                              <span className="text-slate-400">หรือ</span>
                              <IconField value={it.icon ?? ""} onChange={(v) => patch(it.id!, { icon: v })} suggestFrom={it.label} size="sm" title="เลือกไอคอนเมนู (ใช้เมื่อไม่มีรูป)" /></div>
                            <label className="flex items-center gap-1.5 text-slate-600">{it.parent_id ? "หัวข้อใน dropdown" : "หมวด"}
                              <input list="section-list" defaultValue={it.section} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== it.section) patch(it.id!, { section: v }); }} className="w-36 h-7 px-2 border border-slate-200 rounded" /></label>
                            {/* เมนูแม่ (nested / เปิด dropdown) */}
                            {childrenByParent.has(it.id!) ? (
                              <span className="flex items-center gap-1.5 text-violet-700 font-medium">▾ เมนูนี้เป็นเมนูแม่ (กดแล้วเปิด dropdown · มีลูก {childrenByParent.get(it.id!)!.length} รายการ)</span>
                            ) : (
                              <label className="flex items-center gap-1.5 text-slate-600">อยู่ใต้เมนู
                                <select value={it.parent_id ?? ""} onChange={(e) => patch(it.id!, { parent_id: e.target.value || null })} className="w-40 h-7 px-1 border border-slate-200 rounded bg-white">
                                  <option value="">— เมนูหลัก —</option>
                                  {eligibleParents(it).map((p) => <option key={p.id} value={p.id!}>{isLegacyIconValue(p.icon) ? `${p.icon} ` : ""}{p.label}</option>)}
                                </select></label>
                            )}
                            <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={it.show_in_sidebar} onChange={(e) => patch(it.id!, { show_in_sidebar: e.target.checked })} /> แถบเมนูซ้าย</label>
                            <label className="flex items-center gap-1.5 text-slate-600"><input type="checkbox" checked={it.show_in_launcher} onChange={(e) => patch(it.id!, { show_in_launcher: e.target.checked })} /> หน้ารวมแอป</label>
                            <span className="flex items-center gap-1.5 text-slate-600">ใครเห็น
                              <button type="button" onClick={() => setAccessMenu({ id: it.id!, label: it.label, href: it.href, permission_key: it.permission_key ?? null })}
                                title="ตั้งสิทธิ์ (role / รายคน)"
                                className={`h-7 px-2 rounded border text-[11px] font-medium max-w-[10rem] truncate ${it.permission_key ? "bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100" : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"}`}>
                                {it.permission_key ? `🔒 ${it.permission_key}` : "🌐 ทุกคน"} →
                              </button></span>
                            <label className="flex items-center gap-1.5 text-slate-600" title="คำอื่นที่คนมักพิมพ์หาหน้านี้ใน Global Search (Ctrl+K) คั่นด้วยลูกน้ำ เช่น ค่าส่ง, ขนส่ง, shipping">🔍 คำค้นเพิ่ม
                              <input defaultValue={(it.search_keywords ?? []).join(", ")}
                                onBlur={(e) => {
                                  const next = e.target.value.split(/[,、\n]/).map((s) => s.trim()).filter(Boolean);
                                  if (next.join("|") !== (it.search_keywords ?? []).join("|")) patch(it.id!, { search_keywords: next });
                                }}
                                placeholder="ค่าส่ง, ขนส่ง, shipping" className="w-52 h-7 px-2 border border-slate-200 rounded" /></label>
                            <label className="flex items-center gap-1.5 text-slate-600">ผูกหน้าข้อมูล
                              <select value={it.module_key ?? ""} onChange={(e) => patch(it.id!, { module_key: e.target.value || null })} className="w-36 h-7 px-1 border border-slate-200 rounded bg-white">
                                <option value="">— ไม่ผูก —</option>
                                {modules.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                              </select></label>
                            <label className="flex items-center gap-1.5 text-slate-600">ลิงก์
                              <input defaultValue={it.href} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== it.href) patch(it.id!, { href: v }); }} className="w-44 h-7 px-2 font-mono border border-slate-200 rounded" /></label>
                            <div className="ml-auto flex items-center gap-2">
                              {sel !== ALL && <button onClick={() => toggleItemApp(it, sel)} className="h-7 px-2.5 text-amber-700 border border-amber-200 bg-amber-50 rounded hover:bg-amber-100">เอาออกจากแอปนี้</button>}
                              <button onClick={() => del(it)} className="h-7 px-2.5 text-rose-600 border border-rose-200 rounded hover:bg-rose-50">🗑 ลบเมนู</button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* ตัวอย่างสด (sidebar ของแอป) */}
            {sel !== ALL && (
              <div>
                <div className="text-xs text-slate-400 mb-1.5">ตัวอย่างที่ผู้ใช้เห็น</div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 sticky top-4">
                  <div className="flex items-center gap-2 pb-2 mb-2 border-b border-slate-200">
                    <Ico icon={selectedApp?.icon} iconUrl={selectedApp?.icon_url} size={18} />
                    <span className="text-sm font-medium text-slate-700">{selectedApp?.label}</span>
                  </div>
                  {previewGroups.length === 0 ? <div className="text-[11px] text-slate-300 py-4 text-center">ยังไม่มีเมนูแสดง</div>
                    : previewGroups.map((g) => (
                      <div key={g.name} className="mb-2">
                        <div className="flex items-center gap-1.5 px-2 mb-0.5">
                          <Ico icon={g.meta?.icon} iconUrl={g.meta?.icon_url} size={13} />
                          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider truncate">{g.name}</span>
                        </div>
                        {g.items.map((m) => (
                          <div key={m.id} className="flex items-center gap-2 text-[13px] text-slate-600 px-2 py-1.5 rounded-md hover:bg-white"><Ico icon={m.icon} iconUrl={m.icon_url} size={15} /><span className="truncate">{m.label}</span></div>
                        ))}
                      </div>
                    ))}
                  <div className="text-[10px] text-slate-400 mt-2 leading-relaxed">เปลี่ยนทางซ้าย → เห็นผลตรงนี้ทันที (เฉพาะที่ติ๊ก “แถบเมนูซ้าย” + ใช้งานอยู่)</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ป๊อปอัป: เพิ่มเมนูเข้าแอป */}
        {addOpen && sel !== ALL && (
          <div className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4" onClick={() => setAddOpen(false)}>
            <div className="bg-white rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                <div className="text-sm font-semibold text-slate-800">เพิ่มเมนูเข้าแอป «{selectedApp?.label}»</div>
                <button onClick={() => setAddOpen(false)} className="text-slate-400 hover:text-slate-700">✕</button>
              </div>
              <div className="flex border-b border-slate-100 text-sm">
                <button onClick={() => setAddNew(false)} className={`flex-1 py-2 ${!addNew ? "border-b-2 border-blue-500 text-blue-700 font-medium" : "text-slate-500"}`}>เลือกจากเมนูที่มีอยู่</button>
                <button onClick={() => setAddNew(true)} className={`flex-1 py-2 ${addNew ? "border-b-2 border-blue-500 text-blue-700 font-medium" : "text-slate-500"}`}>สร้างเมนูใหม่</button>
              </div>
              {!addNew ? (
                <div className="flex-1 overflow-auto p-2">
                  <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหา…" className="w-full h-8 px-2 mb-2 text-sm border border-slate-200 rounded" />
                  {notInApp.length === 0 ? <div className="text-center text-xs text-slate-300 py-6">เมนูทั้งหมดอยู่ในแอปนี้แล้ว</div>
                    : notInApp.map((r) => (
                      <button key={r.id} onClick={() => { toggleItemApp(r, sel); flash(`เพิ่ม “${r.label}” แล้ว`); }} className="w-full flex items-center gap-2 px-2 py-2 rounded-lg hover:bg-emerald-50 text-left">
                        <Ico icon={r.icon} size={16} /><span className="flex-1 text-sm text-slate-700 truncate">{r.label}</span>
                        <span className="text-[10px] text-slate-400">{r.section}</span><span className="text-emerald-600 text-sm">＋</span>
                      </button>
                    ))}
                </div>
              ) : (
                <div className="p-3 space-y-2">
                  <div className="flex gap-2">
                    <div><label className="block text-[11px] text-slate-500">ไอคอน</label><IconField value={na.icon} onChange={(v) => setNa((s) => ({ ...s, icon: v }))} suggestFrom={na.label} title="เลือกไอคอนเมนู" className="!h-8" /></div>
                    <div className="flex-1"><label className="text-[11px] text-slate-500">ชื่อเมนู</label><input value={na.label} onChange={(e) => setNa({ ...na, label: e.target.value })} placeholder="เช่น รายงานขาย" className="block w-full h-8 px-2 text-sm border border-slate-200 rounded" /></div>
                  </div>
                  <div><label className="text-[11px] text-slate-500">ลิงก์ (href)</label><input value={na.href} onChange={(e) => setNa({ ...na, href: e.target.value })} placeholder="/m/..." className="block w-full h-8 px-2 text-sm font-mono border border-slate-200 rounded" /></div>
                  <div><label className="text-[11px] text-slate-500">หมวด</label><input list="section-list" value={na.section} onChange={(e) => setNa({ ...na, section: e.target.value })} placeholder="เช่น งานประจำวัน" className="block w-full h-8 px-2 text-sm border border-slate-200 rounded" /></div>
                  <button onClick={addItem} disabled={busy} className="w-full h-9 text-sm font-medium bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">＋ สร้างเมนู + เพิ่มเข้าแอปนี้</button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ป๊อปอัป: ใครเข้าแอปนี้ได้ (role + รายคน) */}
        {accessApp && (
          <AppAccessModal
            app={{ id: accessApp.id!, key: accessApp.key, label: accessApp.label, icon: accessApp.icon, icon_url: accessApp.icon_url, permission_key: accessApp.permission_key ?? null }}
            actor={user?.name}
            canEditRoles={canRoles}
            onClose={() => setAccessApp(null)}
            onChanged={(p) => setApps((as) => as.map((a) => (a.id === accessApp.id ? { ...a, permission_key: p.permission_key } : a)))}
            onFlash={flash}
          />
        )}

        {/* ป๊อปอัป: ใครเห็นเมนูย่อยนี้ (role + รายคน) — reuse AppAccessModal ยิงลง /api/menu */}
        {accessMenu && (() => {
          const slug = "menu." + (accessMenu.href || accessMenu.id).replace(/[^a-z0-9]+/gi, "_").replace(/^_+|_+$/g, "").toLowerCase();
          return (
            <AppAccessModal
              app={{ id: accessMenu.id, key: slug, label: accessMenu.label, permission_key: accessMenu.permission_key }}
              lockKey={slug}
              titleLabel={`ตั้งสิทธิ์เห็นเมนู «${accessMenu.label}»`}
              subjectWord="เมนู"
              actor={user?.name}
              canEditRoles={canRoles}
              saveLock={async (newKey) => {
                const j = await apiFetch("/api/menu", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: accessMenu.id, patch: { permission_key: newKey } }) }).then((r) => r.json());
                return { error: j.error };
              }}
              onClose={() => setAccessMenu(null)}
              onChanged={(p) => { setRows((rs) => rs.map((r) => (r.id === accessMenu.id ? { ...r, permission_key: p.permission_key } : r))); setAccessMenu((m) => (m ? { ...m, permission_key: p.permission_key } : m)); }}
              onFlash={flash}
            />
          );
        })()}

        <datalist id="perm-list">
          {["admin.users", "products.view", "products.edit", "purchase_requests.view", "purchase_requests.approve", "sales.view", "inventory.view"].map((p) => <option key={p} value={p} />)}
        </datalist>
        <datalist id="section-list">{sectionNames.map((s) => <option key={s} value={s} />)}</datalist>
        <p className="mt-3 text-[11px] text-slate-400">ผู้แก้: {user?.name ?? "—"} · ผูก “ใครเห็น” แล้วเมนูจะโชว์เฉพาะคนที่มีสิทธิ์นั้น · แก้ชื่อ/ไอคอน/สิทธิ์/ผูกแอป ต้องกด <b>บันทึก</b> · ลากเรียง/จัดหมวด/ตั้งค่าแอป บันทึกทันที</p>
        {dirtyCount > 0 && <div className="h-20" aria-hidden />}
      </div>

      {/* แถบบันทึกร่าง (โผล่เมื่อมีการแก้ที่ยังไม่บันทึก) */}
      {dirtyCount > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-amber-200 shadow-[0_-2px_12px_rgba(0,0,0,0.06)]">
          <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between gap-3">
            <span className="text-sm text-amber-700 flex items-center gap-1.5"><span className="text-amber-500">●</span> แก้ไข {dirtyCount} เมนู — ยังไม่บันทึก</span>
            <div className="flex items-center gap-2">
              <button onClick={cancelDraft} disabled={saving} className="h-9 px-4 text-sm font-medium bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50">ยกเลิก</button>
              <button onClick={saveDraft} disabled={saving} className="h-9 px-5 text-sm font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">{saving ? "กำลังบันทึก…" : `บันทึก (${dirtyCount})`}</button>
            </div>
          </div>
        </div>
      )}

      {delAsk && !canHardDelete(delAsk) && (
        <ConfirmDialog open onClose={() => setDelAsk(null)} variant="danger"
          onConfirm={() => { patch(delAsk.id!, { is_active: false }); setDelAsk(null); flash("ปิดเมนูแล้ว (ยังไม่บันทึก) — กดบันทึกด้านล่าง · ลบถาวรได้ที่ จัดการแอป → ถังขยะ"); }}
          title={`ย้าย “${delAsk.label}” ไปถังขยะ`} confirmText="ปิดเมนู (ย้ายไปถังขยะ)"
          message={<div className="space-y-2 text-sm">
            <p>เมนูนี้ยังใช้อยู่ใน <b>{(delAsk.app_keys ?? []).map((k) => apps.find((a) => a.key === k)?.label ?? k).join(", ")}</b> — ลบถาวรได้เฉพาะเมนูที่อยู่ในถังขยะ (ปิดแล้ว หรือไม่อยู่แอปไหน) กันลบของที่ยังใช้โดยไม่ตั้งใจ</p>
            <p className="text-slate-600">กดยืนยัน = <b>ปิดเมนูนี้ทั้งระบบ</b> (หายจากทุกแอป · กู้คืนได้) แล้วกด <b>บันทึก</b> ด้านล่าง · ถ้าแค่ไม่อยากให้แอปนี้เห็น ใช้ <b>“เอาออกจากแอปนี้”</b> แทน</p>
            <p className="text-xs text-slate-500">ลบถาวรภายหลังได้ที่ <a href="/admin/app-manager?view=trash" className="text-blue-600 hover:underline">จัดการแอป → ถังขยะ</a></p>
          </div>} />
      )}
      {delAsk && canHardDelete(delAsk) && (
        <ConfirmDialog open onClose={() => !delBusy && setDelAsk(null)} onConfirm={() => void doDel()} loading={delBusy} variant="danger"
          title={`ลบเมนู “${delAsk.label}” ถาวร`} confirmText="ลบถาวร" requireTyped={delAsk.label}
          message={<div className="space-y-2 text-sm">
            <p>เมนูนี้จะ<b>หายจากทุกแอป</b>{(delAsk.app_keys ?? []).length ? <> ({(delAsk.app_keys ?? []).map((k) => apps.find((a) => a.key === k)?.label ?? k).join(", ")})</> : null} และ<b>ย้อนกลับไม่ได้</b> — การตั้งค่า “ใครเห็น” / ลำดับของเมนูนี้หายด้วย</p>
            <p className="text-slate-600">ถ้าแค่ไม่อยากให้เห็น แนะนำ <b>“เอาออกจากแอปนี้”</b> หรือปิด <b>👁</b> แทน (กู้คืนได้) — หรือใช้ ⚙️ ตั้งค่า ในแอปเดี่ยว → แท็บ “เมนูและคนเห็น”</p>
            <p className="text-xs text-slate-500">มีบันทึกประวัติว่าใครลบ · พิมพ์ชื่อเมนูด้านล่างเพื่อยืนยัน</p>
          </div>} />
      )}
    </PlaygroundShell>
  );
}

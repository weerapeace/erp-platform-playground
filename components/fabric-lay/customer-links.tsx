"use client";
/**
 * ✂️ วางแบบบนผ้าลาย — แท็บ "ลิงก์ลูกค้า" (โหมดลูกค้า · เจ้าของเลือก 2026-12-10)
 *   ลิงก์ 1 อัน = ร้าน/ลูกค้า 1 ราย · รหัสใช้ครั้งเดียว (สุ่ม 6 หลัก / ตั้งเอง) · อายุ 1 ชม.–30 วัน หรือเลือกวันเวลา
 *   แก้ได้ทุกช่อง · ออกรหัสใหม่ (ผ้า/แผนอยู่ครบ) · ปิดลิงก์ = ถังขยะ (ย้อนกลับได้ · ลูกค้าหลุดทันที)
 *   กติกา lib/fabric-lay-customer.ts · API /api/fabric-lay/customer-links
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { useT } from "@/components/i18n";
import { absoluteUrl } from "@/lib/app-url";
import { EXPIRE_PRESETS, LINK_STATUS_LABEL, MAX_AI_QUOTA, linkStatus, shareText, type ExpirePreset } from "@/lib/fabric-lay-customer";
import { API, api, thaiDate, type FabricRow, type PatternRow } from "./shared";
import { CustomerWorkModal, GateSettingsModal, SharedFabricPicker, TourEditorModal } from "./customer-work";

const BASE = `${API}/customer-links`;

// ── ป้าย "จากลูกค้า" ในรายการแผน/อัลบั้มผ้าของพนักงาน (ชื่อร้านโหลดครั้งเดียวต่อหน้า) ──
let namesLoad: Promise<Map<string, { th: string; en: string }>> | null = null;
function loadLinkNames() {
  namesLoad ??= Promise.all([api<Link[]>(BASE).catch(() => [] as Link[]), api<Link[]>(`${BASE}?trash=1`).catch(() => [] as Link[])])
    .then(([a, b]) => new Map([...a, ...b].map((l) => [l.id, { th: l.label, en: l.label_en || l.label }])));
  return namesLoad;
}
export function FromCustomerBadge({ linkId, className = "" }: { linkId: string | null | undefined; className?: string }) {
  const t = useT();
  const [name, setName] = useState<{ th: string; en: string } | null>(null);
  useEffect(() => { if (linkId) void loadLinkNames().then((m) => setName(m.get(linkId) ?? null)); }, [linkId]);
  if (!linkId) return null;
  return <span title={name ? t(name.th, name.en) : undefined} className={`inline-flex max-w-[12rem] items-center gap-1 truncate rounded-full bg-fuchsia-50 px-1.5 py-0.5 text-[11px] font-medium text-fuchsia-700 ${className}`}><Icon value="i:link" size={11} />{t("จากลูกค้า", "From customer")}{name ? ` · ${t(name.th, name.en)}` : ""}</span>;
}
type Link = {
  id: string; slug: string; label: string; label_en: string | null; note: string | null; expires_at: string; pattern_ids: string[]; fabric_ids: string[];
  ai_quota: number; ai_used: number; code_custom: boolean; code_issued_at: string | null; code_used_at: string | null;
  renew_requested_at: string | null; last_seen_at: string | null; is_active: boolean; deleted_at: string | null; updated_at: string;
  counts: { fabrics: number; plans: number };
};
const linkUrl = (slug: string) => absoluteUrl(`/lay/${slug}`) ?? `/lay/${slug}`;
const TONE: Record<string, string> = {
  muted: "bg-slate-100 text-slate-600", danger: "bg-red-50 text-red-700", info: "bg-sky-50 text-sky-700", success: "bg-emerald-50 text-emerald-700", warning: "bg-amber-50 text-amber-800",
};
/** ค่าที่ <input type=datetime-local> ต้องการ (เวลาไทยของเครื่อง) */
const toLocalInput = (iso: string) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

export function CustomerLinks() {
  const t = useT();
  const toast = useToast();
  const sp = useSearchParams();
  const canEdit = usePermission("fabric_lay.edit");
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<Link[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [patterns, setPatterns] = useState<PatternRow[]>([]);
  const [edit, setEdit] = useState<Link | "new" | null>(null);
  const [newCode, setNewCode] = useState<Link | null>(null);
  const [reveal, setReveal] = useState<{ link: Link; code: string } | null>(null);
  const [fabrics, setFabrics] = useState<FabricRow[]>([]);
  const [work, setWork] = useState<string | null>(null);
  const [tourEdit, setTourEdit] = useState(false);
  const [gateEdit, setGateEdit] = useState(false);

  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try { setRows(await api<Link[]>(`${BASE}${trash ? "?trash=1" : ""}`)); }
    catch (e) { setErr(e instanceof Error ? e.message : t("โหลดไม่สำเร็จ", "Failed to load")); }
  }, [trash, t]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { void api<PatternRow[]>(`${API}/patterns`).then(setPatterns, () => setPatterns([])); }, []);
  const loadFabrics = useCallback(() => { void api<FabricRow[]>(`${API}/fabrics`).then(setFabrics, () => setFabrics([])); }, []);
  useEffect(() => { loadFabrics(); }, [loadFabrics]);
  // เปิดจากกระดิ่ง (?work=<id>) → ดูงานของลูกค้า
  const workId = sp.get("work");
  useEffect(() => { if (workId) setWork(workId); }, [workId]);
  // เปิดจากกระดิ่ง (?open=<id>) → ป๊อปออกรหัสใหม่
  const openId = sp.get("open");
  useEffect(() => { if (openId && rows && canEdit) { const r = rows.find((x) => x.id === openId); if (r) setNewCode(r); } }, [openId, rows, canEdit]);

  const patch = async (r: Link, body: Record<string, unknown>) => api<Link>(`${BASE}/${r.id}`, { method: "PATCH", json: body });
  const close = async (r: Link) => {
    try {
      await api(`${BASE}/${r.id}`, { method: "DELETE" });
      setRows((c) => c?.filter((x) => x.id !== r.id) ?? c);
      toast.undo(t(`ปิดลิงก์ ${r.label} แล้ว — ลูกค้าเข้าไม่ได้`, `Closed link for ${r.label}`), async () => {
        try { await patch(r, { is_active: true }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : t("ย้อนกลับไม่สำเร็จ", "Undo failed")); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : t("ปิดลิงก์ไม่สำเร็จ", "Failed to close")); }
  };
  const restore = async (r: Link) => {
    try { await patch(r, { is_active: true }); setRows((c) => c?.filter((x) => x.id !== r.id) ?? c); toast.success(t(`เปิดลิงก์ ${r.label} อีกครั้งแล้ว`, `Reopened ${r.label}`)); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("กู้คืนไม่สำเร็จ", "Restore failed")); }
  };
  const copyLink = async (r: Link) => { try { await navigator.clipboard.writeText(linkUrl(r.slug)); toast.success(t("คัดลอกลิงก์แล้ว", "Link copied")); } catch { toast.error(t("คัดลอกไม่ได้", "Copy failed")); } };

  const columns = useMemo<ColumnDef<Link>[]>(() => [
    { accessorKey: "label", header: t("ร้าน / ลูกค้า", "Shop / customer"), size: 200, cell: ({ row }) => <div className="min-w-0 py-0.5">
      <div className="font-semibold text-slate-900">{t(row.original.label, row.original.label_en || row.original.label)}</div>
      {row.original.note && <div className="line-clamp-1 text-xs text-slate-500" title={row.original.note}>{row.original.note}</div>}
    </div> },
    { id: "status", header: t("สถานะ", "Status"), size: 140, accessorFn: (r) => linkStatus(r), cell: ({ row }) => {
      const s = LINK_STATUS_LABEL[linkStatus(row.original)];
      return <span className={`rounded-full px-2 py-0.5 text-xs ${TONE[s.tone]}`}>{t(s.th, s.en)}</span>;
    } },
    { accessorKey: "expires_at", header: t("ใช้ได้ถึง", "Valid until"), size: 130, cell: ({ row }) => <span className="text-xs text-slate-700">{thaiDate(row.original.expires_at)}</span> },
    { id: "patterns", header: t("แบบกระเป๋า", "Bag patterns"), size: 90, accessorFn: (r) => r.pattern_ids.length, cell: ({ row }) => <span className="text-xs text-slate-700">{row.original.pattern_ids.length ? t(`${row.original.pattern_ids.length} แบบ`, `${row.original.pattern_ids.length}`) : <span className="text-amber-700">{t("ยังไม่เลือก", "None")}</span>}</span> },
    { id: "work", header: t("งานของลูกค้า", "Customer work"), size: 130, accessorFn: (r) => r.counts.fabrics + r.counts.plans, cell: ({ row }) => <button type="button" onClick={(e) => { e.stopPropagation(); setWork(row.original.id); }} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-indigo-700 hover:bg-indigo-50"><Icon value="i:eye" size={12} />{t(`แผน ${row.original.counts.plans} · ผ้า ${row.original.counts.fabrics}`, `${row.original.counts.plans} plans · ${row.original.counts.fabrics} fabrics`)}{row.original.fabric_ids?.length ? t(` · แชร์ ${row.original.fabric_ids.length}`, ` · ${row.original.fabric_ids.length} shared`) : ""}</button> },
    { id: "ai", header: t("รูป AI", "AI images"), size: 80, accessorFn: (r) => r.ai_used, cell: ({ row }) => <span className="text-xs text-slate-700">{row.original.ai_used}/{row.original.ai_quota}</span> },
    { accessorKey: "last_seen_at", header: t("เข้าล่าสุด", "Last seen"), size: 120, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.last_seen_at ? thaiDate(row.original.last_seen_at) : "—"}</span> },
  ], [t]);

  const viewWork = { id: "work", label: t("ดูงานลูกค้า", "View work"), icon: <Icon value="i:eye" />, onClick: (r: Link) => setWork(r.id), defaultPlacement: "inline" as const };
  const rowActions = !canEdit ? [viewWork] : trash
    ? [viewWork, { id: "restore", label: t("เปิดลิงก์อีกครั้ง", "Reopen"), onClick: (r: Link) => void restore(r), variant: "success" as const, defaultPlacement: "inline" as const, showLabel: true }]
    : [viewWork,
        { id: "code", label: t("รหัสใหม่", "New code"), icon: <Icon value="i:key" />, onClick: (r: Link) => setNewCode(r), defaultPlacement: "inline" as const, showLabel: true },
        { id: "copy", label: t("คัดลอกลิงก์", "Copy link"), icon: <Icon value="i:copy" />, onClick: (r: Link) => void copyLink(r), defaultPlacement: "inline" as const },
        { id: "edit", label: t("แก้ไข", "Edit"), icon: <Icon name="edit" />, onClick: (r: Link) => setEdit(r), defaultPlacement: "inline" as const },
        { id: "close", label: t("ปิดลิงก์", "Close link"), icon: <Icon name="trash" />, onClick: (r: Link) => void close(r), variant: "danger" as const, defaultPlacement: "inline" as const },
      ];

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-sm text-indigo-900">
        {t("ส่งลิงก์ + รหัสให้ลูกค้า → ลูกค้าเพิ่มผ้าของตัวเองและวางแผนกระเป๋าได้ (เห็นแค่ 2 หน้านี้ ไม่เห็นข้อมูลอื่นในระบบ) · รหัสใช้ได้ครั้งเดียว เครื่องที่เข้าแล้วใช้ต่อได้จนหมดอายุ",
          "Send the link + code to a customer → they add their own fabrics and plan bags (only these 2 pages, nothing else in the system) · the code works once; the device stays signed in until expiry")}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canEdit && <button type="button" onClick={() => setGateEdit(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:lock" /> {t("ตั้งค่าหน้าใส่รหัส", "Code page settings")}</button>}
        <button type="button" onClick={() => setTourEdit(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"><Icon value="i:photo" /> {t("รูปวิธีใช้", "How-to pictures")}</button>
        <button type="button" onClick={() => setTrash((x) => !x)} className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm ${trash ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon name="trash" /> {trash ? t("กลับไปลิงก์ที่เปิดอยู่", "Back to open links") : t("ลิงก์ที่ปิดแล้ว", "Closed links")}</button>
        {canEdit && !trash && <button type="button" onClick={() => setEdit("new")} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"><Icon name="add" /> {t("สร้างลิงก์ลูกค้า", "New customer link")}</button>}
      </div>
      <DataTable<Link>
        tableId={trash ? "fabric-lay-customer-links-trash" : "fabric-lay-customer-links"}
        data={rows ?? []} columns={columns} loading={rows === null && !err} error={err ?? undefined} onRetry={() => void load()}
        emptyMessage={trash ? t("ยังไม่มีลิงก์ที่ปิด", "No closed links") : t("ยังไม่มีลิงก์ลูกค้า — กด \"สร้างลิงก์ลูกค้า\"", "No customer links yet")}
        searchPlaceholder={t("ค้นชื่อร้าน / โน้ต", "Search shop / note")} searchableKeys={["label", "label_en", "note"]}
        rowActions={rowActions} onRowClick={canEdit && !trash ? (r) => setEdit(r) : (r) => setWork(r.id)} pageSize={20} />
      <LinkModal open={edit !== null} link={edit === "new" ? null : edit} patterns={patterns} fabrics={fabrics} onClose={() => setEdit(null)}
        onSaved={(l, code) => { setEdit(null); void load(); if (code) setReveal({ link: l, code }); }} />
      <NewCodeModal link={newCode} onClose={() => setNewCode(null)} onDone={(l, code) => { setNewCode(null); void load(); setReveal({ link: l, code }); }} />
      <RevealModal data={reveal} onClose={() => setReveal(null)} />
      <CustomerWorkModal linkId={work} shopFabrics={fabrics} canEdit={canEdit} onClose={() => setWork(null)} onChanged={() => { void load(); loadFabrics(); }} />
      <GateSettingsModal open={gateEdit} onClose={() => setGateEdit(false)} fabrics={fabrics} />
      <TourEditorModal open={tourEdit} onClose={() => setTourEdit(false)} />
    </div>
  );
}

/** เลือกอายุรหัส: ปุ่มลัด หรือวันเวลาเอง */
function ExpiryPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const preset = EXPIRE_PRESETS.some((p) => p.key === value);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5">
      {EXPIRE_PRESETS.map((p) => (
        <button key={p.key} type="button" onClick={() => onChange(p.key)} className={`h-8 rounded-lg border px-2.5 text-xs ${value === p.key ? "border-indigo-400 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{t(p.th, p.en)}</button>
      ))}
      <input type="datetime-local" value={preset || !value ? "" : toLocalInput(value)} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : "7d")}
        className={`h-8 rounded-lg border px-2 text-xs ${!preset && value ? "border-indigo-400 bg-indigo-50" : "border-slate-200"}`} title={t("เลือกวันเวลาเอง", "Pick a date & time")} />
    </div>
  );
}

/** รหัส: สุ่ม หรือ ตั้งเอง */
function CodeInput({ custom, code, onCustom, onCode }: { custom: boolean; code: string; onCustom: (v: boolean) => void; onCode: (v: string) => void }) {
  const t = useT();
  return (
    <div className="mt-1 space-y-1.5">
      <div className="flex gap-1.5">
        <button type="button" onClick={() => onCustom(false)} className={`h-8 rounded-lg border px-2.5 text-xs ${!custom ? "border-indigo-400 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white"}`}>{t("สุ่ม 6 หลัก", "Random 6 digits")}</button>
        <button type="button" onClick={() => onCustom(true)} className={`h-8 rounded-lg border px-2.5 text-xs ${custom ? "border-indigo-400 bg-indigo-50 font-medium text-indigo-700" : "border-slate-200 bg-white"}`}>{t("ตั้งเอง", "Set my own")}</button>
      </div>
      {custom && <input value={code} onChange={(e) => onCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12))} placeholder={t("4–12 ตัว อักษรอังกฤษ/ตัวเลข", "4–12 letters/digits")} className="h-9 w-full rounded-lg border border-slate-200 px-2 font-mono tracking-widest" />}
    </div>
  );
}

function LinkModal({ open, link, patterns, fabrics, onClose, onSaved }: { open: boolean; link: Link | null; patterns: PatternRow[]; fabrics: FabricRow[]; onClose: () => void; onSaved: (l: Link, code: string | null) => void }) {
  const t = useT();
  const toast = useToast();
  const [label, setLabel] = useState("");
  const [labelEn, setLabelEn] = useState("");
  const [note, setNote] = useState("");
  const [expires, setExpires] = useState<string>("7d");
  const [custom, setCustom] = useState(false);
  const [code, setCode] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [fabIds, setFabIds] = useState<string[]>([]);
  const [quota, setQuota] = useState("10");
  const [q, setQ] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setLabel(link?.label ?? ""); setLabelEn(link?.label_en ?? ""); setNote(link?.note ?? ""); setExpires(link ? link.expires_at : "7d");
    setCustom(false); setCode(""); setPicked(link?.pattern_ids ?? []); setFabIds(link?.fabric_ids ?? []); setQuota(String(link?.ai_quota ?? 10)); setQ(""); setDirty(false);
  }, [open, link]);
  const d = <T,>(fn: (v: T) => void) => (v: T) => { fn(v); setDirty(true); };
  const shown = patterns.filter((p) => !q.trim() || `${p.code} ${p.name}`.toLowerCase().includes(q.trim().toLowerCase()));

  const save = async () => {
    if (!label.trim()) { toast.warning(t("ใส่ชื่อร้าน/ลูกค้าก่อน", "Enter a shop / customer name")); return; }
    if (!link && custom && !/^[A-Z0-9]{4,12}$/.test(code)) { toast.warning(t("รหัสต้อง 4–12 ตัว", "Code must be 4–12 characters")); return; }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { label, label_en: labelEn, note, pattern_ids: picked, fabric_ids: fabIds, ai_quota: Number(quota) || 0 };
      if (!link || expires !== link.expires_at) body.expires = expires;
      if (link) { onSaved(await api<Link>(`${BASE}/${link.id}`, { method: "PATCH", json: body }), null); toast.success(t("บันทึกแล้ว", "Saved")); }
      else {
        const r = await api<{ link: Link; code: string }>(BASE, { json: { ...body, code: custom ? code : null } });
        onSaved(r.link, r.code);
      }
    } catch (e) { toast.error(e instanceof Error ? e.message : t("บันทึกไม่สำเร็จ", "Save failed")); }
    setBusy(false);
  };

  return (
    <ERPModal open={open} onClose={onClose} size="lg" hasUnsavedChanges={dirty} loading={busy}
      title={link ? t(`แก้ลิงก์ · ${link.label}`, `Edit link · ${link.label}`) : t("สร้างลิงก์ลูกค้า", "New customer link")}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void save()} disabled={busy} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{link ? t("บันทึก", "Save") : t("สร้าง + ดูรหัส", "Create + show code")}</button>
      </div>}>
      <div className="grid gap-3 text-sm md:grid-cols-2">
        <label className="block"><span className="text-xs text-slate-500">{t("ชื่อร้าน / ลูกค้า *", "Shop / customer *")}</span>
          <input value={label} onChange={(e) => d(setLabel)(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2" /></label>
        <label className="block"><span className="text-xs text-slate-500">{t("ชื่ออังกฤษ", "English name")}</span>
          <input value={labelEn} onChange={(e) => d(setLabelEn)(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2" /></label>
        <div className="md:col-span-2"><span className="text-xs text-slate-500">{t("อายุรหัส (นับจากตอนนี้)", "Code valid for (from now)")}</span>
          <ExpiryPicker value={expires} onChange={d(setExpires)} />
          {link && <p className="mt-1 text-[11px] text-slate-500">{t(`ตอนนี้ใช้ได้ถึง ${thaiDate(link.expires_at)} — กดปุ่มเพื่อต่อ/ลดอายุ`, `Now valid until ${thaiDate(link.expires_at)} — press a button to change`)}</p>}
        </div>
        {!link && <div className="md:col-span-2"><span className="text-xs text-slate-500">{t("รหัสเข้าใช้ (ใช้ได้ครั้งเดียว)", "Access code (one-time)")}</span>
          <CodeInput custom={custom} code={code} onCustom={d(setCustom)} onCode={d(setCode)} /></div>}
        <div className="md:col-span-2">
          <div className="flex items-center justify-between"><span className="text-xs text-slate-500">{t(`แบบกระเป๋าที่ลูกค้าเลือกได้ (${picked.length})`, `Bag patterns the customer can use (${picked.length})`)}</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("ค้นแบบ", "Search")} className="h-7 w-40 rounded-md border border-slate-200 px-2 text-xs" /></div>
          <div className="mt-1 max-h-48 overflow-auto rounded-lg border border-slate-200 p-1">
            {shown.length === 0 && <div className="p-2 text-xs text-slate-400">{t("ไม่พบแบบตัด", "No patterns")}</div>}
            {shown.map((p) => (
              <label key={p.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 hover:bg-slate-50">
                <input type="checkbox" checked={picked.includes(p.id)} onChange={(e) => d(setPicked)(e.target.checked ? [...picked, p.id] : picked.filter((x) => x !== p.id))} />
                <span className="text-xs text-slate-500">{p.code}</span><span className="text-sm text-slate-800">{p.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="md:col-span-2"><SharedFabricPicker fabrics={fabrics} picked={fabIds} onChange={d(setFabIds)} /></div>
        <label className="block"><span className="text-xs text-slate-500">{t("โควตารูป AI (รูป)", "AI image quota")}</span>
          <input inputMode="numeric" value={quota} onChange={(e) => d(setQuota)(e.target.value.replace(/\D/g, "").slice(0, 3))} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2 text-right" />
          <span className="text-[11px] text-slate-500">{t(`0 = ปิด · สูงสุด ${MAX_AI_QUOTA} · ประมาณ 2 บาท/รูป${link ? ` · ใช้ไปแล้ว ${link.ai_used}` : ""}`, `0 = off · max ${MAX_AI_QUOTA} · about 2 THB/image${link ? ` · used ${link.ai_used}` : ""}`)}</span></label>
        <label className="block"><span className="text-xs text-slate-500">{t("โน้ต (ลูกค้าไม่เห็น)", "Note (hidden from customer)")}</span>
          <textarea value={note} onChange={(e) => d(setNote)(e.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1" /></label>
      </div>
    </ERPModal>
  );
}

function NewCodeModal({ link, onClose, onDone }: { link: Link | null; onClose: () => void; onDone: (l: Link, code: string) => void }) {
  const t = useT();
  const toast = useToast();
  const expired = !!link && Date.parse(link.expires_at) <= Date.now();
  const [expires, setExpires] = useState<string>("");
  const [custom, setCustom] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (link) { setExpires(expired ? "7d" : ""); setCustom(false); setCode(""); } }, [link, expired]);
  const go = async () => {
    if (!link) return;
    if (custom && !/^[A-Z0-9]{4,12}$/.test(code)) { toast.warning(t("รหัสต้อง 4–12 ตัว", "Code must be 4–12 characters")); return; }
    setBusy(true);
    try { const r = await api<{ link: Link; code: string }>(`${BASE}/${link.id}`, { json: { action: "new_code", code: custom ? code : null, expires: expires || null } }); onDone(r.link, r.code); }
    catch (e) { toast.error(e instanceof Error ? e.message : t("ออกรหัสไม่สำเร็จ", "Failed")); }
    setBusy(false);
  };
  return (
    <ERPModal open={!!link} onClose={onClose} size="md" loading={busy} title={t(`ออกรหัสใหม่ · ${link?.label ?? ""}`, `New code · ${link?.label ?? ""}`)}
      description={t("รหัสเดิมใช้ไม่ได้ทันที · ผ้าและแผนของลูกค้าอยู่ครบ", "The old code stops working · the customer's fabrics and plans stay")}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">{t("ยกเลิก", "Cancel")}</button>
        <button type="button" onClick={() => void go()} disabled={busy} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50">{t("ออกรหัส", "Issue code")}</button>
      </div>}>
      <div className="space-y-3 text-sm">
        {link?.renew_requested_at && <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">{t(`ลูกค้าขอรหัสใหม่เมื่อ ${thaiDate(link.renew_requested_at)}`, `Customer asked for a new code on ${thaiDate(link.renew_requested_at)}`)}</div>}
        <div><span className="text-xs text-slate-500">{t("รหัส", "Code")}</span><CodeInput custom={custom} code={code} onCustom={setCustom} onCode={setCode} /></div>
        <div><span className="text-xs text-slate-500">{expired ? t("อายุรหัสใหม่ *", "New validity *") : t("ต่ออายุด้วย (ไม่กด = อายุเดิม)", "Extend validity (optional)")}</span>
          <ExpiryPicker value={expires} onChange={setExpires} />
          {!expired && link && <p className="mt-1 text-[11px] text-slate-500">{t(`อายุเดิม: ถึง ${thaiDate(link.expires_at)}`, `Current: until ${thaiDate(link.expires_at)}`)}</p>}
        </div>
      </div>
    </ERPModal>
  );
}

/** โชว์รหัสครั้งเดียว + ข้อความส่ง LINE */
function RevealModal({ data, onClose }: { data: { link: Link; code: string } | null; onClose: () => void }) {
  const t = useT();
  const toast = useToast();
  const [en, setEn] = useState(false);
  const text = data ? shareText({ url: linkUrl(data.link.slug), code: data.code, expires: data.link.expires_at, label: en ? data.link.label_en || data.link.label : data.link.label, en }) : "";
  const copy = async (s: string, msg: string) => { try { await navigator.clipboard.writeText(s); toast.success(msg); } catch { toast.error(t("คัดลอกไม่ได้", "Copy failed")); } };
  return (
    <ERPModal open={!!data} onClose={onClose} size="md" closeOnBackdrop={false} title={t("รหัสสำหรับลูกค้า", "Customer code")}
      description={t("รหัสนี้เห็นได้ครั้งเดียว — คัดลอกส่งลูกค้าก่อนปิด (ลืม = ออกรหัสใหม่)", "Shown only once — copy it before closing (lost = issue a new code)")}
      footer={<div className="flex w-full justify-end"><button type="button" onClick={onClose} className="h-9 rounded-lg bg-slate-800 px-4 text-sm font-medium text-white">{t("เสร็จแล้ว", "Done")}</button></div>}>
      {data && <div className="space-y-3 text-sm">
        <div className="rounded-xl bg-indigo-50 py-4 text-center font-mono text-3xl font-bold tracking-[0.3em] text-indigo-800">{data.code}</div>
        <div className="flex gap-1.5 text-xs">
          <button type="button" onClick={() => setEn(false)} className={`h-7 rounded-md border px-2 ${!en ? "border-indigo-400 bg-indigo-50" : "border-slate-200"}`}>ไทย</button>
          <button type="button" onClick={() => setEn(true)} className={`h-7 rounded-md border px-2 ${en ? "border-indigo-400 bg-indigo-50" : "border-slate-200"}`}>English</button>
        </div>
        <pre className="whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700">{text}</pre>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void copy(text, t("คัดลอกข้อความแล้ว — วางใน LINE ได้เลย", "Message copied"))} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-sm font-medium text-white hover:bg-emerald-700"><Icon value="i:copy" /> {t("คัดลอกข้อความส่ง LINE", "Copy message")}</button>
          <button type="button" onClick={() => void copy(data.code, t("คัดลอกรหัสแล้ว", "Code copied"))} className="h-9 rounded-lg border border-slate-200 px-3 text-sm hover:bg-slate-50">{t("คัดลอกแค่รหัส", "Copy code only")}</button>
        </div>
      </div>}
    </ERPModal>
  );
}

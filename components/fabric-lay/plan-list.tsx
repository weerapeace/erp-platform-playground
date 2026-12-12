"use client";
/**
 * ✂️ แผนวางบนผ้า — รายการแผน (ตารางกลาง DataTable) + ป๊อปสร้างแผนใหม่ (เลือกผ้าจากอัลบั้ม + ชื่อแผน)
 *   คอลัมน์ตามดีไซน์ 2026-12-08: รูปผ้า (ชี้=รูปใหญ่) · รหัส · ชื่อแผน (ลิงก์) · ผ้า · กระเป๋า (รูปเล็กต่อใบ) · % ผ้าที่เหลือ · สถานะ · แก้ล่าสุด · จัดการ (เปิด/แก้ชื่อ/ลบ)
 *   ลบ = ถังขยะ (ย้อนกลับได้ทันที) · ถังขยะ: กู้คืน / ลบถาวร (พิมพ์รหัสยืนยัน)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { DataTable } from "@/components/data-table";
import { ConfirmDialog, ERPModal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { usePermission } from "@/components/auth";
import { Icon } from "@/components/icon";
import { HoverImage } from "@/components/hover-image";
import { placeAll, type LayItem } from "@/lib/fabric-lay";
import { FabricAlbum } from "./fabric-album";
import { useAsk } from "./ask-modal";
import { FromCustomerBadge } from "./customer-links";
import { API, api, bagImgUrl, imgUrl, planHref, sizeText, thaiDate, type FabricRow, type Pattern, type PlanRow } from "./shared";

/** leftPct = % ผ้าที่เหลือ = พื้นที่ผ้า − ที่ตัดไปแล้ว (แผนที่ตัดแล้ว) − ชิ้นที่วางในแผนนี้ (ถ้ายังไม่ตัด) · null = ผ้ายังไม่ตั้งขนาด */
type Row = PlanRow & { fabric?: FabricRow; patterns: Record<string, Pattern | undefined>; leftPct: number | null };

/** % ผ้าที่เหลือ — ตัวเลข + คำว่า "เหลือ" + แถบสี (เขียว ≥30% · เหลือง 10–30% · แดง <10% / เกินผ้า) */
function LeftBar({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-xs text-slate-400">—</span>;
  const over = pct < 0;
  const tone = over || pct < 10 ? "bg-red-500" : pct < 30 ? "bg-amber-500" : "bg-emerald-600";
  return (
    <div className="w-full min-w-[96px]">
      <div className="flex items-baseline justify-between text-xs">
        <span className={`font-semibold ${over ? "text-red-600" : "text-slate-800"}`}>{over ? `เกิน ${-pct}%` : `${pct}%`}</span>
        <span className="text-[11px] text-slate-400">เหลือ</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${over ? 100 : Math.min(100, pct)}%` }} />
      </div>
    </div>
  );
}

export function PlanList() {
  const router = useRouter();
  const toast = useToast();
  const canEdit = usePermission("fabric_lay.edit");
  const [ask, askNode] = useAsk();
  const [trash, setTrash] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [hardDel, setHardDel] = useState<Row | null>(null);

  const load = useCallback(async () => {
    setErr(null); setRows(null);
    try {
      const [plans, fabrics] = await Promise.all([
        api<(PlanRow & { items?: LayItem[] })[]>(`${API}/plans?items=1${trash ? "&trash=1" : ""}`),
        api<FabricRow[]>(`${API}/fabrics`).catch(() => [] as FabricRow[]),
      ]);
      // แบบตัดที่กระเป๋าในแผนใช้ (พร้อมชิ้น → คิดพื้นที่ + รูปกระเป๋า) · API รับทีละ 50 ใบ
      const ids = [...new Set(plans.flatMap((p) => (p.bags ?? []).map((b) => b.pattern_id)))];
      const chunks: string[][] = [];
      for (let i = 0; i < ids.length; i += 50) chunks.push(ids.slice(i, i + 50));
      const pats = (await Promise.all(chunks.map((c) => api<Pattern[]>(`${API}/patterns?ids=${c.join(",")}&full=1`).catch(() => [] as Pattern[])))).flat();
      const pm: Record<string, Pattern | undefined> = Object.fromEntries(pats.map((p) => [p.id, p]));
      const fb = new Map(fabrics.map((f) => [f.id, f]));
      setRows(plans.map(({ items, ...p }) => {
        const fabric = fb.get(p.fabric_id);
        const total = Number(fabric?.width_cm) * Number(fabric?.height_cm);
        let leftPct: number | null = null;
        if (fabric && total > 0) {
          const planned = p.cut_done_at ? 0 : placeAll(items ?? [], p.bags ?? [], pm, true).reduce((s, x) => s + x.area, 0);
          leftPct = Math.round(((total - (Number(fabric.used_area_cm2) || 0) - planned) / total) * 100);
        }
        return { ...p, fabric, patterns: pm, leftPct };
      }));
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, [trash]);
  useEffect(() => { void load(); }, [load]);

  const archive = async (r: Row) => {
    try {
      await api(`${API}/plans/${r.id}`, { method: "DELETE" });
      setRows((c) => c?.filter((x) => x.id !== r.id) ?? c);
      toast.undo(`ย้าย ${r.code} เข้าถังขยะแล้ว`, async () => {
        try { await api(`${API}/plans/${r.id}`, { method: "PATCH", json: { is_active: true } }); await load(); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
  };
  const restore = async (r: Row) => {
    try { await api(`${API}/plans/${r.id}`, { method: "PATCH", json: { is_active: true } }); setRows((c) => c?.filter((x) => x.id !== r.id) ?? c); toast.success(`กู้คืน ${r.code} แล้ว`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "กู้คืนไม่สำเร็จ"); }
  };
  const destroy = async () => {
    const r = hardDel; if (!r) return;
    try { await api(`${API}/plans/${r.id}?hard=1`, { method: "DELETE" }); setRows((c) => c?.filter((x) => x.id !== r.id) ?? c); toast.success(`ลบ ${r.code} ถาวรแล้ว`); }
    catch (e) { toast.error(e instanceof Error ? e.message : "ลบไม่สำเร็จ"); }
    setHardDel(null);
  };

  const rename = async (r: Row) => {
    const v = await ask({ title: "แก้ชื่อแผน", fields: [{ key: "name", label: "ชื่อแผน", type: "text", value: r.name }], okLabel: "บันทึก",
      validate: (x) => (x.name.trim() ? null : "ใส่ชื่อแผนก่อน") });
    const name = v?.name.trim();
    if (!name || name === r.name) return;
    const setName = (n: string) => setRows((c) => c?.map((x) => (x.id === r.id ? { ...x, name: n } : x)) ?? c);
    try {
      await api(`${API}/plans/${r.id}`, { method: "PATCH", json: { name } });
      setName(name);
      toast.undo(`เปลี่ยนชื่อเป็น “${name}” แล้ว`, async () => {
        try { await api(`${API}/plans/${r.id}`, { method: "PATCH", json: { name: r.name } }); setName(r.name); } catch (e) { toast.error(e instanceof Error ? e.message : "ย้อนกลับไม่สำเร็จ"); }
      });
    } catch (e) { toast.error(e instanceof Error ? e.message : "เปลี่ยนชื่อไม่สำเร็จ"); }
  };

  const columns = useMemo<ColumnDef<Row>[]>(() => [
    { id: "img", header: "", size: 56, enableSorting: false, cell: ({ row }) => {
      const f = row.original.fabric;
      return <span onClick={(e) => e.stopPropagation()} className="inline-flex"><HoverImage url={imgUrl(f?.image_key, 600)} size={32} previewSize={280} rounded="rounded-md" fallback={<Icon value="i:photo" className="text-slate-300" />}
        caption={f ? <>{f.name} · {sizeText(f.width_cm, f.height_cm)}</> : undefined} /></span>;
    } },
    { accessorKey: "code", header: "รหัส", size: 90, cell: ({ row }) => <span className="text-xs text-slate-500">{row.original.code}</span> },
    { accessorKey: "name", header: "ชื่อแผน", size: 220, cell: ({ row }) => <div className="min-w-0 py-0.5">
      {trash
        ? <span className="font-semibold text-slate-900">{row.original.name}</span>
        : <Link href={planHref(row.original.id)} onClick={(e) => e.stopPropagation()} className="font-semibold text-slate-900 hover:text-indigo-700 hover:underline">{row.original.name}</Link>}
      {row.original.customer_link_id && <div><FromCustomerBadge linkId={row.original.customer_link_id} /></div>}
      {row.original.note && <div className="line-clamp-2 whitespace-pre-line text-xs text-slate-500" title={row.original.note}>{row.original.note}</div>}
    </div> },
    { id: "fabric", header: "ผ้า", size: 160, accessorFn: (r) => r.fabric?.name ?? "", cell: ({ row }) => <span className="text-xs text-slate-700">{row.original.fabric ? `${row.original.fabric.name} · ${sizeText(row.original.fabric.width_cm, row.original.fabric.height_cm)}` : "—"}</span> },
    { id: "bags", header: "กระเป๋า", size: 140, accessorFn: (r) => r.bags.map((b) => b.label).join(", "), enableSorting: false, cell: ({ row }) => row.original.bags.length
      ? <div className="flex flex-col gap-1 py-1">
          {row.original.bags.map((b) => {
            const pt = row.original.patterns[b.pattern_id];
            return (
              <div key={b.key} className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                <HoverImage url={bagImgUrl(b.snap3d ?? pt?.bag_image, 600)} size={22} previewSize={240} rounded="rounded" fallback={<Icon name="bag" className="text-slate-400" />}
                  className="bg-slate-100" caption={<>{b.label}{pt ? ` · ${pt.code} ${pt.name}` : ""}</>} />
                <span className="text-xs text-slate-700">{b.label}</span>
              </div>
            );
          })}
        </div>
      : <span className="text-xs text-slate-400">ยังไม่เลือก</span> },
    { id: "left", header: "% ผ้าที่เหลือ", size: 140, accessorFn: (r) => r.leftPct ?? -1, cell: ({ row }) => <LeftBar pct={row.original.leftPct} /> },
    { id: "cut", header: "สถานะ", size: 100, accessorFn: (r) => (r.cut_done_at ? "ตัดแล้ว" : "วางแผน"), cell: ({ row }) => row.original.cut_done_at
      ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700">ตัดแล้ว</span> : <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs text-sky-700">วางแผน</span> },
    { accessorKey: trash ? "deleted_at" : "updated_at", header: trash ? "ลบเมื่อ" : "แก้ล่าสุด", size: 130, cell: ({ row }) => <span className="text-xs text-slate-700">{thaiDate(trash ? row.original.deleted_at : row.original.updated_at)}</span> },
  ], [trash]);

  const rowActions = trash
    ? (canEdit ? [
        { id: "restore", label: "กู้คืน", onClick: (r: Row) => void restore(r), variant: "success" as const, defaultPlacement: "inline" as const, showLabel: true },
        { id: "hard", label: "ลบถาวร", onClick: (r: Row) => setHardDel(r), variant: "danger" as const, defaultPlacement: "inline" as const, showLabel: true },
      ] : [])
    : [
        { id: "open", label: "เปิด", icon: <Icon name="open" />, onClick: (r: Row) => router.push(planHref(r.id)), defaultPlacement: "inline" as const, showLabel: true },
        ...(canEdit ? [
          { id: "rename", label: "แก้ชื่อ", icon: <Icon name="edit" />, onClick: (r: Row) => void rename(r), defaultPlacement: "inline" as const, showLabel: true },
          { id: "trash", label: "ลบ", icon: <Icon name="trash" />, onClick: (r: Row) => void archive(r), variant: "danger" as const, defaultPlacement: "inline" as const, showLabel: true },
        ] : []),
      ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={() => setTrash((t) => !t)} className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm ${trash ? "border-red-200 bg-red-50 text-red-700" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}><Icon name="trash" /> {trash ? "กลับไปแผนทั้งหมด" : "ถังขยะ"}</button>
        {canEdit && !trash && <button type="button" onClick={() => setCreating(true)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700"><Icon name="add" /> แผนวางใหม่</button>}
      </div>
      {trash && <div className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-700">ถังขยะ — แผนที่ลบไว้ กู้คืนได้ · ลบถาวรแล้วกู้ไม่ได้</div>}
      <DataTable<Row>
        tableId={trash ? "fabric-lay-plans-trash" : "fabric-lay-plans"}
        data={rows ?? []} columns={columns} loading={rows === null && !err} error={err ?? undefined} onRetry={() => void load()}
        emptyMessage={trash ? "ถังขยะว่าง" : canEdit ? "ยังไม่มีแผน — เพิ่มผ้าในอัลบั้มก่อน แล้วกด \"แผนวางใหม่\"" : "ยังไม่มีแผนวาง"}
        searchPlaceholder="ค้นรหัส / ชื่อแผน / โน้ต" searchableKeys={["code", "name", "note"]}
        rowActions={rowActions} onRowClick={trash ? undefined : (r) => router.push(planHref(r.id))}
        pageSize={10} exportFilename="fabric-lay-plans" exportEntityType="fabric_lay_plans" />
      {askNode}
      <NewPlanModal open={creating} fabric={null} onClose={() => setCreating(false)} onCreated={(id) => router.push(planHref(id))} />
      <ConfirmDialog open={!!hardDel} onClose={() => setHardDel(null)} onConfirm={() => void destroy()} variant="danger"
        title="ลบแผนนี้ถาวร?" message={<>ลบ <b>{hardDel?.code} {hardDel?.name}</b> ถาวร กู้คืนไม่ได้ — พิมพ์รหัสแผนเพื่อยืนยัน</>} confirmText="ลบถาวร" requireTyped={hardDel?.code} />
    </div>
  );
}

/** สร้างแผนใหม่ — fabric = เลือกผ้ามาแล้ว (จากการ์ดผ้า) · null = เลือกผ้าจากอัลบั้มในป๊อปนี้ */
export function NewPlanModal({ open, fabric, onClose, onCreated }: { open: boolean; fabric: FabricRow | null; onClose: () => void; onCreated: (id: string) => void }) {
  const toast = useToast();
  const [pick, setPick] = useState<FabricRow | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setPick(fabric); setName(fabric ? `แผน ${fabric.name}` : ""); setNote(""); } }, [open, fabric]);
  const dirty = !!note.trim() || (!!pick && !fabric);

  const create = async () => {
    if (!pick) { toast.warning("เลือกผ้าก่อน"); return; }
    if (!pick.image_key || !pick.width_cm) { toast.warning("ผ้านี้ยังไม่ตั้งสเกล — แก้ผ้าในอัลบั้มก่อน"); return; }
    setBusy(true);
    try {
      const p = await api<PlanRow>(`${API}/plans`, { json: { name: name.trim() || `แผน ${pick.name}`, fabric_id: pick.id, bags: [], items: [], note: note.trim() || null } });
      onCreated(p.id);
    } catch (e) { toast.error(e instanceof Error ? e.message : "สร้างไม่สำเร็จ"); setBusy(false); }
  };

  return (
    <ERPModal open={open} onClose={onClose} title="แผนวางใหม่" size={pick ? "md" : "xl"} loading={busy} hasUnsavedChanges={dirty}
      footer={<div className="flex w-full justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-100">ยกเลิก</button>
        <button type="button" disabled={!pick || busy} onClick={() => void create()} className="h-9 rounded-lg bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-40">สร้างแล้วเริ่มวาง</button>
      </div>}>
      {pick ? (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {pick.image_key && <img src={imgUrl(pick.image_key, 200) ?? ""} alt="" className="h-14 w-20 rounded object-cover" />}
            <div className="min-w-0 flex-1"><div className="font-medium">{pick.name}</div><div className="text-xs text-slate-500">{pick.code} · {sizeText(pick.width_cm, pick.height_cm)}</div>
              {pick.note && <div className="mt-0.5 line-clamp-2 text-xs text-amber-700"><Icon value="i:notes" size={12} className="mr-0.5 inline" />{pick.note}</div>}</div>
            {!fabric && <button type="button" onClick={() => setPick(null)} className="h-8 rounded-lg px-2 text-xs text-slate-600 hover:bg-slate-100">เปลี่ยนผ้า</button>}
          </div>
          <label className="block"><span className="text-xs text-slate-500">ชื่อแผน</span>
            <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-slate-200 px-2" /></label>
          <label className="block"><span className="text-xs text-slate-500">โน้ตแผน (ทำไมวาง / ใช้ทำอะไร)</span>
            <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 2000))} rows={3} placeholder="เช่น ตัดกระเป๋า KCPB018 ให้ลูกค้า 2 ใบ" className="mt-1 w-full rounded-lg border border-slate-200 px-2 py-1.5" /></label>
          <p className="text-xs text-slate-500">สร้างแล้วเลือกกระเป๋า (แบบตัดต่อสินค้า) ที่จะตัดจากผ้านี้ได้หลายใบในหน้าวาง · โน้ตแก้ทีหลังได้ที่ “โน้ตแผน” ในหน้าวาง</p>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">เลือกผ้าจากอัลบั้ม</p>
          <FabricAlbum onPick={(f) => { setPick(f); setName(`แผน ${f.name}`); }} />
        </div>
      )}
    </ERPModal>
  );
}

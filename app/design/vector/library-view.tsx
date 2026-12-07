"use client";
/**
 * คลังไฟล์ Vector Editor
 *   ตารางกลาง (DataTable): ภาพตัวอย่างจาก Drive · ชื่อ · ใบสั่งขาย · ลูกค้า · แบรนด์ · แท็ก · เวอร์ชัน · ขนาด
 *   ค้นด้วย ชื่อ / เลขออเดอร์ / ลูกค้า / แท็ก / แบรนด์ · มุมมองตามแบรนด์ · ?so=<id> = กรองเฉพาะใบสั่งขายนั้น
 *   อัปไฟล์ (ป๊อปอัป) · สร้างไฟล์เปล่า · แก้ข้อมูล · ย้ายไปถังขยะ (มีปุ่มย้อนกลับ)
 * ข้อมูลผ่าน /api/vector-files เท่านั้น (lib/vector-editor/client)
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { useAuth } from "@/components/auth";
import { useToast } from "@/components/toast";
import { Icon } from "@/components/icon";
import { DataTable, type DataTableView } from "@/components/data-table";
import { ERPModal } from "@/components/modal";
import { BrandSelect } from "@/components/brand-select";
import { SoOrderPicker, type SoOrderPickerValue } from "@/components/pickers/master";
import { BgJobsDock } from "@/components/bg-jobs-dock";
import { ErrorState, LoadingState } from "@/components/state-views";
import { formatDate } from "@/lib/date";
import { fmtBytes, VECTOR_KIND_LABEL, type VectorFileRow } from "@/lib/vector-editor/shared";
import { createBlankVectorFile, deleteVectorFile, listVectorFiles, loadVectorBrands, restoreVectorFile } from "@/lib/vector-editor/client";
import { VectorUploadBox } from "@/components/vector-editor/upload-box";
import { VectorEditModal } from "@/components/vector-editor/edit-modal";
import { VectorImage, thumbSrcs } from "@/components/vector-editor/vector-image";

type Row = VectorFileRow & { tags_text: string } & Record<string, unknown>;

export function VectorLibraryView() {
  const { can, permsReady } = useAuth();
  const toast = useToast();
  const canEdit = can("vector.edit");
  const [rows, setRows] = useState<VectorFileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [soFilter, setSoFilter] = useState<SoOrderPickerValue | null>(null);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [upSo, setUpSo] = useState<SoOrderPickerValue | null>(null);
  const [upBrand, setUpBrand] = useState("");
  const [upCount, setUpCount] = useState(0);
  const [editRow, setEditRow] = useState<VectorFileRow | null>(null);
  const [blankBusy, setBlankBusy] = useState(false);

  // ?so=<id> จากปุ่ม "เปิดใน Vector Editor" ในใบสั่งขาย
  useEffect(() => {
    const so = new URLSearchParams(window.location.search).get("so");
    if (so) setSoFilter({ id: so, code: null, name: "" });
    void loadVectorBrands().then(setBrands);
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setErr(null);
    try { setRows(await listVectorFiles({ soOrderId: soFilter?.id })); }
    catch (e) { setErr((e as Error).message); }
    finally { setLoading(false); }
  }, [soFilter?.id]);
  useEffect(() => { if (permsReady && can("vector.view")) void load(); }, [load, permsReady, can]);

  // ชื่อใบสั่งขายของตัวกรอง (มาจากลิงก์ ?so= ยังไม่มีเลข) → เติมจากแถวที่โหลดมา
  useEffect(() => {
    if (soFilter && !soFilter.code && rows[0]?.so_order_id === soFilter.id) setSoFilter({ ...soFilter, code: rows[0].order_no, name: rows[0].customer_name ?? "" });
  }, [rows, soFilter]);

  const setSo = (v: SoOrderPickerValue | null) => {
    setSoFilter(v);
    const u = new URL(window.location.href);
    if (v) u.searchParams.set("so", v.id); else u.searchParams.delete("so");
    window.history.replaceState(null, "", u.toString());
  };

  const data: Row[] = useMemo(() => rows.map((r) => ({ ...r, tags_text: (r.tags ?? []).join(" ") }) as Row), [rows]);

  const views: DataTableView[] = useMemo(() => {
    const names = Array.from(new Set(rows.map((r) => r.brand_name).filter(Boolean))) as string[];
    return [
      { id: "all", label: "ทั้งหมด" },
      ...names.sort().map((n) => ({ id: `brand:${n}`, label: n, filter: (r: Record<string, unknown>) => r.brand_name === n })),
      { id: "no-order", label: "ไม่ผูกออเดอร์", filter: (r: Record<string, unknown>) => !r.so_order_id },
    ];
  }, [rows]);

  const remove = useCallback(async (r: VectorFileRow) => {
    try {
      await deleteVectorFile(r.id);
      setRows((xs) => xs.filter((x) => x.id !== r.id));
      toast.undo(`ย้าย "${r.name}" ไปถังขยะแล้ว (กู้คืนได้ 30 วัน)`, async () => {
        try { await restoreVectorFile(r.id); void load(); } catch (e) { toast.error((e as Error).message); }
      });
    } catch (e) { toast.error((e as Error).message); }
  }, [toast, load]);

  const columns: ColumnDef<Row>[] = useMemo(() => [
    { id: "thumb", header: "", size: 72, enableSorting: false,
      cell: ({ row }) => (
        <div className="flex h-12 w-14 items-center justify-center overflow-hidden rounded bg-slate-50">
          <VectorImage srcs={thumbSrcs(row.original, 160)} className="max-h-full max-w-full object-contain" fallback={<span className="text-[10px] text-slate-400">ไม่มีภาพ</span>} />
        </div>
      ) },
    { accessorKey: "name", header: "ชื่อไฟล์",
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-800">{row.original.name}</div>
          <div className="text-[11px] text-slate-500">{VECTOR_KIND_LABEL[row.original.file_kind]}</div>
        </div>
      ) },
    { accessorKey: "order_no", header: "ใบสั่งขาย", cell: ({ getValue }) => (getValue() as string) || <span className="text-slate-400">—</span> },
    { accessorKey: "customer_name", header: "ลูกค้า", meta: { filterable: true } },
    { accessorKey: "brand_name", header: "แบรนด์", meta: { filterable: true, filterType: "select" } },
    { accessorKey: "tags_text", header: "แท็ก", enableSorting: false,
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1">
          {(row.original.tags ?? []).map((t) => <span key={t} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{t}</span>)}
        </div>
      ) },
    { accessorKey: "version_count", header: "เวอร์ชัน", cell: ({ getValue }) => <span className="tabular-nums">{getValue() as number}</span> },
    { accessorKey: "size_bytes", header: "ขนาด", cell: ({ getValue }) => <span className="tabular-nums text-slate-600">{fmtBytes(getValue() as number)}</span> },
    { accessorKey: "updated_at", header: "แก้ล่าสุด", cell: ({ row }) => <span className="text-slate-600">{formatDate(row.original.updated_at)}{row.original.updated_by_name ? ` · ${row.original.updated_by_name}` : ""}</span> },
  ], []);

  if (!permsReady) return <LoadingState />;
  if (!can("vector.view")) return <ErrorState title="คุณไม่มีสิทธิ์ดูคลังไฟล์ Vector" hint="ขอสิทธิ์ vector.view จากผู้ดูแลระบบ" />;

  const makeBlank = async () => {
    if (blankBusy) return;
    setBlankBusy(true);
    try {
      const row = await createBlankVectorFile({ kind: "original", soOrderId: soFilter?.id ?? null });
      window.location.href = `/design/vector/${row.id}`;
    } catch (e) { toast.error((e as Error).message); setBlankBusy(false); }
  };

  const closeUpload = () => { setUploadOpen(false); if (upCount) void load(); setUpCount(0); };

  return (
    <div className="mx-auto max-w-7xl p-3 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-900"><Icon value="i:vector-bezier" /> Vector Editor</h1>
          <p className="text-sm text-slate-500">คลังไฟล์งานลูกค้า — ต้นฉบับเก็บใน Google Drive แบบล็อก ไม่ถูกแก้ทับ · ทุกการแก้เป็นเวอร์ชันใหม่</p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <a href="/design/vector/fonts" className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
            <Icon name="typography" /> คลังฟอนต์
          </a>
          <a href="/design/vector/trash" className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
            <Icon value="i:trash" /> ถังขยะ
          </a>
          {canEdit && (
            <>
              <button type="button" onClick={() => void makeBlank()} disabled={blankBusy}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-50">
                <Icon value="i:file-plus" /> {blankBusy ? "กำลังสร้าง…" : "ไฟล์เปล่า"}
              </button>
              <button type="button" onClick={() => { setUpSo(soFilter); setUploadOpen(true); }}
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700">
                <Icon value="i:upload" /> อัปไฟล์
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-600">ใบสั่งขาย:</span>
        <div className="w-72 max-w-full"><SoOrderPicker value={soFilter} onChange={setSo} disableCreate placeholder="ทุกใบ" /></div>
        {soFilter && <button type="button" onClick={() => setSo(null)} className="text-xs text-slate-500 hover:text-slate-800">ล้างตัวกรอง</button>}
      </div>

      <DataTable<Row>
        tableId="vector-files"
        data={data}
        columns={columns}
        loading={loading}
        error={err ?? undefined}
        onRetry={() => void load()}
        searchPlaceholder="ค้นชื่อไฟล์ · เลขออเดอร์ · ลูกค้า · แท็ก · แบรนด์"
        searchableKeys={["name", "order_no", "customer_name", "tags_text", "brand_name"]}
        views={views}
        emptyMessage={soFilter ? "ใบสั่งขายนี้ยังไม่มีไฟล์ — กด อัปไฟล์ เพื่อเพิ่ม" : "ยังไม่มีไฟล์ในคลัง — กด อัปไฟล์ หรือ ไฟล์เปล่า เพื่อเริ่ม"}
        onRowClick={(r) => { window.location.href = `/design/vector/${r.id}`; }}
        exportFilename="vector-files"
        rowActions={[
          { id: "open", label: "เปิด", onClick: (r) => { window.location.href = `/design/vector/${r.id}`; } },
          ...(canEdit ? [
            { id: "edit", label: "แก้ข้อมูล", onClick: (r: Row) => setEditRow(r) },
            { id: "trash", label: "ย้ายไปถังขยะ", variant: "danger" as const, onClick: (r: Row) => void remove(r) },
          ] : []),
        ]}
      />

      <ERPModal open={uploadOpen} onClose={closeUpload} title="อัปไฟล์งานลูกค้า" size="lg"
        description="ไฟล์ที่อัปจะเป็น “ต้นฉบับ” ล็อกอ่านอย่างเดียวใน Google Drive — แก้แล้วจะเก็บเป็นเวอร์ชันใหม่เสมอ">
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm"><span className="mb-1 block text-xs font-medium text-slate-600">ผูกกับใบสั่งขาย (แนะนำ)</span>
              <SoOrderPicker value={upSo} onChange={setUpSo} disableCreate placeholder="ไม่ผูกออเดอร์" /></label>
            <label className="block text-sm"><span className="mb-1 block text-xs font-medium text-slate-600">แบรนด์ (โฟลเดอร์ใน Drive)</span>
              <BrandSelect brands={brands} value={upBrand} onChange={setUpBrand} emptyLabel="— ไม่ระบุ —"
                className="w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm" /></label>
          </div>
          <VectorUploadBox
            key={`${upSo?.id ?? "none"}:${upBrand}`}
            target={{ kind: "original", soOrderId: upSo?.id ?? null, brandId: upBrand || null, customerId: upSo?.customer_id ? String(upSo.customer_id) : null }}
            existing={rows}
            onUploaded={(r) => { setUpCount((n) => n + 1); setRows((xs) => [r, ...xs]); }}
          />
          {upCount > 0 && <p className="text-sm text-green-700">อัปเสร็จแล้ว {upCount} ไฟล์</p>}
        </div>
      </ERPModal>

      <VectorEditModal row={editRow} open={!!editRow} onClose={() => setEditRow(null)}
        onSaved={(r) => setRows((xs) => xs.map((x) => (x.id === r.id ? { ...x, ...r } : x)))} />
      <BgJobsDock />
    </div>
  );
}

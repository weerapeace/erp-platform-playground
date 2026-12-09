"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { PlaygroundShell } from "@/components/playground-shell";
import { DataTable } from "@/components/data-table";
import { RecordFilesField } from "@/components/record-files";
import { ERPModal } from "@/components/modal";
import { DeleteDraftButton } from "@/components/delete-draft-doc";
import { useAuth, usePermission, AccessDenied } from "@/components/auth";
import { apiFetch } from "@/lib/api";
import { useNewParam, useOpenParam, openLink } from "@/lib/open-param";
import { formatDate } from "@/lib/date";
import { QUOTATION_ROW_ACTIONS } from "@/components/data-table/row-actions";
import type { ColumnDef } from "@tanstack/react-table";
import type { QuoteListItem, QuoteDetail, QuoteLine } from "@/app/api/quotations/route";
import { SOLineEditor, SalesLineCompactTable } from "@/components/sales-line-items";
import { QuotationFormModal, quoteLinesToEditor, QUOTE_EDITABLE_AFTER_SEND } from "@/components/quotation-form-modal";
import { DocLockBanner, DocPrintChip, useDocLock, useDocLockStates } from "@/components/doc-print-lock";
import { QUOTE_STATUS_LABEL } from "@/lib/quote-status";

// ---- helpers ----

const baht = (n: number | null | undefined) =>
  "฿" + Number(n ?? 0).toLocaleString("th-TH", { minimumFractionDigits: 2 });

// ป้ายสถานะ = ของกลาง lib/quote-status (ส่งแล้ว = รออนุมัติ · ตอบรับ = อนุมัติแล้ว · เจ้าของเลือก 2026-12-09)
const STATUS_LABEL = QUOTE_STATUS_LABEL;
const STATUS_STYLE: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600", sent: "bg-amber-100 text-amber-700",
  accepted: "bg-blue-100 text-blue-700", converted: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-700", expired: "bg-slate-200 text-slate-500",
  cancelled: "bg-red-50 text-red-500",
};

type QuoteLineView = QuoteLine & {
  image_url?: string | null;
  image_key?: string | null;
};

type QuoteDetailView = Omit<QuoteDetail, "lines"> & {
  lines: QuoteLineView[];
};

type SkuPickerItem = {
  code?: string | null;
  image_url?: string | null;
  image_key?: string | null;
};

// ============================================================
// Page
// ============================================================

export default function QuotationsPage() {
  const canView   = usePermission("qt.view");
  const canCreate = usePermission("qt.create");
  const canSend   = usePermission("qt.send");
  const canAccept = usePermission("qt.accept");
  const canReject = usePermission("qt.reject");
  const canCancel = usePermission("qt.cancel");
  // ใบที่ส่งแล้ว/ตอบรับแล้ว แก้ได้เฉพาะคนมีสิทธิ์ qt.edit_sent (เริ่มต้น = แอดมิน · เจ้าของขอ 2026-12-02) · แปลงแล้ว/ปิดแล้ว = ห้ามแก้
  const canEditSent = usePermission("qt.edit_sent");
  const canEditQuote = useCallback((status: string) => status === "draft" || (canEditSent && (QUOTE_EDITABLE_AFTER_SEND as readonly string[]).includes(status)), [canEditSent]);
  const { user, can } = useAuth();

  const [rows,    setRows]    = useState<QuoteListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  // create/edit
  // ฟอร์มสร้าง/แก้ = ของกลาง QuotationFormModal (components/quotation-form-modal · ใช้ร่วมกับหน้าพิมพ์)
  const [editing,   setEditing]   = useState<QuoteDetailView | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  // detail drawer
  const [detail,        setDetail]        = useState<QuoteDetailView | null>(null);
  const [detailOpen,    setDetailOpen]    = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [expandedDetails, setExpandedDetails] = useState<Record<string, QuoteDetailView>>({});
  const [expandedLoading, setExpandedLoading] = useState<Record<string, boolean>>({});
  const [visibleRows, setVisibleRows] = useState<QuoteListItem[]>([]);
  // พิมพ์แล้วล็อก (ของกลาง components/doc-print-lock · สเปกข้อ 2) — ป้ายในตาราง + ตัวกรองยังไม่พิมพ์ + ปิดปุ่มแก้
  const [lockReload, setLockReload] = useState(0);
  const lockStates = useDocLockStates("quotation", useMemo(() => rows.map((r) => r.id), [rows]), lockReload);
  const detailLock = useDocLock("quotation", detailOpen ? detail?.id : null);
  const isLocked = useCallback((id: string) => !!lockStates.get(id)?.locked, [lockStates]);

  // workflow
  const [wfLoading, setWfLoading] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<QuoteDetailView | null>(null);
  const [rejectReason, setRejectReason] = useState("");

  // toast
  const [toast, setToast] = useState<string | null>(null);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(null), 3000); };

  // ---- Fetch ----
  const fetchList = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await apiFetch("/api/quotations?limit=200");
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      setRows(json.data ?? []);
    } catch (err) { setError(err instanceof Error ? err.message : "โหลดไม่ได้"); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (canView) fetchList(); }, [canView, fetchList]);

  const enrichQuoteDetail = useCallback(async (q: QuoteDetail): Promise<QuoteDetailView> => {
    const skuCodes = Array.from(new Set(q.lines.map(l => l.sku).filter(Boolean))) as string[];
    const imageBySku = new Map<string, Pick<QuoteLineView, "image_url" | "image_key">>();

    await Promise.all(skuCodes.map(async (code) => {
      const params = new URLSearchParams({ search: code, limit: "8", sales_only: "false" });
      const res = await apiFetch(`/api/pickers/skus?${params.toString()}`);
      const json = await res.json().catch(() => ({ data: [] }));
      const items = (json.data ?? []) as SkuPickerItem[];
      const match = items.find(item => item.code === code) ?? items[0];
      if (match) {
        imageBySku.set(code, {
          image_url: match.image_url ?? null,
          image_key: match.image_key ?? null,
        });
      }
    }));

    return {
      ...q,
      // รูปที่แนบเองมาก่อน — ไม่มีค่อยใช้รูปของ SKU
      lines: q.lines.map(line => (line.image_key
        ? { ...line, image_url: `/api/r2-image?key=${encodeURIComponent(line.image_key)}` }
        : { ...line, ...(line.sku ? imageBySku.get(line.sku) : undefined) })),
    };
  }, []);

  const fetchDetail = useCallback(async (id: string): Promise<QuoteDetailView> => {
    const res = await apiFetch(`/api/quotations/${id}`);
    const json = await res.json();
    if (json.error) throw new Error(json.error);
    return enrichQuoteDetail(json.data as QuoteDetail);
  }, [enrichQuoteDetail]);

  // ---- Open detail ----
  const openDetail = async (id: string) => {
    setDetailOpen(true); setDetailLoading(true); setDetail(null);
    try {
      const loaded = expandedDetails[id] ?? await fetchDetail(id);
      setExpandedDetails(prev => ({ ...prev, [id]: loaded }));
      setDetail(loaded);
    } catch (err) {
      flash(err instanceof Error ? err.message : "โหลดไม่ได้");
      setDetailOpen(false);
    } finally { setDetailLoading(false); }
  };

  // ---- Open edit (draft only) ----
  const openEdit = (q: QuoteDetailView) => {
    setEditing(q); setDetailOpen(false); setModalOpen(true);
  };

  const openCreate = () => {
    setEditing(null); setModalOpen(true);
  };
  useNewParam(canCreate, openCreate);   // ลิงก์ `?new=1` (คำสั่งลัดจาก Global Search) → เปิดฟอร์มสร้างใหม่ให้เลย
  useOpenParam(true, (id) => { void openDetail(id); });   // ลิงก์ `?open=<id>` (เช่น จากใบงานออกแบบ) → เปิดรายละเอียดใบนั้นให้เลย

  const openPrint = useCallback((id: string) => {
    window.open(`/print/quotation/${id}`, "_blank", "noopener,noreferrer");
  }, []);

  // ---- หลังบันทึกในฟอร์มกลาง ----
  const onFormSaved = async (savedId: string | null, isNew: boolean) => {
    flash(isNew ? "สร้างใบเสนอราคาใหม่" : "บันทึกแล้ว");
    setModalOpen(false);
    // ⚠️ ต้องล้าง/โหลดรายละเอียดใหม่ด้วย — หน้านี้แคช detail ไว้ใน expandedDetails
    // ถ้าไม่ล้าง เปิดดู/กดแก้ซ้ำจะเห็นค่าเดิม (เคสจริง: แก้ราคาแล้วเหมือนบันทึกไม่ติด)
    if (savedId) {
      setExpandedDetails(prev => { const next = { ...prev }; delete next[savedId]; return next; });
      try {
        const fresh = await fetchDetail(savedId);
        setExpandedDetails(prev => ({ ...prev, [savedId]: fresh }));
        setDetail(prev => (prev && prev.id === savedId ? fresh : prev));
      } catch { /* โหลดสดไม่ได้ก็ไม่เป็นไร — แคชถูกล้างแล้ว ครั้งหน้าดึงใหม่เอง */ }
    }
    await fetchList();
  };

  // ---- Transition ----
  const runTransitionRequest = useCallback(async (id: string, action: string, reason?: string) => {
    const res = await apiFetch(`/api/quotations/${id}/transition`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, actor: user?.name, reason }),
    });
    const json = await res.json();
    if (json.error) throw new Error(json.error);
  }, [user?.name, lockStates]);

  const transition = async (id: string, action: string, reason?: string) => {
    setWfLoading(true);
    try {
      await runTransitionRequest(id, action, reason);
      flash({
        send: "ส่งใบเสนอราคาแล้ว", accept: "บันทึกว่าลูกค้าตอบรับ",
        reject: "ปฏิเสธแล้ว", expire: "ทำเครื่องหมายหมดอายุ", cancel: "ยกเลิกแล้ว",
      }[action] ?? "อัปเดตแล้ว");
      setDetailOpen(false); setRejectTarget(null); setRejectReason("");
      setExpandedDetails(prev => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      await fetchList();
    } catch (err) { flash(err instanceof Error ? err.message : "ผิดพลาด"); }
    finally { setWfLoading(false); }
  };

  // ---- Convert to SO ----
  const convertToSO = async (id: string) => {
    setWfLoading(true);
    try {
      const res = await apiFetch(`/api/quotations/${id}/convert`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actor: user?.name }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      flash("แปลงเป็นใบสั่งขายแล้ว — เปิดหน้า 'ใบขาย (SO)' เพื่อดูต่อ");
      setDetailOpen(false);
      await fetchList();
    } catch (err) { flash(err instanceof Error ? err.message : "แปลงไม่สำเร็จ"); }
    finally { setWfLoading(false); }
  };

  /** คัดลอกใบเสนอราคา → ใบร่างใหม่ (เลขที่ใหม่) พร้อมลูกค้า/รายการ/รูป/ส่วนลดเดิม */
  const copyQuote = async (id: string) => {
    setWfLoading(true);
    try {
      const res = await apiFetch(`/api/quotations/${id}/copy`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actor: user?.name }),
      });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      flash(`คัดลอกจาก ${json.copied_from ?? "ใบเดิม"} แล้ว (${json.lines ?? 0} รายการ) — ใบใหม่เป็นร่าง แก้ได้เลย`);
      await fetchList();
      if (json.id) openEdit(await fetchDetail(String(json.id)));   // เปิดใบใหม่ให้แก้ต่อทันที
    } catch (err) { flash(err instanceof Error ? err.message : "คัดลอกไม่สำเร็จ"); }
    finally { setWfLoading(false); }
  };

  const loadExpandedDetail = useCallback(async (id: string) => {
    if (expandedDetails[id] || expandedLoading[id]) return;
    setExpandedLoading(prev => ({ ...prev, [id]: true }));
    try {
      const loaded = await fetchDetail(id);
      setExpandedDetails(prev => ({ ...prev, [id]: loaded }));
    } catch (err) {
      flash(err instanceof Error ? err.message : "โหลดรายการสินค้าไม่ได้");
      setExpandedIds(prev => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    } finally {
      setExpandedLoading(prev => ({ ...prev, [id]: false }));
    }
  }, [expandedDetails, expandedLoading, fetchDetail]);

  const toggleExpanded = useCallback((row: QuoteListItem) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(row.id)) next.delete(row.id);
      else {
        next.add(row.id);
        void loadExpandedDetail(row.id);
      }
      return next;
    });
  }, [loadExpandedDetail]);

  const showAllExpanded = useCallback(() => {
    const targetRows = visibleRows.length > 0 ? visibleRows : rows.slice(0, 20);
    setExpandedIds(new Set(targetRows.map(row => row.id)));
    targetRows.forEach(row => void loadExpandedDetail(row.id));
  }, [loadExpandedDetail, rows, visibleRows]);

  const collapseAllExpanded = useCallback(() => {
    setExpandedIds(new Set());
  }, []);

  const openEditFromRow = useCallback(async (row: QuoteListItem) => {
    try {
      const loaded = expandedDetails[row.id] ?? await fetchDetail(row.id);
      setExpandedDetails(prev => ({ ...prev, [row.id]: loaded }));
      openEdit(loaded);
    } catch (err) {
      flash(err instanceof Error ? err.message : "โหลดเพื่อแก้ไขไม่ได้");
    }
  }, [expandedDetails, fetchDetail]);

  const rejectFromRow = useCallback(async (row: QuoteListItem) => {
    try {
      const loaded = expandedDetails[row.id] ?? await fetchDetail(row.id);
      setExpandedDetails(prev => ({ ...prev, [row.id]: loaded }));
      setRejectTarget(loaded);
      setRejectReason("");
    } catch (err) {
      flash(err instanceof Error ? err.message : "โหลดเพื่อปฏิเสธไม่ได้");
    }
  }, [expandedDetails, fetchDetail]);

  const bulkTransition = useCallback(async (selectedRows: QuoteListItem[], action: "send" | "cancel") => {
    // ส่ง และ ยกเลิก ทำได้เฉพาะใบร่าง (กติกา workflow qt) — ใบที่ส่งแล้วใช้ "ปฏิเสธ" (ต้องมีเหตุผล)
    const allowed = selectedRows.filter(row => row.status === "draft");
    if (allowed.length === 0) {
      flash("ไม่มีรายการที่ทำรายการนี้ได้");
      return;
    }

    setWfLoading(true);
    let ok = 0;
    let fail = 0;
    for (const row of allowed) {
      try {
        await runTransitionRequest(row.id, action);
        ok += 1;
      } catch {
        fail += 1;
      }
    }
    setWfLoading(false);
    flash(`อัปเดต ${ok} รายการ${fail ? `, ไม่สำเร็จ ${fail}` : ""}`);
    setExpandedDetails(prev => {
      const next = { ...prev };
      allowed.forEach(row => delete next[row.id]);
      return next;
    });
    await fetchList();
  }, [fetchList, runTransitionRequest]);

  const rowActions = useMemo(() => [
    { ...QUOTATION_ROW_ACTIONS[0], iconKey: QUOTATION_ROW_ACTIONS[0].defaultIconKey, onClick: (row: QuoteListItem) => openDetail(row.id) },
    { ...QUOTATION_ROW_ACTIONS[1], iconKey: QUOTATION_ROW_ACTIONS[1].defaultIconKey, onClick: (row: QuoteListItem) => toggleExpanded(row) },
    { ...QUOTATION_ROW_ACTIONS[2], iconKey: QUOTATION_ROW_ACTIONS[2].defaultIconKey, onClick: (row: QuoteListItem) => openPrint(row.id) },
    { ...QUOTATION_ROW_ACTIONS[3], iconKey: QUOTATION_ROW_ACTIONS[3].defaultIconKey, show: (row: QuoteListItem) => canEditQuote(row.status) && !isLocked(row.id), onClick: (row: QuoteListItem) => openEditFromRow(row) },
    { ...QUOTATION_ROW_ACTIONS[4], iconKey: QUOTATION_ROW_ACTIONS[4].defaultIconKey, show: (row: QuoteListItem) => row.status === "draft" && canSend, onClick: (row: QuoteListItem) => transition(row.id, "send") },
    { ...QUOTATION_ROW_ACTIONS[5], iconKey: QUOTATION_ROW_ACTIONS[5].defaultIconKey, show: (row: QuoteListItem) => row.status === "sent" && canAccept, onClick: (row: QuoteListItem) => transition(row.id, "accept") },
    { ...QUOTATION_ROW_ACTIONS[6], iconKey: QUOTATION_ROW_ACTIONS[6].defaultIconKey, show: (row: QuoteListItem) => ["sent", "accepted"].includes(row.status) && canAccept, onClick: (row: QuoteListItem) => convertToSO(row.id) },
    { ...QUOTATION_ROW_ACTIONS[7], iconKey: QUOTATION_ROW_ACTIONS[7].defaultIconKey, show: (row: QuoteListItem) => row.status === "sent" && canReject, onClick: (row: QuoteListItem) => rejectFromRow(row) },
    { ...QUOTATION_ROW_ACTIONS[8], iconKey: QUOTATION_ROW_ACTIONS[8].defaultIconKey, variant: "danger" as const, show: (row: QuoteListItem) => row.status === "draft" && canCancel, onClick: (row: QuoteListItem) => transition(row.id, "cancel") },
  ], [canAccept, canCancel, canEditQuote, canReject, canSend, isLocked, openEditFromRow, openPrint, rejectFromRow, toggleExpanded]);

  const bulkActions = useMemo(() => [
    { label: "ส่งที่เลือก", onClick: (selectedRows: QuoteListItem[]) => bulkTransition(selectedRows, "send") },
    { label: "ยกเลิกที่เลือก", variant: "danger" as const, onClick: (selectedRows: QuoteListItem[]) => bulkTransition(selectedRows, "cancel") },
  ], [bulkTransition]);

  // ---- Columns ----
  const columns: ColumnDef<QuoteListItem>[] = useMemo(() => [
    {
      id: "expand",
      header: "",
      size: 44,
      enableSorting: false,
      enableHiding: false,
      cell: ({ row }) => {
        const expanded = expandedIds.has(row.original.id);
        return (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              toggleExpanded(row.original);
            }}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800"
            aria-label={expanded ? "พับรายการสินค้า" : "เปิดรายการสินค้า"}
          >
            {expanded ? "⌄" : "›"}
          </button>
        );
      },
    },
    {
      id: "quote_number", accessorKey: "quote_number", header: "เลขที่ใบเสนอราคา", size: 150,
      cell: ({ getValue }) => {
        const n = getValue() as string | null;
        return n ? <code className="font-mono text-xs">{n}</code> : <span className="text-xs text-slate-400">(ร่าง)</span>;
      },
    },
    { id: "customer_name", accessorKey: "customer_name", header: "ลูกค้า", size: 220 },
    {
      id: "status", accessorKey: "status", header: "สถานะ", size: 130,
      cell: ({ getValue }) => {
        const s = getValue() as string;
        return <span className={`text-xs px-2 py-0.5 rounded ${STATUS_STYLE[s] ?? "bg-slate-100"}`}>{STATUS_LABEL[s] ?? s}</span>;
      },
    },
    {
      id: "grand_total", accessorKey: "grand_total", header: "ยอดรวม", size: 130,
      cell: ({ getValue }) => <span className="tabular-nums font-mono text-right block">{baht(getValue() as number)}</span>,
    },
    { id: "sale_person_name", accessorKey: "sale_person_name", header: "เซลส์", size: 130 },
    {
      id: "quote_date", accessorKey: "quote_date", header: "วันที่เสนอ", size: 110,
      cell: ({ getValue }) => <span>{formatDate(getValue())}</span>,
    },
    {
      id: "valid_until", accessorKey: "valid_until", header: "ยืนราคาถึง", size: 110,
      cell: ({ getValue }) => {
        const v = getValue() as string | null;
        if (!v) return <span className="text-slate-300">—</span>;
        const expired = v < new Date().toISOString().slice(0, 10);
        return <span className={expired ? "text-red-500" : "text-slate-600"}>{formatDate(v)}{expired ? " ⚠" : ""}</span>;
      },
    },
    {
      id: "line_count", accessorKey: "line_count", header: "รายการ", size: 70,
      cell: ({ getValue }) => <span className="text-xs text-slate-500">{getValue() as number}</span>,
    },
    {
      id: "print_state", header: "พิมพ์", size: 100, enableSorting: false,
      cell: ({ row }) => <DocPrintChip state={lockStates.get(row.original.id)} />,
    },
  ], [expandedIds, lockStates, toggleExpanded]);

  // ---- Saved Views (ของกลาง §14) ----
  const views = useMemo(() => {
    const monthPrefix = new Date().toISOString().slice(0, 7);
    const myName = user?.name ?? "";
    return [
      // เปิดมาเห็น "กำลังดำเนินการ" (ร่าง + รออนุมัติ) ก่อน · ยกเลิกซ่อนไว้แท็บของตัวเอง ไม่ลบ (สเปกข้อ 1)
      { id: "active",    label: "กำลังดำเนินการ", filter: (r: Record<string, unknown>) => r.status === "draft" || r.status === "sent" },
      { id: "all",       label: "ทั้งหมด" },
      { id: "mine",      label: "👤 ของฉัน",     filter: (r: Record<string, unknown>) => String(r.sale_person_name ?? "") === myName },
      { id: "draft",     label: "📝 ร่าง",        filter: (r: Record<string, unknown>) => r.status === "draft" },
      { id: "sent",      label: "⏳ รออนุมัติ",   filter: (r: Record<string, unknown>) => r.status === "sent" },
      { id: "accepted",  label: "👍 อนุมัติแล้ว", filter: (r: Record<string, unknown>) => r.status === "accepted" },
      { id: "converted", label: "✅ แปลงเป็น SO",  filter: (r: Record<string, unknown>) => r.status === "converted" },
      { id: "rejected",  label: "❌ ปฏิเสธ",      filter: (r: Record<string, unknown>) => r.status === "rejected" },
      { id: "expired",   label: "⏰ หมดอายุ",     filter: (r: Record<string, unknown>) => r.status === "expired" },
      { id: "cancelled", label: "⊘ ยกเลิก",      filter: (r: Record<string, unknown>) => r.status === "cancelled" },
      { id: "unprinted", label: "🖨 ยังไม่พิมพ์", filter: (r: Record<string, unknown>) => r.status !== "cancelled" && !lockStates.get(String(r.id))?.printed },
      { id: "month",     label: "🗓 เดือนนี้",    filter: (r: Record<string, unknown>) => String(r.quote_date ?? "").startsWith(monthPrefix) },
    ];
  }, [user?.name]);


  // early return หลัง hooks ทั้งหมด
  if (!canView) return <PlaygroundShell><AccessDenied /></PlaygroundShell>;

  return (
    <PlaygroundShell>
      <div className="max-w-7xl mx-auto px-6 py-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-800">📄 ใบเสนอราคา (Quotation)</h1>
            <p className="text-sm text-slate-500 mt-0.5">ร่าง → ส่ง → ตอบรับ → แปลงเป็นใบสั่งขาย / ปฏิเสธ / หมดอายุ</p>
          </div>
          {canCreate && (
            <button onClick={openCreate}
              className="h-9 px-4 text-sm font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700">
              ＋ สร้างใบเสนอราคา
            </button>
          )}
        </div>

        {error && <div className="mb-3 px-3 py-2 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">⚠ {error}</div>}

        <div className="mb-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={showAllExpanded}
            className="h-8 px-3 text-xs font-medium border border-slate-200 rounded-lg text-slate-600 bg-white hover:bg-slate-50"
          >
            โชว์รายการทั้งหมดในหน้านี้
          </button>
          <button
            type="button"
            onClick={collapseAllExpanded}
            className="h-8 px-3 text-xs font-medium border border-slate-200 rounded-lg text-slate-600 bg-white hover:bg-slate-50"
          >
            พับทั้งหมด
          </button>
        </div>

        <DataTable
          tableId="quotations"
          data={rows}
          columns={columns}
          views={views}
          loading={loading}
          searchableKeys={["quote_number", "customer_name", "customer_code"]}
          searchPlaceholder="ค้นหา เลขที่ / ลูกค้า..."
          exportFilename="quotations"
          exportEntityType="erp_playground_quote"
          canCheck={(p) => can(p as Parameters<typeof can>[0])}
          pageSize={20}
          selectable
          rowActions={rowActions}
          bulkActions={bulkActions}
          onVisibleRowsChange={setVisibleRows}
          onRowClick={toggleExpanded}
          isRowExpanded={(row) => expandedIds.has(row.id)}
          renderExpandedRow={(row) => (
            <QuoteExpandedPanel
              quote={row}
              detail={expandedDetails[row.id]}
              loading={!!expandedLoading[row.id]}
              wfLoading={wfLoading}
              canSend={canSend}
              canAccept={canAccept}
              canReject={canReject}
              canCancel={canCancel}
              canEditSent={canEditSent}
              locked={isLocked(row.id)}
              onOpenDetail={() => openDetail(row.id)}
              onPrint={() => openPrint(row.id)}
              onEdit={() => openEditFromRow(row)}
              onCopy={() => copyQuote(row.id)}
              canCopy={canCreate}
              onSend={() => transition(row.id, "send")}
              onAccept={() => transition(row.id, "accept")}
              onConvert={() => convertToSO(row.id)}
              onReject={() => rejectFromRow(row)}
              onCancel={() => transition(row.id, "cancel")}
            />
          )}
        />

        {toast && <div className="fixed bottom-6 right-6 px-4 py-3 bg-emerald-600 text-white rounded-lg shadow-lg text-sm z-50">✓ {toast}</div>}
      </div>

      {/* Detail Drawer */}
      <ERPModal open={detailOpen} onClose={() => setDetailOpen(false)} size="xl"
        title={detail ? `ใบเสนอราคา ${detail.quote_number ?? "(ร่าง)"} · ${detail.customer_name}` : "Quotation Detail"}
        footer={detail ? (
          <>
            <button onClick={() => setDetailOpen(false)}
              className="h-9 px-4 text-sm border border-slate-200 rounded-lg">ปิด</button>
            <button onClick={() => openPrint(detail.id)}
              className="h-9 px-4 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">พิมพ์</button>

            {detail.status === "draft" && (
              <>
                {!detailLock.state.locked && <button onClick={() => openEdit(detail)}
                  className="h-9 px-4 text-sm border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">✎ แก้ไข</button>}
                {canSend && (
                  <button onClick={() => transition(detail.id, "send")} disabled={wfLoading}
                    className="h-9 px-4 text-sm bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50">📤 ส่งใบเสนอราคา</button>
                )}
                {canCancel && (
                  <button onClick={() => transition(detail.id, "cancel")} disabled={wfLoading}
                    className="h-9 px-4 text-sm border border-red-200 text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50">⊘ ยกเลิก</button>
                )}
                {/* ใบร่างลบได้เลย (ของกลาง) — ใบที่ส่งแล้วใช้ ยกเลิก */}
                {!detailLock.state.locked && <DeleteDraftButton apiPath="/api/quotations" id={detail.id} docLabel="ใบเสนอราคา" number={detail.quote_number} disabled={wfLoading}
                  onDeleted={(msg) => {
                    flash(msg); setDetailOpen(false);
                    setExpandedDetails(prev => { const next = { ...prev }; delete next[detail.id]; return next; });
                    void fetchList();
                  }} />}
              </>
            )}

            {canEditSent && !detailLock.state.locked && (QUOTE_EDITABLE_AFTER_SEND as readonly string[]).includes(detail.status) && (
              <button onClick={() => openEdit(detail)} title="ใบนี้ส่งลูกค้าแล้ว — แก้ได้เฉพาะแอดมิน · ยอดคำนวณใหม่ + บันทึกประวัติว่าแก้อะไร"
                className="h-9 px-4 text-sm border border-amber-300 bg-amber-50 rounded-lg text-amber-800 hover:bg-amber-100">✏️ แก้ไข (แอดมิน)</button>
            )}
            {detail.status === "sent" && (
              <>
                {canAccept && (
                  <button onClick={() => transition(detail.id, "accept")} disabled={wfLoading}
                    className="h-9 px-4 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">👍 ลูกค้าตอบรับ</button>
                )}
                {canAccept && (
                  <button onClick={() => convertToSO(detail.id)} disabled={wfLoading}
                    className="h-9 px-4 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">🧾 แปลงเป็นใบสั่งขาย</button>
                )}
                {canReject && (
                  <button onClick={() => { setRejectTarget(detail); setRejectReason(""); }} disabled={wfLoading}
                    className="h-9 px-4 text-sm border border-red-200 text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50">✗ ปฏิเสธ</button>
                )}
              </>
            )}

            {detail.status === "accepted" && canAccept && (
              <button onClick={() => convertToSO(detail.id)} disabled={wfLoading}
                className="h-9 px-4 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">🧾 แปลงเป็นใบสั่งขาย</button>
            )}

            {detail.status === "converted" && (() => {
              // แปลงได้ 2 ทาง: ดึงเข้าใบสั่งขาย (so_orders) · แปลงเป็นใบขายตรง ๆ (converted_so_id)
              const so = detail.so_orders?.find((o) => o.status !== "cancelled");
              const href = so ? openLink("/sales/orders", so.id) : openLink("/sales-orders", detail.converted_so_id);
              return (
                <a href={href}
                  className="h-9 px-4 text-sm bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 inline-flex items-center">→ {so ? `ไปที่ใบสั่งขาย ${so.order_no ?? ""}` : "ไปที่ใบขาย"}</a>
              );
            })()}
          </>
        ) : null}>
        {detailLoading || !detail ? (
          <div className="h-64 bg-slate-100 animate-pulse rounded" />
        ) : (
          <div className="space-y-4">
            <DocLockBanner lock={detailLock} docNo={detail.quote_number} onDuplicate={canCreate ? () => void copyQuote(detail.id) : undefined}
              onChanged={() => setLockReload((n) => n + 1)} />
            <div className="grid grid-cols-4 gap-3 text-sm">
              <Info label="ลูกค้า" value={detail.customer_name} />
              <Info label="เซลส์" value={detail.sale_person_name} />
              <Info label="วันที่เสนอ" value={formatDate(detail.quote_date)} />
              <Info label="ยืนราคาถึง" value={formatDate(detail.valid_until)} />
            </div>

            {/* มาจากใบงานออกแบบ (ตาราง design_sheet_quotations) — กดกลับไปดูใบงาน / ประวัติใบเสนอราคาทุกเวอร์ชันอยู่ในแท็บเสนอราคาของใบงาน */}
            {(detail.design_sheets?.length ?? 0) > 0 && (
              <div className="px-3 py-2 bg-indigo-50 border-l-4 border-indigo-300 text-sm text-indigo-900">
                🎨 มาจากใบงานออกแบบ:{" "}
                {detail.design_sheets!.map((s, i) => (
                  <span key={s.id}>{i > 0 && " · "}<a href={`/master/design-dashboard/sheet/${s.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{s.code ?? "ใบงาน"}</a>{s.name ? ` ${s.name}` : ""}</span>
                ))}
                {detail.design_sheets!.find((s) => s.replaces_quote_number) && (
                  <span className="text-indigo-700"> — ใบนี้เปิดแทนใบ {detail.design_sheets!.find((s) => s.replaces_quote_number)!.replaces_quote_number}</span>
                )}
              </div>
            )}

            {detail.status === "converted" && detail.converted_so_id && (
              <div className="px-3 py-2 bg-emerald-50 border-l-4 border-emerald-300 text-sm text-emerald-900">
                ✅ ใบเสนอราคานี้แปลงเป็นใบสั่งขายแล้ว — ดูต่อที่หน้า <strong>ใบขาย (SO)</strong>
              </div>
            )}
            {detail.so_orders?.some((o) => o.status !== "cancelled") && (
              <div className="px-3 py-2 bg-emerald-50 border-l-4 border-emerald-300 text-sm text-emerald-900">
                ✅ ดึงเข้าใบสั่งขายแล้ว:{" "}
                {detail.so_orders.filter((o) => o.status !== "cancelled").map((o, i) => (
                  <span key={o.id}>{i > 0 && " · "}<a href={openLink("/sales/orders", o.id)} className="font-semibold underline">{o.order_no ?? "ใบสั่งขาย"}</a></span>
                ))}
                {" "}— ถ้ายกเลิกใบสั่งขาย ใบเสนอราคานี้จะกลับเป็น “ตอบรับแล้ว”
              </div>
            )}

            <SOLineEditor lines={quoteLinesToEditor(detail.lines)} onChange={() => {}} readonly />

            {/* Totals */}
            <div className="bg-gradient-to-br from-slate-50 to-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 gap-x-6">
              <Row label="Subtotal"   value={baht(detail.subtotal)} />
              <Row label="ลด line"    value={baht(detail.total_line_discount)} />
              <Row label="ลดท้ายบิล"  value={baht(detail.total_header_discount)} />
              <Row label="ค่าจัดส่ง"  value={baht(detail.total_shipping)} />
              <Row label="ฐานภาษี"    value={baht(detail.taxable)} bold />
              <Row label={`VAT (${detail.vat_rate}%${detail.vat_included ? " inc" : ""})`} value={baht(detail.total_vat)} />
              <Row label="WHT" value={baht(detail.total_wht)} />
              <Row label="รวมทั้งสิ้น" value={baht(detail.grand_total)} bold primary />
              <Row label="ลูกค้าจ่ายจริง" value={baht(detail.amount_due)} bold emerald />
            </div>

            {detail.note && (
              <div className="px-3 py-2 bg-amber-50 border-l-4 border-amber-300 text-sm text-amber-900">
                <strong>หมายเหตุ:</strong> {detail.note}
              </div>
            )}
            {detail.reject_reason && (
              <div className="px-3 py-2 bg-red-50 border-l-4 border-red-300 text-sm text-red-900">
                <strong>เหตุผลปฏิเสธ:</strong> {detail.reject_reason}
              </div>
            )}

            {/* ไฟล์แนบเอกสาร (ของกลาง RecordFilesField · ที่เก็บส่วนตัว · สิทธิ์ qt.* ตาม RECORD_FILE_PERMS) — เดิม AttachmentPanel เก็บเข้าที่เก็บรูปสินค้า ยังไม่เคยมีไฟล์ */}
            <div className="border-t border-slate-100 pt-4">
              <RecordFilesField entityType="erp_playground_quote" entityId={detail.id} actor={user?.name} readonly={!canCreate} />
            </div>
          </div>
        )}
      </ERPModal>

      {/* Create / Edit modal — ของกลาง */}
      <QuotationFormModal open={modalOpen} quote={editing} defaultSalePerson={user?.name ?? ""} actor={user?.name}
        onClose={() => setModalOpen(false)} onSaved={onFormSaved} />

      {/* Reject confirm */}
      <ERPModal open={rejectTarget !== null} onClose={() => setRejectTarget(null)} size="md"
        title="ปฏิเสธใบเสนอราคา"
        footer={
          <>
            <button onClick={() => setRejectTarget(null)} disabled={wfLoading}
              className="h-9 px-4 text-sm border border-slate-200 rounded-lg">กลับ</button>
            <button onClick={() => rejectTarget && transition(rejectTarget.id, "reject", rejectReason)}
              disabled={wfLoading || !rejectReason.trim()}
              className="h-9 px-4 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50">
              ยืนยันปฏิเสธ
            </button>
          </>
        }>
        <div className="space-y-3">
          <p className="text-sm text-slate-700">ปฏิเสธใบเสนอราคา &quot;{rejectTarget?.quote_number ?? "ร่าง"}&quot; ใช่ไหม?</p>
          <label className="block">
            <span className="text-xs font-medium text-slate-600">เหตุผล <span className="text-red-500">*</span></span>
            <textarea value={rejectReason} onChange={e => setRejectReason(e.target.value)} rows={2}
              placeholder="ระบุเหตุผลที่ปฏิเสธ"
              className="w-full mt-0.5 px-3 py-2 text-sm border border-slate-200 rounded" />
          </label>
        </div>
      </ERPModal>
    </PlaygroundShell>
  );
}

// ---- helpers ----
function QuoteExpandedPanel({
  quote,
  detail,
  loading,
  wfLoading,
  canSend,
  canAccept,
  canReject,
  canCancel,
  canEditSent,
  locked = false,
  onOpenDetail,
  onPrint,
  onEdit,
  onCopy,
  canCopy,
  onSend,
  onAccept,
  onConvert,
  onReject,
  onCancel,
}: {
  quote: QuoteListItem;
  detail?: QuoteDetailView;
  loading: boolean;
  wfLoading: boolean;
  canSend: boolean;
  canAccept: boolean;
  canReject: boolean;
  canCancel: boolean;
  canEditSent: boolean;
  /** พิมพ์แล้วล็อก = ซ่อนปุ่มแก้ไข (lib/doc-print-lock) */
  locked?: boolean;
  onOpenDetail: () => void;
  onPrint: () => void;
  onEdit: () => void;
  onCopy: () => void;
  canCopy: boolean;
  onSend: () => void;
  onAccept: () => void;
  onConvert: () => void;
  onReject: () => void;
  onCancel: () => void;
}) {
  if (loading || !detail) {
    return (
      <div className="px-6 py-4 border-t border-slate-100">
        <div className="h-20 rounded-lg bg-white border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="px-6 py-4 border-t border-slate-100">
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-4 mb-3">
          <div>
            <p className="text-sm font-semibold text-slate-800">
              รายการสินค้าใน {quote.quote_number ?? "ใบเสนอราคาฉบับร่าง"}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {detail.customer_name ?? "-"} · {detail.lines.length} รายการ · รวม {baht(detail.grand_total)}
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onOpenDetail}
              className="h-8 px-3 text-xs border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">
              ดู
            </button>
            <button type="button" onClick={onPrint}
              className="h-8 px-3 text-xs border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50">
              พิมพ์
            </button>
            {canCopy && (
              <button type="button" onClick={onCopy} disabled={wfLoading}
                title="สร้างใบใหม่จากใบนี้ (คัดลอกลูกค้า/รายการ/รูป/ส่วนลด · ได้เลขที่ใหม่ สถานะร่าง)"
                className="h-8 px-3 text-xs border border-violet-200 text-violet-700 rounded-lg hover:bg-violet-50 disabled:opacity-50">
                ⧉ คัดลอก
              </button>
            )}
            {!locked && (detail.status === "draft" || (canEditSent && (QUOTE_EDITABLE_AFTER_SEND as readonly string[]).includes(detail.status))) && (
              <button type="button" onClick={onEdit}
                className={`h-8 px-3 text-xs border rounded-lg ${detail.status === "draft" ? "border-slate-200 text-slate-700 hover:bg-slate-50" : "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"}`}>
                {detail.status === "draft" ? "แก้ไข" : "แก้ไข (แอดมิน)"}
              </button>
            )}
            {detail.status === "draft" && canSend && (
              <button type="button" onClick={onSend} disabled={wfLoading}
                className="h-8 px-3 text-xs bg-amber-600 text-white rounded-lg hover:bg-amber-700 disabled:opacity-50">
                ส่งให้ลูกค้า
              </button>
            )}
            {detail.status === "sent" && canAccept && (
              <button type="button" onClick={onAccept} disabled={wfLoading}
                className="h-8 px-3 text-xs bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
                ตอบรับ
              </button>
            )}
            {["sent", "accepted"].includes(detail.status) && canAccept && (
              <button type="button" onClick={onConvert} disabled={wfLoading}
                className="h-8 px-3 text-xs bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">
                แปลงเป็น SO
              </button>
            )}
            {detail.status === "sent" && canReject && (
              <button type="button" onClick={onReject} disabled={wfLoading}
                className="h-8 px-3 text-xs border border-red-200 text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50">
                ปฏิเสธ
              </button>
            )}
            {detail.status === "draft" && canCancel && (
              <button type="button" onClick={onCancel} disabled={wfLoading}
                className="h-8 px-3 text-xs border border-red-200 text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50">
                ยกเลิก
              </button>
            )}
          </div>
        </div>

        <SalesLineCompactTable lines={quoteLinesToEditor(detail.lines)} maxHeight={320} />

        <div className="mt-3 grid grid-cols-2 gap-2 text-xs md:grid-cols-5">
          <Info label="วันที่เสนอ" value={formatDate(detail.quote_date)} />
          <Info label="ยืนราคาถึง" value={formatDate(detail.valid_until)} />
          <Info label="เซลส์" value={detail.sale_person_name} />
          <Info label="VAT" value={`${detail.vat_rate}%${detail.vat_included ? " included" : ""}`} />
          <Info label="ยอดสุทธิ" value={baht(detail.grand_total)} />
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <p className="text-sm text-slate-800">{value || "—"}</p>
    </div>
  );
}
function Row({ label, value, bold, primary, emerald }: { label: string; value: string; bold?: boolean; primary?: boolean; emerald?: boolean }) {
  return (
    <div className={`flex justify-between py-0.5 ${bold ? "font-semibold" : ""}`}>
      <span className={`text-xs ${primary ? "text-blue-700" : emerald ? "text-emerald-700" : "text-slate-600"}`}>{label}</span>
      <span className={`tabular-nums font-mono text-xs ${primary ? "text-lg text-blue-700" : emerald ? "text-emerald-700" : "text-slate-800"}`}>{value}</span>
    </div>
  );
}

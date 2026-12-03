"use client";
/**
 * สร้างสีใหม่ใต้รุ่น (เจ้าของเลือก 2026-12-03 ข้อ 1-6)
 *   รหัสบนร้านที่ระบบเดาไม่ได้เพราะ "สีนั้นยังไม่มีในระบบ" แต่ "รุ่นมีแล้ว" → ตรวจเป็นรายการ แก้ชื่อสี ติ๊กเลือก → สร้าง SKU สี + ไซซ์ (คัดลอกราคา/หน่วยจากสีของรุ่น) → จับคู่
 *   ผลไปรวมที่หน้าผลจับคู่อัตโนมัติ (ย้อน/แก้ได้) · ส่วนบน: ผูก SKU สีที่ยังไม่ผูกรุ่น (MPU21-01 → รุ่น MPU21) ย้อนได้
 *   ของกลาง: ERPModal · DataTable · ConfirmDialog · runBackgroundTask · useToast · กติกา lib/sku-new-colour · ข้อมูล /api/sku-match/auto?new_colors=1
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { DataTable, type BulkAction } from "@/components/data-table";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";
import { runBackgroundTask } from "@/lib/background-tasks";
import { triggerRefresh } from "@/lib/refresh-bus";
import { STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { postAuto, autoResultsUrl } from "@/components/sku-matcher/auto-match";
import type { NewColourRow, OrphanRow } from "@/lib/sku-auto-match-server";

const n0 = (n: number) => n.toLocaleString("th-TH");
type Row = NewColourRow & Record<string, unknown> & { key: string; size_text: string; shop_text: string; from_text: string };

export function NewColourButton({ canEdit, canCreate, onDone, label = "สร้างสีใหม่ใต้รุ่น" }: { canEdit: boolean; canCreate: boolean; onDone?: () => void; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!canEdit || !canCreate) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-violet-300 bg-white px-3 text-xs font-medium text-violet-700 hover:bg-violet-50">
        <Icon name="add" size={14} /> {label}
      </button>
      {open && <NewColourModal onClose={() => setOpen(false)} onDone={onDone} />}
    </>
  );
}

export function NewColourModal({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [groups, setGroups] = useState<NewColourRow[] | null>(null);
  const [orphans, setOrphans] = useState<OrphanRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [ask, setAsk] = useState<Row[] | null>(null);
  const [linkAsk, setLinkAsk] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null); setGroups(null);
    try {
      const r = await apiFetch("/api/sku-match/auto?new_colors=1");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "โหลดไม่สำเร็จ");
      setGroups(j.groups ?? []); setOrphans(j.orphans ?? []);
      setNames(Object.fromEntries(((j.groups ?? []) as NewColourRow[]).map((g) => [g.colour_code, g.name])));
    } catch (e) { setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const rows: Row[] = useMemo(() => (groups ?? []).map((g) => ({
    ...g, key: g.colour_code,
    size_text: g.sizes.length ? g.sizes.join(" / ") : "ไม่มีไซซ์ (สร้างแค่สี)",
    shop_text: g.shops.map((s) => STOCK_SHOP_LABEL[s as StockShop] ?? s).join(" "),
    from_text: g.copy_from ? `${g.copy_from.code}${g.copy_from.list_price ? ` · ฿${n0(g.copy_from.list_price)}` : " · ราคา 0"}` : "— (รุ่นยังไม่มีสีอื่น)",
  })), [groups]);
  const skuCount = (rs: Row[]) => rs.reduce((a, r) => a + 1 + r.sizes.length, 0);
  const orphanModels = new Set(orphans.map((o) => o.model_code)).size;

  const start = (rs: Row[]) => {
    const pick = rs.map((r) => ({ colour_code: r.colour_code, name: (names[r.colour_code] ?? r.name).trim() }));
    const missing = pick.filter((p) => !p.name).map((p) => p.colour_code);
    if (missing.length) { toast.error(`ใส่ชื่อสีก่อน: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` และอีก ${missing.length - 5}` : ""}`); return; }
    const batch = `nc-${Date.now().toString(36)}`;
    onClose();
    runBackgroundTask({
      label: `สร้างสีใหม่ ${n0(pick.length)} สี`, icon: "i:hourglass", showElapsed: true, keepOnDone: true, keepOnError: true, total: pick.length,
      errorAction: { label: "ดูผล", run: () => router.push(autoResultsUrl(batch)) },
      run: async (report) => {
        let left = pick; let created = 0, mapped = 0, guard = 0; const errors: string[] = [];
        while (left.length && guard++ < 100) {
          const j = await postAuto({ action: "new_colors", batch, colours: left.slice(0, 25) }) as { created: number; mapped: number; done: string[]; errors: string[] };
          created += j.created; mapped += j.mapped; errors.push(...(j.errors ?? []));
          const done = new Set(j.done);
          if (!done.size) break;   // ไม่คืบ = หยุด
          left = left.filter((p) => !done.has(p.colour_code.toUpperCase()));
          report(pick.length - left.length, pick.length, `สร้าง SKU แล้ว ${n0(created)} · จับคู่ ${n0(mapped)} รหัส`);
        }
        triggerRefresh(); onDone?.();
        if (created || mapped) router.push(autoResultsUrl(batch));
        return { ok: mapped, fail: errors.length, message: `สร้าง SKU ${n0(created)} ตัว · จับคู่ ${n0(mapped)} รหัส${errors.length ? ` · ข้าม ${errors.length} (${errors.slice(0, 2).join(" · ")})` : ""}`, action: { label: "ดูผล", run: () => router.push(autoResultsUrl(batch)) } };
      },
    });
  };

  const link = async () => {
    setBusy(true);
    try {
      const j = await postAuto({ action: "link_orphans", ids: orphans.map((o) => o.sku_id) }) as { link_id: string; linked: number };
      toast.undo(`ผูก ${n0(j.linked)} SKU เข้ากับรุ่นแล้ว`, async () => { await postAuto({ action: "unlink_orphans", link_id: j.link_id }); toast.success("เลิกผูกแล้ว"); await load(); });
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "ผูกรุ่นไม่สำเร็จ"); }
    finally { setBusy(false); setLinkAsk(false); }
  };

  const cols: ColumnDef<Row>[] = [
    { id: "colour_code", accessorKey: "colour_code", header: "สีใหม่", size: 140, cell: ({ row }) => (
      <div><span className="font-mono text-xs">{row.original.colour_code}</span> <span className="rounded bg-blue-50 px-1.5 py-px text-[10px] text-blue-700">ใหม่</span>
        <div className="text-[11px] text-slate-400">รุ่น {row.original.model_code}</div></div>
    ) },
    { id: "name", accessorKey: "name", header: "ชื่อสี (จากร้าน · แก้ได้)", size: 180, cell: ({ row }) => (
      <input value={names[row.original.colour_code] ?? ""} onChange={(e) => setNames((p) => ({ ...p, [row.original.colour_code]: e.target.value }))}
        placeholder="ใส่ชื่อสี" className={`h-8 w-full rounded border px-2 text-xs ${(names[row.original.colour_code] ?? "").trim() ? "border-slate-300" : "border-amber-400 bg-amber-50"}`} />
    ) },
    { id: "size_text", accessorKey: "size_text", header: "ไซซ์ที่จะสร้าง", size: 170, cell: ({ row }) => (
      <div className="flex flex-wrap gap-1">{row.original.sizes.length ? row.original.sizes.map((s) => <span key={s} className="rounded bg-slate-100 px-1.5 py-px font-mono text-[10px] text-slate-600">{row.original.colour_code}{s}</span>) : <span className="text-[11px] text-slate-400">สร้างแค่สี</span>}</div>
    ) },
    { id: "from_text", accessorKey: "from_text", header: "คัดลอกราคา/หน่วยจาก", size: 160, cell: ({ row }) => <span className="text-[11px] text-slate-500">{row.original.from_text}</span> },
    { id: "shop_text", accessorKey: "shop_text", header: "ร้าน · รหัส", size: 150, cell: ({ row }) => <span className="text-[11px] text-slate-500">{row.original.shop_text} · {n0(row.original.items.length)} รหัส</span> },
  ];
  const bulk: BulkAction<Row>[] = [{ label: "สร้างที่เลือก + จับคู่", keepSelection: true, onClick: (rs) => setAsk(rs) }];

  return (
    <>
      <ERPModal open onClose={onClose} title="สร้างสีใหม่ใต้รุ่น" size="xl"
        description="รหัสบนร้านที่รุ่นมีในระบบแล้ว แต่ยังไม่มีสีนั้น — ตรวจชื่อสี ติ๊กเลือก แล้วกด สร้างที่เลือก · ผลดู/ย้อน/แก้ได้ที่หน้าผลจับคู่อัตโนมัติ · ไม่แตะอะไรบนร้าน">
        {err ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err} <button type="button" onClick={() => void load()} className="ml-2 underline">ลองใหม่</button></div>
        ) : !groups ? (
          <div className="flex items-center gap-2 py-10 text-sm text-slate-500"><Icon name="refresh" size={16} className="animate-spin" /> กำลังหาสีที่ขาดจากรหัสทุกร้าน (ประมาณ 10 วินาที)…</div>
        ) : (
          <div className="space-y-3">
            {orphans.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <span className="flex-1">มี SKU {n0(orphans.length)} ตัว ({n0(orphanModels)} รุ่น) ที่ยังไม่ได้ผูกรุ่น แต่รหัสตรงกับรุ่น เช่น {orphans.slice(0, 3).map((o) => `${o.code} → ${o.model_code}`).join(" · ")} — ผูกแล้วสร้างไซซ์/ดูในรุ่นได้ครบ (ย้อนได้)</span>
                <button type="button" disabled={busy} onClick={() => setLinkAsk(true)} className="h-8 rounded-lg bg-amber-600 px-3 font-medium text-white hover:bg-amber-700 disabled:opacity-50">ผูกรุ่นให้</button>
              </div>
            )}
            <div className="grid grid-cols-3 gap-2">
              {[["สีใหม่", rows.length], ["รุ่น", new Set(rows.map((r) => r.model_code)).size], ["รหัสบนร้านที่จะจับคู่", rows.reduce((a, r) => a + r.items.length, 0)]].map(([l, v]) => (
                <div key={String(l)} className="rounded-lg border border-slate-200 bg-white px-3 py-2"><div className="text-xl font-semibold tabular-nums text-slate-900">{n0(Number(v))}</div><div className="text-[11px] text-slate-500">{l}</div></div>
              ))}
            </div>
            <DataTable<Row> data={rows} columns={cols} emptyMessage="ไม่มีสีที่ขาด — รหัสที่เดาไม่ได้ที่เหลือไม่มีรุ่นในระบบ (ต้องสร้างสินค้าใหม่ หรือกด ไม่ต้องจับคู่)"
              searchPlaceholder="ค้นรหัสสี / รุ่น / ชื่อสี" searchableKeys={["colour_code", "model_code", "name"]} selectable bulkActions={bulk} bulkUnit="สี" bulkRowLabel={(r) => r.colour_code}
              tableId="sku-new-colour" pageSize={50} enableCards cardConfig={{ primary: "colour_code", subtitle: "name", lines: ["size_text", "from_text", "shop_text"] }} />
            <p className="text-[11px] text-slate-400">สร้าง SKU สี (เช่น MGN377-03) + SKU ไซซ์ (MGN377-03S/M/L…) ใต้รุ่นเดิม · ราคา/หน่วยคัดลอกจากสีที่ราคาสูงสุดของรุ่น · ช่องชื่อสีสีเหลือง = อ่านจากร้านไม่ได้ ต้องกรอก · SKU ใหม่เริ่มสต็อก 0</p>
          </div>
        )}
      </ERPModal>
      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} title={`สร้าง ${n0(ask?.length ?? 0)} สีใหม่?`}
        message={ask ? `สร้าง SKU ${n0(skuCount(ask))} ตัว (สี + ไซซ์) ใต้รุ่นเดิม แล้วจับคู่รหัสบนร้าน ${n0(ask.reduce((a, r) => a + r.items.length, 0))} รหัส · ทำเบื้องหลัง · ย้อนได้ทั้งชุดหรือทีละตัวที่หน้าผล` : ""}
        confirmText="สร้าง + จับคู่" onConfirm={() => { const x = ask ?? []; setAsk(null); start(x); }} />
      <ConfirmDialog open={linkAsk} onClose={() => setLinkAsk(false)} loading={busy} title={`ผูก ${n0(orphans.length)} SKU เข้ากับรุ่น?`}
        message={`แก้ข้อมูลสินค้า: ใส่รุ่นให้ SKU ที่ยังไม่มีรุ่น (รหัสตรงกับรุ่นเดียวเท่านั้น) · ย้อนได้จากแจ้งผลมุมจอ`}
        confirmText="ผูกรุ่น" onConfirm={() => void link()} />
    </>
  );
}

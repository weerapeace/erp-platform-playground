"use client";

/**
 * ⚠️ รายงานส่งผิดบ่อย (หน้าปัญหา ข้อเสนอ 7) — รหัสไหนมีปัญหาบ่อย · ใครแพ็กออเดอร์ที่ส่งผิด · เปิดคลิปแพ็คของออเดอร์นั้น
 * คนแพ็ก = packing_sessions (สถานีแพ็ค) · คลิปแพ็คอยู่ในเครื่องโต๊ะแพ็ค (IndexedDB) → ปุ่ม "คลิป" เปิดได้เฉพาะเครื่องที่แพ็ค
 * ของกลาง: MiniTable · DateInput · ERPModal · LocalClipsPanel (คลิปแพ็ค) · HoverImage
 */
import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";
import { MiniTable, type MiniColumn } from "@/components/mini-table";
import { ERPModal } from "@/components/modal";
import { LoadingState, ErrorState } from "@/components/state-views";
import { HoverImage } from "@/components/hover-image";
import { DateInput } from "@/components/date-input";
import { Icon } from "@/components/icon";
import { LocalClipsPanel } from "@/components/packing-station/local-clips";
import type { ProblemReport } from "@/lib/order-problems";

const ymd = (d: Date) => new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

export function ProblemReportView() {
  const [from, setFrom] = useState(() => ymd(new Date(Date.now() - 90 * 86_400_000)));
  const [to, setTo] = useState(() => ymd(new Date()));
  const [rep, setRep] = useState<ProblemReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clipOf, setClipOf] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    setRep(null); setError(null);
    apiFetch(`/api/order-ops/problems?report=1&from=${from}&to=${to}`).then((r) => r.json().then((j) => ({ ok: r.ok, j }))).then(({ ok, j }) => {
      if (off) return;
      if (!ok) setError(j.error || "โหลดไม่สำเร็จ"); else setRep(j.report);
    }).catch(() => { if (!off) setError("เน็ตหลุด — โหลดไม่สำเร็จ"); });
    return () => { off = true; };
  }, [from, to]);
  const maxType = useMemo(() => Math.max(1, ...(rep?.byType.map((r) => r.count) ?? [1])), [rep]);

  type SkuRow = ProblemReport["bySku"][number];
  const columns: MiniColumn<SkuRow>[] = [
    { key: "img", header: "", width: "3rem", cell: (x) => <HoverImage url={r2ImageUrl(x.image_key, 160)} size={32} rounded="rounded-md" /> },
    { key: "sku", header: "สินค้า (ที่ส่งไป)", width: "minmax(12rem,2fr)", cell: (x) => <div className="min-w-0"><div className="font-mono text-xs">{x.code}</div><div className="truncate text-[11px] text-slate-500">{x.name ?? ""}</div></div>, sortValue: (x) => x.code },
    { key: "count", header: "เรื่อง", width: "5rem", align: "right", cell: (x) => <b className="font-medium">{x.count}</b>, sortValue: (x) => x.count },
    { key: "qty", header: "ชิ้น", width: "4.5rem", align: "right", cell: (x) => x.qty, sortValue: (x) => x.qty },
    { key: "orders", header: "ออเดอร์", width: "minmax(10rem,1.5fr)", cell: (x) => <span className="truncate font-mono text-[11px] text-slate-500">{x.orders.slice(0, 4).join(", ")}{x.orders.length > 4 ? ` +${x.orders.length - 4}` : ""}</span> },
  ];
  // ข้อเสนอ 11: รายรุ่น (เฉพาะสินค้ามีปัญหา) → กดชื่อรุ่น = เปิดหน้าสินค้า (แท็บผลิตมี "ปัญหาของสินค้า" ข้าง BOM)
  type ParentRow = ProblemReport["byParent"][number];
  const parentColumns: MiniColumn<ParentRow>[] = [
    { key: "parent", header: "รุ่น", width: "minmax(11rem,1.6fr)", cell: (x) => <div className="min-w-0"><a href={`/master/parent-skus?open=${encodeURIComponent(x.parent_id)}`} target="_blank" rel="noreferrer" className="font-mono text-xs text-sky-700 hover:underline">{x.code}</a><div className="truncate text-[11px] text-slate-500">{x.name ?? ""}</div></div>, sortValue: (x) => x.code },
    { key: "count", header: "เรื่อง", width: "4.5rem", align: "right", cell: (x) => <b className="font-medium">{x.count}</b>, sortValue: (x) => x.count },
    { key: "qty", header: "ชิ้น", width: "4rem", align: "right", cell: (x) => x.qty, sortValue: (x) => x.qty },
    { key: "sym", header: "อาการที่จด", width: "minmax(10rem,2fr)", cell: (x) => <span className="truncate text-[11px] text-slate-600">{x.symptoms.join(" · ") || "-"}</span> },
    { key: "skus", header: "สี/รหัส", width: "minmax(8rem,1.2fr)", cell: (x) => <span className="truncate font-mono text-[11px] text-slate-500">{x.skus.slice(0, 3).join(", ")}{x.skus.length > 3 ? ` +${x.skus.length - 3}` : ""}</span> },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">ช่วง</span>
        <DateInput value={from} onChange={(v) => v && setFrom(v)} className="w-36" />
        <span className="text-slate-400">ถึง</span>
        <DateInput value={to} onChange={(v) => v && setTo(v)} className="w-36" />
        <span className="text-xs text-slate-400">นับจากวันที่เปิดเรื่อง (ไม่นับเรื่องที่ยกเลิก)</span>
      </div>
      {error ? <ErrorState title={error} /> : !rep ? <LoadingState /> : (
        <>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {[["เรื่องปัญหา", rep.total], ["แพ็กผิด (ผิด/ขาด/เกิน)", rep.packing], ["สินค้ามีปัญหา", rep.byType.find((t) => t.key === "defect")?.count ?? 0], ["รหัสที่เกี่ยว", rep.bySku.length]].map(([l, v]) => (
              <div key={String(l)} className="rounded-xl bg-slate-100 p-3"><div className="text-xs text-slate-500">{l}</div><div className="text-xl font-semibold text-slate-900">{Number(v).toLocaleString()}</div></div>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 text-sm font-medium text-slate-800">ปัญหาแบบไหน</div>
              {rep.byType.length ? rep.byType.map((r) => (
                <div key={r.key} className="mb-1.5">
                  <div className="flex justify-between text-xs"><span className="text-slate-700">{r.label}</span><span className="text-slate-500">{r.count}</span></div>
                  <div className="h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-amber-500" style={{ width: `${Math.round((r.count / maxType) * 100)}%` }} /></div>
                </div>
              )) : <div className="text-xs text-slate-400">ยังไม่มีเรื่องในช่วงนี้</div>}
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 text-sm font-medium text-slate-800">ใครแพ็กออเดอร์ที่ส่งผิด</div>
              {rep.byPacker.length ? rep.byPacker.map((p) => (
                <details key={p.packer} className="border-b border-slate-100 py-1 text-xs last:border-0">
                  <summary className="flex cursor-pointer justify-between"><span className={p.packer === "ไม่มีข้อมูลแพ็ก" ? "text-slate-400" : "text-slate-700"}><Icon name="user" /> {p.packer}</span><b className="font-medium">{p.count}</b></summary>
                  <ul className="mt-1 space-y-1 pl-4">
                    {p.cases.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-2">
                        <span className="min-w-0 truncate"><span className="font-mono">{c.order_no}</span> <span className="text-slate-400">· {c.type}</span></span>
                        {c.has_clip && <button type="button" onClick={() => setClipOf(c.order_no)} className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50"><Icon name="movie" /> คลิปแพ็ค</button>}
                      </li>
                    ))}
                  </ul>
                </details>
              )) : <div className="text-xs text-slate-400">ยังไม่มีเรื่องแพ็กผิดในช่วงนี้</div>}
              <p className="mt-2 text-[11px] text-slate-400">คนแพ็กมาจากสถานีแพ็ค (/packing) — ออเดอร์ที่ไม่ได้แพ็กผ่านสถานีจะขึ้น &quot;ไม่มีข้อมูลแพ็ก&quot;</p>
            </div>
          </div>
          <MiniTable<ParentRow> rows={rep.byParent ?? []} columns={parentColumns} rowKey={(x) => x.parent_id} searchText={(x) => `${x.code} ${x.name ?? ""} ${x.skus.join(" ")} ${x.symptoms.join(" ")}`}
            title="รุ่นที่ลูกค้าแจ้ง &quot;สินค้ามีปัญหา&quot; บ่อย" countUnit="รุ่น" emptyText="ยังไม่มีเรื่องสินค้ามีปัญหาในช่วงนี้ (หรือรหัสยังไม่ผูกรุ่น)" />
          <MiniTable<SkuRow> rows={rep.bySku} columns={columns} rowKey={(x) => x.code} searchText={(x) => `${x.code} ${x.name ?? ""} ${x.orders.join(" ")}`} title="รหัสที่มีปัญหาบ่อย (ทุกแบบ)" countUnit="รหัส" emptyText="ยังไม่มีเรื่องในช่วงนี้" />
        </>
      )}
      <ERPModal open={!!clipOf} onClose={() => setClipOf(null)} title={`คลิปแพ็ค · ${clipOf ?? ""}`} size="lg">
        <p className="mb-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">คลิปแพ็คเก็บในเครื่องโต๊ะแพ็ค — เปิดหน้านี้จากเครื่องที่แพ็คถึงจะเห็นคลิป</p>
        {clipOf && <LocalClipsPanel keepDays={90} initialQuery={clipOf} />}
      </ERPModal>
    </div>
  );
}

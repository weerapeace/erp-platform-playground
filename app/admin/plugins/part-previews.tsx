"use client";

// ตัวอย่างลองเล่นของของกลาง (โชว์ใน drawer รายละเอียดหน้า /admin/plugins) — key = key ในทะเบียน lib/shared-parts-registry
// เพิ่มของกลางตัวไหนก็ใส่ในแผนที่ PART_PREVIEWS ด้านล่าง (โหลดเฉพาะตอนเปิดดู)
import { useState, type ComponentType } from "react";
import { useGalleryColumns, CardGrid, CardViewBar, GALLERY_LABEL } from "@/components/gallery-columns";
import { EmptyState } from "@/components/state-views";
import type { MiniLayout } from "@/components/mini-table/layout-switch";
import { TextStyleControl } from "@/components/text-style-control";
import { applyListPrefix, textStyleCss, type TextStyle } from "@/lib/text-style";
import { Drawer, DrawerSection, DrawerRow, DrawerFooterBar, ConfirmDialog } from "@/components/modal";
import { DrawerRelated360, related360Count, type Related360Group } from "@/components/modal/drawer-related-360";
import { MiniTable } from "@/components/mini-table";
import { PlatformIcon } from "@/components/platform-icon";
import { ListDetailLayout, ListDetailBody, ListDetailFooter, ldItem } from "@/components/list-detail-layout";

const DEMO_ITEMS = [
  { code: "PIN6-S#G", name: "หมุด 6x6 หัวเรียบ สีทอง", price: 8 },
  { code: "ZIP-M5#G438", name: "ซิปฟันเหล็ก #5 ฟันทอง สีแดง", price: 27 },
  { code: "ZH-M5-G", name: "หัวซิปฟันเหล็ก #5 สีทอง", price: 59 },
  { code: "L006-5#G", name: "หางซิป #5 สีทอง", price: 139 },
  { code: "ZIP-M5#G263", name: "ซิปฟันเหล็ก #5 สีเขียวขี้ม้า", price: 22 },
  { code: "FAB-CK-GR", name: "ผ้าสก็อต เขียว", price: 95 },
  { code: "FAB-CK-RD", name: "ผ้าสก็อต แดง", price: 95 },
  { code: "STR-BK", name: "สายกระเป๋า ดำ", price: 45 },
  { code: "DR-25", name: "ห่วง D 25mm", price: 3 },
  { code: "SNP-01", name: "กระดุมแป๊ก", price: 2 },
  { code: "ZIP-N3", name: "ซิปไนลอน #3", price: 12 },
  { code: "BKL-20", name: "หัวเข็มขัด 20mm", price: 18 },
];

/** มุมมองการ์ดกลาง — ลองกด − / + หรือ Ctrl + หมุนลูกกลิ้งบนการ์ด · สลับสถานะ โหลด/ว่าง/พลาด */
function GalleryColumnsPreview() {
  const gallery = useGalleryColumns("admin-plugins-preview", 6);
  const [view, setView] = useState<MiniLayout>("cards");
  const [state, setState] = useState<"ok" | "loading" | "empty" | "error">("ok");
  const chip = (k: typeof state, label: string) => (
    <button type="button" onClick={() => setState(k)} aria-pressed={state === k}
      className={`h-7 rounded-md border px-2 text-xs ${state === k ? "border-violet-300 bg-violet-50 text-violet-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>{label}</button>
  );
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <span>ลองสถานะ:</span>{chip("ok", "มีข้อมูล")}{chip("loading", "กำลังโหลด")}{chip("empty", "ว่าง")}{chip("error", "โหลดพลาด")}
      </div>
      <CardViewBar gallery={gallery} count={`${DEMO_ITEMS.length} รายการ`} view={view} onView={setView} />
      {view === "table" ? (
        <p className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">มุมมองตารางของแต่ละหน้า (DataTable / MiniTable) แสดงตรงนี้</p>
      ) : (
        <CardGrid gallery={gallery} loading={state === "loading"} error={state === "error"} onRetry={() => setState("ok")}
          isEmpty={state === "empty"} empty={<EmptyState icon="🏷️" title="ไม่พบรายการ" hint="ลองเปลี่ยนคำค้นหรือตัวกรอง" onClearFilters={() => setState("ok")} />}>
          {DEMO_ITEMS.map((it) => (
            <div key={it.code} title={`${it.code} · ${it.name}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="flex aspect-[5/4] items-center justify-center bg-slate-100 text-2xl text-slate-300">🏷️</div>
              <div className="p-2">
                <span className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] text-slate-700">{it.code}</span>
                <p className={`${GALLERY_LABEL} mt-1 line-clamp-2 text-[12px] text-slate-700`}>{it.name}</p>
                <p className={`${GALLERY_LABEL} mt-1 text-[12px] font-medium text-slate-800`}>฿{it.price.toLocaleString("th-TH")}</p>
              </div>
            </div>
          ))}
        </CardGrid>
      )}
      <p className="mt-2 text-[11px] text-slate-400">Ctrl (⌘) + หมุนลูกกลิ้งบนการ์ด = ย่อ/ขยาย · 12 ใบต่อแถวขึ้นไปซ่อนชื่อ (ชี้ค้างดูชื่อได้) · จอแคบลดจำนวนเอง</p>
    </div>
  );
}

/** ตัวตั้งค่าตัวอักษรกลาง — กดไอคอนแล้วเลือก ข้อความตัวอย่างเปลี่ยนทันที */
const DEMO_FONTS = [{ value: "Sarabun", label: "Sarabun", css: "Sarabun, sans-serif" }, { value: "Kanit", label: "Kanit", css: "Kanit, sans-serif" }, { value: "Prompt", label: "Prompt", css: "Prompt, sans-serif" }];
function TextStylePreview() {
  const [v, setV] = useState<TextStyle>({ size: 16, color: "#1e293b", list: "bullet" });
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
      <TextStyleControl value={v} onChange={setV} fonts={DEMO_FONTS} onReset={() => setV({ size: 16, color: "#1e293b" })} />
      <div className="rounded-lg border border-slate-200 bg-white p-3 whitespace-pre-line" style={textStyleCss(v)}>{applyListPrefix("ถ่ายนางแบบถือ ฉากขาว\nโชว์ซิปด้านใน", v.list)}</div>
    </div>
  );
}

/** ลิ้นชักมาตรฐาน — กดเปิด แล้วลอง: ลากขอบซ้าย · ปุ่มขยาย · ▲▼ หรือลูกศร ↑↓ · Esc/X ปิด (สเปกช่องทางขาย หัวข้อ 0) */
const DEMO_ORDERS = [
  { id: "1", no: "2612054YG1AMAM", pf: "shopee", buyer: "deer1818", total: 647 },
  { id: "2", no: "1132387055592144", pf: "lazada", buyer: "สมชาย ใจดีมาก ชื่อยาวมากเพื่อทดสอบการตัดคำ", total: 179 },
  { id: "3", no: "5875940480351950", pf: "tiktok", buyer: "nong.ice", total: 1553 },
  { id: "4", no: "2612053PHPB004X", pf: "shopee", buyer: "ploy_p", total: 52 },
];
function DrawerStandardPreview() {
  const [open, setOpen] = useState<string | null>(null);
  const cur = DEMO_ORDERS.find((o) => o.id === open);
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
      <button type="button" onClick={() => setOpen("1")} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">เปิดลิ้นชักตัวอย่าง</button>
      <p className="mt-1.5 text-xs text-slate-500">ลองลากขอบซ้าย (400px – 80% จอ) · ปุ่มขยาย · ▲▼ หรือลูกศร ↑↓ · Esc / X / กดนอกเพื่อปิด</p>
      <DrawerFramePreview />
      {cur && (
        <Drawer open onClose={() => setOpen(null)} title={cur.no} storageKey="admin-plugins-drawer-demo"
          nav={{ ids: DEMO_ORDERS.map((o) => o.id), id: cur.id, onNavigate: setOpen }}
          footer={<button type="button" onClick={() => setOpen(null)} className="h-8 rounded-lg border border-slate-200 px-3 text-sm">ปิด</button>}>
          <DrawerSection title="สรุป (DrawerSection + DrawerRow)">
            <DrawerRow label="ยอดขาย" value={`฿${cur.total.toLocaleString()}`} />
            <DrawerRow label="ร้านหัก" value={`−฿${Math.round(cur.total * 0.33).toLocaleString()}`} tone="bad" />
            <DrawerRow label="เงินเข้าร้าน" value={`฿${Math.round(cur.total * 0.67).toLocaleString()}`} strong />
          </DrawerSection>
          <DrawerSection title="ตารางเล็กในลิ้นชัก (MiniTable · กำหนดความกว้างทุกคอลัมน์)">
            <MiniTable rows={DEMO_ORDERS} rowKey={(r) => r.id} hideSearch columns={[
              { key: "no", header: "ออเดอร์", width: "10.5rem", cell: (r) => <span className="font-mono text-xs">{r.no}</span> },
              { key: "pf", header: "ช่อง", width: "2.5rem", align: "center", cell: (r) => <PlatformIcon code={r.pf} size={16} /> },
              { key: "buyer", header: "ลูกค้า", width: "minmax(6rem,1fr)", cell: (r) => <span className="block truncate" title={r.buyer}>{r.buyer}</span> },
              { key: "total", header: "ยอด", width: "5rem", align: "right", cell: (r) => <span className="tabular-nums">฿{r.total.toLocaleString()}</span> },
            ]} />
          </DrawerSection>
        </Drawer>
      )}
    </div>
  );
}

/** กรอบ drawer สำเร็จรูป (สเปกการเงิน 0.1/9.1) — หัว+ป้าย · แท็บมีตัวเลข · 360 สลับ ตาราง/รูปภาพ · แถบล่างครบชุด · ขยาย 540/860 */
const DEMO_CREDITORS = [
  { id: "c1", code: "SUP-0142", name: "ร้านกวางโจว ซิปเปอร์", type: "ร้านค้า (PO จีน)", total: 184320, bills: 12, overdue: 42100, days: 12 },
  { id: "c2", code: "LOAN-0009", name: "เงินกู้ธนาคาร A", type: "งวดเงินกู้", total: 62500, bills: 1, overdue: 0, days: 0 },
  { id: "c3", code: "PAY-1225", name: "เงินเดือน (สิ้นเดือน)", type: "เงินเดือน", total: 486000, bills: 3, overdue: 0, days: 0 },
];
type DemoPo = { id: string; no: string; item: string; cny: number };
const DEMO_POS: DemoPo[] = [
  { id: "p1", no: "PO-6912", item: "ซิป YKK #5", cny: 4000 },
  { id: "p2", no: "PO-6898", item: "หัวซิปทอง", cny: 5150 },
  { id: "p3", no: "PO-6871", item: "หางซิป #5", cny: 2380 },
];
function DrawerFramePreview() {
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState("main");
  const [askDel, setAskDel] = useState(false);
  const idx = DEMO_CREDITORS.findIndex((c) => c.id === open);
  const cur = DEMO_CREDITORS[idx];
  const groups: Related360Group<DemoPo>[] = [{
    key: "po", label: "ใบสั่งซื้อ (PO)", rows: DEMO_POS, rowKey: (r) => r.id, titleOf: (r) => r.no, imageOf: () => null,
    columns: [
      { key: "no", header: "เลขที่", width: "6rem", cell: (r) => <span className="font-mono text-xs">{r.no}</span> },
      { key: "item", header: "สินค้า", width: "minmax(6rem,1fr)", cell: (r) => r.item },
      { key: "cny", header: "ยอด", width: "5rem", align: "right", cell: (r) => <span className="tabular-nums">¥{r.cny.toLocaleString()}</span> },
    ],
  }];
  const go = (d: number) => { const n = DEMO_CREDITORS[idx + d]; if (n) setOpen(n.id); };
  return (
    <div className="mt-3 border-t border-slate-200 pt-3">
      <button type="button" onClick={() => { setTab("main"); setOpen("c1"); }} className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-sm hover:bg-slate-50">เปิดกรอบสำเร็จรูป (เจ้าหนี้ตัวอย่าง)</button>
      <p className="mt-1.5 text-xs text-slate-500">หัว+ป้าย · แท็บมีตัวเลข · แท็บ 360 สลับ ตาราง/รูปภาพ · ปุ่มขยาย 540 ↔ 860px · แถบล่าง ก่อนหน้า/ถัดไป/ทำสำเนา/ลบ/ปิด/แก้ไข</p>
      {cur && (
        <Drawer open onClose={() => setOpen(null)} title={cur.name} subtitle={`${cur.code} · ${cur.type}`} storageKey="admin-plugins-drawer-frame"
          expandWidths={[540, 860]}
          badges={<>{cur.overdue > 0 && <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] text-rose-700">เลยกำหนด {cur.days} วัน</span>}<span className="rounded-full bg-orange-50 px-2 py-0.5 text-[11px] text-orange-800">ISG Trading</span></>}
          tabs={[{ key: "main", label: "ข้อมูลหลัก" }, { key: "list", label: "รายการ", count: cur.bills }, { key: "related", label: "ข้อมูลที่เกี่ยวข้อง (360)", count: related360Count(groups) }]}
          activeTab={tab} onTabChange={setTab}
          footer={<DrawerFooterBar nav={{ index: idx, total: DEMO_CREDITORS.length, onPrev: () => go(-1), onNext: () => go(1) }}
            onDuplicate={() => {}} onDelete={() => setAskDel(true)} onClose={() => setOpen(null)} onEdit={() => {}} />}>
          {tab === "main" && (
            <DrawerSection title="สรุป">
              <DrawerRow label="ยอดรวม" value={`฿${cur.total.toLocaleString()}`} strong />
              <DrawerRow label="จำนวนใบ" value={cur.bills} />
              <DrawerRow label="เลยกำหนด" value={`฿${cur.overdue.toLocaleString()}`} tone={cur.overdue > 0 ? "bad" : undefined} hint={cur.overdue > 0 ? `นานสุด ${cur.days} วัน` : undefined} />
            </DrawerSection>
          )}
          {tab === "list" && <p className="py-6 text-center text-sm text-slate-400">รายการรายใบ (หน้าที่เรียกใช้ใส่เอง)</p>}
          {tab === "related" && <DrawerRelated360 groups={groups} storageKey="admin-plugins-demo" />}
        </Drawer>
      )}
      <ConfirmDialog open={askDel} onClose={() => setAskDel(false)} title="ลบ (ตัวอย่าง)" message="หน้าจริงต้องเปิดกล่องยืนยันแบบนี้ก่อนลบ (ลบแบบเก็บไว้ก่อน + บันทึกประวัติ)"
        confirmText="เข้าใจแล้ว" cancelText="ปิด" variant="danger" onConfirm={() => setAskDel(false)} />
    </div>
  );
}

const DEMO_REVIEWS = [
  { id: "r1", star: 1, text: "สีลอกหลังใช้ 2 สัปดาห์ ผิดหวังมาก", sku: "LM-BELT-01" },
  { id: "r2", star: 5, text: "ของดี ส่งไว แพ็คแน่นมาก", sku: "LM-WAL-12" },
  { id: "r3", star: 3, text: "หัวเข็มขัดหลวมนิดหน่อย", sku: "LM-BELT-07" },
  { id: "r4", star: 5, text: "", sku: "LM-BAG-03" },
  { id: "r5", star: 4, text: "หนังนุ่ม แต่กล่องบุบมา", sku: "LM-WAL-02" },
  { id: "r6", star: 2, text: "ไซซ์เล็กกว่าที่คิด", sku: "LM-BELT-01" },
  { id: "r7", star: 5, text: "ซื้อเป็นรอบที่ 3 แล้ว", sku: "LM-BELT-09" },
  { id: "r8", star: 5, text: "ใส่สบาย สีตรงปก", sku: "LM-BELT-02" },
];

/** หน้าสองคอลัมน์กลาง — กดรายการซ้าย / ▲▼ · พิมพ์ร่างแล้วสลับรายการ (ร่างยังอยู่) · ลากเส้นแบ่ง · มือถือ = เต็มจอ + ปุ่มกลับ */
function ListDetailPreview() {
  const [id, setId] = useState<string | null>("r1");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const cur = DEMO_REVIEWS.find((r) => r.id === id) ?? null;
  const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-3">
      <ListDetailLayout ids={DEMO_REVIEWS.map((r) => r.id)} activeId={id} onActivate={setId} storageKey="admin-plugins-preview" fixedHeight={380}
        detailWidth="minmax(240px,50%)" mobileTitle={cur ? stars(cur.star) : null}
        toolbar={<div className="flex gap-1.5 text-xs"><span className="rounded-full border border-blue-300 bg-blue-50 px-3 py-1 text-blue-700">ทั้งหมด {DEMO_REVIEWS.length}</span><span className="rounded-full border border-slate-200 px-3 py-1 text-slate-500">ตัวกรองล็อกบน</span></div>}
        list={<div className="space-y-1.5">{DEMO_REVIEWS.map((r) => (
          <button key={r.id} type="button" {...ldItem(r.id)} onClick={() => setId(r.id)}
            className={`block w-full rounded-lg border bg-white p-2 text-left text-xs ${r.id === id ? "border-blue-400 ring-1 ring-blue-200" : "border-slate-200"}`}>
            <span className="text-amber-500">{stars(r.star)}</span>{drafts[r.id] ? <span className="ml-1 rounded bg-blue-50 px-1 text-blue-700">พิมพ์ค้าง</span> : null}
            <span className="mt-0.5 block text-slate-700">{r.text || <span className="text-slate-400">(ให้แค่ดาว)</span>}</span>
            <span className="block text-slate-400">{r.sku}</span>
          </button>
        ))}</div>}
        detail={cur ? (
          <>
            <ListDetailBody className="space-y-2 p-3 text-sm">
              <div className="text-amber-500">{stars(cur.star)}</div>
              <p className="text-slate-800">{cur.text || "(ลูกค้าให้แค่ดาว)"}</p>
              <p className="text-xs text-slate-400">เนื้อหายาวเลื่อนในแผงนี้เอง — แถบล่างไม่หาย</p>
              <div className="h-64 rounded-md bg-slate-50" />
            </ListDetailBody>
            <ListDetailFooter className="space-y-1.5 p-2">
              <textarea value={drafts[cur.id] ?? ""} onChange={(e) => setDrafts((d) => ({ ...d, [cur.id]: e.target.value }))} rows={2}
                placeholder="พิมพ์ร่าง แล้วลองสลับรายการ" className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs" />
              <button type="button" className="h-7 rounded-md bg-slate-900 px-3 text-xs text-white">ส่ง (ตัวอย่าง)</button>
            </ListDetailFooter>
          </>
        ) : null} />
    </div>
  );
}

export const PART_PREVIEWS: Record<string, ComponentType> = {
  "gallery-columns": GalleryColumnsPreview,
  "text-style-control": TextStylePreview,
  "modal": DrawerStandardPreview,
  "list-detail-layout": ListDetailPreview,
};

/** ส่วน "ลองเล่น" ใน drawer — ของกลางที่ยังไม่มีตัวอย่าง = ไม่แสดงอะไร */
export function PartPreview({ partKey }: { partKey: string }) {
  const Demo = PART_PREVIEWS[partKey];
  if (!Demo) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-slate-400">ลองเล่น (ตัวอย่างจริงของของกลาง)</p>
      <Demo />
    </div>
  );
}

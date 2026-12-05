"use client";

// ตัวอย่างลองเล่นของของกลาง (โชว์ใน drawer รายละเอียดหน้า /admin/plugins) — key = key ในทะเบียน lib/shared-parts-registry
// เพิ่มของกลางตัวไหนก็ใส่ในแผนที่ PART_PREVIEWS ด้านล่าง (โหลดเฉพาะตอนเปิดดู)
import { useState, type ComponentType } from "react";
import { useGalleryColumns, CardGrid, CardViewBar, GALLERY_LABEL } from "@/components/gallery-columns";
import { EmptyState } from "@/components/state-views";
import type { MiniLayout } from "@/components/mini-table/layout-switch";
import { TextStyleControl } from "@/components/text-style-control";
import { applyListPrefix, textStyleCss, type TextStyle } from "@/lib/text-style";
import { Drawer, DrawerSection, DrawerRow } from "@/components/modal";
import { MiniTable } from "@/components/mini-table";
import { PlatformIcon } from "@/components/platform-icon";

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

export const PART_PREVIEWS: Record<string, ComponentType> = {
  "gallery-columns": GalleryColumnsPreview,
  "text-style-control": TextStylePreview,
  "modal": DrawerStandardPreview,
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

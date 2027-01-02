# ตัวเลือก + จัดการตัวเลือก (แท็ก · ประเภท · สี · หน่วย)

ของกลาง `components/option-manager` · ชนิดข้อมูล `lib/option-kinds.ts` · API `/api/options`

## ใช้ทำอะไร
ช่องเลือกตัวเดียวสำหรับ 4 อย่างที่ใช้บ่อยในฟอร์มสินค้า และเพิ่ม/แก้ตัวเลือกได้จากช่องนั้นเลย ไม่ต้องไปหน้าตั้งค่า

| ชนิด (`kind`) | ข้อมูลจริงอยู่ที่ | หมายเหตุ |
|---|---|---|
| `tag` | `product_families` + junction `skus_v2_product_family_m2m` / `parent_skus_v2_product_family_m2m` | ทุกแท็กสินค้า |
| `type` | `product_families` ที่กลุ่มบนสุดเป็น "วัตถุดิบ" หรือ "หมวดหมู่สินค้า" | มี `code_prefix` = รหัสนำหน้า SKU (ใช้แนะนำรหัสถัดไป) |
| `color` | `erp_color_dictionary` (SKU เก็บชื่อสีเป็นข้อความใน `skus_v2.color` / `color_th`) | เปลี่ยนชื่อ/รวมสี = แก้ชื่อสีบน SKU ที่ใช้ด้วย |
| `uom` | `uoms` (รวมหน่วยผ่าน rpc `uom_merge` เดิม) | สร้างหน่วยใหม่ไม่ได้จากที่นี่ → `/master/uoms` |
| `trend_type` / `trend_theme` | `erp_trend_themes` (2 ชั้น: ประเภท → หมวดย่อย) | สิทธิ์ `tasks.view` / `tasks.edit` · โค้ดฝั่ง server `lib/trend-themes-server.ts` · เพิ่ม/แก้/ลากลำดับ/ลบ/กู้คืนที่ `OptionTreeManager` (`components/option-manager/tree-manager.tsx`) ไม่ใช่ `OptionManagerModal` |

- `panelZ` = ชั้นของแผงตัวเลือก (ค่าเริ่ม 400) — ในแผงข้าง `ImageLightbox` (ชั้น 9999) ส่ง 10050
- `useOptions().error` = โหลดพลาด (อย่าโชว์เป็น "ว่าง")

### จัดการในดรอปดาวน์ (`inlineManage` · เพิ่ม 2026-12-09 สเปกนับสต๊อก E6)
```tsx
<OptionPicker kind="type" inlineManage value={typeId} onChange={(id) => setTypeId(id)} />
```
- ค้นหาในดรอปดาวน์ · ช่อง "ชื่อใหม่ + เพิ่ม" ล่างสุด (สิทธิ์ products.edit)
- ดินสอ = เปลี่ยนชื่อในแถว (Enter / ✓ บันทึก · Esc ยกเลิก) — สินค้าที่ใช้อยู่อ้างด้วย id จึงเปลี่ยนชื่อตามทันที
- ✕ = ยืนยันในแถว บอกจำนวนรายการที่ใช้ → เก็บเข้าถังขยะ (ย้อนได้จากแจ้งผล) · ห้ามลบจนเหลือ 0 (เช็กทั้งหน้าจอและ API · ประเภทนับแยกสินค้า/วัตถุดิบ)
- เปลี่ยนชื่อ/ลบ ต้องมีสิทธิ์ products.options.manage · ทุกครั้งลง audit เหมือนป๊อปจัดการ
- ไม่ส่ง `inlineManage` = หน้าตาเดิม (ลิงก์ "จัดการ…" เปิดป๊อป) · ส่งแล้วลิงก์ "จัดการ…" หายไป (สเปก: ไม่มีไอคอนตั้งค่าประเภทแล้ว)

## ใช้เมื่อไหร่
```tsx
import { OptionPicker, OptionManagerModal, useOptions, bulkTag } from "@/components/option-manager";

<OptionPicker kind="type" value={typeId} onChange={(id, item) => …} createKind="material" />
<OptionPicker kind="tag" multi value={tagIds} onChange={(ids) => …} />
<OptionManagerModal kind="tag" open={open} onClose={() => setOpen(false)} />
const { items } = useOptions("color");                   // แคชร่วมทั้งหน้า
await bulkTag({ sku_ids, new_item_ids, add: [tagId] });  // ติด/ถอดแท็กหลายรายการ → คืน audit_id ไว้ย้อน
```
- พิมพ์ชื่อใหม่แล้ว Enter = สร้าง · ถ้ามีชื่อคล้าย (ไม่สนช่องว่าง/ตัวพิมพ์/วรรณยุกต์ซ้ำ) จะเสนอตัวเดิมก่อน
- ชื่อตรงกับของในถังขยะ = กู้ตัวเดิมคืนแทนสร้างใหม่

## ห้ามใช้เมื่อไหร่
- เลือกแท็กแบบไล่หมวดซ้าย-ขวา → `tag-columns` · กรองตาราง → `tag-filter` · แท็กคลังไฟล์ → `asset-tag-picker`

## สิทธิ์ + ประวัติ
- สร้างใหม่ / ติดแท็กหลายรายการ = `products.edit`
- เปลี่ยนชื่อ · รวม · ลบ · กู้คืน · ตั้งสี · ตั้งรหัสนำหน้า = `products.options.manage` (ค่าเริ่ม: แอดมิน + ผู้จัดการ)
- ทุกคำสั่งลง `audit_logs` (entityType `options.<kind>`) พร้อม `changes` และข้อมูลย้อนกลับ (`metadata.undo`) → ปุ่ม "ย้อนกลับ" ในแจ้งผลเรียก `op: "undo"`
- ลบ = เก็บเข้าถังขยะ (`is_active=false`) สินค้าที่ใช้อยู่ไม่ถูกแก้ · รวม = ย้ายสินค้าทุกตัวไปตัวที่เก็บไว้ แล้วตัวเดิมเข้าถังขยะ

## ข้อจำกัด
- หน่วย: เปลี่ยนชื่อได้เฉพาะชื่อไทย · สร้างหน่วยใหม่ที่ `/master/uoms`
- ย้อนกลับการรวมหน่วยใช้ `uom_merge_undo` ของเดิม

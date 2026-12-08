# กล่องตัวกรองพับได้ + แถวตัวเลือกขีดเส้นใต้ (FilterPanel · UnderlineChoices)

เริ่มใช้ที่หน้าคลังสินค้า `/inventory` (ออกแบบใหม่ 2026-12-08 · สเปก "โครงร่วมทุกหน้า")

## FilterPanel — `components/filter-panel.tsx`

กล่อง "ค้นหาและตัวกรอง" ที่พับได้ด้วยไอคอนกรวยเล็ก ๆ (ไม่ใช่ปุ่มข้อความ)

- กาง = เห็นตัวกรองทั้งหมด (children) · พับ = เหลือบรรทัดสรุป (`summary`) ว่ากำลังกรองอะไร
- `active` > 0 แล้วพับไว้ = จุดสีบนไอคอนกรวย (กันลืมว่ามีตัวกรองค้าง)
- `rememberKey` = จำพับ/กางต่อเครื่อง (localStorage — ปิด storage ก็ยังใช้ได้ แค่ไม่จำ)

```tsx
<FilterPanel rememberKey="inventory-movements" active={filterWh ? 1 : 0}
  summary={`คลัง: ${warehouseLabel(whTabs, filterWh)}`}>
  <WarehouseFilter whTabs={whTabs} value={filterWh} onChange={setFilterWh} />
  <PeriodPicker look="underline" value={period} onChange={setPeriod} />
</FilterPanel>
```

ห้ามใช้: ตัวกรองแถวเดียวสั้น ๆ · ช่องค้นหาในตารางกลาง (DataTable มีของมันเอง)

## UnderlineChoices — `components/underline-choices.tsx`

ตัวเลือกค่าเดียว ตัวหนังสือล้วน ไม่มีกรอบ/สีพื้น · ตัวที่เลือกขีดเส้นใต้ + ตัวหนา · ไอคอนเส้นนำหน้าได้ (`icon: "i:cube"`) · ยาวเกิน = เลื่อนข้าง

```tsx
<UnderlineChoices label="คลัง" value={wh} onChange={setWh}
  options={[{ key: "all", label: "ทั้งหมด", icon: "i:table" }, { key: "raw", label: "วัตถุดิบ", icon: "i:cube" }]} />
```

ห้ามใช้: สลับแท็บหลัก (ใช้ `ScrollTabs`) · ตัวเลือกที่ต้องโชว์ตัวเลขนับ (ใช้ `StatFilterCards`) · เลือกหลายค่า

## ช่วงวันที่แบบขีดเส้นใต้ — `PeriodPicker look="underline"`

เสริมในของกลางเดิม `components/date-input/period-picker.tsx` (ไม่ได้สร้างตัวใหม่)

- ปุ่มลัด: **เดือนนี้** (วันที่ 1 ถึงสิ้นเดือน) / วันนี้ / เมื่อวาน / ทั้งหมด + ช่อง ตั้งแต่ / ถึง (DateInput กลาง) + ล้างวันที่
- ค่าเริ่มที่แนะนำ: `thisMonthPeriod()` · "ทั้งหมด" = `ALL_PERIOD` (`{ from: "", to: "" }` = ไม่จำกัดวัน)
- เปลี่ยนวันที่แล้วหน้าที่แบ่งหน้าต้องกลับไปหน้า 1 เอง

## ของกลางเดิมที่เสริมในงานเดียวกัน

- `ScrollTabs variant="color"` + `color` ต่อแท็บ — แท็บที่เปิดพื้นสีเต็มตัวขาว · แท็บอื่นปุ่มขาว + สี่เหลี่ยมสีเล็ก · มือถือเลื่อนข้าง (ไม่ยุบเป็นเมนู) · ใช้คู่ `useRememberedTab` (จำแท็บ + ลิงก์ `?tab=`)
- `StatFilterCards tinted` — พื้นอ่อนตามสี tone · การ์ดที่เลือกขอบดำเข้ม · `display` = ข้อความแทนตัวเลข (เงิน/ช่วงวันที่) · กดซ้ำ = กลับใบแรก (เดิม)

## ข้อจำกัด

- ไม่มีสิทธิ์/บันทึกประวัติ (เป็นแค่ตัวกรองหน้าจอ ไม่แตะข้อมูล)
- FilterPanel จำสถานะต่อเครื่อง ไม่ตามบัญชี

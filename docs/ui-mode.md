# โหมดสว่าง / มืด (ui-mode) + ยุบเมนูข้างชั่วคราว (shell-compact)

เจ้าของเลือก 2026-12-16: แบบ B "น้ำเงินกลางคืน" · เริ่มที่สตูดิโอวิดีโอโปรโมท (`/marketing/promo-video`)

## ใช้ทำอะไร
- **ตัวแปรสี `--ui-*`** (`app/ui-mode.css`): ค่าสว่าง = โทนอุ่นเดิมของสตูดิโอ · ค่ามืด = น้ำเงินกลางคืน · เปลี่ยนเมื่อ `<html data-ui-mode="dark">`
  - พื้น `--ui-page` / `--ui-page-2` · กล่อง `--ui-panel` · ปุ่มรอง/ชิป `--ui-raised` · เส้น `--ui-border(-soft/-strong)`
  - ตัวหนังสือ `--ui-text` / `--ui-text-2` / `--ui-text-3` / `--ui-muted` · สีเน้น `--ui-accent(-hover/-strong/-soft/-text)`
  - สถานะ `--ui-danger-*` · `--ui-warn-*` · `--ui-ok-*` · AI `--ui-ai-*` · ข้อมูล `--ui-info-*`
- **ชั้นมืดของชิ้นส่วนกลาง**: ตอนโหมดมืด คลาส `bg-white` / `bg-slate-*` / `text-slate-*` / `border-slate-*` / ช่องกรอก / เมนูข้าง (`data-shell-chrome`) / แถบบน (`data-shell-topbar`) ถูกเปลี่ยนเป็นโทนมืด → ป๊อปอัปกลาง (ERPModal ฯลฯ) มืดตามโดยไม่ต้องแก้
- **`useUiMode(area)`** (`lib/ui-mode.ts`): สว่าง / มืด / ตามเครื่อง · จำรายคนใน `user_ui_prefs` key `ui_mode` (`{ [area]: mode }`) ผ่าน `/api/user-prefs` → ตามไปทุกเครื่อง · localStorage กันกระพริบ
- **`useUiDarkScope(dark)`**: ขณะหน้าเปิดอยู่ ตั้ง `data-ui-mode="dark"` ที่ `<html>` · ออกจากหน้า = เอาออก (หน้าอื่นใน ERP ยังสว่าง)
- **`<UiModeToggle area="…" />`** (`components/ui-mode-toggle.tsx`): ปุ่มวน สว่าง → มืด → ตามเครื่อง
- **`useShellCompactRequest()`** (`lib/shell-compact.ts`): ขอให้เชลล์พับเมนูข้างชั่วคราว (ไม่แตะค่า `nav_collapsed` ที่ผู้ใช้ตั้ง)

## ใช้ยังไง (หน้าใหม่)
```tsx
const { dark } = useUiMode("my-area");
useUiDarkScope(dark);
<div className="bg-[var(--ui-page)] text-[var(--ui-text)]"> … <UiModeToggle area="my-area" className={btn} /> </div>
```

## ห้ามใช้เมื่อ
- สีในตัววิดีโอ / รูป / ใบพิมพ์ที่ส่งออก — ต้องเป็นสีจริง (จอวิดีโอในสตูดิโอจึงไม่เปลี่ยนสี)
- สีหลักของแบรนด์/แอป → ธีมกลาง `erp-theme` · เว็บร้าน → `lib/website-theme`

## ต่อเป็นโหมดมืดทั้ง ERP (ภายหลัง)
ใช้ area `"erp"` + เรียก `useUiDarkScope` ที่เชลล์ + วางปุ่มในเมนูบัญชี · หน้าที่ยังเขียนสีตายตัวนอกชุดคลาสที่ชั้นมืดครอบ จะยังสว่าง → ไล่เปลี่ยนเป็น `--ui-*` ทีละหน้า

## ข้อจำกัด
- ชั้นมืดครอบเฉพาะคลาสสีที่ใช้บ่อย (ขาว / slate / gray / พื้นอ่อนของ แดง เหลือง เขียว ม่วง ส้ม) — ชิ้นที่ใช้สีอื่นตายตัวอาจยังสว่าง
- ไม่มี audit log (เป็นค่าหน้าตาส่วนตัว ไม่ใช่ข้อมูลงาน)

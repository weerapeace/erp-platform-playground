# แท็บกลาง (ScrollTabs) — หน้าตาตั้งได้จากหน้าออกแบบธีม

เจ้าของเลือก 2026-12-02: แบบ A (ตั้งในหน้าออกแบบธีม) · ค่าเริ่ม เม็ดยา สี #7c3aed มุม 20px · มือถือรวมเป็นปุ่มเมนู + ข้อเสนอ 1 (แต่ละแอปตั้งเองได้) · 2 (จำแท็บล่าสุด + ลิงก์) · 3 (จุดเตือนยังไม่บันทึก) · 5 (รายชื่อหน้าที่ยังวาดแท็บเอง)

## ใช้ทำอะไร
แถบแท็บของหน้า/ลิ้นชัก — ระบบวาดปุ่มแท็บเอง หน้าตาเหมือนกันทุกหน้า และแอดมินเปลี่ยนหน้าตาทั้งระบบได้โดยไม่แก้โค้ด

## ตั้งหน้าตาที่ไหน
`/admin/themes` → เปิดธีม → แถบล่าง **ชิ้นส่วน** → แท็บย่อย **แท็บ** → ติ๊ก "ตั้งหน้าตาแท็บเอง"
- หน้าตา 5 แบบ: เม็ดยา · ขีดเส้นใต้ · กล่องติดกัน · ขั้นตอน (มีเส้นเชื่อม) · แท็บแฟ้ม
- สี (สีหลักธีม / สีรองธีม / เลือกเอง) · ขนาด เล็ก/กลาง/ใหญ่ · มุมโค้ง 0–20 · ระยะห่าง 0–12
- เปิด/ปิด ไอคอน · เลขขั้นตอน · ป้ายตัวเลข · มือถือ (รวมเป็นปุ่มเมนู / เลื่อนแนวนอน)
- กรอบพรีวิวโชว์แท็บตัวจริง สลับ PC/มือถือได้ · บันทึกร่าง/เผยแพร่ พร้อมธีม (ย้อนเวอร์ชันได้ตามระบบธีม)
- **แต่ละแอปตั้งต่างกันได้**: ผูกธีมให้แอปที่ `/admin/themes?tab=apps` (ธีมของแอป > ธีมบริษัท)
- ไม่ติ๊ก = ทุกหน้าใช้ค่าเริ่ม (เม็ดยาม่วง) · หน้าที่ยังวาดแท็บเองได้หน้าตาใกล้เคียง (`components.tabs`: เม็ดยา/ขีดเส้นใต้/กล่อง)

## ใช้ในโค้ด
```tsx
import { ScrollTabs, type TabItem } from "@/components/scroll-tabs";
import { useRememberedTab } from "@/lib/use-remembered-tab";

const [tab, setTab] = useRememberedTab("my-page", ["info", "menus"] as const, "info"); // จำแท็บล่าสุด + ?tab=
const items: TabItem[] = [
  { key: "info", step: 1, icon: "id", label: "ชื่อ", dirty: infoChanged },   // dirty = จุดส้ม
  { key: "menus", step: 2, icon: "list", label: "เมนู", count: 7 },
];
<ScrollTabs items={items} activeKey={tab} onChange={(k) => setTab(k as typeof tab)} ariaLabel="ส่วนของหน้า" />
```
- `kit={{ style: "underline" }}` = ค่าเริ่มของหน้านี้ (ธีมที่ติ๊กตั้งเองชนะเสมอ)
- `useRememberedTab(id, keys, fallback, { param: "step" })` — หน้าที่ใช้ `?tab=` อยู่แล้วให้ตั้งชื่ออื่น · จำใน localStorage ของเครื่อง (ไม่ยิงเซิร์ฟเวอร์ทุกครั้งที่กด)
- คีย์ ← → สลับแท็บ · แท็บยาวเกินจอมีปุ่ม ‹ › + เลื่อนแท็บที่เลือกมากลาง
- แบบเดิม (ห่อปุ่มที่หน้าวาดเอง) ยังใช้ได้ — `<ScrollTabs activeKey>{ปุ่ม data-tab-key}</ScrollTabs>`

## ห้ามใช้เมื่อ
- หัวข้อเกิน ~8 และแบ่งหมวด → `SettingsNavLayout` · ฟอร์มยาวเลื่อนต่อกัน → `SectionJumpNav`
- ห้ามเขียนแถบแท็บเองในหน้าใหม่

## ไฟล์
- กติกาหน้าตา (pure + เทสต์): `lib/tab-kit.ts` · `lib/__tests__/tab-kit.test.ts`
- ค่าจากธีม: `lib/erp-theme-chrome.ts` (`chrome.tabs`) → `ThemeApplier` → `lib/tab-kit-store.ts`
- ตัวตั้งค่า: `components/erp-theme/editor-panel.tsx` (`ThemeTabsSection`) · พรีวิว `components/erp-theme/preview.tsx` (overlay "tabs")
- ใช้แล้ว: หน้าแก้แอปพนักงาน `components/staff-app-builder` (จุดส้มต่อแท็บ · จำแท็บ `?step=`)

## ข้อจำกัด
- แท็บที่หน้ายังวาดเอง (~65 ไฟล์ ดูรายชื่อด้านล่าง) ยังไม่ได้หน้าตาครบทุกตัวเลือก — ต้องย้ายมาใช้แบบ items ทีละหน้า
- จำแท็บล่าสุด = ต่อเครื่อง/เบราว์เซอร์ (ไม่ตามข้ามเครื่อง)

## รายชื่อหน้าที่ยังวาดแท็บเอง (ให้เจ้าของติ๊กเลือกย้ายทีละกลุ่ม — ยังไม่ย้าย)
นับจากโค้ด 2026-12-02 (มี role="tab" หรือปุ่มขีดเส้นใต้ที่สลับแท็บ) · ย้ายแล้วได้: หน้าตาตามธีม · มือถือรวมเป็นเมนู · จำแท็บ · จุดเตือน


### app/a
- [ ] `app/a/dealer-view.tsx`
- [ ] `app/a/tasks-view.tsx`

### app/admin
- [ ] `app/admin/audit-log/page.tsx`
- [ ] `app/admin/line/page.tsx`
- [ ] `app/admin/menu/page.tsx`
- [ ] `app/admin/module/[key]/page.tsx`
- [ ] `app/admin/platform-email/page.tsx`
- [ ] `app/admin/plugins/shared-parts-view.tsx`
- [ ] `app/admin/product-families/page.tsx`
- [ ] `app/admin/themes/page.tsx`

### app/dashboard
- [ ] `app/dashboard/dept-tabs.tsx`

### app/fabric-calc
- [ ] `app/fabric-calc/bom-pick.tsx`
- [ ] `app/fabric-calc/page.tsx`

### app/marketing
- [ ] `app/marketing/content-plan/plan-settings-modal.tsx`
- [ ] `app/marketing/content-plan/view.tsx`
- [ ] `app/marketing/dashboard/page.tsx`
- [ ] `app/marketing/skus/label-manager.tsx`
- [ ] `app/marketing/skus/view.tsx`

### app/master
- [ ] `app/master/platform-orders/page.tsx`
- [ ] `app/master/platform-profit/page.tsx`
- [ ] `app/master/sku-match/page.tsx`
- [ ] `app/master/skus/page.tsx`
- [ ] `app/master/work-board/view-settings-modal.tsx`

### app/misc
- [ ] `app/misc/cats/cat-detail.tsx`
- [ ] `app/misc/learn/learn-app.tsx`

### app/payroll
- [ ] `app/payroll/settings/page.tsx`

### app/purchasing
- [ ] `app/purchasing/vouchers/[id]/page.tsx`

### app/sales
- [ ] `app/sales/dealers/page.tsx`

### app/subscriptions
- [ ] `app/subscriptions/subscription-form-modal.tsx`

### app/tasks
- [ ] `app/tasks/overview-customizer.tsx`

### components/ai-connect
- [ ] `components/ai-connect/index.tsx`

### components/app-settings-panel
- [ ] `components/app-settings-panel/index.tsx`

### components/asset-library
- [ ] `components/asset-library/contents/index.tsx`
- [ ] `components/asset-library/file-sort-settings.tsx`

### components/asset-picker
- [ ] `components/asset-picker/index.tsx`

### components/assistant
- [ ] `components/assistant/index.tsx`

### components/belt-builder
- [ ] `components/belt-builder/belt-admin-tables.tsx`

### components/block-print
- [ ] `components/block-print/editor.tsx`

### components/calendar-tabs
- [ ] `components/calendar-tabs/index.tsx`

### components/color-swatch-manager
- [ ] `components/color-swatch-manager/index.tsx`

### components/design-library
- [ ] `components/design-library/recipe-editor.tsx`

### components/design-sheet-mobile
- [ ] `components/design-sheet-mobile/index.tsx`

### components/floating-pet
- [ ] `components/floating-pet/pet-picker.tsx`

### components/flow-map
- [ ] `components/flow-map/page-preview.tsx`

### components/lesson-anim
- [ ] `components/lesson-anim/studio-setups.tsx`

### components/marketing-sku-picker-modal.tsx
- [ ] `components/marketing-sku-picker-modal.tsx`

### components/master-crud
- [ ] `components/master-crud/index.tsx`
- [ ] `components/master-crud/studio-panel.tsx`

### components/online-stock
- [ ] `components/online-stock/stock-view.tsx`

### components/parent-web-listings.tsx
- [ ] `components/parent-web-listings.tsx`

### components/partner-manager
- [ ] `components/partner-manager/partner-detail.tsx`

### components/parts-cart-modal
- [ ] `components/parts-cart-modal/index.tsx`

### components/pattern-studio
- [ ] `components/pattern-studio/bag-parts-modal.tsx`

### components/platform-catalog
- [ ] `components/platform-catalog/listing-drawer.tsx`
- [ ] `components/platform-catalog/not-listed-picker.tsx`
- [ ] `components/platform-catalog/shop-view.tsx`

### components/platform-listing
- [ ] `components/platform-listing/add-to-platform-wizard.tsx`

### components/product-configurator
- [ ] `components/product-configurator/studio.tsx`

### components/seller-bill-panel
- [ ] `components/seller-bill-panel/index.tsx`

### components/split-screen
- [ ] `components/split-screen/index.tsx`

### components/team-plan
- [ ] `components/team-plan/index.tsx`

### components/website-info-panel.tsx
- [ ] `components/website-info-panel.tsx`

### components/website-listings-grid-edit.tsx
- [ ] `components/website-listings-grid-edit.tsx`

### components/website-part-style-editor.tsx
- [ ] `components/website-part-style-editor.tsx`

### components/work-popup
- [ ] `components/work-popup/float.tsx`


## แท็บกว้างเท่ากัน ไม่มีแถบเลื่อน (`fill` · 2026-12-10)

แท็บน้อย (≤ 5) ใช้ `<ScrollTabs items={…} fill />` → ทุกแท็บกว้างเท่ากันเต็มแถว ไอคอนอยู่บนชื่อ ไม่เลื่อน และมือถือไม่ยุบเป็นเมนู · ชื่อยาวตัดด้วย … (ชี้ดูชื่อเต็ม)
ในลิ้นชักกลาง ส่ง `<Drawer tabs={…} tabsFill />` · ตัวอย่างใช้จริง: ลิ้นชักแบรนด์ `app/master/brands/brand-drawer.tsx`
ห้ามใช้เมื่อแท็บเยอะ (ชื่อจะถูกตัดจนอ่านไม่ออก) — ใช้แบบเลื่อนปกติ

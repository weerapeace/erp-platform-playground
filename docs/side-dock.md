# แผงข้างแบบพับได้ (SideDock) — ของกลาง

> `components/side-dock` · เริ่ม 2026-12-11 (ยกมาจากแผงขวาหน้าเวกเตอร์ ให้หน้าจัดผังคลัง 3D ใช้แบบเดียวกัน)

## ใช้ทำอะไร
แผงข้างที่มีหลายเรื่อง ผู้ใช้เลือกเองว่าจะโชว์แผงไหน เรียงยังไง กาง/พับแผงไหน
- แต่ละแผง: ▾/▸ พับ-กาง · ลาก ⋮⋮ สลับลำดับ · × ซ่อน
- เมนู "แผง ▾": ติ๊กแผงที่จะโชว์ · ชุดแผง · คืนค่าเริ่มต้น
- » ย่อเป็นแถบไอคอน 44px · « ขยายกลับ · กดไอคอน = เปิดแผงนั้น
- ชุดแผงสำเร็จรูป (presets): กดทีเดียวโชว์เฉพาะแผงที่ใช้กับงานนั้น
- มือถือ (`frame="plain"`): แถวชิปเปิด/ปิดแผง + การ์ดพับได้เรียงลงมา

## ใช้เมื่อไหร่ / ห้ามใช้เมื่อไหร่
- ใช้: แผงข้างหลายเรื่อง ผู้ใช้แต่ละคนใช้ต่างกัน
- ห้ามใช้: แผงเดียว (การ์ดธรรมดา) · สลับเนื้อหาทั้งก้อน (ScrollTabs) · ฟอร์มยาวกระโดดหัวข้อ (SectionJumpNav)

## ตัวอย่าง
```tsx
const DEFS: SideDockDef<"a" | "b">[] = [
  { id: "a", title: t("แผง A", "Panel A"), icon: "box", defaultShown: true, defaultOpen: true },
  { id: "b", title: t("แผง B", "Panel B"), icon: "history", defaultShown: true, defaultOpen: false },
];
const DEF = dockDefaults(DEFS);
const [layout, setLayout] = useUserPref("my_page_dock", DEF, (r) => parseSideDock(DEFS, r, DEF));
<SideDock frame="plain" defs={DEFS} layout={layout} setLayout={setLayout} defaultLayout={DEF}
  presets={[{ key: "x", label: t("ชุด X", "Set X"), shown: ["a"] }]}
  panels={{ a: { content: <CardA /> }, b: { content: <CardB />, badge: 3 } }} />
```

## ค่าสำคัญ
- `frame`: `aside` = แถบขวาเต็มสูงกว้างคงที่ (+`split` ลากปรับกว้าง) · `plain` = การ์ดในคอลัมน์ของหน้า + ชิปมือถือ
- `panels[id]` ไม่ใส่ = แผงนั้นไม่โชว์ตอนนี้ (เช่น "แก้ชิ้นที่เลือก" ตอนยังไม่ได้เลือก)
- `openDockPanel(defs, layout, id, first?)` = เปิดแผงจากโค้ด (เช่น เลือกชิ้นแล้วเปิดแผงแก้ให้เอง · `first` = ขึ้นบนสุด)
- `parseSideDock` อ่านค่าที่จำไว้แบบปลอดภัย (แผงใหม่ต่อท้ายเอง · ค่าเสีย = ค่าเริ่ม)

## สิทธิ์ / ประวัติ
ตัวแผงไม่แตะข้อมูล — เก็บแค่ค่าหน้าตาต่อผู้ใช้ (user pref) · สิทธิ์/ประวัติอยู่ที่เนื้อหาในแต่ละแผง

## ใช้ที่
- หน้าเวกเตอร์ `components/vector-editor/editor-dock.tsx` (frame aside · หน้าตาเหมือนเดิมทุกจุด)
- จัดผังคลัง 3D `app/inventory/layout/panel-dock.ts` (frame plain · ชุดแผง จัดผัง / นับสต็อก / แสงไฟ · เลือกชิ้นในภาพ = เปิด "แก้ชิ้นที่เลือก" ให้เอง)

## ข้อจำกัด
- ลากสลับลำดับใช้ HTML drag (มือถือใช้ชิป/เมนูแทน)
- ชื่อแผงส่งเป็นข้อความที่แปลแล้ว (เรียก t() ตอน render)

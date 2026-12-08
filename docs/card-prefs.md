# ตั้งค่าหน้าตาการ์ด (card-prefs) — ของกลาง

ให้ผู้ใช้แต่ละคนแต่งหน้าตาการ์ดในหน้าของตัวเองได้ ตั้งได้ทั้ง "ทุกประเภท" หรือทีละประเภท (เช่น จัดซื้อ / เงินกู้)
มีตัวอย่างสดทางขวา กดบันทึกแล้วต้องยืนยันก่อน และกด "ย้อนกลับ" ในแจ้งผลได้

- โค้ด: `components/card-prefs` (หน้าจอ) · `lib/card-prefs.ts` (ค่า · ชุดสำเร็จรูป · ตัวคิด ไม่มี React)
- ที่เก็บ: ตาราง `card_prefs` (user_id + scope → prefs jsonb) ผ่าน `GET/PUT /api/card-prefs` (guardApi ตามสิทธิ์ของ scope · audit `card_prefs.save` พร้อม `changes`)
- ใช้อยู่ที่: กระดานเงินสด `/cashflow/board` (scope `cashflow_board`)
- เตรียมไว้แล้ว: หน้าหนี้ `/bank-debts` (scope `bank_debts` · สิทธิ์ `loan_contracts.view`)

## ตั้งค่าอะไรได้

ชุดสำเร็จรูป (อ่านง่าย / เรียบมือโปร / สีสด ขยับ) · สไตล์การ์ด (เรียบ / เงา / แถบสีซ้าย / พื้นอ่อน / เส้นขอบ) ·
แอนิเมชัน + ความเร็ว + ปิดทั้งหมด · ฟอนต์ · ขนาดตัวอักษร · สีเงินเข้า / เงินออก / สีประเภท · มุมโค้ง · ความแน่น · เอฟเฟกต์เมาส์ชี้

ระบบปิดแอนิเมชันให้เองเมื่อเครื่องตั้ง "ลดการเคลื่อนไหว" (prefers-reduced-motion)

## วิธีใช้ (หน้าใหม่)

```tsx
import { CardPrefsModal, CardPrefsProvider, useCardPrefs, useCardLook, type CardPrefType } from "@/components/card-prefs";

const TYPES: CardPrefType[] = [{ key: "loan", label: "เงินกู้", color: "#7C3AED" }, /* … */];

function Page() {
  const cp = useCardPrefs("bank_debts");          // scope ต้องมีใน CARD_PREF_SCOPES (lib/card-prefs)
  const [open, setOpen] = useState(false);
  return (
    <CardPrefsProvider prefs={cp.prefs} types={TYPES}>
      <button onClick={() => setOpen(true)}>ตั้งค่า</button>
      {/* …การ์ด… */}
      <CardPrefsModal open={open} onClose={() => setOpen(false)} types={TYPES} prefs={cp.prefs} onSave={cp.save}
        samples={[{ typeKey: "loan", title: "ธนาคาร…", amount: "฿64,445", direction: "out", date: "9 ธ.ค." }]} />
    </CardPrefsProvider>
  );
}

function MyCard({ type, amount, dir }: { type: string; amount: string; dir: "in" | "out" }) {
  const look = useCardLook(type);                  // { className, style, badgeStyle, amountColor(dir), typeColor, values }
  return (
    <div className={look.className} style={look.style}>
      <span style={look.badgeStyle}>ป้ายประเภท</span>
      <b style={{ color: look.amountColor(dir) }}>{amount}</b>
    </div>
  );
}
```

ขนาดตัวหนังสือในการ์ดใช้หน่วย `em` (เช่น `text-[1.3em]`) เพื่อให้ "ขนาดตัวอักษร" ขยายทั้งใบ

### Props สำคัญ

| ชิ้น | Props |
|---|---|
| `useCardPrefs(scope)` | คืน `{ prefs, loaded, save(next) → Promise<string \| null> }` |
| `CardPrefsProvider` | `prefs` · `types: CardPrefType[]` (`{ key, label, color }`) · `children` |
| `useCardLook(typeKey, fallbackColor?)` | ใช้ในการ์ด (ใต้ Provider) |
| `cardLook(prefs, typeKey, fallbackColor)` | แบบไม่ใช้ hook |
| `CardPrefsModal` | `open` · `onClose` · `types` · `prefs` · `onSave` · `samples?: CardPrefSample[]` · `title?` |
| `CardPrefsPanel` | ตัวแผงล้วน (ควบคุมค่าเอง `value` / `onChange`) ถ้าอยากวางในหน้าแทนป๊อป |

## เพิ่มหน้าใหม่

1. เพิ่ม scope ใน `CARD_PREF_SCOPES` (`lib/card-prefs.ts`) พร้อมสิทธิ์ที่ต้องมีถึงจะบันทึกได้
2. ครอบการ์ดด้วย `CardPrefsProvider` + เปลี่ยนการ์ดให้ใช้ `useCardLook`
3. ปุ่ม "ตั้งค่า" เปิด `CardPrefsModal`

## ห้ามใช้เมื่อ

- ตั้งหน้าตาตัวหนังสือทั่วไป → `TextStyleControl` (docs/text-style-control.md)
- ธีมทั้งระบบ → ธีมกลาง

## แก้ไข · ย้อนกลับ · ลบ

- แก้: เปิดป๊อปแก้ได้ทุกค่า · "รีเซ็ต" กลับค่าเริ่มต้น (ยังต้องกดบันทึก)
- ย้อนกลับ: หลังบันทึกมีปุ่ม "ย้อนกลับ" ในแจ้งผล (บันทึกค่าก่อนหน้าคืน) · ปิดป๊อปตอนแก้ค้าง = ถามก่อน
- ลบ: ค่าเป็นของผู้ใช้คนเดียว "รีเซ็ต" + บันทึก = กลับค่าเริ่มต้น · ทุกครั้งที่บันทึกลงประวัติ (audit)

## ข้อจำกัด

- ฟอนต์โหลดจาก Google Fonts ตอนใช้ครั้งแรก (ครั้งแรกอาจกระพริบ)
- สไตล์ "เงา" ใช้ box-shadow จึงทับวงกรอบสีน้ำเงินตอนเลือกการ์ด (การ์ดที่ถูกเลือกใช้ outline แทน)

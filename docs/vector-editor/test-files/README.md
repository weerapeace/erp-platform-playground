# ไฟล์ทดสอบ Vector Editor

ไฟล์ในโฟลเดอร์นี้ **สร้างเองทั้งหมด** ใช้ทดสอบอัป/เปิด/ตรวจชนิดไฟล์ — **ห้ามใส่ไฟล์จริงของลูกค้า** (ไฟล์ลูกค้าอยู่ Google Drive เท่านั้น)

| ไฟล์ | ใช้ทดสอบ |
|---|---|
| `sample-logo.svg` | อัปต้นฉบับ · เปิดไฟล์ · ภาพตัวอย่าง · ไฟล์ซ้ำ (อัปซ้ำ = ต้องถาม) |
| `sample-shapes.dxf` | DXF ง่ายสุด (เส้น 1 + วงกลม 1) · ไม่บอกหน่วย |
| `sample-complex.svg` | ตัวกรองความปลอดภัย (สคริปต์ · onload · javascript: · foreignObject · ลิงก์เว็บ · @import) · รูปฝัง 1 · รูปลิงก์หาย · ฟอนต์ "Louis Serif" (ไม่มีในคลัง) + Kanit · เลเยอร์ Inkscape 3 ชั้น · กลุ่มมีชื่อ "กรอบป้าย" |
| `sample-multipage.pdf` | PDF 2 หน้า · เลเยอร์ (OCG) "CutLines" / "Artwork" · สี spot **CutContour** · ฟอนต์ Helvetica |
| `sample-cutcontour.eps` | EPS + สี spot CutContour (ตัวแปลง Ghostscript — ทดสอบในเบราว์เซอร์) |
| `sample-gaps-nounit.dxf` | DXF ไม่บอกหน่วย · เส้นขาด 0.05 มม. 1 จุด · เส้นซ้ำ 1 · spline · มุมมน (bulge) · วงรี · โค้ง · block+insert (ย่อ/ขยาย) · ข้อความ · DIMENSION (ข้าม) |

ทดสอบ "นามสกุลไม่ตรงเนื้อไฟล์": คัดลอก `sample-logo.svg` เป็น `fake.pdf` แล้วอัป → ต้องขึ้นเตือน
เพิ่มไฟล์ทดสอบ: สร้างเองเท่านั้น และเขียนในตารางนี้ว่าใช้ทดสอบอะไร
ไฟล์จริงที่ใช้ตรวจเพิ่ม (logo.ai · cards.ai · bag-drafted.ai) อยู่นอก repo ที่ `C:\erp-local\vector-spike\samples` — ห้าม commit

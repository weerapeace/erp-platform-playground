/**
 * คลังไฟล์: ประเภทไฟล์ที่ผู้ใช้เลือก/เปลี่ยนเองได้ — รูปทั่วไป / Artwork / ไฟล์พิมพ์ (pure · ใช้ได้ทั้งหน้าจอและเทสต์)
 * หน้าต่างถาม + เปลี่ยนประเภท = components/asset-library/upload-type-chooser · ป้ายบนบัตร = asset-kind-badges
 */
export type UploadKind = "upload" | "artwork" | "print";

/** ป้ายประเภท (ใช้ทั้งหน้าต่างถาม · ป้ายบนบัตร · เมนูเปลี่ยนประเภท) — เรียกตอน render ให้สลับภาษาได้ */
export function uploadKindOptions(t: (th: string, en: string) => string): { kind: UploadKind; icon: string; label: string; hint: string; what: string }[] {
  return [
    { kind: "upload", icon: "photo", label: t("รูปทั่วไป", "General image"), hint: t("รูปสินค้า รูปอ้างอิง", "Product & reference photos"),
      what: t("เก็บรูปขนาดเต็มในคลัง ไม่ต้องใส่แบรนด์/ชนิดงาน · ใช้กับสินค้า คอนเทนต์ ได้ทันที", "Keeps the full-size image in the library — no brand or artwork type needed · ready for products and content") },
    { kind: "artwork", icon: "palette", label: "Artwork", hint: t("ลายออกแบบ มีแบรนด์", "Designs, with a brand"),
      what: t("PNG/JPG ขนาดเต็มเก็บในคลังเป็นไฟล์จริง (โหลดไปพิมพ์ได้เลย) · ไฟล์ทำงาน AI/PSD/PDF ที่แนบยังขึ้น Drive", "The full-size PNG/JPG is kept in the library as the real file (download and print it) · attached AI/PSD/PDF working files still go to Drive") },
    { kind: "print", icon: "printer", label: t("ไฟล์พิมพ์", "Print file"), hint: t("งานส่งโรงพิมพ์", "Jobs sent to print"),
      what: t("รูปเก็บในคลังเป็นตัวอย่าง + ไฟล์จริง · ไฟล์ PDF/EPS/AI ต้องขึ้น Drive ตามกฎเดิม", "The image is kept in the library as preview and real file · PDF/EPS/AI files must go to Drive (existing rule)") },
  ];
}

/** ประเภทที่เปลี่ยนเองได้ (ไฟล์จากระบบอื่น เช่น รูป Odoo/ตัวอย่าง/Contents เปลี่ยนไม่ได้) */
export const isUploadKind = (s: string): s is UploadKind => s === "upload" || s === "artwork" || s === "print";


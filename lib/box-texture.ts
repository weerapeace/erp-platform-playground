/**
 * 📦 Box Studio — หน้าตาวัสดุ (ลายผิว 2D + ลาย 3D) ตามชนิดกระดาษ (เจ้าของสั่ง 2026-12-21)
 *   อ่านจากตารางวัสดุ (kind + flute) ถ้าจับคู่ชื่อได้ ไม่งั้นเดาจากชื่อที่พิมพ์ + ความหนา
 *   ลูกฟูก: สีคราฟต์/ขาว + ลอนตามขนาด (E เล็ก · B กลาง · C ใหญ่ · BC สองชั้น) · อาร์ตการ์ด: ขาวเรียบ · กล่องแป้ง: หน้าขาว หลังเทา/ขาว
 *   เป็นภาพประกอบเท่านั้น (ไม่ใช่สีพิมพ์จริง)
 */
export type MaterialLook = {
  kind: "corrugated" | "board";
  /** ลอน (ลูกฟูก) · null = ไม่มีลอน */
  flute: "E" | "B" | "C" | "BC" | null;
  /** สีผิวด้านนอก / ด้านใน / สีเส้นลอน (hex) */
  face: string; back: string; line: string;
  /** ระยะลอนบนภาพ (มม.) — ใช้ทำลายผิว */
  pitch: number;
  th: string; en: string;
};

const FLUTE_PITCH: Record<string, number> = { E: 3.5, B: 6.5, C: 8, BC: 7 };

export function materialLook(name: string, thickness: number, from?: { kind?: string | null; flute?: string | null } | null): MaterialLook {
  const n = (name || "").toLowerCase();
  const fluteM = /(?:ลอน|flute)\s*(bc|eb|e|b|c|f)\b|\b(bc|eb|e|b|c)[\s-]*flute/i.exec(name || "");
  let flute = (from?.flute || fluteM?.[1] || fluteM?.[2] || "").toUpperCase();
  if (flute === "EB") flute = "BC";
  if (flute === "F") flute = "E";
  const corrugated = from?.kind ? from.kind === "corrugated" : /ลูกฟูก|corrug|flute|ลอน/.test(n) || (!/อาร์ต|art|แป้ง|board|การ์ด|card/.test(n) && thickness >= 1.2);
  if (corrugated) {
    const f = (["E", "B", "C", "BC"].includes(flute) ? flute : thickness >= 5.5 ? "BC" : thickness >= 3.6 ? "C" : thickness >= 2.2 ? "B" : "E") as MaterialLook["flute"];
    const white = /ขาว|white|เคลือบ/.test(n);
    return {
      kind: "corrugated", flute: f,
      face: white ? "#f2efe8" : "#d9b98a", back: white ? "#e9e3d6" : "#cfae7e", line: white ? "#d3cbbb" : "#b8935e",
      pitch: FLUTE_PITCH[f!], th: `ลูกฟูกลอน ${f}${white ? " ผิวขาว" : ""}`, en: `${f}-flute corrugated${white ? " (white)" : ""}`,
    };
  }
  const grey = /เทา|grey|gray/.test(n);
  const art = /อาร์ต|art/.test(n);
  return {
    kind: "board", flute: null,
    face: art ? "#fbfbfa" : "#f6f4ef", back: grey ? "#bdb8ae" : art ? "#fbfbfa" : "#efece5", line: grey ? "#a9a397" : "#dedad2",
    pitch: 0, th: art ? "อาร์ตการ์ด ผิวเรียบ" : grey ? "กล่องแป้ง หลังเทา" : "กระดาษแข็ง", en: art ? "Art card (smooth)" : grey ? "Grey-back boxboard" : "Paperboard",
  };
}

/** ลายผิวสำหรับ canvas (3D texture / ภาพ) — คืน canvas ขนาด size px แทนพื้นที่ mm × mm */
export function lookCanvas(look: MaterialLook, size = 256, mm = 60, side: "face" | "back" = "face"): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  const c = cv.getContext("2d")!;
  c.fillStyle = side === "face" ? look.face : look.back;
  c.fillRect(0, 0, size, size);
  const px = size / mm;
  if (look.flute) {
    // ลอนมองทะลุผิวเป็นแถบจาง ๆ ตามแนวลอน
    c.strokeStyle = look.line; c.globalAlpha = 0.35; c.lineWidth = Math.max(1, px * 0.6);
    for (let x = 0; x <= size; x += look.pitch * px) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, size); c.stroke(); }
    c.globalAlpha = 1;
  } else {
    // เม็ดเนื้อกระดาษ (สุ่มแบบคงที่)
    let s = 7;
    const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    c.fillStyle = look.line; c.globalAlpha = 0.25;
    for (let i = 0; i < size * 3; i++) c.fillRect(rnd() * size, rnd() * size, 1, 1);
    c.globalAlpha = 1;
  }
  return cv;
}

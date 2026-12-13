/**
 * พื้นหลังวงตัวละครจิบิ (สีพื้น + ลายจุด) — ไฟล์เบา แยกจากตัววาด (index.tsx) เพื่อให้ที่ที่โหลดตัววาดทีหลัง
 * (เช่น PersonAvatar ใน components/seat-map) วาดวงพื้นหลังรอได้ทันทีโดยไม่ต้องดึงตัววาดทั้งชุดมาตอนเปิดหน้า
 *   style={avatarStageStyle(cfg.bg)}
 * ใช้ผ่าน "@/components/avatar-maker" ได้ตามเดิม (index ส่งต่อชื่อนี้)
 */
const hexDim = (h: string) => {
  const n = [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * 0.93));
  return `rgb(${n.join(",")})`;
};

export const avatarStageStyle = (bg: string) => ({
  background: `radial-gradient(${hexDim(bg)} 3.5px, transparent 4px) 0 0/28px 28px, ${bg}`,
});

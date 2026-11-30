/**
 * 🔑 หัว CORS ของประตูล็อกอิน (ข้อมูลประตู · ลงทะเบียน · แลกกุญแจ) — ไม่ใช้คุกกี้ จึงเปิดให้ทุกโดเมนได้
 *   (เครื่องมือทดสอบ MCP ที่วิ่งในเบราว์เซอร์ต้องใช้ · แอป Claude เรียกจากเซิร์ฟเวอร์อยู่แล้ว) · docs/ai-connect.md
 */
export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version",
  "Access-Control-Max-Age": "86400",
};
export const preflight = () => new Response(null, { status: 204, headers: CORS_HEADERS });

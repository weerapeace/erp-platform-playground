/**
 * 🧠 ความจำผู้ช่วย (กติกากลาง · pure ไม่แตะฐานข้อมูล) — เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1,2,3,6
 *   ความจำชุดเดียวใช้ทุกช่องทาง: Claude (แอป/เสียง · whoami + remember/forget) · ปุ่มไมค์ใน ERP · แชต LINE (สมองกลาง lib/voice-assistant-brain-server)
 *   ส่วนตัว (mine) = เจ้าตัวแก้/ลบได้ · ทีม (team) = ทุกคนเห็น แก้ได้เฉพาะสิทธิ์ ai_connect.manage
 *   หน้า /account/assistant (components/assistant) · ฐานข้อมูล lib/assistant-memory-server · คู่มือ docs/assistant-memory.md
 */

export type MemoryScope = "mine" | "team";
export type MemorySource = "claude" | "mic" | "line" | "manual";
export type AssistantMemory = {
  id: string; scope: MemoryScope; text: string; source: MemorySource;
  created_by_name: string | null; created_at: string; updated_by_name: string | null; updated_at: string; archived_at: string | null;
};

export const MEMORY_LIMITS = { chars: 300, perUser: 100, team: 100, inPrompt: 40 } as const;
export const MEMORY_SOURCE_LABEL: Record<MemorySource, string> = { claude: "Claude", mic: "ไมค์ใน ERP", line: "LINE", manual: "พิมพ์เอง" };
/** สิทธิ์ตั้งความจำทีม */
export const TEAM_MEMORY_PERM = "ai_connect.manage";

/** ล้างข้อความความจำ: ตัดช่องว่างซ้ำ · ตัด "จำไว้ว่า" ข้างหน้า · จำกัดความยาว */
export function cleanMemoryText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim()
    .replace(/^(ช่วย)?(จำไว้|จำ|remember)\s*(ว่า|that)?\s*[:：-]?\s*/i, "")
    .slice(0, MEMORY_LIMITS.chars).trim();
}

export const isMemoryScope = (v: unknown): v is MemoryScope => v === "mine" || v === "team";
export const isMemorySource = (v: unknown): v is MemorySource => v === "claude" || v === "mic" || v === "line" || v === "manual";

/* ─────────── ค่าตั้งผู้ช่วยรายคน ─────────── */
export type AssistantPrefs = {
  /** ให้ผู้ช่วยจดและใช้ความจำ (ปิด = ไม่ส่งความจำให้ AI และไม่รับคำสั่ง "จำไว้") */
  remember: boolean;
  /** คุยด้วยเสียง = ตอบสั้น 2-3 ประโยค */
  voice_short: boolean;
  /** ลิงก์/รูป/ข้อความยาว = เสนอส่งเข้า LINE แทนการอ่านออกเสียง */
  links_to_line: boolean;
};
export const DEFAULT_ASSISTANT_PREFS: AssistantPrefs = { remember: true, voice_short: true, links_to_line: true };
export const ASSISTANT_PREF_INFO: { key: keyof AssistantPrefs; label: string; desc: string }[] = [
  { key: "remember", label: "ให้ผู้ช่วยจำเรื่องที่ฉันบอก", desc: "ปิด = ผู้ช่วยไม่จดเพิ่ม และไม่ใช้ความจำของคุณตอนตอบ (ความจำทีมยังใช้อยู่)" },
  { key: "voice_short", label: "ตอบสั้นเวลาคุยด้วยเสียง", desc: "Claude ตอบไม่เกิน 2-3 ประโยค รายการยาวจะถามก่อนว่าจะฟังต่อไหม" },
  { key: "links_to_line", label: "ส่งลิงก์/รูปเข้า LINE แทนการอ่านออกเสียง", desc: "Claude เสนอส่งเข้า LINE ของคุณ (ยังไม่ผูก LINE = ส่งเข้ากระดิ่งใน ERP)" },
];
export function normalizeAssistantPrefs(raw: unknown): AssistantPrefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const b = (k: keyof AssistantPrefs) => (typeof r[k] === "boolean" ? (r[k] as boolean) : DEFAULT_ASSISTANT_PREFS[k]);
  return { remember: b("remember"), voice_short: b("voice_short"), links_to_line: b("links_to_line") };
}

/** ข้อความความจำสำหรับใส่ใน prompt ของ AI (ทีมก่อน แล้วส่วนตัว · ใหม่ก่อน · จำกัดจำนวน) */
export function memoryPromptLines(list: Pick<AssistantMemory, "scope" | "text">[]): string[] {
  const team = list.filter((m) => m.scope === "team");
  const mine = list.filter((m) => m.scope === "mine");
  return [...team, ...mine].slice(0, MEMORY_LIMITS.inPrompt).map((m) => `${m.scope === "team" ? "[ทีม] " : ""}${m.text}`);
}

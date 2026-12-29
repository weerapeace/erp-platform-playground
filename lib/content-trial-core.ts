/**
 * โหมดทดลองปฏิทินคอนเทนต์ — ส่วนเบา (ค่าคงที่ · ชนิดข้อมูล · อ่านงานที่จำไว้) ที่หน้าปฏิทินโหลดเสมอ · docs/content-trial.md
 * ⚠️ ห้าม import ตัวจำลอง (lib/content-trial) หรือ lib/marketing ที่นี่ (type ได้) — คนที่ไม่ได้ทดลองจะต้องโหลดโค้ดหนักไปด้วย
 */
import type { MassRecipe, PieceType } from "@/lib/marketing/mass-pieces";
import type { MassDraftFull } from "@/lib/marketing/mass-drafts";
import type { PromoRole } from "@/lib/marketing/promo-picks";

export const TRIAL_PREFIX = "trial-";
export const TRIAL_ON_KEY = "erp.contentTrial.on";
export const TRIAL_STATE_KEY = "erp.contentTrial.work";
export const TRIAL_KEEP_DAYS = 7;
export const TRIAL_KEEP_MS = TRIAL_KEEP_DAYS * 86400000;
export const TRIAL_MAX_ITEMS = 600;
export const isTrialId = (id: unknown): boolean => typeof id === "string" && id.startsWith(TRIAL_PREFIX);

type Row = Record<string, unknown>;
export type TrialStep = "plan" | "review" | "caption" | "move" | "post";
export const TRIAL_STEPS: { key: TrialStep; th: string; en: string; hint_th: string; hint_en: string }[] = [
  { key: "plan", th: "วางแผนโพสต์", en: "Plan posts", hint_th: "กด \"วางแผนแบบ Mass\" หรือ \"สร้างคอนเทนต์\" แล้วลงปฏิทิน", hint_en: "Use Mass plan or Create, then add to the calendar" },
  { key: "review", th: "เปิดตรวจโพสต์", en: "Open and check a post", hint_th: "กดการ์ดที่มีป้าย \"ลอง\" แล้วดูว่าครบไหม", hint_en: "Open a card marked Trial and check it" },
  { key: "caption", th: "แก้แคปชั่นแล้วบันทึก", en: "Edit a caption and save", hint_th: "แก้ข้อความในการ์ดโพสต์ แล้วกดบันทึก", hint_en: "Change the text in the post, then save" },
  { key: "move", th: "ย้ายวันโพสต์", en: "Move to another day", hint_th: "ลากการ์ดไปวันอื่น", hint_en: "Drag a card to another day" },
  { key: "post", th: "จำลองโพสต์", en: "Simulate posting", hint_th: "กดโพสต์ในการ์ด หรือตั้งคิวแล้วกด \"ถึงเวลาโพสต์\"", hint_en: "Post from the card, or queue it and press Post now" },
];

export type TrialAttachment = { id: string; kind: string; label: string | null; url: string | null; r2_key: string | null; file_name: string | null; content_type: string | null; size_bytes: number | null; created_at: string; drive_file_id: null };
export type TrialItem = Row & { id: string; title: string; deleted?: boolean; captions: Row[]; attachments: TrialAttachment[] };
export type TrialJob = {
  id: string; content_id: string; platform: string; format: string | null; caption_text: string; media: unknown[]; run_at: string;
  status: "queued" | "posted" | "failed" | "cancelled"; attempts: number; result_url: string | null; last_error: string | null; posted_at: string | null;
  created_by_name: string; created_at: string; updated_at: string;
};
export type TrialState = {
  v: 1; savedAt: number; seq: number; items: TrialItem[]; jobs: TrialJob[]; steps: Partial<Record<TrialStep, boolean>>;
  /** จำลองโพสต์ไม่ผ่าน: ครั้งแรกของแต่ละโพสต์/แพลตฟอร์มล้ม ส่งใหม่แล้วผ่าน */
  failMode: boolean; failedOnce: string[];
  /** ดราฟต์แผน Mass · ประเภทชิ้นงาน/สูตรที่แก้ตอนทดลอง (null = ยังไม่แตะ ใช้ของจริง) · รอบเทมเพลตประจำที่ลองลงแล้ว */
  drafts: MassDraftFull[]; pieceTypes: PieceType[] | null; recipes: MassRecipe[] | null; occ: Record<string, string>;
  /** วิธีโปรโมทที่ลองเลือกเอง (null = ลองกลับไปใช้ที่ระบบแนะนำ) · ร่างหน้าร้านที่ลองทำ */
  promoRoles: Record<string, PromoRole | null>; storefronts: TrialStorefront[];
};
export type TrialStorefront = Row & { id: string; name: string; brand_id: string | null; status: string; deleted_at: string | null; blocks: { kind: string; images?: { all?: string[] } }[] };
export const emptyTrial = (): TrialState => ({ v: 1, savedAt: 0, seq: 0, items: [], jobs: [], steps: {}, failMode: false, failedOnce: [], drafts: [], pieceTypes: null, recipes: null, occ: {}, promoRoles: {}, storefronts: [] });

/** อ่านงานที่จำไว้ · เกิน 7 วันนับจากแก้ล่าสุด / อ่านไม่ออก = เริ่มใหม่ */
export function parseTrial(raw: string | null, now: number): TrialState {
  try {
    const s = JSON.parse(raw ?? "null") as TrialState | null;
    if (!s || s.v !== 1 || !Array.isArray(s.items) || !Array.isArray(s.jobs) || !(now - s.savedAt < TRIAL_KEEP_MS)) return emptyTrial();
    return { ...emptyTrial(), ...s };
  } catch { return emptyTrial(); }
}

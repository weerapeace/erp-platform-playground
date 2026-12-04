/**
 * 🤖 ระบบ prompt กลาง — "โหมด prompt" ใช้แทนการเรียก AI ที่เสียเงิน (เจ้าของสั่ง 2026-12-04 · ทุกหน้าที่ใช้ AI)
 *   มีงบ (บริการเปิด + ไม่เกินงบ + มีสิทธิ์) = เรียก AI ให้ตามเดิม
 *   ไม่มีงบ = 3 ขั้น: คัดลอก prompt (+รูป) → วางใน ChatGPT / Gemini ของเราเอง → วางผลกลับ (ข้อความ หรือ รูป)
 *   ผู้ใช้เลือก "ใช้โหมด prompt" เองได้ทุกครั้งแม้มีงบ (ประหยัด)
 * ไฟล์ pure (หน้าจอ + API + เทสต์) · ตาราง ai_prompts (template = prompt กลางของปุ่ม · saved = prompt ที่กดดาวไว้)
 * ชิ้นหน้าจอ = components/ai-prompt-mode · API = /api/ai-prompts · คู่มือ docs/ai-prompt-mode.md
 *
 * เพิ่มปุ่มใหม่: (1) ใส่แถวใน AI_PROMPT_BUTTONS (key = key เดียวกับศูนย์ AI) (2) ใช้ <AiPromptPanel serviceKey=… />
 */
import { paidService } from "@/lib/paid-services";
import { TYPE_PROMPT_DEFAULT, STUDIO_TYPE_KEY } from "@/lib/creative-studio-type";

export const AI_PROMPTS_TABLE = "ai_prompts";
export const PROMPT_BODY_MAX = 8000;
export const PROMPT_TITLE_MAX = 120;
export const SAVED_PER_BUTTON_MAX = 50;

/** ผลที่ AI ตอบ: text = วางคำตอบกลับ · image = วาง/ลากรูปกลับ */
export type PromptResultKind = "text" | "image";

export type AiPromptButton = {
  /** = key ในศูนย์ AI (lib/paid-services.ts) */
  key: string;
  th: string;
  result: PromptResultKind;
  /** prompt ค่าเริ่ม (มีตัวแปร {{…}} ได้) — แอดมินแก้ทับได้ */
  defaultPrompt: string;
  /** ตัวแปรที่ใช้ได้ (บอกแอดมินตอนแก้) */
  vars: { key: string; th: string }[];
  /** แอปที่แนะนำให้เปิด */
  apps: ("chatgpt" | "gemini")[];
};

/** ทะเบียนปุ่ม AI ที่มีโหมด prompt แล้ว — รอบถัดไปทยอยเพิ่มหน้าอื่นทีละกลุ่ม */
export const AI_PROMPT_BUTTONS: AiPromptButton[] = [
  {
    key: STUDIO_TYPE_KEY, th: "Studio — ตัวหนังสือศิลป์", result: "image", defaultPrompt: TYPE_PROMPT_DEFAULT, apps: ["chatgpt", "gemini"],
    vars: [{ key: "words", th: "คำที่จะทำ" }, { key: "style", th: "สไตล์" }, { key: "colors", th: "สี" }, { key: "mood", th: "อารมณ์ภาพ" }, { key: "shape", th: "ทรงรูป" }],
  },
];
export const promptButton = (key: string) => AI_PROMPT_BUTTONS.find((b) => b.key === key) ?? null;

export const AI_APPS: Record<"chatgpt" | "gemini", { th: string; url: string }> = {
  chatgpt: { th: "ChatGPT", url: "https://chatgpt.com/" },
  gemini: { th: "Gemini", url: "https://gemini.google.com/app" },
};

/** โหมดที่ใช้จริง: บริการใช้ไม่ได้ = prompt เสมอ · ใช้ได้ = ตามที่ผู้ใช้เลือก (ค่าเริ่ม api) */
export type PromptMode = "api" | "prompt";
export function effectiveMode(available: boolean, userPick: PromptMode | null): PromptMode {
  if (!available) return "prompt";
  return userPick ?? "api";
}
/** เหตุผลที่ใช้ AI ไม่ได้ (ภาษาคน) — แสดงข้างโหมด prompt */
export function offReason(r: { on: boolean; access: boolean; over: string | null; configured: boolean }): string | null {
  if (!r.configured) return "ยังไม่ได้ตั้งรหัส AI";
  if (!r.on) return "บริการนี้ปิดอยู่ที่ศูนย์ AI";
  if (!r.access) return "คุณยังไม่ได้รับสิทธิ์ใช้ AI ตัวนี้";
  if (r.over) return "งบ AI เดือนนี้หมดแล้ว";
  return null;
}

export const cleanPromptBody = (v: unknown) => String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, PROMPT_BODY_MAX);
export const cleanPromptTitle = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, PROMPT_TITLE_MAX);
/** key ต้องอยู่ในทะเบียนปุ่ม และในศูนย์ AI */
export const isPromptKey = (v: unknown): v is string => typeof v === "string" && !!promptButton(v) && !!paidService(v);

export type SavedPrompt = { id: string; service_key: string; title: string | null; body: string; deleted_at: string | null; created_at: string; updated_at: string };
export type PromptTemplate = { id: string; service_key: string; body: string; created_by_name: string | null; updated_at: string };

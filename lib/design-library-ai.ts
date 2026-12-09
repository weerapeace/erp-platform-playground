/**
 * 📚 Design Library — AI สร้างรูปแต่ละด้าน (หมวด D รอบ 2 · เจ้าของเลือก 2026-12-09)
 * ส่งรูปด้านหน้าเป็นต้นแบบ → GPT Image วาดด้านหลัง/ข้าง (หรือด้านหน้าใหม่บนพื้นขาว) ให้ใช้ในขั้น 1 วาดกรอบ
 * prompt ประกอบจากฟังก์ชันเดียวกันทั้งตอนเรียก AI (API ai-side) และตอนคัดลอก (โหมด prompt) — แอดมินแก้ prompt กลางที่ศูนย์ AI
 * pure — ใช้ได้ทั้งฝั่งหน้าจอและ API
 */
import { renderPrompt, type PromptVars } from "@/lib/subtask-prompt";

export const DL_SIDE_KEY = "ai.design_library_side";
/** gpt-image-1 คุณภาพกลาง จัตุรัส ≈ 1.5 บาท + ค่าอ่านรูปต้นแบบ ≈ 0.5 บาท (36 บาท/USD) */
export const DL_SIDE_THB = 2;
export const DL_SIDE_MODEL = "gpt-image-1";
export const DL_SIDE_SIZE = "1024x1024";

export type AiSide = "front" | "back" | "side";
export const AI_SIDES: AiSide[] = ["front", "back", "side"];
const SIDE_EN: Record<AiSide, string> = {
  front: "the FRONT view, straight-on (re-draw the same bag cleanly)",
  back: "the BACK view, straight-on (as if the bag in the reference photo were turned around 180°)",
  side: "the SIDE view, straight-on (as if the bag were turned 90°, showing its depth/gusset)",
};

export const SIDE_PROMPT_DEFAULT = [
  "The attached photo shows a bag (front view). Create a product photo of the SAME bag showing {{view}}.",
  "Keep exactly the same materials, colors, hardware, stitching, handles and proportions — do not add logos, text or new details.",
  "Bag: {{bag}}. Real size: {{size}}. Handles: {{handles}}.",
  "Plain pure white background, soft even studio light, whole bag visible and centered with margin, no people, no props, square image.",
].join("\n");

export type SidePromptInput = { side: AiSide; bag: string; w: number; h: number; d: number; handles: number };
const cm = (v: number) => (v > 0 ? `${Math.round(v * 10) / 10} cm` : "?");
export function handlesText(n: number): string {
  return n === 0 ? "none" : n === 1 ? "1 handle / strap on top" : n >= 2 ? `${n} handles` : "same as the photo";
}
/** prompt จริง (ข้อความเดียวกันทั้ง 2 โหมด) · template = prompt กลางที่แอดมินแก้ (ว่าง = ค่าเริ่ม) */
export function sidePrompt(inp: SidePromptInput, template?: string | null): string {
  const vars: Record<string, string> = {
    view: SIDE_EN[inp.side],
    bag: inp.bag.trim().slice(0, 120) || "bag",
    size: inp.w > 0 || inp.h > 0 || inp.d > 0 ? `width ${cm(inp.w)} × height ${cm(inp.h)} × depth ${cm(inp.d)}` : "same as the photo",
    handles: handlesText(inp.handles),
  };
  return renderPrompt(template?.trim() ? template : SIDE_PROMPT_DEFAULT, vars as PromptVars);
}
export const isAiSide = (v: unknown): v is AiSide => typeof v === "string" && (AI_SIDES as string[]).includes(v);

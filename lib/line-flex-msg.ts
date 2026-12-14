/**
 * 💬 การ์ด LINE (Flex) ของข้อความแจ้งเตือน (ของกลาง · pure · รอบ 5 แต่งข้อความแจ้งเตือน · 2026-12-14)
 *   ข้อความแบบที่เก็บ (lib/msg-format) → Flex bubble: หัวสีตามโทน · ข้อความแต่งได้ (หนา/เอียง/ขีด/สี/ขนาด) · รูปจากเอกสาร · ปุ่ม เปิดเอกสาร / คัดลอกเลขที่
 *   ส่งครั้งเดียว = 1 ข้อความ (โควตาเท่าเดิม) · altText = ข้อความสั้นที่ขึ้นในแจ้งเตือนมือถือ
 *   ใช้โดย deliver (lib/doc-events-server) เมื่อกฎเปิด "ส่ง LINE เป็นการ์ด" (rule.line_card)
 * เทสต์: lib/__tests__/line-flex-msg.test.ts
 */
import { parseMsg, timeText, type MsgNode } from "@/lib/msg-format";

type Span = { type: "span"; text: string; weight?: "bold"; style?: "italic"; decoration?: "underline" | "line-through"; color?: string; size?: string };
type St = { b?: boolean; it?: boolean; u?: boolean; s?: boolean; color?: string; size?: string };
type FlexComp = Record<string, unknown>;

/** px → ขนาดของ LINE */
export const lineSize = (px: number): string => (px >= 24 ? "xxl" : px >= 20 ? "xl" : px >= 16 ? "lg" : px >= 13 ? "md" : px >= 11 ? "sm" : "xs");

function spans(nodes: MsgNode[], st: St, icon: (k: string) => string, out: Span[]) {
  for (const n of nodes) {
    if (n.k === "text" || n.k === "icon" || n.k === "time" || n.k === "mention") {
      const text = n.k === "text" ? n.v : n.k === "icon" ? icon(n.key) : n.k === "time" ? timeText(n.unix, n.style) : `@${n.name}`;
      if (!text) continue;
      out.push({ type: "span", text, ...(st.b || n.k === "mention" ? { weight: "bold" as const } : {}), ...(st.it ? { style: "italic" as const } : {}),
        ...(st.s ? { decoration: "line-through" as const } : st.u ? { decoration: "underline" as const } : {}), ...(st.color ? { color: st.color } : {}), ...(st.size ? { size: st.size } : {}) });
      continue;
    }
    const next: St = { ...st };
    if (n.k === "b") next.b = true;
    else if (n.k === "it") next.it = true;
    else if (n.k === "u") next.u = true;
    else if (n.k === "s") next.s = true;
    else if (n.k === "c") next.color = n.a;
    else if (n.k === "g") next.color = (n.a ?? "").split("-")[0];
    else if (n.k === "z") next.size = lineSize(Number(n.a));
    spans(n.c, next, icon, out);
  }
}

/** ข้อความ → ชิ้นในการ์ด (บรรทัดละ 1 text · เส้นคั่น = separator · "> " = กล่องเทา) */
export function msgToFlex(text: string, icon: (k: string) => string = () => ""): FlexComp[] {
  const out: FlexComp[] = [];
  for (const l of parseMsg(text.slice(0, 2500))) {
    if (l.kind === "divider") { out.push({ type: "separator", margin: "md" }); continue; }
    const sp: Span[] = [];
    spans(l.nodes, {}, icon, sp);
    const comp: FlexComp = sp.length ? { type: "text", wrap: true, size: "sm", color: "#334155", contents: sp.slice(0, 40) } : { type: "filler" };
    out.push(l.quote ? { type: "box", layout: "vertical", backgroundColor: "#f1f5f9", cornerRadius: "6px", paddingAll: "6px", contents: [comp] } : comp);
  }
  return out.slice(0, 40);
}

export type LineCardInput = {
  title: string; body: string; alt: string; color: string;
  link?: string | null; copy?: string | null;
  images?: string[]; imgMode?: "thumb" | "big" | "gallery"; round?: boolean;
  t: { open: string; copy: string };
  icon?: (k: string) => string;
};
const https = (u: string | null | undefined) => (u && /^https:\/\//.test(u) ? u : null);

/** ข้อความ Flex 1 ชิ้น (ส่งใน messages ของ linePush ได้เลย) */
export function lineCard(m: LineCardInput): Record<string, unknown> {
  const imgs = (m.images ?? []).map(https).filter((x): x is string => !!x).slice(0, 4);
  const mode = m.imgMode ?? "thumb";
  const radius = m.round === false ? "none" : "8px";
  const bodyParts = msgToFlex(m.body, m.icon);
  const textBox: FlexComp = { type: "box", layout: "vertical", spacing: "xs", flex: 1, contents: bodyParts.length ? bodyParts : [{ type: "filler" }] };
  const body: FlexComp[] = mode === "thumb" && imgs[0]
    ? [{ type: "box", layout: "horizontal", spacing: "md", contents: [textBox, { type: "box", layout: "vertical", width: "72px", height: "72px", flex: 0, cornerRadius: radius === "none" ? "0px" : radius, contents: [{ type: "image", url: imgs[0], size: "full", aspectMode: "cover", aspectRatio: "1:1" }] }] }]
    : [textBox];
  if (mode === "gallery" && imgs.length > 1) body.push({ type: "box", layout: "horizontal", spacing: "xs", margin: "md", contents: imgs.slice(1).map((u) => ({ type: "image", url: u, aspectMode: "cover", aspectRatio: "1:1", size: "full" })) });
  const link = https(m.link);
  const buttons: FlexComp[] = [
    ...(link ? [{ type: "button", style: "primary", color: m.color, height: "sm", action: { type: "uri", label: m.t.open.slice(0, 20), uri: link } }] : []),
    ...(m.copy ? [{ type: "button", style: "secondary", height: "sm", action: { type: "clipboard", label: `${m.t.copy} ${m.copy}`.slice(0, 20), clipboardText: m.copy.slice(0, 1000) } }] : []),
  ];
  const bubble: Record<string, unknown> = {
    type: "bubble", size: "mega",
    header: { type: "box", layout: "vertical", backgroundColor: m.color, paddingAll: "12px", contents: [{ type: "text", text: (m.title || " ").slice(0, 200), color: "#ffffff", weight: "bold", size: "md", wrap: true }] },
    ...((mode === "big" || mode === "gallery") && imgs[0] ? { hero: { type: "image", url: imgs[0], size: "full", aspectRatio: "20:13", aspectMode: "cover", ...(link ? { action: { type: "uri", uri: link } } : {}) } } : {}),
    body: { type: "box", layout: "vertical", spacing: "sm", contents: body },
    ...(buttons.length ? { footer: { type: "box", layout: "horizontal", spacing: "sm", contents: buttons } } : {}),
  };
  return { type: "flex", altText: (m.alt || m.title || "แจ้งเตือน").slice(0, 380), contents: bubble };
}

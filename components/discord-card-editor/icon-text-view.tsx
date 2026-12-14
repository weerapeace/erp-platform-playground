"use client";
/**
 * ข้อความแจ้งเตือนแบบเดียวกับที่เก็บ → วาดบนจอ (ดูอย่างเดียว · ไฟล์เล็ก) — ตัวแก้ = ./icon-text (IconTextBox)
 *   เครื่องหมาย = lib/msg-format · ไอคอน = lib/msg-icons · caps = ช่องทางนั้นแสดงอะไรได้ (CHANNEL_CAPS)
 */
import { Fragment, useEffect, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { isMsgIcon } from "@/lib/msg-icons";
import { parseMsg, gradientCss, SHADOW_CSS, discordSizePrefix, timeText, msgFont, msgFontHref, type MsgNode, type MsgFeature, type MsgCap } from "@/lib/msg-format";
import { SP_CLS, CODE_CLS } from "./classes";

// ── วาดบนจอ ──
export type Caps = Partial<Record<MsgFeature, MsgCap>> | "all";
const can = (caps: Caps, f: MsgFeature) => caps === "all" || !!caps[f];
function renderNodes(nodes: MsgNode[], caps: Caps, key = ""): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}${i}`;
    if (n.k === "text") return <Fragment key={k}>{n.v}</Fragment>;
    if (n.k === "icon") return isMsgIcon(n.key) ? <Icon key={k} value={`i:${n.key}`} size="1.05em" className="inline align-[-0.15em] opacity-70" /> : <Fragment key={k}>{`{i:${n.key}}`}</Fragment>;
    if (n.k === "time") return can(caps, "time") ? <span key={k} className="rounded px-1 bg-slate-500/15" title={timeText(n.unix, "F")}>{timeText(n.unix, n.style)}</span> : <Fragment key={k}>{timeText(n.unix, n.style)}</Fragment>;
    if (n.k === "mention") return can(caps, "mention") ? <span key={k} className="rounded px-0.5 bg-indigo-500/20 text-indigo-600 font-medium">@{n.name}</span> : <Fragment key={k}>@{n.name}</Fragment>;
    const kids = renderNodes(n.c, caps, `${k}.`);
    const span = (f: MsgFeature, style: CSSProperties) => (can(caps, f) ? <span key={k} style={style}>{kids}</span> : <Fragment key={k}>{kids}</Fragment>);
    switch (n.k) {
      case "b": return can(caps, "bold") ? <b key={k}>{kids}</b> : <Fragment key={k}>{kids}</Fragment>;
      case "it": return can(caps, "italic") ? <i key={k}>{kids}</i> : <Fragment key={k}>{kids}</Fragment>;
      case "u": return can(caps, "underline") ? <u key={k}>{kids}</u> : <Fragment key={k}>{kids}</Fragment>;
      case "s": return can(caps, "strike") ? <s key={k}>{kids}</s> : <Fragment key={k}>{kids}</Fragment>;
      case "code": return can(caps, "code") ? <code key={k} className={CODE_CLS}>{kids}</code> : <Fragment key={k}>{kids}</Fragment>;
      case "c": return span("color", { color: n.a });
      case "h": return span("highlight", { backgroundColor: n.a, borderRadius: 3, padding: "0 2px" });
      case "z": return caps === "all" || caps.size === true ? span("size", { fontSize: `${n.a}px` }) : <Fragment key={k}>{kids}</Fragment>;
      case "l": return span("light", { fontWeight: 300 });
      case "g": return span("special", { backgroundImage: gradientCss(n.a ?? ""), WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" });
      case "sh": return span("special", { textShadow: SHADOW_CSS });
      case "sp": return can(caps, "spoiler") ? <span key={k} className={`${SP_CLS} cursor-help`} title="ซ่อนไว้ · กดดู / hidden · click to reveal">{kids}</span> : <Fragment key={k}>{kids}</Fragment>;
    }
    return <Fragment key={k}>{kids}</Fragment>;
  });
}
const DISCORD_LINE: Record<string, string> = { "# ": "text-[20px] font-bold", "## ": "text-[17px] font-bold", "### ": "text-[15px] font-bold", "-# ": "text-[11px] text-[#949ba4]" };

/** ข้อความแบบเดียวกับที่เก็บ → วาดบนจอ (ไอคอนจริง · เครื่องหมายตาม caps · ไม่ส่ง caps = แสดงทุกอย่าง) */
export function IconText({ text, className = "", caps = "all", font }: { text: string; className?: string; caps?: Caps; font?: string | null }) {
  const lines = parseMsg(text);
  useMsgFontLink(font);
  const fam = font && can(caps, "font") ? msgFont(font)?.css : undefined;
  return (
    <div className={`whitespace-pre-wrap break-words ${className}`} style={fam ? { fontFamily: fam } : undefined}>
      {lines.map((l, li) => {
        if (l.kind === "divider") return <hr key={li} className="my-1 border-current opacity-30" />;
        const real = l.nodes.filter((n) => !(n.k === "text" && !n.v.trim()));
        // Discord: ทั้งบรรทัดขนาดเดียว → หัวข้อ/ตัวเล็ก
        if (caps !== "all" && caps.size === "partial" && real.length === 1 && real[0].k === "z") {
          const p = discordSizePrefix(Number(real[0].a));
          if (p) return <div key={li} className={DISCORD_LINE[p]}>{renderNodes(real[0].c, caps, `${li}-`)}</div>;
        }
        if (l.quote && can(caps, "quote")) return <div key={li} className="border-l-4 border-slate-400/60 pl-2">{renderNodes(l.nodes, caps, `${li}-`)}</div>;
        return <Fragment key={li}>{l.quote ? "│ " : null}{renderNodes(l.nodes, caps, `${li}-`)}{li < lines.length - 1 ? "\n" : null}</Fragment>;
      })}
    </div>
  );
}

/** โหลดฟอนต์ของข้อความ (Google Fonts) ครั้งเดียวต่อฟอนต์ */
export function useMsgFontLink(font: string | null | undefined) {
  useEffect(() => {
    const href = msgFontHref(font);
    if (!href || typeof document === "undefined" || document.querySelector(`link[data-msg-font="${CSS.escape(href)}"]`)) return;
    const el = document.createElement("link");
    el.rel = "stylesheet"; el.href = href; el.dataset.msgFont = href;
    document.head.appendChild(el);
  }, [font]);
}


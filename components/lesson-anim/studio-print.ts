/**
 * 🖨 พิมพ์ผังไฟสตูดิโอจำลอง (เจ้าของเลือก 2026-11-30) — A4 แนวนอน 1 หน้า
 *   ผังบน · ด้านข้าง · ภาพจากกล้อง (2D) · ตารางไฟ · ค่ากล้อง · รายการอุปกรณ์ (ติ๊กได้) · คำอธิบาย
 *   ใช้ระบบพิมพ์กลาง: buildReportHtmlMulti (lib/template) + printReportHtmlInNewWindow (components/report) — ผู้เรียก import แบบ lazy
 *   ข้อความผ่าน tr() (โหมด English) · ทุกข้อความที่มาจากผู้ใช้/ตาราง escape ก่อนใส่ HTML
 */
import type { ReportTemplate } from "@/lib/template";
import { tr } from "@/lib/lang";
import {
  CONTROLS, LIGHT_TYPES, SKIES, SUBJECTS, backdropOf, lightRgb, modSpec, ratioText,
  type CameraResult, type StudioLight, type StudioRecipe, type StudioResult, type StudioSetup,
} from "@/lib/studio-light";

const esc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const hex = (c: readonly number[]) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;

export function buildStudioPrintBody(p: {
  s: StudioSetup; r: StudioResult; cam: CameraResult; gear: { item: string; qty: number }[]; tips: string[];
  recipe: StudioRecipe | null; plan: string; side: string; shot: string;
}): { template: ReportTemplate; row: Record<string, string> } {
  const { s, r, cam } = p;
  const title = p.recipe ? `${tr("ผังไฟ", "Lighting setup")} · ${p.recipe.label}` : tr("ผังไฟสตูดิโอ", "Studio lighting setup");
  const lightRows = s.items.map((it, i) => {
    if (it.kind === "light") {
      const l = it as StudioLight; const res = r.lights.find((q) => q.id === l.id);
      const color = l.color ? `RGB ${l.color}` : `${l.k}K`;
      const role = r.keyId === l.id ? tr("ไฟหลัก", "Key") : l.aim === "bg" ? tr("ส่องฉาก", "Background") : res?.blocked ? tr("โดนบัง", "Blocked") : "";
      return `<tr><td>${i + 1}</td><td><span class="dot" style="background:${hex(lightRgb(l))}"></span>${esc(LIGHT_TYPES[l.type].label)}</td><td>${esc(modSpec(l).label)}</td><td class="n">${l.power}%</td><td>${esc(color)}</td><td class="n">${l.d.toFixed(1)} ${tr("ม.", "m")}</td><td class="n">${l.a}°</td><td class="n">${l.h}°${l.tilt ? ` · ${tr("เอียง", "tilt")} ${l.tilt}°` : ""}</td><td>${esc(role)}</td></tr>`;
    }
    return `<tr><td>${i + 1}</td><td colspan="2">${esc(CONTROLS[it.kind].label)}</td><td></td><td></td><td class="n">${it.d.toFixed(1)} ${tr("ม.", "m")}</td><td class="n">${it.a}°</td><td></td><td></td></tr>`;
  }).join("");
  const set = [
    `${tr("ตัวแบบ", "Subject")}: ${esc(SUBJECTS[s.subject].label)}`,
    s.location === "outdoor"
      ? `${tr("กลางแจ้ง", "Outdoor")}: ${esc(SKIES[s.sun.sky].label)} · ${Math.floor(s.sun.time)}:${s.sun.time % 1 ? "30" : "00"}`
      : `${tr("ฉากหลัง", "Backdrop")}: ${esc(backdropOf(s).label)}${s.backdrop === "custom" ? ` ${esc(s.bgColor)}` : ""} · ${tr("ห่าง", "distance")} ${s.bgDist.toFixed(1)} ${tr("ม.", "m")}`,
    `${tr("กล้อง", "Camera")}: ${s.lens}mm · f/${cam.f} · 1/${cam.shutter} · ISO ${cam.iso}${s.media === "video" ? ` · ${tr("วิดีโอ", "video")}` : ""} · WB ${s.wb === "auto" ? tr("อัตโนมัติ", "auto") : `${s.wb}K`}`,
    r.ratio !== null ? `${tr("อัตราส่วนไฟ", "Light ratio")}: ${esc(ratioText(r.ratio))}` : "",
  ].filter(Boolean).map((x) => `<li>${x}</li>`).join("");
  const gear = p.gear.map((g) => `<li><span class="box"></span>${esc(g.item)}${g.qty > 1 ? ` × ${g.qty}` : ""}</li>`).join("");
  const tips = p.tips.slice(0, 6).map((t) => `<li>${esc(t)}</li>`).join("");
  const body = `
<div class="views">
  <div class="v"><div class="cap">${tr("ผังบน", "Top view")}</div>${p.plan}</div>
  <div class="v"><div class="cap">${tr("ด้านข้าง", "Side view")}</div>${p.side}</div>
  <div class="v"><div class="cap">${tr("ภาพจากกล้อง (ประมาณ)", "Camera view (approx.)")}</div>${p.shot}</div>
</div>
<table class="lt"><thead><tr><th>#</th><th>${tr("ไฟ / ตัวคุม", "Light / control")}</th><th>${tr("ตัวปรับแสง", "Modifier")}</th><th>${tr("แรง", "Power")}</th><th>${tr("สี", "Color")}</th><th>${tr("ระยะ", "Dist.")}</th><th>${tr("มุมรอบ", "Angle")}</th><th>${tr("มุมสูง", "Height")}</th><th></th></tr></thead><tbody>${lightRows || `<tr><td colspan="9">${tr("ยังไม่มีไฟ", "No lights")}</td></tr>`}</tbody></table>
<div class="cols">
  <div><div class="h">${tr("ฉากและกล้อง", "Set and camera")}</div><ul class="info">${set}</ul>${tips ? `<div class="h">${tr("ดูในภาพ / ทำไม", "What to look for / why")}</div><ul class="tips">${p.recipe ? `<li>${esc(p.recipe.why)}</li>` : ""}${tips}</ul>` : ""}</div>
  <div><div class="h">${tr("อุปกรณ์ที่ต้องเตรียม", "Gear to prepare")}</div><ul class="gear">${gear}</ul></div>
</div>`;
  const template: ReportTemplate = {
    paper_size: "A4", orientation: "landscape",
    header_html: `<div class="hd"><div class="t1">{{title}}</div><div class="t2">${tr("พิมพ์", "Printed")} {{printed_at}}</div></div>`,
    body_html: `{{{body}}}`,
    footer_html: "",
    custom_css: `
.hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111827;padding-bottom:2mm;margin-bottom:3mm}
.t1{font-size:16px;font-weight:800;color:#111827}.t2{font-size:10px;color:#6b7280}
.views{display:grid;grid-template-columns:1fr 1fr 1.15fr;gap:3mm;margin-bottom:3mm}
.v{border:1px solid #e5e7eb;border-radius:2mm;padding:1.5mm}.v svg{width:100%;height:auto;display:block}
.cap{font-size:10px;font-weight:700;color:#374151;margin-bottom:1mm}
.lt{width:100%;border-collapse:collapse;font-size:10px;margin-bottom:3mm}.lt th,.lt td{border:1px solid #d1d5db;padding:1mm 1.5mm;text-align:left}.lt th{background:#f3f4f6}.lt .n{text-align:right;white-space:nowrap}
.dot{display:inline-block;width:2.6mm;height:2.6mm;border-radius:50%;border:1px solid #9ca3af;margin-right:1.5mm;vertical-align:-0.4mm}
.cols{display:grid;grid-template-columns:1.4fr 1fr;gap:4mm;font-size:10px}.h{font-weight:700;margin:0 0 1mm;color:#111827}
ul{margin:0 0 2mm;padding-left:4mm}.gear{list-style:none;padding:0;columns:2}.gear li{margin-bottom:.8mm}
.box{display:inline-block;width:2.8mm;height:2.8mm;border:1px solid #6b7280;margin-right:1.5mm;vertical-align:-0.5mm}`,
  };
  const printed = new Date().toLocaleString(tr("th-TH", "en-GB"), { dateStyle: "short", timeStyle: "short" });
  return { template, row: { title, printed_at: printed, body } };
}

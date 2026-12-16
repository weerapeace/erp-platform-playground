/**
 * สตูดิโอวิดีโอโปรโมท — ทะเบียนท่าเคลื่อนไหวทั้งหมด 8 หมวด (pure: หน้าเว็บ · ตัววาด · API · AI ใช้ชุดเดียวกัน)
 *   เจ้าของเลือก 2026-12-16: เพิ่ม 52 ท่า + ทุกท่ามีชื่อไทย/อังกฤษ + คำอธิบาย + ป้าย "เหมาะกับ" (ให้ AI รู้ว่าใช้ตอนไหน)
 *   ฉาก 1 ฉากเลือกได้หมวดละ 1 ท่า (ของตกแต่งเลือกได้หลายชิ้น) → PromoSceneData.motion (ท่าเข้า) + PromoSceneData.fx (หมวดอื่น)
 *   ค่าในช่อง = key ในทะเบียนนี้ หรือ "c:<id>" = ท่าของฉัน (ตาราง erp_promo_video_motions · base = key ในทะเบียนนี้)
 *   เพิ่มท่าใหม่ = เพิ่มแถวที่นี่ + ตัววาด (ท่าเข้า: motions.ts FNS · หมวดอื่น: fx.ts) · คู่มือ docs/promo-video.md
 */
export type MotionCat = "in" | "out" | "loop" | "text" | "transition" | "camera" | "bg" | "deco";
/** ช่องในฉากที่ท่านั้นไปลง */
export type FxSlot = "motion" | "out" | "loop" | "title" | "price" | "transition" | "camera" | "bg" | "deco";
export type MotionFit = "sale" | "festival" | "luxury" | "cute" | "minimal" | "energetic";
export type MotionDef = {
  key: string; cat: MotionCat; slot: FxSlot; name: string; name_en: string; desc: string; desc_en: string;
  fits: MotionFit[]; dir?: boolean; isNew?: boolean;
};

export const MOTION_CATS: { key: MotionCat; name: string; name_en: string; desc: string; desc_en: string }[] = [
  { key: "in", name: "ท่าเข้า", name_en: "Entrance", desc: "ตอนสินค้าโผล่ขึ้นมา", desc_en: "How products appear" },
  { key: "out", name: "ท่าออก", name_en: "Exit", desc: "ตอนสินค้าหายก่อนจบฉาก", desc_en: "How products leave before the scene ends" },
  { key: "loop", name: "ท่าวนระหว่างโชว์", name_en: "Loop", desc: "ขยับเบา ๆ ตอนอยู่บนจอ", desc_en: "Gentle motion while on screen" },
  { key: "text", name: "ข้อความ · ราคา", name_en: "Text · price", desc: "ท่าของหัวข้อและป้ายราคา", desc_en: "Headline and price effects" },
  { key: "transition", name: "เปลี่ยนฉาก", name_en: "Transition", desc: "รอยต่อเข้าฉากนี้", desc_en: "How this scene starts from the previous one" },
  { key: "camera", name: "กล้อง", name_en: "Camera", desc: "ขยับทั้งจอเหมือนกล้องเคลื่อน", desc_en: "Moves the whole frame like a camera" },
  { key: "bg", name: "พื้นหลัง", name_en: "Background", desc: "ขยับอยู่ข้างหลังตลอดฉาก", desc_en: "Moves behind everything" },
  { key: "deco", name: "ของตกแต่ง", name_en: "Decorations", desc: "ชิ้นเล็กเสริม เลือกได้หลายชิ้น", desc_en: "Small extras, pick several" },
];

export const MOTION_FITS: { key: MotionFit; name: string; name_en: string }[] = [
  { key: "sale", name: "ลดราคา", name_en: "Sale" }, { key: "festival", name: "เทศกาล", name_en: "Festival" },
  { key: "luxury", name: "หรู", name_en: "Luxury" }, { key: "cute", name: "น่ารัก", name_en: "Cute" },
  { key: "minimal", name: "มินิมอล", name_en: "Minimal" }, { key: "energetic", name: "สนุก เร็ว", name_en: "Energetic" },
];

const m = (key: string, cat: MotionCat, slot: FxSlot, name: string, name_en: string, desc: string, desc_en: string, fits: MotionFit[], extra: Partial<MotionDef> = {}): MotionDef =>
  ({ key, cat, slot, name, name_en, desc, desc_en, fits, ...extra });

export const MOTION_CATALOG: MotionDef[] = [
  /* ท่าเข้า — 8 ท่าเดิม + 8 ท่าใหม่ */
  m("pop", "in", "motion", "ป๊อปเด้ง", "Pop", "ขยายจากศูนย์แล้วเด้งเกินนิดหนึ่ง", "Grows from nothing with a little overshoot", ["cute", "sale", "energetic"]),
  m("bounce", "in", "motion", "สปริง", "Spring", "เด้งดึ๋งแบบสปริงหลายจังหวะ", "Springy multi-bounce", ["cute", "energetic"]),
  m("fade", "in", "motion", "จางเข้า", "Fade in", "ค่อย ๆ ชัดขึ้นนุ่ม ๆ", "Soft fade in", ["luxury", "minimal"]),
  m("rise", "in", "motion", "ลอยเข้า", "Slide in", "เลื่อนเข้ามาจากขอบ", "Slides in from an edge", ["minimal", "sale"], { dir: true }),
  m("drop", "in", "motion", "ตกกระเด้ง", "Drop", "ตกจากบนแล้วกระเด้งกับพื้น", "Falls and bounces", ["cute", "energetic"]),
  m("zoom", "in", "motion", "ซูมเข้า", "Zoom in", "ใหญ่ ๆ แล้วหดเข้าที่", "Starts big and settles", ["energetic", "sale"]),
  m("spin", "in", "motion", "หมุนเข้า", "Spin in", "หมุนพร้อมขยายเข้า", "Spins while growing", ["energetic", "festival"]),
  m("swing", "in", "motion", "แกว่ง", "Swing", "แกว่งซ้ายขวาก่อนนิ่ง", "Swings before settling", ["cute"]),
  m("flip", "in", "motion", "พลิกการ์ด", "Flip", "พลิกเหมือนเปิดการ์ด", "Flips like a card", ["festival", "energetic"], { isNew: true }),
  m("blur", "in", "motion", "เบลอเข้า", "Blur in", "จากเบลอค่อย ๆ คมชัด", "From blurry to sharp", ["luxury", "minimal"], { isNew: true }),
  m("jelly", "in", "motion", "เยลลี่ยืดหด", "Jelly", "ยืดหดดึ๋ง ๆ เหมือนเยลลี่", "Squash and stretch", ["cute", "energetic"], { isNew: true }),
  m("roll", "in", "motion", "กลิ้งเข้า", "Roll in", "กลิ้งหมุนเข้ามาจากข้าง", "Rolls in from the side", ["cute", "energetic"], { isNew: true, dir: true }),
  m("wipe", "in", "motion", "ปัดเปิด", "Wipe reveal", "เผยทีละส่วนเหมือนเช็ดกระจก", "Revealed by a wipe", ["minimal", "luxury"], { isNew: true, dir: true }),
  m("circle", "in", "motion", "วงกลมขยาย", "Circle reveal", "เผยจากวงกลมตรงกลางที่ขยายออก", "Revealed from a growing circle", ["luxury", "festival"], { isNew: true }),
  m("glitch", "in", "motion", "กลิตช์", "Glitch in", "สั่นกระตุกแบบจอเสียแล้วนิ่ง", "Digital glitch then settles", ["energetic"], { isNew: true }),
  m("farfly", "in", "motion", "พุ่งจากไกล", "Fly from far", "เล็กจิ๋วไกล ๆ พุ่งเข้ามาใกล้", "Rushes in from far away", ["energetic", "sale"], { isNew: true }),
  /* ท่าออก */
  m("out_fade", "out", "out", "จางออก", "Fade out", "ค่อย ๆ จางหายก่อนจบฉาก", "Fades away", ["luxury", "minimal"], { isNew: true }),
  m("out_zoom", "out", "out", "ซูมทะลุ", "Zoom out", "ขยายพุ่งเข้าหากล้องแล้วหาย", "Zooms past the camera", ["energetic"], { isNew: true }),
  m("out_fly", "out", "out", "ปลิวออก", "Fly away", "ปลิวหมุนออกนอกจอ", "Flies off screen", ["cute", "energetic"], { isNew: true, dir: true }),
  m("out_shrink", "out", "out", "หดหาย", "Shrink", "หดเล็กลงจนหาย", "Shrinks to nothing", ["cute", "minimal"], { isNew: true }),
  m("out_fall", "out", "out", "ร่วงตก", "Fall", "ร่วงหล่นลงขอบล่าง", "Falls off the bottom", ["cute"], { isNew: true }),
  m("out_wipe", "out", "out", "ปัดออก", "Wipe out", "ถูกปัดหายทีละส่วน", "Wiped away", ["minimal"], { isNew: true, dir: true }),
  m("out_glitch", "out", "out", "กลิตช์ออก", "Glitch out", "กระตุกแล้วหายไป", "Glitches away", ["energetic"], { isNew: true }),
  /* ท่าวน */
  m("loop_pulse", "loop", "loop", "เต้นตุบ", "Heartbeat", "เต้นตุบ ๆ เหมือนหัวใจ เรียกสายตา", "Beats like a heart", ["sale", "cute"], { isNew: true }),
  m("loop_wiggle", "loop", "loop", "ส่ายเรียกร้อง", "Wiggle", "ส่ายดุ๊กดิ๊กเป็นช่วง ๆ", "Wiggles now and then", ["cute", "energetic"], { isNew: true }),
  m("loop_turn", "loop", "loop", "หมุนโชว์ 360", "Turntable", "หมุนรอบตัวช้า ๆ โชว์ทุกด้าน", "Slow turntable spin", ["luxury"], { isNew: true }),
  m("loop_sway", "loop", "loop", "เอียงไปมา", "Sway", "เอียงซ้ายขวาเบา ๆ", "Gentle sway", ["cute", "minimal"], { isNew: true }),
  m("loop_shine", "loop", "loop", "แสงวิ้งผ่าน", "Shine sweep", "แถบแสงวิ้งผ่านสินค้าเป็นระยะ", "A shine sweeps across", ["luxury", "sale"], { isNew: true }),
  /* ข้อความ (หัวข้อ) */
  m("tx_type", "text", "title", "พิมพ์ทีละตัว", "Typewriter", "หัวข้อพิมพ์ขึ้นทีละตัวอักษร", "Headline types out", ["minimal", "sale"], { isNew: true }),
  m("tx_word", "text", "title", "ทีละคำเด้ง", "Word pop", "หัวข้อเด้งขึ้นทีละคำ", "Headline pops word by word", ["energetic", "cute"], { isNew: true }),
  m("tx_under", "text", "title", "ขีดเส้นใต้วิ่ง", "Underline draw", "เส้นสีเน้นวิ่งขีดใต้หัวข้อ", "Accent underline draws in", ["minimal", "luxury"], { isNew: true }),
  m("tx_letter", "text", "title", "ตัวอักษรตกทีละตัว", "Letter drop", "ตัวอักษรหล่นลงมาทีละตัว", "Letters drop one by one", ["cute", "festival"], { isNew: true }),
  m("tx_shake", "text", "title", "สั่นเน้น", "Shake text", "หัวข้อสั่นเน้นเป็นช่วง ๆ", "Headline shakes for emphasis", ["sale", "energetic"], { isNew: true }),
  m("tx_marquee", "text", "title", "ข้อความวิ่ง", "Marquee", "หัวข้อวิ่งผ่านจอไม่หยุด", "Headline scrolls across", ["sale", "energetic"], { isNew: true }),
  /* ข้อความ (ราคา) */
  m("pr_count", "text", "price", "นับเลขวิ่ง (ราคา/ส่วนลด)", "Number count", "ตัวเลขราคาวิ่งจาก 0 ขึ้นไปถึงราคาจริง", "Price counts up to the real number", ["sale", "energetic"], { isNew: true }),
  m("pr_strike", "text", "price", "ขีดฆ่าราคาเดิม", "Strike price", "เส้นแดงวิ่งขีดฆ่าราคาเดิม แล้วราคาใหม่เด้ง", "Red line strikes the old price", ["sale"], { isNew: true }),
  m("pr_stamp", "text", "price", "ปั๊มตรา SALE", "Stamp", "ป้ายราคากระแทกลงเหมือนปั๊มตรา", "Price slams in like a stamp", ["sale", "energetic"], { isNew: true }),
  /* เปลี่ยนฉาก */
  m("tr_cut", "transition", "transition", "ตัดตรง", "Cut", "เปลี่ยนฉากทันที ไม่มีรอยต่อ", "Instant cut", ["energetic", "minimal"], { isNew: true }),
  m("tr_black", "transition", "transition", "จางดำ", "Fade to black", "มืดลงแล้วสว่างเป็นฉากใหม่", "Dips to black", ["luxury"], { isNew: true }),
  m("tr_push", "transition", "transition", "ผลักเลื่อน", "Push", "ฉากใหม่ผลักฉากเก่าออกไปข้าง", "New scene pushes the old one out", ["minimal", "sale"], { isNew: true, dir: true }),
  m("tr_whip", "transition", "transition", "ปัดเร็วเบลอ", "Whip pan", "ปัดกล้องเร็วจนเบลอ", "Fast blurred pan", ["energetic"], { isNew: true, dir: true }),
  m("tr_iris", "transition", "transition", "วงกลมเปิด", "Iris", "ฉากใหม่เปิดออกจากวงกลมกลางจอ", "Opens from a centre circle", ["festival", "cute"], { isNew: true }),
  m("tr_curtain", "transition", "transition", "ม่านเลื่อน", "Curtain", "ม่านสีเน้นปิดแล้วเปิดเป็นฉากใหม่", "Accent curtains close and open", ["festival", "luxury"], { isNew: true }),
  m("tr_flash", "transition", "transition", "แฟลชขาว", "Flash", "แฟลชขาววาบแล้วเป็นฉากใหม่", "White flash", ["energetic", "sale"], { isNew: true }),
  m("tr_zoom", "transition", "transition", "ซูมทะลุฉาก", "Zoom through", "ซูมทะลุฉากเก่าเข้าฉากใหม่", "Zooms through into the next scene", ["energetic"], { isNew: true }),
  m("tr_flip", "transition", "transition", "พลิกหน้า", "Flip page", "พลิกเหมือนพลิกหน้ากระดาษ", "Flips like a page", ["cute", "festival"], { isNew: true }),
  /* กล้อง */
  m("cam_ken", "camera", "camera", "ซูมช้า", "Ken Burns", "ค่อย ๆ ซูมเข้าตลอดฉาก ดูมีชีวิต", "Slow zoom through the scene", ["luxury", "minimal"], { isNew: true }),
  m("cam_pan", "camera", "camera", "แพนซ้ายขวา", "Pan", "กล้องเลื่อนซ้ายขวาช้า ๆ", "Slow side-to-side pan", ["luxury"], { isNew: true }),
  m("cam_shake", "camera", "camera", "กล้องสั่น", "Camera shake", "จอสั่นเบา ๆ ตอนของเข้า", "Light shake on impacts", ["energetic", "sale"], { isNew: true }),
  m("cam_beat", "camera", "camera", "ซูมกระแทกตามจังหวะเพลง", "Beat zoom", "จอซูมกระแทกทุกจังหวะเพลง", "Zoom pulse on every music beat", ["energetic", "sale"], { isNew: true }),
  /* พื้นหลัง */
  m("bg_bokeh", "bg", "bg", "โบเก้ลอย", "Bokeh", "วงแสงนุ่ม ๆ ลอยขึ้นช้า ๆ", "Soft light circles drifting up", ["luxury", "festival"], { isNew: true }),
  m("bg_pattern", "bg", "bg", "ลายเลื่อนช้า", "Pattern scroll", "ลายจุดเลื่อนเฉียงช้า ๆ", "Dot pattern drifting", ["cute", "minimal"], { isNew: true }),
  m("bg_hue", "bg", "bg", "สีพื้นค่อย ๆ เปลี่ยน", "Color shift", "สีพื้นเปลี่ยนไปมาระหว่างสีพื้นกับสีเน้น", "Background shifts toward the accent", ["festival", "energetic"], { isNew: true }),
  /* ของตกแต่ง */
  m("dc_arrow", "deco", "deco", "ลูกศรชี้", "Pointing arrow", "ลูกศรขยับชี้ไปที่สินค้า", "Arrow nudging toward the product", ["sale"], { isNew: true }),
  m("dc_circle", "deco", "deco", "วาดวงกลมล้อม", "Circle draw", "วาดวงกลมล้อมป้ายราคา", "Hand-drawn circle around the price", ["sale"], { isNew: true }),
  m("dc_badge", "deco", "deco", "ป้าย NEW / SALE เด้ง", "Badge pop", "ป้ายกลมเด้งที่มุมสินค้า", "Round badge pops on the product", ["sale", "festival"], { isNew: true }),
  m("dc_sparkle", "deco", "deco", "ประกายดาววิ้ง", "Sparkle", "ดาวประกายวิ้งรอบสินค้า", "Twinkling stars around products", ["luxury", "festival", "cute"], { isNew: true }),
  m("dc_confetti", "deco", "deco", "ระเบิดคอนเฟตติ", "Confetti burst", "คอนเฟตติระเบิดตอนราคาโผล่", "Confetti bursts when the price lands", ["festival", "sale", "energetic"], { isNew: true }),
  m("dc_ribbon", "deco", "deco", "ริบบิ้นคาดมุม", "Corner ribbon", "แถบริบบิ้นคาดมุมจอพร้อมคำ", "Corner ribbon with a word", ["sale", "festival"], { isNew: true }),
  m("dc_border", "deco", "deco", "เส้นวิ่งรอบกรอบ", "Border run", "เส้นประวิ่งรอบขอบจอ", "Dashed line running around the frame", ["energetic", "minimal"], { isNew: true }),
];

export const motionDef = (key: string | null | undefined) => (key ? MOTION_CATALOG.find((d) => d.key === key) ?? null : null);
export const motionsOfCat = (cat: MotionCat) => MOTION_CATALOG.filter((d) => d.cat === cat);
export const isCatalogKey = (k: unknown): k is string => typeof k === "string" && MOTION_CATALOG.some((d) => d.key === k);

/** ช่องท่าของฉาก (นอกจากท่าเข้า ซึ่งอยู่ที่ PromoSceneData.motion) */
export type PromoSceneFx = { out?: string; loop?: string; title?: string; price?: string; transition?: string; camera?: string; bg?: string; deco?: string[]; badge?: string };
export const FX_SINGLE_SLOTS = ["out", "loop", "title", "price", "transition", "camera", "bg"] as const;

/** รายชื่อท่าสำหรับ AI (key · ชื่อ · ทำอะไร · เหมาะกับ) แยกตามช่อง */
export function aiMotionCatalogText(): string {
  const fitTh = (f: MotionFit) => MOTION_FITS.find((x) => x.key === f)?.name ?? f;
  const slots: [FxSlot, string][] = [["motion", "motion (ท่าเข้าของสินค้า)"], ["out", "fx.out (ท่าออก)"], ["loop", "fx.loop (ท่าวน)"], ["title", "fx.title (หัวข้อ)"], ["price", "fx.price (ราคา)"], ["transition", "fx.transition (เข้าฉากนี้ · ฉากแรกไม่ใช้)"], ["camera", "fx.camera (กล้อง)"], ["bg", "fx.bg (พื้นหลัง)"], ["deco", "fx.deco (ของตกแต่ง เป็น array หลายชิ้นได้)"]];
  return slots.map(([s, label]) => `${label}: ${MOTION_CATALOG.filter((d) => d.slot === s).map((d) => `${d.key}=${d.name} [${d.fits.map(fitTh).join("/")}]`).join(" · ")}`).join("\n");
}

/** ตรวจ fx ที่รับเข้ามา (จาก API/AI) · คืน undefined ถ้าว่าง */
export function cleanSceneFx(x: unknown, allowCustom = true): PromoSceneFx | undefined {
  if (!x || typeof x !== "object") return undefined;
  const o = x as Record<string, unknown>;
  const ok = (v: unknown, slot: FxSlot) => typeof v === "string" && ((allowCustom && /^c:[0-9a-f-]{36}$/.test(v)) || motionDef(v)?.slot === slot);
  const out: PromoSceneFx = {};
  for (const s of FX_SINGLE_SLOTS) if (ok(o[s], s)) out[s] = o[s] as string;
  if (Array.isArray(o.deco)) { const d = [...new Set(o.deco.filter((v) => ok(v, "deco")) as string[])].slice(0, 7); if (d.length) out.deco = d; }
  if (typeof o.badge === "string" && o.badge.trim()) out.badge = o.badge.trim().slice(0, 12);
  return Object.keys(out).length ? out : undefined;
}

/* ───────── ชุดท่าสำเร็จรูป (2026-12-16 · ข้อเสนอข้อ 1) ─────────
 *  กดเดียวใส่ท่าครบทุกหมวดในทุกฉาก · ท่าเข้าใส่เฉพาะเทมเพลตที่รับท่าเข้า · รอยต่อไม่ใส่ฉากแรก
 *  เพิ่มชุดใหม่ = เพิ่มแถวที่นี่ (key ทุกตัวต้องอยู่ใน MOTION_CATALOG — เทสต์ตรวจให้) */
export type MotionPreset = { key: string; name: string; name_en: string; desc: string; desc_en: string; fits: MotionFit[]; motion: string; fx: PromoSceneFx };
export const MOTION_PRESETS: MotionPreset[] = [
  { key: "sale_hot", name: "ลดราคาแรง", name_en: "Hot sale", desc: "เด้งแรง ตัวเลขวิ่ง ปั๊มตรา คอนเฟตติ", desc_en: "Punchy pops, counting price, stamp, confetti", fits: ["sale", "energetic"],
    motion: "zoom", fx: { title: "tx_shake", price: "pr_count", transition: "tr_flash", camera: "cam_beat", loop: "loop_pulse", deco: ["dc_badge", "dc_confetti"], badge: "SALE" } },
  { key: "sale_clean", name: "ลดราคาเรียบ", name_en: "Clean sale", desc: "ขีดฆ่าราคาเดิม เส้นใต้หัวข้อ ผลักเลื่อน", desc_en: "Strike old price, underline, push", fits: ["sale", "minimal"],
    motion: "rise", fx: { title: "tx_under", price: "pr_strike", transition: "tr_push", deco: ["dc_circle"] } },
  { key: "luxury", name: "หรูเรียบ", name_en: "Luxury", desc: "เบลอเข้า ซูมช้า โบเก้ แสงวิ้ง จางดำ", desc_en: "Blur in, slow zoom, bokeh, shine, dip to black", fits: ["luxury"],
    motion: "blur", fx: { out: "out_fade", loop: "loop_shine", title: "tx_type", transition: "tr_black", camera: "cam_ken", bg: "bg_bokeh", deco: ["dc_sparkle"] } },
  { key: "cute", name: "น่ารักสดใส", name_en: "Cute & bright", desc: "เยลลี่ ตัวอักษรตก ลายจุด ประกายดาว", desc_en: "Jelly, letter drop, dots, sparkles", fits: ["cute"],
    motion: "jelly", fx: { loop: "loop_wiggle", title: "tx_letter", transition: "tr_iris", bg: "bg_pattern", deco: ["dc_sparkle"] } },
  { key: "festival", name: "เทศกาลฉลอง", name_en: "Festive", desc: "พลิกการ์ด ม่านเลื่อน ริบบิ้นมุม คอนเฟตติ", desc_en: "Card flip, curtain, corner ribbon, confetti", fits: ["festival"],
    motion: "flip", fx: { title: "tx_word", price: "pr_stamp", transition: "tr_curtain", bg: "bg_hue", deco: ["dc_ribbon", "dc_confetti"], badge: "12.12" } },
  { key: "minimal", name: "มินิมอล", name_en: "Minimal", desc: "ท่าน้อย จางเข้า-ออก ตัดตรง", desc_en: "Few moves: fade in/out, straight cuts", fits: ["minimal"],
    motion: "fade", fx: { out: "out_fade", transition: "tr_cut" } },
  { key: "energetic", name: "สนุกเร็ว", name_en: "Fast & fun", desc: "พุ่งจากไกล ปัดเร็ว กล้องสั่น เส้นวิ่งรอบกรอบ", desc_en: "Fly in, whip pans, shake, running border", fits: ["energetic"],
    motion: "farfly", fx: { out: "out_zoom", title: "tx_word", transition: "tr_whip", camera: "cam_shake", deco: ["dc_border", "dc_arrow"] } },
];
export const motionPreset = (key: string | null | undefined) => MOTION_PRESETS.find((p) => p.key === key) ?? null;

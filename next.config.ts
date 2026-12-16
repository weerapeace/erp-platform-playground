import type { NextConfig } from "next";

/**
 * 🖼 ตัวเสิร์ฟรูปบน Cloudflare (workers/img · เจ้าของอนุมัติ 2026-11-10 "ย้ายรูปไป Cloudflare")
 * รูปที่ "เบราว์เซอร์โหลดมาแสดง" (Sec-Fetch-Dest: image — <img>, CSS background, canvas) ของ /api/r2-image
 * → ส่งต่อไป erp-img (อ่าน R2 ตรง + เก็บรูปย่อไว้ใน R2) แทนการวิ่งผ่าน Vercel (แคช Vercel หายทุก deploy = ค่าส่งข้อมูลพุ่ง)
 * ไม่ส่งต่อ: ระบบภายนอก (LINE/Lazada/Shopee ไม่มีหัวนี้) · fetch() ในหน้า · วิดีโอ <video> · ตัว erp-img เองที่มาขอให้ย่อ (x-img-worker)
 * ปิด (ย้อนกลับ) = ตั้ง env IMG_WORKER_URL=off แล้ว redeploy · memory vercel_cost_breakdown
 */
const IMG_WORKER = (process.env.IMG_WORKER_URL ?? "https://erp-img.weerapeace.workers.dev").trim().replace(/\/+$/, "");

/**
 * 🧠 กัน build บน Vercel "memory หมด" (เครื่อง build 8 GB · ล้ม 7 ครั้งต้น พ.ย. 2026) — คู่มือ docs/build-memory.md
 * ไลบรารีที่ใช้ "เฉพาะในเบราว์เซอร์" (โหลดด้วย import() ใน useEffect / ตอนกดปุ่ม หรือ next/dynamic ssr:false)
 * → ฝั่งเซิร์ฟเวอร์ไม่ต้อง build (เดิมกินครึ่งหนึ่งของไฟล์ฝั่งเซิร์ฟเวอร์) — ได้ "โมดูลว่าง" แทน
 * ⚠️ ห้าม import ตรง ๆ (ยกเว้น import type) และห้ามใช้ในโค้ดฝั่งเซิร์ฟเวอร์ — เทสต์ lib/__tests__/browser-only-libs.test.ts คอยจับ
 * จะใช้ฝั่งเซิร์ฟเวอร์จริง (เช่นสร้าง PDF ใน API) → เอาชื่อออกจากรายการนี้ก่อน
 */
export const BROWSER_ONLY_LIBS = [
  "@pdfme/ui",
  "@pdfme/schemas",
  "@pdfme/generator",
  "@pdfme/common",
  "@excalidraw/excalidraw",
  "fontkit",   // 🧱 บล็อกพิมพ์ แปลงข้อความเป็นเส้น (lib/block-print-text — โหลดตอนใช้ ฝั่งเบราว์เซอร์เท่านั้น)
] as const;

const nextConfig: NextConfig = {
  // หน้าเว็บรู้โดเมนตัวเสิร์ฟรูป ("" = ปิดอยู่) — ใช้ตอนต้อง "อ่านรูปกลับ" (lib/r2-image: r2ReadableUrl / fetchR2Blob)
  env: { NEXT_PUBLIC_IMG_WORKER_URL: IMG_WORKER && IMG_WORKER !== "off" ? IMG_WORKER : "" },
  // 🔑 ประตูล็อกอินให้แอป Claude (OAuth · RFC 9728 / 8414) — ที่อยู่มาตรฐาน /.well-known/… ชี้เข้า API (docs/ai-connect.md)
  //    แอปจะลอง /.well-known/oauth-protected-resource/api/mcp ด้วย จึงรับทั้งแบบมีและไม่มีท่อนท้าย
  async rewrites() {
    return [
      { source: "/.well-known/oauth-protected-resource", destination: "/api/oauth/well-known/resource" },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/oauth/well-known/resource" },
      { source: "/.well-known/oauth-authorization-server", destination: "/api/oauth/well-known/server" },
      { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/oauth/well-known/server" },
    ];
  },
  // 🛡 กันเว็บอื่นเอาหน้า ERP ไปฝังใน iframe แล้วหลอกให้กดปุ่ม (clickjacking) — ตรวจทั้งระบบ 2026-12-07
  //    ฝังกันเองในระบบได้เหมือนเดิม (?embed=1 · /solo · /app/[appKey] · ตัวอย่างหน้า) ทั้ง 2 โดเมนของ ERP
  //    ไม่ใส่กับ /api/* (ไม่ใช่หน้าเว็บ + บาง route ตั้ง CSP ของตัวเอง เช่น r2-image sandbox)
  //    ต้องให้เว็บนอกฝังหน้าไหนจริง → เพิ่มโดเมนใน FRAME_ANCESTORS (อย่าลบทั้งบรรทัด)
  async headers() {
    const FRAME_ANCESTORS = ["'self'", "https://isgtrading.com", "https://www.isgtrading.com", "https://erp-platform-playground.vercel.app"];
    return [{
      source: "/((?!api/).*)",
      headers: [
        { key: "Content-Security-Policy", value: `frame-ancestors ${FRAME_ANCESTORS.join(" ")}` },
        { key: "X-Content-Type-Options", value: "nosniff" },
      ],
    }, {
      // 🧪 หน้าทดสอบ AI ในเบราว์เซอร์ (public/lab/*) — เปิด "cross-origin isolated" ให้ AI ใช้ CPU หลายแกน (LaMa 12 วิ → ~4 วิ)
      //    credentialless = ยังโหลดสคริปต์/โมเดลจาก CDN ได้ · ใส่เฉพาะ /lab ไม่กระทบหน้าอื่น
      source: "/lab/:path*",
      headers: [
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
      ],
    }];
  },
  async redirects() {
    if (!IMG_WORKER || IMG_WORKER === "off") return [];
    return [{
      source: "/api/r2-image",
      has: [{ type: "header", key: "sec-fetch-dest", value: "image" }],
      missing: [{ type: "header", key: "x-img-worker" }],
      destination: `${IMG_WORKER}/api/r2-image`,   // query (?key=&w=...) ติดไปเอง
      permanent: false,
    }];
  },
  outputFileTracingRoot: process.cwd(),
  // sharp ใช้ย่อรูปใน /api/r2-image (เฉพาะ Vercel/Node) — เป็น native module
  // → ตั้ง external ไม่ให้ bundle (กัน build บวม/พังตอน bundle ฝั่ง CF; CF จะ fallback รูปเดิม)
  serverExternalPackages: ["sharp"],
  // Cloudflare Pages (@cloudflare/next-on-pages):
  // - images.unoptimized: ปิด server image optimization (CF ไม่มี sharp)
  // - ignore build errors: กัน build fail จาก legacy warning
  //   (รัน lint/typecheck แยก ใน CI/local)
  images: {
    unoptimized: true,
  },
  // 📺 ไลบรารี Supabase ส่งโค้ดรุ่นใหม่ (เช่น ??) มาตรง ๆ → WebView เก่า (กล่องทีวี Mi Box · Chrome < 80) อ่านไม่ออกทั้งไฟล์ = จอขาวทุกหน้า
  //    ให้ Next แปลงเป็นรุ่นที่เบราว์เซอร์เก่าอ่านได้ (เหมือนโค้ดเราเอง) · คู่มือ docs/tv-mi-box-setup.md
  transpilePackages: [
    "@supabase/supabase-js", "@supabase/auth-js", "@supabase/realtime-js", "@supabase/postgrest-js",
    "@supabase/storage-js", "@supabase/functions-js", "@supabase/phoenix",
    "iceberg-js",   // storage-js ดึงมาใช้ (มี ?. ??) — ตรวจหลัง deploy: ทุกไฟล์ของ /tv ต้องอ่านได้ระดับ ES2018
  ],
  eslint:     { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors:  true },
  experimental: {
    // ต้องเปิดเองเมื่อมี webpack() ข้างล่าง — ไม่งั้น Next คอมไพล์ server+client ในโปรเซสเดียว (กิน memory กว่าเดิม)
    webpackBuildWorker: true,
  },
  webpack: (config, { dev, isServer }) => {
    // build จริงไม่เก็บแคช webpack ลงดิสก์: แคช 2–3.5 GB ตอนโหลด/เขียนกิน RAM ~1.5 GB (dev ใช้ turbopack ไม่ผ่านตรงนี้)
    if (!dev) config.cache = Object.freeze({ type: "memory" as const });
    if (isServer) {
      config.resolve ??= {};
      config.resolve.alias = {
        ...(config.resolve.alias ?? {}),
        // "$" = ตัดเฉพาะตัวหลักของไลบรารี — ไฟล์ย่อย เช่น "@excalidraw/excalidraw/index.css" ไม่โดน
        ...Object.fromEntries(BROWSER_ONLY_LIBS.map((name) => [`${name}$`, false])),
      };
    }
    return config;
  },
  // NOTE: เคยลอง experimental.staleTimes (เก็บแคชหน้า 5 นาที) เพื่อเลี่ยง cold start ตอนข้ามแอป
  // แต่บน OpenNext/Cloudflare ทำให้เกิด version skew หลัง deploy (เบราว์เซอร์ปนโค้ดเก่า+ใหม่ → หน้าพัง)
  // → ถอดออก. แก้ cold start ด้วย warmer (cron-job.org) แทน
};

export default nextConfig;

import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./ui-mode.css";
import { AuthProvider } from "@/components/auth";
import { ToastProvider } from "@/components/toast";
import { LanguageProvider } from "@/components/i18n";
import { NavProgress } from "@/components/nav-progress";
import { NavTrailRecorder } from "@/components/nav-trail-recorder";
import { PageViewRecorder } from "@/components/page-view-recorder";
import { BackgroundTasksHost } from "@/components/background-tasks-host";
import { DatePickerOnClick } from "@/components/date-input/auto-picker";
import { WorkPopupHostLazy } from "@/components/work-popup/lazy-host";
import { SilentBoundary } from "@/components/silent-boundary";
import { AppLockGate } from "@/components/app-access-gate";
import { BRAND } from "@/components/brand";
import { SplitScreenHost } from "@/components/split-screen";
import { ThemePreviewBridge } from "@/components/erp-theme/preview-bridge";
import { ScreenOpenListener } from "@/components/screen-open-listener";
import { PermissionRequestListener } from "@/components/permission-request";
import { LEGACY_POLYFILLS } from "@/lib/legacy-polyfills";

export const metadata: Metadata = {
  title: {
    default:  `${BRAND.name} — Playground`,
    template: `%s · ${BRAND.name}`,
  },
  description: BRAND.description,
  applicationName: BRAND.name,
  keywords: ["ERP", "ระบบบริหารองค์กร", "Purchase Request", "Sales Order", "Inventory", "Workflow"],
  authors: [{ name: BRAND.name }],
  openGraph: {
    title:       BRAND.name,
    description: BRAND.description,
    type:        "website",
    locale:      "th_TH",
    siteName:    BRAND.name,
  },
  robots: {
    index:  false,                  // playground — ไม่ index
    follow: false,
  },
  // PWA — เปิดเต็มจอเมื่อ "Add to Home Screen" บน iOS/Android
  appleWebApp: { capable: true, title: "โอนเงินจีน", statusBarStyle: "default" },
  // icon.tsx จัดการ favicon เอง — ไม่ต้องระบุ icons
};

export const viewport: Viewport = {
  themeColor: BRAND.primary,
  width:      "device-width",
  initialScale: 1,
};

const EMBED_BOOT = "try{var f=window.self!==window.top,u=/[?&]embed=1(&|$)/.test(location.search);if(f&&u)sessionStorage.setItem('erp_shell_embed','1');if(u||(f&&sessionStorage.getItem('erp_shell_embed')==='1'))document.documentElement.setAttribute('data-erp-embed','')}catch(e){}";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" suppressHydrationWarning>
      <head>
        {/* เติมคำสั่งรุ่นใหม่ให้เบราว์เซอร์เก่า (กล่องทีวี Mi Box / Android TV 9) — ต้องอยู่บนสุด รันก่อนโค้ดเว็บ · เบราว์เซอร์ใหม่ไม่โดนอะไร */}
        <script dangerouslySetInnerHTML={{ __html: LEGACY_POLYFILLS }} />
        {/* อยู่ในกรอบแอปเดี่ยว (/app/<key> → iframe ?embed=1) → ซ่อนเมนูซ้าย/แถบบนของเชลล์ตั้งแต่ก่อนหน้าวาด
            (เดิมเชลล์รู้ตัวหลังวาดเสร็จ → เปลี่ยนหน้าในแอปแล้วเมนูซ้ายแว็บขึ้นมา) · กฎเดียวกับ embed ใน playground-shell */}
        <script dangerouslySetInnerHTML={{ __html: EMBED_BOOT }} />
      </head>
      <body className="bg-slate-50 text-slate-900 antialiased">
        <NavProgress />
        <NavTrailRecorder />
        <PageViewRecorder />
        <AuthProvider><LanguageProvider><ToastProvider><SplitScreenHost><AppLockGate>{children}</AppLockGate></SplitScreenHost><SilentBoundary name="work-popup"><WorkPopupHostLazy /></SilentBoundary><SilentBoundary name="screen-open"><ScreenOpenListener /></SilentBoundary><SilentBoundary name="permission-request"><PermissionRequestListener /></SilentBoundary></ToastProvider></LanguageProvider></AuthProvider>
        <BackgroundTasksHost />
        <DatePickerOnClick />
        <ThemePreviewBridge />
      </body>
    </html>
  );
}

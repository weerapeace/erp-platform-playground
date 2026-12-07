/** /tv — จอทีวีโรงงาน (ไม่มีเมนู/แถบบน · ไม่ให้เครื่องมือค้นหาเก็บ)
 *  รองรับกล่อง Mi Box / WebView เก่า (Chrome ~66+):
 *   - TV_LEGACY_CSS: เบราว์เซอร์ก่อน Chrome 87 ไม่รู้จัก `inset` (คลาส inset-0) → กล่องเต็มจอสูง 0 = จอขาว · เติมแบบเขียนยาวให้เฉพาะในหน้านี้
 *   - TV_WATCHDOG (ES5 ล้วน): ถ้าหน้าไม่ขึ้นใน 25 วิ (โค้ดพัง/เบราว์เซอร์เก่าเกิน) → ขึ้นข้อความ + รุ่น Chrome + สาเหตุ แทนจอขาว แล้วโหลดใหม่เองทุก 2 นาที
 *     หน้าขึ้นแล้ว (page.tsx เรียก window.__tvReady()) = ยกเลิก · ข้อความ error แสดงด้วย textContent (ไม่แปลงเป็น HTML)
 *  ตัวเสริมคำสั่งรุ่นใหม่ (polyfill) อยู่ที่ app/layout.tsx ← lib/legacy-polyfills.ts · คู่มือ docs/tv-mi-box-setup.md
 */
import type { Metadata, Viewport } from "next";

export const metadata: Metadata = { title: "TV", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#000000" };

const TV_LEGACY_CSS = "[data-tv-root] .inset-0{top:0;right:0;bottom:0;left:0}[data-tv-root] .inset-x-0{left:0;right:0}[data-tv-root] .inset-y-0{top:0;bottom:0}";

const TV_WATCHDOG = `(function(){
var errs=[],W=window,done=false,reloadT=null;
function add(t){if(t&&errs.length<5)errs.push(String(t).slice(0,180))}
W.addEventListener("error",function(e){add((e.message||"โหลดไฟล์ไม่ได้")+(e.filename?" @"+String(e.filename).split("/").pop().split("?")[0]:""))},true);
W.addEventListener("unhandledrejection",function(e){var r=e&&e.reason;add("Promise: "+(r&&r.message?r.message:r))});
function ver(){var m=navigator.userAgent.match(/Chrome\\/(\\d+)/);return m?+m[1]:0}
W.__tvReady=function(){done=true;if(reloadT)clearTimeout(reloadT);var b=document.getElementById("tv-fail");if(b&&b.parentNode)b.parentNode.removeChild(b)};
function show(){
 if(done||document.getElementById("tv-fail"))return;
 var v=ver(),old=v>0&&v<90,b=document.createElement("div");b.id="tv-fail";
 b.setAttribute("style","position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;background:#0f172a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-family:sans-serif;padding:4vw");
 var h=document.createElement("div");h.setAttribute("style","font-size:4.4vw;font-weight:600");h.textContent="เปิดจอทีวีไม่สำเร็จ";
 var p=document.createElement("div");p.setAttribute("style","font-size:2.3vw;margin-top:2vw;color:#cbd5e1;max-width:85vw");
 p.textContent=old?"เบราว์เซอร์ในกล่องรุ่นเก่า (Chrome "+v+") — ลองอัปเดต Android System WebView ใน Play Store แล้วถอดปลั๊กกล่องเสียบใหม่":"ระบบจะลองโหลดใหม่ให้เอง ถ้ายังไม่ขึ้นให้ถ่ายรูปจอนี้ส่งผู้ดูแล";
 var s=document.createElement("div");s.setAttribute("style","font-size:1.7vw;margin-top:3vw;color:#94a3b8");s.textContent="ลองใหม่เองใน 2 นาที · Chrome "+(v||"?")+" · จอ "+screen.width+"×"+screen.height;
 var e=document.createElement("div");e.setAttribute("style","font-size:1.3vw;margin-top:1.5vw;color:#64748b;max-width:90vw;word-break:break-all");e.textContent=errs.join(" | ");
 b.appendChild(h);b.appendChild(p);b.appendChild(s);b.appendChild(e);document.body.appendChild(b);
 reloadT=setTimeout(function(){location.reload()},120000);
}
setTimeout(show,25000);
})();`;

export default function TvLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-tv-root="">
      <style dangerouslySetInnerHTML={{ __html: TV_LEGACY_CSS }} />
      <script dangerouslySetInnerHTML={{ __html: TV_WATCHDOG }} />
      {children}
    </div>
  );
}

# ย้ายโดเมน ERP → isgtrading.com (เริ่ม 2026-12-01)

## สถานะ
- `https://isgtrading.com` ชี้ไป Vercel แล้ว (DNS ที่ Cloudflare: A `@` → `76.76.21.21`, CNAME `www` → `cname.vercel-dns.com`, ทั้งคู่ **DNS only**) · `www` พาไปโดเมนหลัก (308)
- ที่อยู่เดิม `https://erp-platform-playground.vercel.app` **ยังเปิดคู่กัน ห้ามปิด** จนกว่าทุกข้อด้านล่างจะเสร็จ

## โค้ด (ทำแล้ว)
- ที่อยู่เว็บทั้งหมดมาจากตัวกลาง `lib/app-url.ts` เท่านั้น — เทสต์ `lib/__tests__/app-url.test.ts` ฟ้องถ้ามีไฟล์เขียนที่อยู่เอง
  - `appBaseUrl()` = ลิงก์ที่ส่งออกไป (LINE / อีเมล / QR / ลิงก์ให้ AI) · ค่าเริ่ม `https://isgtrading.com` · ทับได้ด้วย env `NEXT_PUBLIC_APP_URL`
  - `platformOAuthBaseUrl()` = ที่อยู่ "พากลับหลังกดเชื่อมร้าน" Shopee / Lazada / Meta (+ หน้าปลายทางหลังเชื่อม TikTok) · ค่าเริ่ม = `https://isgtrading.com` (สลับ 2026-12-01 หลังเจ้าของแก้หน้าแอปครบ) · ย้อนกลับ: ตั้ง env `PLATFORM_OAUTH_BASE_URL=https://erp-platform-playground.vercel.app`
- ไม่ได้ย้าย (ตั้งใจ): `lib/perf-check.ts` (วัดความเร็วที่อยู่เดิมต่อ เส้นฐานไม่เพี้ยน — เป็น deployment เดียวกัน) · `workers/img/wrangler.toml` ORIGIN (ตัวเสิร์ฟรูปดึงรูปจากที่อยู่เดิมได้ตามปกติ)
- ล็อกอิน / ลืมรหัส / เชิญผู้ใช้ ใช้ที่อยู่ของหน้าที่เปิดอยู่ (window.location.origin) → ต้องเพิ่มที่อยู่ใหม่ใน Supabase (ข้อ 1)
- ประตู ERP ของ Claude/Codex (`/api/mcp`, OAuth) ใช้ที่อยู่ที่ต่อเข้ามา → ต่อได้ทั้งสองที่อยู่

## เช็กลิสต์ที่เจ้าของต้องทำ (ทำทีละข้อได้ ที่อยู่เดิมยังใช้ได้ระหว่างนี้)
1. ✅ (12-01) **Supabase** → Authentication → URL Configuration
   - Site URL = `https://isgtrading.com`
   - Redirect URLs เพิ่ม `https://isgtrading.com/**` (เก็บของเดิมไว้)
2. ✅ (12-01 webhook · LIFF เจ้าของทำ) **LINE Developers** — ทุกบอทคัดลอกลิงก์จากหน้า /admin/line (บอทเสริมมี ?bot=… ต่อท้าย ห้ามตัดทิ้ง) · — ทุกบอท: Messaging API → Webhook URL เปลี่ยนโดเมนเป็น `https://isgtrading.com/...` (path เดิม) → กด Verify · LIFF ทุกตัว: Endpoint URL เปลี่ยนโดเมน · LINE Login callback (ถ้ามี) เพิ่มที่อยู่ใหม่
3. ✅ **Shopee Open Platform** → แอป → Redirect URL Domain = `https://isgtrading.com`
4. ✅ **Lazada Open Platform** → แอป → Callback URL = `https://isgtrading.com/api/lazada/callback`
5. ✅ **TikTok Shop Partner Center** → แอป → Redirect URL เปลี่ยนโดเมน (อาจต้องรอตรวจ)
6. ✅ **Meta (Facebook) Developers** → Facebook Login → Valid OAuth Redirect URIs เพิ่ม `https://isgtrading.com/api/meta/oauth/callback`
7. ✅ (12-01 สลับค่าเริ่มในโค้ดแล้ว) หลังทำข้อ 3–6 ครบ → ตั้ง env Vercel `PLATFORM_OAUTH_BASE_URL=https://isgtrading.com` (หรือเปลี่ยนค่าเริ่มใน `lib/app-url.ts`) แล้วลองกดเชื่อมร้าน 1 ร้าน
8. **Google Cloud** (Drive/Gmail OAuth ถ้ามี) → Authorized redirect URIs เพิ่มที่อยู่ใหม่
9. **Claude / Codex** — ตัวเชื่อม ERP เดิมใช้ต่อได้ · ถ้าจะเปลี่ยน ใส่ `https://isgtrading.com/api/mcp`
10. แจ้งพนักงาน: ใช้ isgtrading.com · ล็อกอินใหม่ 1 ครั้ง · แอปบนมือถือติดตั้งใหม่ · กดอนุญาตแจ้งเตือนใหม่

## ปิดที่อยู่เดิม (ทีหลัง)
ทำเมื่อข้อ 1–9 ครบ และ log ไม่มีใครเข้าที่อยู่เดิมแล้ว — ลิงก์/QR เก่าที่พิมพ์ออกไปจะใช้ไม่ได้ ต้องถามเจ้าของก่อน

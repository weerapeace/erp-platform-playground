# ประตู ERP ให้ Claude / Codex (MCP)

> เจ้าของเลือก 2026-11-30: **แบบ ข** (ยืนยันในแชตแล้วบันทึกเลย) + ตั้งระดับตามตำแหน่ง/ยกเว้นรายคน + พนักงานต่างชาติ (ไทย+อังกฤษ+แปลกลับ) + ข้อเสนอ 1-10
> รอบ 2 (2026-11-30): **ล็อกอินด้วยบัญชี ERP (OAuth)** ให้แอป Claude เว็บ/มือถือ/Desktop + Claude Code/Codex — ทาง ก (ประตูล็อกอินของ ERP เอง) + ข้อเสนอ 1,2,3,5,6

## ใช้ทำอะไร

ให้คนสั่งงาน ERP จาก **Claude Code** หรือ **Codex** ได้โดยตรง เช่น พิมพ์ "ทำรายละเอียดสินค้า LY22"
→ AI หาสินค้า → ดึงข้อมูล + รูปมาดูเอง → เขียนชื่อ/แนะนำ/รายละเอียด (ไทย + อังกฤษ) → โชว์ "ของเดิม → ของใหม่" ในแชต
→ ผู้ใช้ตอบว่าบันทึก → ERP บันทึกตาม **ระดับของบัญชีนั้น**

- AI คิดเองด้วยแพ็กเกจ Claude/ChatGPT ของผู้ใช้ — **ไม่กินเครดิต AI (GPT) ของ ERP**
- แอป Claude บนเว็บ/มือถือ/Desktop (custom connector) = ล็อกอินด้วยบัญชี ERP (รอบ 2 · ดูหัวข้อ "แอป Claude" ด้านล่าง)

## ระดับ (ใครบันทึกได้แค่ไหน)

| ระดับ | ผล |
|---|---|
| บันทึกตรง (`direct`) | บันทึกลงสินค้าเลย · ค่าเดิมเก็บในประวัติเวอร์ชัน (ติดป้าย "แก้โดย Claude Code") · ย้อนทั้งรอบได้ |
| ร่าง (`draft`) | บันทึกได้แค่ร่าง (ตาราง `ai_drafts`) → กระดิ่งแจ้งหัวหน้า → หัวหน้าตรวจบนป๊อป Parent SKU |
| อ่านอย่างเดียว (`read`) | ดูข้อมูล/รูปได้ บันทึกไม่ได้ |
| ปิด (`off`) | สร้างรหัส/เรียกไม่ได้ |

- ค่าเริ่มต้น: แอดมิน/ผู้จัดการ = บันทึกตรง · พนักงาน/ฝ่ายออกแบบ/ผู้จัดซื้อ = ร่าง · ผู้ชม = อ่าน · ตำแหน่งใหม่ที่ไม่ได้ตั้ง = ร่าง
- ตั้งได้ที่ `/admin/mcp` (หน้าแอดมิน · แท็บ "ใครทำได้แค่ไหน" — ย้ายจากท้ายหน้า `/account/ai-connect` 2026-12-10) (สิทธิ์ `ai_connect.manage`) · ยกเว้นรายคนชนะตำแหน่ง
- **ตัดลงตามสิทธิ์จริงเสมอ**: ไม่มี `products.edit` = อ่านอย่างเดียว · ไม่มี `products.view` = ปิด · รหัสแบบ "อ่านอย่างเดียว" = อ่านอย่างเดียว
- **ERP เป็นคนตัดสิน** — AI สั่ง "บันทึกตรง" ก็ไม่มีผล ถ้าบัญชีเป็นร่าง ระบบเก็บเป็นร่างอยู่ดี

## พนักงานต่างชาติ (อ่านไทยไม่ออก)

ตั้ง "ภาษาที่คุยกับ AI" = **English** หรือ **မြန်မာ (พม่า)** (ตั้งเองที่หน้า หรือแอดมินตั้งรายคน · ค่าใน `ui_config.ai_connect_settings.users[id].lang` = `th`/`en`/`my`)
- AI ตอบตาม "ภาษาที่ผู้ใช้พิมพ์มา" — พนักงานพม่าพิมพ์พม่า/อังกฤษสลับกันในแชตเดียวได้ · กำกวม = ใช้ภาษาที่ตั้งไว้
- บรรทัด `Meaning:` ใต้ช่องไทยเขียนเป็นภาษาที่ผู้ใช้กำลังใช้ (อังกฤษหรือพม่า) · ข้อความระบบ (กระดิ่งส่งกลับ ฯลฯ) ใช้อังกฤษสำหรับ en/my
- สินค้ายังเก็บแค่ไทย + อังกฤษ (ไม่มีภาษาพม่าในสินค้า) · ร่างจด `lang` = ภาษาที่คนสั่งใช้ (migration `202612301600_ai_connect_burmese`)

แบบ English:
- AI คุยภาษาอังกฤษ · ยังเขียนช่องไทยเป็นหลัก + ช่องอังกฤษคู่กัน
- ใต้ช่องไทยทุกช่อง AI แปลกลับเป็นอังกฤษ (`Meaning: …`) ให้พนักงานเช็กว่าพูดถูกเรื่อง → ส่งมากับร่าง (`meanings`) ให้หัวหน้าเห็นด้วย
- ข้อจำกัด: คำแปลกลับเช็ก "ความหมาย" ได้ แต่เช็กว่าภาษาไทยสละสลวยไม่ได้ → ควรให้บัญชีพนักงานต่างชาติเป็น "ร่าง" ให้คนไทยตรวจ

## แอป Claude (เว็บ · มือถือ · Desktop) — ล็อกอินด้วยบัญชี ERP (รอบ 2)

**วิธีเพิ่ม (ทำครั้งเดียวต่อคน):**
1. เปิด **claude.ai บนคอม** (หรือแอป Claude Desktop) → **Settings → Connectors → Add custom connector**
2. ชื่อ: `ERP` · ลิงก์: `https://erp-platform-playground.vercel.app/api/mcp` → **Add**
3. กด **Connect** → หน้า ERP เด้งขึ้น "ให้ แอป Claude เข้าถึง ERP ของคุณ" → ล็อกอิน (ถ้ายังไม่ได้ล็อกอิน) → กด **อนุญาต**
   (ติ๊ก "ให้ดูอย่างเดียว" ได้ ถ้าไม่อยากให้บันทึก)
4. แอปมือถือ: เพิ่มบนเว็บ/Desktop ครั้งเดียว แล้วใช้ในแอป Claude มือถือได้เลย (บัญชี Claude เดียวกัน · เอกสาร Anthropic ยังไม่ยืนยันว่าเพิ่มจากมือถือได้)
5. ในแชต เปิดใช้ ERP จากเมนูเครื่องมือ แล้วสั่ง "ทำรายละเอียดสินค้า LY22"

- แต่ละคนล็อกอินด้วยบัญชีตัวเอง → ระดับ/ภาษา/ร่าง/ประวัติ/จำกัด 60 ครั้ง/นาที **เหมือนรหัสส่วนตัวทุกอย่าง**
- **Claude Code / Codex** ก็ล็อกอินแบบนี้ได้ (ไม่ต้องคัดลอกรหัส): `claude mcp add --transport http erp <ลิงก์> --scope user` → `/mcp` → Authenticate · Codex: ใส่ `[mcp_servers.erp] url = "<ลิงก์>"` แล้ว `codex mcp login erp` · รหัสส่วนตัวแบบเดิมยังใช้ได้
- Team/Enterprise: เจ้าขององค์กร Claude เพิ่ม connector ให้ทั้งองค์กรได้ (Organization settings → Connectors) แล้วแต่ละคนกด Connect ล็อกอินเอง
- จัดการ: `/account/ai-connect` ส่วน **แอป Claude ที่เชื่อมต่อ** → แก้ชื่อ · สลับ "ดูอย่างเดียว" (มีปุ่มย้อนกลับ) · เพิกถอน · แอดมินเห็น/เพิกถอนของทุกคนที่ `/admin/mcp` แท็บ "การเชื่อมต่อ"
- ไม่ได้ใช้ **90 วัน หลุดเอง** (กด Connect ใหม่ในแอป) · กุญแจใช้งานอายุ 1 ชม. แอปต่ออายุเองเงียบ ๆ

## ChatGPT — ล็อกอินด้วยบัญชี ERP (2026-12-06 · อัปเดตตามเอกสาร OpenAI 2026-12-07)

**ใครใช้ได้:** ChatGPT แพ็ก Plus · Pro · Business · Enterprise · Edu · แพ็กฟรีเพิ่มไม่ได้ · **เพิ่มได้จากเว็บ chatgpt.com เท่านั้น** (เพิ่มแล้วใช้บนแอปมือถือได้)
- เอกสาร OpenAI (ธ.ค. 2026): เครื่องมือที่ **บันทึกข้อมูล** รองรับเป็นทางการใน Business/Enterprise/Edu · แพ็กส่วนตัวอาจได้แค่อ่าน — แต่บัญชีเจ้าของใช้เครื่องมือบันทึกได้จริงแล้ว (ส่งขึ้นร้าน 9 ครั้ง 2026-12-07) · OpenAI เปลี่ยนเงื่อนไขบ่อย
- แพ็ก Business/Enterprise: ปกติให้แอดมินองค์กร ChatGPT เปิดให้ก่อน (Workspace settings)
- ชื่อเมนูเปลี่ยนบ่อย: Connectors → Apps → **Plugins** · ไม่ต้องเปิด Developer mode แล้ว (ถ้าไม่เห็นปุ่ม + ค่อยเปิด)

**วิธีเพิ่ม (ทำครั้งเดียวต่อคน · บนคอม):**
1. เปิด **chatgpt.com** → ตั้งค่า → **Plugins** (เดิม Apps / Connectors) — ถ้าไม่เห็นปุ่ม **+** ให้เปิด **Developer mode** ใน Advanced settings ก่อน
2. กดปุ่ม **+** → **Add custom MCP server** (บางบัญชีชื่อปุ่ม "Create" / "Create MCP App")
3. ชื่อ: `ERP` · Server URL: `https://isgtrading.com/api/mcp` · Authentication: **OAuth** · ช่อง Client ID/Secret **เว้นว่าง** (ChatGPT ลงทะเบียนเอง)
4. ติ๊ก **I understand and want to continue** → **Create** → หน้า ERP เด้งขึ้น "ให้ ChatGPT เข้าถึง ERP ของคุณ" → ล็อกอิน → กด **อนุญาต**
5. ในแชต พิมพ์ `@ERP` (หรือกด + → เลือก ERP) แล้วสั่ง "ใครล็อกอินอยู่" → ChatGPT เรียก `whoami` → ตอบชื่อเรา = เชื่อมสำเร็จ
- ChatGPT จะถามยืนยันก่อนใช้เครื่องมือที่บันทึกข้อมูล (ตั้งได้ในหน้าแอปของ ChatGPT) · ERP ยังมีด่าน "แสดงตัวอย่างก่อน + ยืนยัน" ของตัวเองเหมือนเดิม
- ChatGPT ได้คำตอบเป็น **ข้อความธรรมดา** (กล่องแกลเลอรี/กล่องติ๊กในแชตทำไว้ให้แอป Claude เท่านั้น — `showsMcpApps` ใน `lib/mcp/app-resources.ts` ถอด `_meta.ui` + ไม่ประกาศ resources ให้ตัวอื่น · `structuredContent` ตัดใน `runTool` อยู่แล้ว)
- จัดการ/เพิกถอน: `/account/ai-connect` ส่วน **แอป AI ที่เชื่อมต่อ** (ป้ายสีเขียว "ChatGPT") เหมือนของ Claude ทุกอย่าง · คู่มือทีละขั้นอยู่แท็บ **ChatGPT** ในส่วนเดียวกัน (กล่องเตือนแพ็ก + ปุ่มคัดลอกคำทดสอบ)
- ไม่ต้องมีเครื่องมือ `search`/`fetch` (เอกสาร OpenAI: custom MCP server ใน Developer mode ไม่บังคับ · บังคับเฉพาะถ้าจะเป็นแหล่ง "company knowledge")
- **เพิ่ม/เปลี่ยนเครื่องมือแล้ว** ChatGPT ไม่เห็นเอง → ตั้งค่า → Plugins → ERP → **Refresh** (Claude: เปิดแชตใหม่) · ChatGPT จำ "อนุญาต" ได้แค่ในแชตนั้น — แชตใหม่ถามใหม่
- ข้อจำกัดที่รู้ (OpenAI): เรียกเครื่องมือนานเกิน ~60 วิ = หลุด · รูปภาพในผลลัพธ์ไม่เสถียร (ERP ส่งเป็นลิงก์) · ผลลัพธ์ JSON ที่มีช่องชื่อ `content` ซ้อนอยู่ บางครั้งกลายเป็น `{}` — ตั้งชื่อช่องอื่น · บน Android อาจไม่ให้ใช้เครื่องมือที่ลบ/แก้ข้อมูล
- ChatGPT เรียก `whoami` ก่อนทุกแชตใหม่ (ดูจากประวัติจริง 2026-12-07) — ย่อหน้าแรกของคำสั่งเซิร์ฟเวอร์ (512 ตัวอักษร) ต้องอ่านจบในตัว

## ระดับต่อแอป AI (2026-12-07 · สเปกภาคผนวก 2)

ผู้ดูแลตั้งได้ว่า **แต่ละแอป** ทำอะไรใน ERP ได้ — `/admin/mcp` แท็บ **แอป AI**
- ระดับ: **เต็ม** (ตามระดับ/สิทธิ์ของคน) · **อ่าน + ร่าง** (อ่านได้ทุกอย่าง · บันทึกได้แค่งานที่ต้องมีคนตรวจก่อนมีผล) · **อ่านอย่างเดียว** · **ปิด** (เรียก ERP ไม่ได้เลย)
- ค่าเริ่ม: **ChatGPT = อ่าน + ร่าง** จนกว่าเจ้าของสลับเป็นเต็ม (ลองครบเช็กลิสต์ `docs/mcp-client-testing.md` ก่อน) · แอปอื่น = เต็ม
- ระดับจริง = **ต่ำสุดของ "แอป" กับ "คน"** (`effectiveMode(..., client)`) · เก็บใน ui_config `ai_connect_settings.clients`
- ประตูบังคับเอง (`runTool` ใน `lib/mcp/erp-tools-server.ts`): เครื่องมือแบ่ง **อ่าน / ร่าง / เขียนจริง** ใน `lib/mcp/tool-access.ts`
  - อ่าน = `annotations.readOnlyHint: true` หรือ op ใน `READ_OPS` (เช่น manage_product_images op=list)
  - ร่าง = รายชื่อ `DRAFT_TOOLS` (ข้อความ/ช่องสินค้า → ร่างรอตรวจ · เตรียมร่างลงร้าน · ร่างใบเสนอราคา/PO · ขอแก้ BOM · จำ/ลืม · ส่งเข้าไลน์ตัวเอง · ย้อนเฉพาะร่าง)
  - **เครื่องมือใหม่ที่ไม่ได้จัดกลุ่ม = เขียนจริง → ถูกปิดสำหรับแอปที่จำกัด** (ปลอดภัยไว้ก่อน) — เครื่องมืออ่านให้ใส่ `readOnlyHint: true` · เครื่องมือร่างให้เพิ่มใน `DRAFT_TOOLS`
- ถูกปิด → ผลลัพธ์ JSON `error: "blocked_by_client_policy"` + `say` + `erp_link` (ทำเองในหน้า ERP) + `settings_link` · คำสั่งเซิร์ฟเวอร์บอก AI ว่าห้ามลองเครื่องมืออื่นทำแทน · `whoami.client_policy` บอกระดับ + รายชื่อที่ถูกปิด
- `undo_last` ของแอปที่จำกัด ย้อนได้เฉพาะร่าง/ความจำ (`UNDO_ACTIONS_LIMITED`) — ย้อนงานจริงของแอปอื่นไม่ได้
- ทุกการเรียกลง audit `ai_connect.tool` พร้อม `client` · `client_policy` · `access` · `blocked` → ตัวเลขใต้แต่ละแอปในหน้าตั้งค่า (ใช้ล่าสุด · เรียก 7 วัน · ถูกปฏิเสธ) · ทุก writeAudit ในเครื่องมือมี `via: viaLabel(ctx.token.client)` (เทสต์ `mcp-client-policy.test.ts` ตรวจ)
- พนักงานเห็นป้าย "ตอนนี้ ChatGPT: อ่าน + ร่าง (ผู้ดูแลตั้ง)" ในแท็บวิธีเพิ่มแอป + ในรายการการเชื่อมต่อ
- ตั้งเป็น "ปิด" → ประตูตอบ 403 ทันที (ไม่ต้องเพิกถอนรหัส) · บันทึกการตั้งค่ามีปุ่มย้อนกลับ 8 วิ · ลง audit `ai_connect.settings` (`client:<แอป>`)

## ปิดเครื่องมือรายตัว (2026-12-10 · แท็บ "เครื่องมือ" ในหน้า /admin/mcp)
- คอมโพเนนต์ `AiConnectToolsPanel` (`components/ai-connect/tools-panel.tsx` · ไม่รับ props) + API `GET|PATCH /api/ai-connect/tools` (สิทธิ์ `ai_connect.manage`)
- รายการอ่านจาก `ALL_TOOLS` ในโค้ดทุกครั้ง + คำอธิบายไทยจาก `CLAUDE_TOOL_INFO` + กลุ่มจาก `toolAccess` · ค้นหา · กรอง อ่าน/ร่าง/เขียนจริง/ปิดอยู่ (ScrollTabs) · ป้ายบอกแอปที่ระดับตอนนี้ใช้ไม่ได้อยู่แล้ว
- เก็บที่ `ai_connect_settings.disabledTools` (ค่าเริ่ม = ว่าง) · `NEVER_DISABLE_TOOLS` = whoami ปิดไม่ได้ · PUT ของ `/api/ai-connect/settings` ไม่แตะช่องนี้ (กันหน้าที่เปิดค้างเขียนทับ)
- บังคับที่ประตู: `runTool` ปฏิเสธ `error: "blocked_by_admin"` (ชนะระดับแอป · audit `blocked: "admin"`) · `tools/list` ซ่อนตัวที่ปิด (`visibleTools`) — แอปที่จำรายการเดิมต้องกด Refresh ถึงจะหายจากรายการ แต่เรียกไม่ได้ทันที
- ปิด/เปิดลง audit `ai_connect.tools` (`changes` = `tool:<ชื่อ>` เปิด→ปิด) · หน้าจอมี toast ย้อนกลับ + ปุ่ม "เปิดกลับทั้งหมด" (ถามยืนยัน) · เทสต์ `mcp-admin-disabled-tools.test.ts`

## ประวัติการเรียก (2026-12-10 · แท็บในหน้า /admin/mcp)

- คอมโพเนนต์ `AiConnectCallLogPanel` (`components/ai-connect/call-log-panel.tsx` · ไม่รับ props) + API `GET /api/ai-connect/calls` (สิทธิ์ `ai_connect.manage`)
- อ่านแถว audit `ai_connect.tool` ที่ประตูเขียนไว้ (อ่านอย่างเดียว · ไม่มีปุ่มลบ) — เวลา · คน · แอป (ToneChip `CLIENT_TONE`) · เครื่องมือ (ป้ายจาก `CLAUDE_TOOL_INFO`) · สินค้า/เป้าหมาย (จาก `metadata.args` ย่อ) · ผล สำเร็จ/ถูกปฏิเสธ (`blocked`)/ผิดพลาด (`ok:false`)
- กรอง: แอป (ด้วย `metadata.via` — แถวก่อน 2026-12-07 ไม่มี `client`) · คน · เครื่องมือ · ผล · ช่วงวันที่ (เวลาไทย · ค่าเริ่ม 7 วัน) · แบ่งหน้าฝั่งเซิร์ฟเวอร์ (Pager · ≤100/หน้า) · มือถือ = การ์ด · กดแถวกางดูค่าที่ส่งมา
- ความเร็ว: กรอง entity_type+created_at (index) · metadata แถวละ ~200 ไบต์ จึงดึงทั้งก้อน

## สัญญาชื่อเครื่องมือ (กันแอปที่จำชื่อเดิมพัง)

- `lib/mcp/tool-contract.json` ล็อกชื่อเครื่องมือ + ชื่อพารามิเตอร์ + ค่า enum · เทสต์ `lib/__tests__/mcp-tool-contract.test.ts`
- ล้มเมื่อ: ลบ/เปลี่ยนชื่อเครื่องมือ · ลบ/เปลี่ยนชื่อพารามิเตอร์ · เพิ่มพารามิเตอร์ **บังคับ** ให้เครื่องมือเดิม · ตัดค่า enum · คำอธิบายเอ่ยชื่อแอป AI (Claude/ChatGPT…) — ต้องเขียนให้โมเดลไหนอ่านก็ได้
- ผ่าน: เพิ่มเครื่องมือใหม่ (แจ้งเตือนให้ล็อก) · เพิ่มพารามิเตอร์ไม่บังคับ · เพิ่มค่า enum
- ตั้งใจเปลี่ยน/ล็อกเครื่องมือใหม่ → `npm run mcp:contract` แล้ว commit ไฟล์ JSON ไปด้วย (และบอกผู้ใช้ ChatGPT ให้กด Refresh)

**เบื้องหลัง (คนดูแลระบบ):**
- ลิงก์ส่งกลับที่รับ: `https://chatgpt.com/connector_platform_oauth_redirect` (ตรงตัว) + `https://chatgpt.com/connector/oauth/{callback_id}` (แบบสำรอง รหัสตัวอักษร/ตัวเลข/_-) — `CHATGPT_CALLBACKS` / `isChatgptCallback` ใน `lib/ai-connect-oauth.ts` · ไม่ใช้ wildcard โดเมน
- ประตูล็อกอินประกาศ `authorization_response_iss_parameter_supported: true` (RFC 9207) → ChatGPT เลือกลิงก์ตายตัว · ทุกลิงก์ส่งกลับมี `iss` = issuer อยู่แล้ว
- ChatGPT ส่ง `resource=<เว็บ>/api/mcp` ทั้งตอนขออนุญาต/แลกกุญแจ (ตรวจด้วย `resourceOk`) · PKCE S256 · ลงทะเบียนอัตโนมัติ (DCR) — ยังไม่รองรับ CIMD
- ชนิดแอป `chatgpt` (migration `202701070200_ai_connect_chatgpt_client.sql` ขยาย check ของ `erp_oauth_clients.kind` + `erp_api_tokens.client`) · รหัสส่วนตัว (erp_pat_) เลือก ChatGPT ไม่ได้ เพราะ ChatGPT ไม่รับกุญแจแบบนี้
- เอกสาร: developers.openai.com/apps-sdk/build/auth · developers.openai.com/api/docs/guides/developer-mode

**ทำงานยังไง (สำหรับคนดูแลระบบ):**

| ขั้น | ที่อยู่ | หมายเหตุ |
|---|---|---|
| 1 | `POST /api/mcp` ไม่มีกุญแจ → **401** + `WWW-Authenticate: Bearer resource_metadata="<เว็บ>/.well-known/oauth-protected-resource"` | ต้อง 401 เท่านั้น แอปถึงพาไปล็อกอิน |
| 2 | `/.well-known/oauth-protected-resource` (RFC 9728) · `/.well-known/oauth-authorization-server` (RFC 8414) | rewrite ใน `next.config.ts` → `app/api/oauth/well-known/*` |
| 3 | `POST /api/oauth/register` (DCR · RFC 7591) | รับเฉพาะ `https://claude.ai/api/mcp/auth_callback` (+claude.com) · ChatGPT (`chatgpt.com/connector_platform_oauth_redirect` + `/connector/oauth/{id}`) และ `http://localhost|127.0.0.1` · ไม่ออก secret · 30 ครั้ง/ชม./IP |
| 4 | `/auth/authorize` (หน้าอนุญาต) ↔ `/api/oauth/authorize` | ยังไม่ล็อกอิน → `/login?next=` · PKCE S256 บังคับ · โชว์ระดับ+ภาษา · ติ๊กดูอย่างเดียว · รหัสอนุญาต 10 นาที ใช้ครั้งเดียว |
| 5 | `POST /api/oauth/token` (form-urlencoded) | `authorization_code` → กุญแจ `erp_oat_` (1 ชม.) + `erp_ort_` · `refresh_token` → คู่ใหม่ ตัวเก่าใช้ไม่ได้ทันที · ผิด = `invalid_grant` |

- การเชื่อมต่อ 1 ครั้ง = **แถวหนึ่งใน `erp_api_tokens`** (`oauth_client_id` มีค่า · `client` = claude_app/claude_code/codex/chatgpt) → `authenticateAiConnect` ตัวเดิมตรวจ (รับทั้ง `erp_pat_` และ `erp_oat_`)
- สูงสุด 10 การเชื่อมต่อ/คน (เกิน = ถอดอันที่ไม่ได้ใช้นานสุด) · นับแยกจากรหัสส่วนตัว 10 ตัว
- audit: `ai_connect.oauth_grant` (อนุญาต) · `ai_connect.token_scope` (สลับดูอย่างเดียว) · `ai_connect.token_revoke` · `ai_connect.tool` (ทุกการเรียกเครื่องมือ เหมือนเดิม)
- ข้อจำกัด: ถ้าแอปต่ออายุแล้วไม่ได้รับคำตอบ (เน็ตหลุดพอดี) กุญแจต่ออายุตัวเก่าจะใช้ไม่ได้ → ต้องกด Connect ใหม่ · ยังไม่รองรับ CIMD (แอปจะใช้การลงทะเบียนอัตโนมัติแทน)
- โค้ด: `lib/ai-connect-oauth.ts` (กติกา pure + เทสต์ `lib/__tests__/ai-connect-oauth.test.ts`) · `lib/ai-connect-oauth-server.ts` · `app/api/oauth/*` · `app/auth/authorize/page.tsx` · `components/ai-connect/claude-connections.tsx` · migration `202612301500_ai_connect_oauth.sql`

## ตั้งค่า (เจ้าของ/พนักงานทำเอง)

1. เปิด ERP → เมนูบัญชี → **เชื่อมต่อ Claude / Codex** (`/account/ai-connect`)
2. สร้างรหัส (ตั้งชื่อ · ใช้กับ Claude Code/Codex · ทำได้แค่ไหน · อายุ 30-365 วัน) → **รหัสโชว์ครั้งเดียว** + คำสั่งให้กดคัดลอก
3. **Claude Code**: วางในเทอร์มินัลครั้งเดียว
   ```
   claude mcp add --transport http erp https://erp-platform-playground.vercel.app/api/mcp --scope user --header "Authorization: Bearer erp_pat_…"
   ```
   แล้วพิมพ์ `/mcp` ใน Claude Code ดูว่า `erp` ขึ้น
4. **Codex**: `setx ERP_MCP_TOKEN "erp_pat_…"` (PowerShell ครั้งเดียว) แล้วเพิ่มใน `~/.codex/config.toml`
   ```toml
   [mcp_servers.erp]
   url = "https://erp-platform-playground.vercel.app/api/mcp"
   bearer_token_env_var = "ERP_MCP_TOKEN"
   ```

## เครื่องมือ (รอบ 1)

| เครื่องมือ | ทำอะไร | สิทธิ์ |
|---|---|---|
| `whoami` | ชื่อ · ตำแหน่ง · ภาษา · ระดับบันทึก | — |
| `find_products` | ค้นจากรหัส/ชื่อ · หรือ `missing_description_only` = สินค้าที่ยังไม่มีรายละเอียดไทย (ทำหลายตัวต่อกัน) | products.view |
| `get_product` | ข้อความปัจจุบัน 6 ช่อง · แบรนด์ + การ์ดแบรนด์ · Collection · แท็ก · สี/ไซซ์/ช่วงราคา · **SKU ลูกทุกตัว (รหัส+สี — ส่งเสมอแม้สียังว่าง)** · ขนาด · **ช่องสเปกทุกช่อง (ค่า หรือ null = ว่างใน ERP · `empty_in_erp` บอกชัดว่าไม่ใช่ดึงไม่ได้)** · คำสั่งการเขียนของเจ้าของ (รวม+รายช่อง) · กฎตามประเภท · ตัวอย่างชอบ/ไม่ชอบ (ความจำ AI) · ร่างที่ค้าง + ข้อความหัวหน้า | products.view (+ซ่อนช่องตามสิทธิ์ระดับฟิลด์ · ราคาซ่อนถ้าไม่มีสิทธิ์เห็น) |
| `get_product_images` | รูปปก → แกลเลอรี "รูปภาพเพิ่มเติม" → รูปรายละเอียด/สเปค → รูป SKU ลูก (ทีละ ≤10 · ย่อ 1024px JPEG) · ติดชนิดทุกรูป (gallery 3/7 · SKU KC-01) + บอกจำนวนทั้งหมด · `offset` = หน้าถัดไป · `kinds` = เอาเฉพาะชนิด · ของกลาง `loadParentImages` (lib/product-image-keys — ปุ่ม AI ใน ERP ใช้ตัวเดียวกัน) | products.view |
| `save_product_text` | บันทึกตามระดับ · ต้อง `user_confirmed=true` · รับเฉพาะ 6 ช่องข้อความ | products.edit + ระดับ draft/direct |
| `list_my_drafts` | ร่างของฉัน + ข้อความที่หัวหน้าส่งกลับ | — |

ช่องที่เขียนได้: `name_th` `introduction` `description` `name_en` `introduction_en` `english_description`
**ห้าม** `platform_description` / `size_summary` — ระบบคำนวณเองหลังบันทึก (`syncComputedAfterSave`)

## เครื่องมือรอบ 3 — งาน WIP + ความพร้อมสินค้า (เจ้าของเลือก 2026-11-30: เกินกำหนดก่อน + ข้อ 1-4)

ตัวอย่างคำสั่ง: "เช็คให้หน่อยว่างานทั้งหมดมีอะไรบ้าง โชว์ที่กำลังทำอยู่" → เลือกงาน → ดูว่าขาดอะไร → AI เติมที่เติมได้ · ถามพร้อมตัวเลือกที่เติมเองไม่ได้

| เครื่องมือ | ทำอะไร | สิทธิ์ |
|---|---|---|
| `list_tasks` | งาน WIP (รอคิว/พร้อมทำ/กำลังทำ — กฎเดียวกับบอร์ด) เรียงเกินกำหนดก่อน · ตัวเลขทุกสถานะที่ยังไม่ปิด · คนที่ไม่ใช่แอดมินเห็น "งานของฉัน" ก่อน (`scope`) | tasks.view |
| `get_task_readiness` | ข้อเช็กเดียวกับการ์ด (`lib/task-readiness` · ไม่นับข้อลงร้าน) + แผนต่อข้อ: `ai_fill` (เช่น แปลชื่อสี) · `ask_options` (หมวด/รับประกัน + ตัวเลือกแนะนำ) · `read_photos_or_ask` (ขนาด) · `ask_number` (น้ำหนัก) · `write_text` (รายละเอียด) · `cannot` (รูป/ราคา/SKU → ลิงก์) · อัปเดตคะแนนบนการ์ด | tasks.view + products.view |
| `get_field_options` | ตัวเลือกจริง: หมวดหมู่ (ชื่อเต็มแบบมีกลุ่ม + จำนวนสินค้าที่ใช้) · หมวดกลางสำหรับลงขาย (`platform_category`) · รับประกัน (ทะเบียน field กลาง) · Parcel Size · Size Description · Special Description · สินค้าสลักชื่อ | — |
| `save_product_fields` | บันทึกหมวด · หมวดกลางสำหรับลงขาย · รับประกัน · ขนาด · น้ำหนัก · ความสูงหูหิ้ว · ความยาวสาย · สายปรับยาวได้ถึง · Custom Size · Show น้ำหนัก · สินค้าสลักชื่อ · Parcel Size · Size/Special Description · สี SKU (`color_th` / `color`) ตามระดับ (ตรง/ร่าง) · ส่ง `task` = คะแนนการ์ดอัปเดต (เช่น 4/8 → 7/8) | products.edit + ระดับ |

- ตัวเลือกบันทึกได้เฉพาะค่าในรายการ (`checkOptionValues`) · ตัวเลข > 0 ไม่เกินเพดาน · ขนาด/น้ำหนักห้ามเดา (อ่านจากรูปสเปคหรือถาม)
- ⚠️ ข้อมูลหมวดหมู่มีชื่อซ้ำคนละกลุ่ม (เช่น "เข็มขัด" 2 หมวด ใช้จริงตัวเดียว) → เครื่องมือโชว์ `display_name` + จำนวนสินค้าที่ใช้ ให้คนเลือกถูก
- ชื่อสีต้องแก้ = ว่าง · ช่องอังกฤษเป็นภาษาไทย · ช่องไทยไม่มีตัวไทย (กฎเดียวกับข้อเช็กการ์ด) · `color_platform_th/en` ระบบคำนวณเอง
- บันทึกตรง = `saveProductFields` รอบเดียวทั้ง Parent + SKU → ประวัติเวอร์ชันติดป้ายรอบเดียวกัน → "ย้อนทั้งรอบ" ย้อนทั้ง Parent และสี SKU ของรอบนั้น (ตรวจว่า SKU เป็นลูกของสินค้านั้น)
- ช่องหมวด/รับประกัน/ขนาด/น้ำหนัก/สี จดเวอร์ชัน "เฉพาะตอน AI แก้" (`AI_VERSIONED_EXTRA` ใน lib/record-versions) — ปุ่มบันทึกปกติยังไม่จด
- ร่าง: คีย์ช่อง Parent หรือ `sku:<id>:color` (`skuKey` / `parseSkuKey`) · กล่องตรวจร่างโชว์รหัส SKU + ชื่อหมวดเต็ม · หมวด/รับประกันแก้ก่อนใช้ในกล่องไม่ได้ (เอาติ๊กออกแล้วไปเลือกในฟอร์ม)

## งานที่ Claude ทำได้ (รอบ 5 · เจ้าของเลือก 2026-11-30: แบบ A + ข้อเสนอ 1 2 3 4 6)

หน้า `/account/ai-connect` แท็บ **งานที่ Claude ทำได้** (`?tab=jobs`) — ดูได้ทุกคน · แก้ได้เฉพาะ `ai_connect.manage`

- 1 งาน = ชื่อ + **คำสั่งลัด** (เช่น "ทำรายละเอียด") + คำอธิบาย + **ชุดแม่แบบ (Theme)** ตัวเดียวกับปุ่ม AI ใน ERP (`ui_config` `ai_desc_templates` · ว่าง = ตามแบรนด์)
- ทุกช่องที่ประตูเขียนได้ (ข้อความ 6 · สเปก/ตัวเลือก 16 · สี SKU ลูก 2) ตั้ง 3 แบบ: **เขียนให้** / **ถามก่อน** / **ไม่แตะ** (กดป้ายสลับ · ตั้งทั้งกลุ่มได้)
- **ช่องที่มีค่าอยู่แล้ว**: เติมเฉพาะช่องว่าง (ค่าเริ่ม) / ถามก่อนทับ / เขียนทับได้
- **ตั้งต่างตามแบรนด์ / ประเภทสินค้า** (`erp_ai_product_rules`) — ช่องที่ไม่ตั้ง = ตามงานหลัก · ประเภทสินค้าชนะแบรนด์
- งานตั้งต้น 3 งาน: ทำรายละเอียดสินค้า · เติมสเปกจากรูป · แปลเป็นอังกฤษ (แก้/ลบได้)
- ฝั่ง Claude: `whoami.jobs` บอกรายชื่องาน + คำสั่งลัด → ผู้ใช้พิมพ์ "ทำรายละเอียด KCPB018" → Claude เรียก **`start_job`** → ได้แผนช่อง (write / ask_user_first / do_not_touch) + Theme + ลำดับการทำ
- **กล่องติ๊กในแชต** (MCP Apps · `ui://erp/job-checklist` · `lib/mcp/job-checklist-view.ts`): แอป Claude เว็บ/Desktop โชว์กล่องให้ติ๊กช่อง → กด "เริ่มทำ N ช่อง" = ส่งข้อความเข้าแชตแทนผู้ใช้ (ลงท้าย `[fields: …]`) · แอปที่ไม่รองรับ Claude ถามเป็นรายการเลขแทน
- แก้ได้ทุกช่อง · บันทึกแล้วมี "ย้อนกลับ" มุมจอ + **ประวัติ** 20 ครั้ง (ย้อนไปค่าไหนก็ได้) · ลบ = ถังขยะ กู้คืนได้ · ลบถาวรเฉพาะจากถังขยะ (มีหน้ายืนยัน) · ทุกการแก้ลง audit `ai_connect.job_*` (changes)
- ⚠️ "ไม่แตะ" เป็นคำสั่งให้ AI (ผ่านแผน) — ทางบันทึกยังไม่บล็อกตามงาน (สิทธิ์ช่อง/ระดับบันทึกยังบังคับที่เซิร์ฟเวอร์เหมือนเดิม)

| ไฟล์ | หน้าที่ |
|---|---|
| `lib/ai-connect-jobs.ts` | กติกา pure: ช่อง · สถานะ · ตั้งต่าง · แผนช่อง · หางานจากคำสั่งลัด |
| `lib/ai-connect-jobs-server.ts` | โหลดงาน · Theme · แผนช่องของสินค้าชิ้นหนึ่ง |
| `lib/mcp/erp-job-tools-server.ts` | เครื่องมือ `start_job` |
| `lib/mcp/app-resources.ts` · `lib/mcp/job-checklist-view.ts` | กล่องในแชต (resources/list · resources/read) |
| `app/api/ai-connect/jobs/route.ts` | API หน้าตั้งค่า (GET/POST/PUT/PATCH archive·restore·revert·move/DELETE) |
| `components/ai-connect/jobs-panel.tsx` | แท็บหน้าตั้งค่า |
| `supabase/migrations/202612301700_ai_connect_jobs.sql` | ตาราง `erp_ai_connect_jobs` + งานตั้งต้น 3 งาน |

## รอบ 6 — รายงาน Patty (2026-11-30 · เจ้าของสั่ง "ทำ A แล้วต่อ B")

**A แก้ของเดิม**
- `find_products`: ทุกแถวมี `erp_link` · ค้นรหัส SKU ลูกได้ (คำเดียวที่มีตัวเลข → ค้น `skus_v2.code` → คืนสินค้าแม่ + `matched_child_sku`) — แก้ที่ของกลาง `lib/parent-sku-search-server` (ผู้ช่วย LINE ได้ด้วย)
- `list_tasks`: เช็กความพร้อมสดของงานที่โชว์ (ตัวเดียวกับการ์ด · จดผลกลับลงงาน ทีละ 5) → จัดกลุ่ม เกือบเสร็จ / ครึ่งทาง / ขาดเยอะ / ยังไม่เช็ก เรียงใกล้เสร็จก่อน · แต่ละแถวมี "ขาดอะไร" 1 บรรทัด · `scope=mine` ไม่มีงาน → แสดงทั้งบอร์ด + บอกเหตุผล
- **กล่องแกลเลอรีรูปในแชต** (MCP Apps `ui://erp/photo-gallery` · `lib/mcp/photo-gallery-view.ts` · เจ้าของเลือกข้อ 1 2 3 5): แท็บแยกชนิดรูป · กดขยาย + เลื่อนซ้าย/ขวา (ปุ่ม/ลูกศร) · ปุ่ม "เปิดในหน้า ERP" + "เปิดรูปเต็ม" (ui/open-link) · โชว์เองทุกครั้งที่เรียก `get_product_images` / `get_design_sheet` / `get_content_album_images` (ข้อมูล `structuredContent.gallery`)
  - รูปโหลดจาก `/api/r2-image` → ต้องประกาศโดเมน ERP + ตัวเสิร์ฟรูป (erp-img) ใน `csp.resourceDomains` (`lib/mcp/app-resources`)
  - แอปที่โชว์กล่องไม่ได้: ข้อความบอก Claude ให้ส่งลิงก์หน้าสินค้า/ลิงก์รูปให้ผู้ใช้ · คุยด้วยเสียงโชว์รูปไม่ได้

**B โมดูลใหม่**
- `create_task` / `undo_create_task`: สร้างงานบนบอร์ด WIP — เรียกครั้งแรก = พรีวิว (จับชื่อแบรนด์/คน/สินค้า/ชนิดงานกับของจริง + บอกตัวที่ไม่เจอ) · `confirm=true` หลังผู้ใช้ตกลง · ใช้ของกลาง **`lib/creative-task-create-server` `createCreativeTask`** (ย้ายมาจาก POST /api/creative-tasks — ปุ่มสร้างงานในหน้าเว็บใช้ตัวเดียวกัน: เลขงาน · ผู้รับผิดชอบ · กระดิ่ง · กลุ่ม LINE · audit) · ย้อน = ลบแบบซ่อน (กู้ได้) เฉพาะงานที่ตัวเองสร้างภายใน 24 ชม. · สิทธิ์ `tasks.create` · โหมดอ่านอย่างเดียวสร้างไม่ได้
- `list_design_sheets` / `get_design_sheet` (Design Dashboard · `design_sheets` · สิทธิ์ products.view): สถานะจาก `erp_workflow_states` (entity design_sheet) · รออะไรอยู่ (`loadChecklistSummaries`) · คอมเมนต์ล่าสุด · รอบเสนอราคา (ราคาเห็นเฉพาะ products.cost.view/แอดมิน) · รูปแนบ (`erp_playground_attachments` entity `design_sheet`)
- `list_content_calendar` (Content Calendar · `erp_creative_content` · tasks.view · อ่านอย่างเดียว): ช่วงวันไทย (ค่าเริ่ม วันนี้ +14 วัน) · ช่องทาง · สถานะ · สินค้า · แคปชันเขียนแล้ว/ยังขาดช่องไหน · อัลบั้ม
- `list_content_albums` / `get_content_album_images` (เมนู Contents · `lib/content-albums-server` · assets.view): สถานะคิดสด · ไฟล์ · รูปที่เลือกใช้ · ลิงก์รูปต่อไฟล์
- ยังไม่ทำ: สร้าง/แก้โพสต์ในปฏิทินจากแชต (ขั้นถัดไป) · โมดูลออเดอร์/สต็อก/Marketplace

| ไฟล์ | หน้าที่ |
|---|---|
| `lib/mcp/erp-content-tools-server.ts` | Design Dashboard + Content Calendar + Contents (อ่าน) · `imageUrl` |
| `lib/mcp/photo-gallery-view.ts` | กล่องแกลเลอรีในแชต |
| `lib/creative-task-create-server.ts` | สร้างงานหลัก (ของกลาง · หน้าเว็บ + Claude) |

## รอบ 7 — สั่งงานด้วยเสียง (เจ้าของเลือก 2026-11-30 ข้อ 1-7)

ใช้โหมดเสียงของแอป Claude + ประตูนี้ (ไม่กินเครดิต AI ของ ERP) · ปุ่มไมค์ใน ERP / ผู้ช่วย LINE เดิมยังอยู่
1. **ตอบแบบพูด**: คำสั่ง AI (serverInstructions "VOICE: …") + เครื่องมือเสียงคืน `say` (ประโยคสั้นไว้พูด) · ห้ามอ่านลิงก์/JSON · รายการทีละ 5
2. **ฟังรหัสจากเสียง** `lib/voice-code.ts`: `spokenToCode` ("ทีทีเอ็มศูนย์ศูนย์สี่" → TTM004 · "T T M zero zero four") · `docCodeFromSpeech` (ซีที 202611 0008 → CT-202611-0008 · DS-YYYY-NNNN) · ใช้ใน `searchParentSkus` (ของกลาง — LINE ได้ด้วย) · `resolveParent` · หางาน/ใบงาน · ไม่เจอ → `suggestParentCodes` คืน `did_you_mean` (ต่างไม่เกิน 2 ตัว รวม SKU ลูก)
3. **ยืนยันด้วยเสียง + `undo_last`** ("ย้อนเมื่อกี้"): หาสิ่งล่าสุดที่คนนี้ทำผ่าน Claude ใน 3 ชม. จาก audit_logs — บันทึกสินค้า (ย้อนทั้งรอบ = ของกลาง `lib/record-version-round-server` ย้ายมาจาก /api/record-versions) · ร่าง (discardDraft) · สร้างงาน (undoCreateTask) · โน้ต (ลบ คอมเมนต์ · ข้อความเก็บใน audit) · งานย่อย · จด `ai_connect.undo` {undo_of} กันย้อนซ้ำ · เรียกครั้งแรก = บอกว่าจะย้อนอะไร · confirm=true ค่อยย้อน
4. **`send_to_me`** ("ส่งให้ทางไลน์"): LINE ของบัญชี (user_profiles.line_user_id · ผูกที่ /account/line) ผ่าน linePush · ไม่ผูก/ส่งไม่ได้ = กระดิ่ง ERP (event `ai_connect.send_to_me` · สวิตช์กระดิ่งกลาง) · ส่งได้เฉพาะตัวเอง · ⚠️ ณ 2026-11-30 ผูก LINE แล้ว 1/14 บัญชี
5. **`daily_briefing`** ("สรุปงานวันนี้"): งานของฉัน (ไม่มี = ทั้งบอร์ด) เกินกำหนด/วันนี้/ใกล้เสร็จ · โพสต์วันนี้ + แคปชันที่ขาด · ใบงานออกแบบเกิน/ใกล้กำหนด 3 วัน · ร่างที่ถูกส่งกลับ
6. **`search_erp`** ("หา…"): ของกลาง `globalSearch` (lib/global-search-server) · เคารพสิทธิ์ · อ่านอย่างเดียว + ลิงก์
7. **`add_note`** (คอมเมนต์งาน CT- / ใบงาน DS- · สิทธิ์ tasks.edit / products.edit) · **`add_subtask`** (งานย่อย + ผู้รับผิดชอบ) — พรีวิวก่อน confirm=true · audit `ai_connect.note` / `ai_connect.subtask`

| ไฟล์ | หน้าที่ |
|---|---|
| `lib/voice-code.ts` | ฟังรหัสจากเสียง (pure · เทสต์ `lib/__tests__/voice-code.test.ts`) |
| `lib/mcp/erp-voice-tools-server.ts` | daily_briefing · search_erp · search_files (คลังไฟล์ทุกแหล่ง · docs/asset-search-index.md) · add_note · add_subtask · undo_last · send_to_me |
| `lib/mcp/erp-status-tools-server.ts` | open_dashboard (เปิดหน้าสถานะแผนกบนแท็บ ERP ของผู้ใช้) · department_summary · list_page_items (รายการหน้าเดียว + ตัวกรอง) · list_material_shortages — ดู docs/dept-status.md |
| `lib/record-version-round-server.ts` | ย้อนทั้งรอบ (ของกลาง · หน้าประวัติเวอร์ชัน + undo_last) |

## รอบ 8 — งานของ Eva (เจ้าของเลือก 2026-11-30: ข้อ 1 2 3 5 6 · สถานะตามสิทธิ์เดิม · Parent ใหม่ = ร่างให้คนตรวจ [ยังไม่ทำ รอ widget หน้าตรวจ])

- **`create_task` + Template**: `template` = ชื่อแม่แบบ → `lib/task-template-apply` (กติกาเดียวกับ `create-task-modal` applyTemplate: ประเภท/ความสำคัญ/ร้าน/แบรนด์/ผู้ตรวจ/วันส่ง+due_offset/งานย่อยข้ามชนิดตามโหมดใหม่/งานย่อยว่างใส่ผู้รับผิดชอบงานหลัก/คอนเทนต์พ่วง/บังคับ Parent) · แม่แบบที่โชว์ตามแบรนด์ (`templateShownInWizard`) · ไม่มีแม่แบบ = ผู้ตรวจเริ่มต้นกลาง (`creative_default_reviewers`) · งานเรียงพิมพ์ไม่รองรับ (ต้องเลือกรูปในหน้าเว็บ) · ส่วน pure ของ `app/tasks/product-edit-mode` ย้ายมาที่ lib นี้ (หน้าเว็บ re-export)
- **รายละเอียดไทย + อังกฤษ**: คำสั่งในเครื่องมือ (ไทย · บรรทัดว่าง · อังกฤษ) ในช่อง description เดิม
- **ถามต่อเอง**: สร้างงานเสร็จ → say + next ชวนเช็กความพร้อม (มีสินค้า) หรือผูกสินค้า (ยังไม่มี)
- **`update_task`**: ชื่อ · รายละเอียด · วันส่ง · ผูก/เอาสินค้าออก (products_add/products_remove · รหัส SKU ลูกได้) — ผ่านของกลาง **`lib/creative-task-update-server` `updateCreativeTask`** (ย้ายมาจาก PATCH /api/creative-tasks/[id] — หน้าเว็บใช้ตัวเดียวกัน) · audit `ai_connect.task_update` {before} → `undo_last` คืนค่าเดิม
- **`change_task_status`**: เส้นทางกลาง (`findTransition` · `listCreativeWorkflow`) · ตัดสินผลงาน/ข้ามขั้น = ต้องมี tasks.approve (เหมือนหน้าเว็บ) · คำพูดใช้บ่อย จบงาน/ปิดงาน→เสร็จ · ผ่าน→อนุมัติแล้ว · ตีกลับ→ต้องแก้ · ไปตรงไม่ได้ = บอกทาง 2 ขั้น · งานย่อยค้าง = ถามก่อน (close_open_subtasks) · audit `ai_connect.task_status` → `undo_last` ย้ายกลับ (ไม่มีทางกลับ = ต้องเป็นผู้อนุมัติ)

## รอบ 9 — ร่างสินค้าใหม่ให้คนตรวจ (เจ้าของเลือก 2026-11-30 แบบ A + ข้อ 1-5)

- **`create_product_draft`** (Claude): รหัส (พูดได้) · ชื่อไทย/อังกฤษ · แบรนด์ · หมวดกลางสำหรับลงขาย (บังคับตอนสร้าง — lib/create-required) · SKU สี (รหัสเริ่ม `<code>-01…`) · งานที่จะผูก · เช็กรหัสซ้ำ (Parent + SKU) + เตือนรหัสใกล้เคียง (`nearestCodes` ต่าง 1 ตัว) · พรีวิวก่อน confirm
- ที่เก็บ = **ai_drafts เดิม** (`entity_type = "parent_skus_v2:new"` · `entity_id` = id ร่างเอง · ไม่เพิ่มตาราง) · ร่างเดิมรหัสเดียวกันของคนเดิม = superseded · กติกา `lib/ai-new-product-drafts-server.ts`
- **คนตรวจ**: กระดิ่งกฎ `ai_draft.new_product` (แอดมิน/ผู้จัดการ · migration 202612301800 · แก้คนรับที่หน้ากฎแจ้งเตือน) → `/master/parent-skus?new=1&ai_draft=<id>` = ฟอร์มเพิ่ม Parent เดิม (components/master-crud) เติมค่าจากร่าง + แถบ `AiNewProductDraftBanner` (components/ai-draft-review/new-product-banner) โชว์ SKU สี/งาน/โน้ต/รหัสใกล้เคียง/ปัญหา · **กดบันทึก = อนุมัติ** → `POST /api/ai-drafts/[id]/new-product {parent_id}` สร้าง SKU ลูก (ข้ามรหัสที่มีแล้ว) + ผูกงาน (updateCreativeTask) + ปิดร่าง (applied · base.parent_id) + กระดิ่งถึงคนร่าง
- ส่งกลับให้แก้ / ไม่ใช้ร่างนี้ (ทิ้ง กู้ได้ 30 วัน + ปุ่มย้อนกลับ) = `POST /api/ai-drafts/[id]` ของเดิม · คนร่างพูด "ย้อนเมื่อกี้" = ทิ้งร่าง
- ร่างของฉัน (หน้าเชื่อม AI) / list_my_drafts แสดง "สินค้าใหม่ <รหัส>" · อนุมัติแล้วลิงก์ไปสินค้าที่สร้าง
- **สร้างตรง ไม่ต้องร่าง (เจ้าของสั่ง 2026-12-01)**: ผู้ใช้ที่มีสิทธิ์ `products.create` + การเชื่อมต่อแบบบันทึกตรง (`mode = direct`) → พรีวิวบอก `will: "create_now"` → Claude สรุปให้ยืนยัน → confirm = `createNewParentDirect` สร้าง Parent + SKU สี + ผูกงานทันที (SKU พลาด = ลบ Parent ที่เพิ่งสร้างคืน) · audit `create` + `ai_connect.product_create` · พูด "ย้อนเมื่อกี้" = `undoNewParentDirect` เอาออกจากงาน + ปิดใช้งาน Parent/SKU รอบนั้น (เก็บเข้าคลัง ไม่ลบ · กู้ในหน้า Parent SKU) · คนอื่น/โหมดร่าง/สั่ง `as_draft=true` = ร่างให้คนตรวจเหมือนเดิม

## แก้ไข · ย้อนกลับ · ลบ

- **บันทึกตรง** → ประวัติเวอร์ชัน (ป้าย "แก้โดย …") → ปุ่ม **ย้อนทั้งรอบ** (ทุกช่องที่ AI แก้ครั้งเดียวกัน) หรือย้อนทีละช่อง
- **ร่าง** → ติ๊กเลือกช่อง · แก้ก่อนใช้ · ส่งกลับให้แก้ (แจ้งกระดิ่งคนร่าง · AI ของเขาแปลข้อความให้) · ทิ้ง (ไม่ลบจริง กู้คืนได้ 30 วัน) · ใช้แล้วมีปุ่ม "ย้อนกลับ" ในแจ้งผลมุมจอ
- ร่างใหม่ของคนเดิมในสินค้าเดิม = แทนร่างเก่า (`superseded`) · ช่องที่มีคนแก้หลังร่าง → เตือนก่อนทับ
- **รหัส** → แก้ชื่อได้ · เพิกถอนได้ทันที (ย้อนไม่ได้ — ต้องสร้างใหม่ · มีหน้ายืนยัน) · แอดมินเพิกถอนรหัสของใครก็ได้
- **การตั้งค่าแอดมิน** → บันทึกแล้วมีปุ่ม "ย้อนกลับ"

## ความปลอดภัย

- เก็บแค่ hash (sha256) ของรหัส · รูปแบบ `erp_pat_` + 32 ตัว · หมดอายุตามที่ตั้ง · สูงสุด 10 รหัส/คน
- เช็กสิทธิ์สดทุกครั้ง (`loadUserAccess`) · บัญชีปิดใช้ = ใช้ไม่ได้ทันที
- จำกัด 60 ครั้ง/นาที/รหัส (`hitRateLimit`)
- ทุกการเรียกเครื่องมือลง audit `ai_connect.tool` (ไม่จดข้อความยาว) · สร้าง/แก้ชื่อ/เพิกถอนรหัส · ตั้งค่า · ร่าง (สร้าง/ใช้/ส่งกลับ/ทิ้ง/กู้) ลง audit ทั้งหมด
- ตารางรหัส/ร่างเข้าถึงผ่านเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy)
- ⚠️ ห้ามใช้ `guardApi` กับรหัสส่วนตัว — `guardApi` อ่าน Bearer เป็นการล็อกอินเบราว์เซอร์ · ใช้ `authenticateAiConnect`

## โครงสร้างโค้ด

| ไฟล์ | หน้าที่ |
|---|---|
| `app/api/mcp/route.ts` | ประตู MCP (Streamable HTTP แบบไม่จำสถานะ · JSON-RPC: initialize / ping / tools/list / tools/call / resources/list·read) |
| `lib/mcp/erp-tools-server.ts` | เครื่องมือ + audit ทุกครั้ง |
| `lib/ai-connect.ts` | กติกา pure (ระดับ · ภาษา · ช่องที่เขียนได้ · คำสั่งให้ AI) |
| `lib/ai-connect-server.ts` | รหัส (สร้าง/ตรวจ) · การตั้งค่า (`ui_config` key `ai_connect_settings`) |
| `lib/ai-drafts-server.ts` | ร่าง (สร้าง/ใช้/ส่งกลับ/ทิ้ง/กู้) + กระดิ่ง (`ai_draft.submitted` ตามกฎ · `ai_draft.returned` ถึงคนร่าง) |
| `lib/product-text-save-server.ts` | ทางบันทึกข้อความสินค้าฝั่งเซิร์ฟเวอร์ (เหมือนปุ่มบันทึก) |
| `lib/product-writing-context-server.ts` | ข้อมูลประกอบการเขียน — ใช้ร่วมกับปุ่ม AI ในระบบ |
| `lib/parent-sku-search-server.ts` | ค้นสินค้าแม่ — ใช้ร่วมกับผู้ช่วย LINE |
| `components/ai-connect/` | หน้า `/account/ai-connect` + ส่วนแอดมิน |
| `components/ai-draft-review/` | กล่องตรวจร่างบนป๊อป Parent SKU |
| `supabase/migrations/202612301100_ai_connect.sql` | ตาราง `erp_api_tokens` · `ai_drafts` · สิทธิ์ `ai_connect.manage` · กฎกระดิ่ง |

## เพิ่มงานใหม่ให้ Claude/Codex (รอบ 3)

1. เพิ่มเครื่องมือใน `ERP_TOOLS` + ทางใน `runToolInner` (เช็ก `ctx.can(...)` เสมอ)
2. งานที่บันทึก → แยกระดับ `ctx.mode` (draft = ใช้ที่เก็บร่างกลาง `ai_drafts` + กล่องตรวจ · direct = ทางบันทึกกลางของข้อมูลนั้น)
3. เพิ่มในตารางเครื่องมือด้านบน + เทสต์

## ข้อจำกัด / ยังไม่ทำ

- SKU ลูกบันทึกได้แค่สี (ไทย/อังกฤษ) — ระบบยังไม่มีช่องขนาด/น้ำหนักราย SKU · ช่อง `strap` (โน้ตการผลิตเรื่องสาย) ไม่เปิดให้ AI เขียน

- Codex อ่านรูปที่ส่งผ่านประตูได้หรือไม่ ยังไม่ได้ทดสอบกับของจริง
- Claude Code จำกัดผลจากเครื่องมือ ~25,000 token ต่อครั้ง (รวมรูป) — รูป 6-8 รูปขนาด 1024px อยู่ในเกณฑ์

- **ความจำผู้ช่วย (2026-12-01):** `remember` / `forget` + `whoami.memories` / `assistant_prefs` — ความจำชุดเดียวกับไมค์ ERP + LINE · หน้า `/account/assistant` · คู่มือ `docs/assistant-memory.md`
- **ความจำกลาง รอบ 8 (2026-12-07):** หมวด + แบรนด์ · `recall_memories` · ด่านข้อมูลอ่อนไหว/คำสั่งข้ามการยืนยัน · ซ้ำ/ขัดกัน (`replace_id` / `add_anyway`) · ลืม = ลบจริงใน 24 ชม. + ป้ายลืม (`relearn`) · `whoami` ส่งชุดหลัก + `memories_more` · ไคลเอนต์ไม่เรียก whoami = แนบชุดหลักไปกับผลเครื่องมือแรก ทุก ~3 ชม. · เครื่องมือคอนเทนต์แนบ `erp_memories` · ประวัติไม่จดคำค้นของเครื่องมือความจำ

## รอบ 11 — ลงสินค้าบนร้านผ่าน Claude (เจ้าของเลือก 2026-12-03 แบบ B1 + ข้อ 1-10)

- **ไม่มีตัวที่ 2:** ตัวเตรียมร่าง = `app/api/product-platforms/prepare/run.ts` (ปุ่ม "เตรียมลงสินค้า" ใช้ตัวเดียวกัน) · ตัวส่งขึ้นร้าน = `app/api/<ร้าน>/create-product/run.ts` (ย้ายจาก POST ของ route · ปุ่มตัวช่วยลงสินค้าใช้ตัวเดียวกัน) · ตัวตรวจความพร้อม = `lib/platform-create-readiness-server`
- เครื่องมือ (`lib/mcp/erp-listing-tools-server.ts`):
  - `listing_status` — ลงร้านไหนแล้ว ขาดอะไร (อ่านอย่างเดียว · products.platforms.view)
  - `prepare_listing` — ร่างลงร้าน ≤50 ตัว (รหัส หรือ แบรนด์ + ยังไม่ลง) · `price_pct` บวกราคา · `texts` ชื่อ/รายละเอียดเฉพาะร้านที่ Claude เขียน (ต้องระบุสินค้า) · พรีวิวก่อน confirm · products.platforms.edit · audit `ai_connect.listing_prepare` (เก็บร่างเดิมไว้ย้อน)
  - `publish_listing` — ≤10 ตัว · บันทึกร่างก่อนเสมอ → การ์ดร่าง (ชื่อ รูป หมวด ตัวเลือก+ราคา สต๊อก แบบที่ส่ง ข้อที่ขาด) · ปิดขาย = confirm · **เปิดขาย = `confirm_phrase` "ยืนยันเปิดขาย" + ทุกตัวพร้อม 100%** · Shopee ปิด/เปิดขาย สต๊อก 0 · LINE ปิด/เปิดขาย · TikTok = ร่างในหลังร้านเท่านั้น · Lazada ยังปิด · ต้องมี products.platforms.publish + การเชื่อมต่อแบบบันทึกตรง · ส่งทีละตัวในเวลา 45 วิ (เหลือ = เรียกต่อ) · audit `ai_connect.listing_publish`
- `undo_last`: ร่าง = คืนค่าเดิม / ลบร่างที่เพิ่งสร้าง (ตัวที่ส่งขึ้นร้านไปแล้วไม่แตะ) · ส่งขึ้นร้าน ภายใน 1 ชม. = สั่งปิดขาย (Shopee unlist · LINE hide · ไม่ลบ) · TikTok ย้อนจากแชตไม่ได้
- กระดิ่ง: กฎ `ai_listing.prepared` / `ai_listing.published` (migration 202612031900 · แอดมิน/ผู้จัดการ · แก้คนรับที่หน้ากฎแจ้งเตือน) → ลิงก์เปิดสินค้า

## รอบ 12 — สเปก MCP เต็ม รอบ A (เจ้าของเลือก 2026-12-03)

- **A1 ราคา SKU:** `save_product_fields skus[{sku, list_price, fake_price}]` (ราคาทุนไม่รวม) · `priceWarnings` เตือน < 30 / > 260,000 (TikTok) · 1 บาท · ราคาเต็ม ≤ ราคาขาย → ต้อง `accept_price_warnings=true` หลังผู้ใช้ตกลง · `get_product` โชว์ราคาต่อ SKU · ร่าง/ประวัติเวอร์ชัน/ย้อนทั้งรอบใช้ทางเดิม (AI_SKU_FIELDS + parseSkuKey)
- **A2:** `add_skus` (รหัสต่อจากเดิม · ย้อน = ปิดใช้) · `rename_sku_code` เฉพาะ SKU ที่ไม่มีสต๊อก/ออเดอร์/รายการบนร้าน/ใบซื้อ/การจับคู่ (เช็ก 9 ที่ · ย้อนได้)
- **A3:** `listing_draft_fields` / `edit_listing_draft` — หมวดร้าน (ค้นใน platform_category_options · ไม่เจอ = เสนอหมวดให้เลือก) · ช่องเฉพาะหมวด (Shopee/TikTok ตามตัวเลือกจริง · Lazada ตามชื่อ) · น้ำหนักพัสดุ · จุดเด่น Lazada · เขียนลง `platform_listing_drafts.extra` ตัวเดียวกับตัวช่วยลงร้าน · ย้อน = undo_last (audit แบบ listing_prepare)
- **A4:** `check_shop_prices` เทียบราคาต่อตัวเลือกบนร้าน (รอบดึงล่าสุด) กับราคาที่ ERP จะส่ง (+กฎราคาของร่าง)
- **A5:** `describe_fields` ทุกช่องของหน้าสินค้า/SKU จากทะเบียน field กลาง + เครื่องมือที่กรอก/เหตุผลที่กรอกไม่ได้ + ช่องที่ว่าง · ช่องเพิ่ม: คอลเลกชัน · ไม่ต้องใส่ไซส์ · ชื่อสีบนร้าน TH/EN · ชื่อ SKU อังกฤษ
- **A6:** หลังบันทึก (save_product_text / save_product_fields / add_skus) ตอบ `shops_after` = ความพร้อมลงร้านล่าสุด · edit_listing_draft ตอบ `still_missing`
- **A7:** `update_task products_add` รหัสที่ยังเป็นร่างสินค้าใหม่ → ผูกล่วงหน้า (เขียน task_id ในร่าง · อนุมัติแล้วผูกให้เอง)
- **รอบ B รูปสินค้า (`lib/mcp/erp-image-tools-server.ts`):** `manage_product_images` op list / reorder / set_cover / copy_to_sku / remove / add — แกลเลอรีเดียวกับหน้า ERP (`erp_playground_attachments` · สูงสุด 9 รูป) · ตั้งปก = เปลี่ยน cover_image_r2_key (ทริกเกอร์ย้าย ⭐) · เอาออก = เก็บเป็นเวอร์ชันเก่า (`afterAttachmentRemoved`) · เพิ่มจากอัลบั้ม (ดึงตัวจริงจาก Drive · ไม่ได้ = รูปย่อ R2) / ใบงานออกแบบ (ใช้ไฟล์เดิม) / ลิงก์ https (รูปเท่านั้น ≤12MB · กันที่อยู่ภายใน) · audit `ai_connect.images` → undo_last ย้อนได้ทุก op · รูปจากโทรศัพท์ = ให้ลิงก์หน้าสินค้า (แอป Claude ส่งไฟล์เข้า ERP ไม่ได้)
- **รอบ C ลงร้านเต็ม:** TikTok `publish_listing display=onsale` = ขายจริง (save_mode LISTING · TikTok ตรวจก่อน) ต้องมี `stock` (ตัวเลข หรือ `erp` = ยอดในระบบ · ทุกตัวเลือก ≥ 1) · ปุ่มในเว็บยังลงเป็นร่าง (runTiktokCreate รับ `live` เฉพาะทาง Claude) · ย้อน 1 ชม. = Deactivate · Lazada: ตัวส่งย้ายเป็น `app/api/lazada/create-product/run.ts` + ต่อเข้า publish_listing แล้ว (ทีละ 1 ตัว · ย้อน = deactivate) แต่ยังปิดด้วย `LAZADA_CREATE_LIVE` จนกว่าเจ้าของสั่งเปิด + ลองตัวแรก · ⚠️ การเชื่อม Lazada ของ IG/Louis Montini หมดอายุต่ออายุได้ถึง 10 / 13 ธ.ค. 2026 — ต้องเชื่อมใหม่ก่อน
- **รอบ D1 ลูกค้า/ซัพพลายเออร์ (`lib/mcp/erp-partner-tools-server.ts`):** `find_partners` · `save_partner` (เพิ่ม/แก้/เก็บเข้าคลัง/กู้ · partners_v2 · สิทธิ์ customers.* / suppliers.* ตามบทบาท · ตรวจอีเมล/เลขภาษี 13 หลัก · ไม่แตะบัญชีธนาคาร) · undo_last คืนค่าเดิม / เก็บรายการใหม่เข้าคลัง
- **รอบ D2 ปฏิทินคอนเทนต์ + อัลบั้ม (`lib/mcp/erp-content-edit-tools-server.ts`):** ตัวแก้ของหน้าเว็บย้ายเป็น `app/api/creative-content/[id]/run-patch.ts` และ `app/api/content-albums/[id]/run-patch.ts` (route เรียกตัวเดียวกัน) · `update_content_post` / `update_content_album` พรีวิว → confirm → audit `ai_connect.content_edit` → undo_last เรียกตัวแก้เดิมด้วยค่าก่อนหน้า
- **รอบ D3 + ใบงานออกแบบ (`lib/mcp/erp-doc-tools-server.ts` · 2026-12-03):**
  - `update_design_sheet` — ตัวแก้ของหน้าเว็บย้ายเป็น `app/api/design-sheets/[id]/run-patch.ts` (route เรียกตัวเดียวกัน) · แก้ได้: ชื่อ สถานะ (รหัสหรือชื่อบนกระดาน) วันสั่ง/วันส่ง/วันนัด รายละเอียด โน้ต รออะไรอยู่ ลิงก์ Drive จำนวนที่สั่ง · **ตัวเลขต้นทุน (ค่าใช้จ่ายเพิ่ม/แบ่งกำไร) ไม่เปิดทางนี้** — หน้าเว็บไม่จดตัวเลขต้นทุนในประวัติ จึงย้อนด้วย undo_last ไม่ได้ (ตัวแก้ยังกันด้วย COST_PERM เหมือนเดิม) · audit `ai_connect.doc_edit` → undo_last คืนค่าเดิม
  - `save_quotation_draft` — สร้าง/แก้ใบเสนอราคา **ร่างเท่านั้น** · ตัวสร้าง/แก้ของหน้าเว็บย้ายเป็น `app/api/quotations/run.ts` (POST /api/quotations + PATCH /api/quotations/[id] เรียกตัวเดียวกัน) · ฟังก์ชันฐานข้อมูลเช็กสิทธิ์ด้วย erp_can() ของคนล็อกอิน → ประตู Claude เรียกผ่าน `erp_rpc_as_user` (migration `202701030900_rpc_as_user.sql` · `lib/rpc-as-user.ts` · เฉพาะ service role · เฉพาะ quote_create/update/transition) = สิทธิ์ qt.* ของคนที่คุยอยู่จริง · ลูกค้า = partners_v2 · สินค้า = skus_v2 (ราคาตั้งต้น = list_price) · undo: ใบใหม่ = transition cancel (เก็บใบ) · แก้ = คืนหัวใบ+รายการเดิม (ยังเป็นร่างเท่านั้น)
  - `save_po_draft` — ใบสั่งซื้อ **ระบบที่ใช้จริง** (purchase_orders_v2 · หน้า /purchasing/po-list) ไม่ใช่ /api/purchase-orders ชุดเก่า (0 ใบ) · สร้าง = `lib/po-manual` `draft: true` (สถานะร่าง · คนกด "สั่งกับร้านแล้ว" ใน ERP) · แก้ = ตัวแก้ของหน้าเว็บย้ายเป็น `app/api/purchasing/po-edit/run.ts` (เฉพาะใบร่าง) · ราคาต้องบอกเอง (ไม่ดึงต้นทุนอัตโนมัติ — กันเห็นต้นทุนโดยไม่มีสิทธิ์) · undo: ใบใหม่ = สถานะ cancelled (เก็บใบ) · แก้ = คืนหัวใบ+รายการเดิม
- **ยังไม่ทำ:** ส่งใบเสนอราคาให้ลูกค้า / กดสั่งกับร้าน ผ่าน Claude (ตั้งใจให้คนทำใน ERP) · แก้ตัวเลขต้นทุนใบงานผ่าน Claude

## รอบ 13 — งานร้านค้าที่ผู้ช่วยยังทำไม่ได้ (รายการเจ้าของ 2026-12-03 · เลือก ก ข ค ง)

- **ก รูป webp → JPG:** `shopeeUploadRef` (app/api/shopee/shared.ts · ตัวฝากรูปกลางของ Shopee) แปลง webp/avif เป็น JPG พื้นขาวด้วย sharp ก่อนฝาก — ทั้งลงสินค้าใหม่และลิ้นชักร้านได้ด้วย (เดิม KCPB018 รูปในรายละเอียดข้าม 0/4)
- **ข แบรนด์ที่ส่งไป Shopee:** `edit_listing_draft shop=shopee brand='none'|'auto'` → ร่าง `extra.shopee_brand` (`SHOPEE_BRAND_NONE` ใน lib/shopee-create-plan) · `listing_draft_fields` บอกแบรนด์ที่จะส่ง · `publish_listing` เจอ "brand is invalid" (`isShopeeBrandInvalid`) → ตอบ `brand_fix` ให้ AI ถามผู้ใช้ก่อนส่งใหม่แบบไม่มีแบรนด์
  - ⚠️ **ห้ามเปลี่ยนแบรนด์ใน ERP เป็น "ไม่มีแบรนด์"** — แบรนด์ใน ERP = ส่งขึ้นร้านบัญชีไหน (ไม่มีแบรนด์ "ไม่มีแบรนด์" ในตาราง brands) · แบรนด์เฉพาะ Shopee อยู่ในร่างเท่านั้น
- **ข2 แบรนด์ที่ส่งไป Lazada (2026-12-04 · KCPB018 โดนปัด `brandProp: C025` ร้าน LazMall):** `edit_listing_draft shop=lazada brand='none'|'auto'|'<ชื่อแบรนด์ตรงตาม Lazada>'` → ร่าง `extra.lazada_brand` (`SHOP_BRAND_NONE` ใน lib/shop-brand-names) · 'auto' = ลบค่าในร่าง → ใช้ลำดับอัตโนมัติ (ตั้งต่อแบรนด์ ui_config `shop_brand_names` → ชื่อที่สินค้าเดิมบน Lazada ใช้ → ชื่อ ERP ตัดวงเล็บ) · ดูก่อน → confirm=true → `undo_last` คืนร่างเดิม (audit `ai_connect.listing_prepare` แบบเดียวกับ Shopee) · ผลตอบ `brand_sent_now`
  - `listing_draft_fields shop=lazada` บอก `brand.sends` + `why` · `publish_listing` เจอข้อความปัดเรื่องแบรนด์ (`isLazadaBrandRejected`) → `brand_fix` ให้ AI ถามชื่อที่ร้านลงทะเบียนก่อน
  - Shopee รับแค่ 'none'/'auto' (Shopee ต้องรหัสแบรนด์) · ร้านอื่นตั้งไม่ได้ · ร่างที่ขึ้นร้านแล้วแก้แบรนด์ที่นี่ไม่ได้ (ใช้ลิ้นชักร้าน) · รายละเอียดการเลือกชื่อ: docs/lazada-connector.md หัวข้อ "แบรนด์ที่ส่ง"
- **ค `update_listed_product` (lib/mcp/erp-listing-update-server):** แก้สินค้าที่ขึ้นร้านแล้ว — ใช้ระบบกลาง "ร้านตรงกับระบบไหม" (checkListingDrift → buildDriftCalls → markDriftSent) ตัวเดียวกับลิ้นชัก · ตัวส่งแก้ของร้านย้ายเป็น `run.ts` (route ตรวจสิทธิ์แล้วเรียกตัวเดียวกัน): line-shopping/listing-edit · line-shopping/desc-images · shopee/listing-edit · shopee/listing-prices · tiktok-shop/listing-edit
  - ส่งจากแชตได้: ชื่อ · รายละเอียด · รูป · รูปในรายละเอียด · ราคา (LINE/Shopee) · TikTok ราคา + Lazada + ชื่อตัวเลือก/ข้อมูลจำเพาะ = ลิ้นชักร้านในหน้า ERP · ไม่แตะสต๊อก
  - ชื่อเฉพาะร้าน: `edit_listing_draft title/description` ใช้กับสินค้าที่ขึ้นร้านแล้วได้ (เฉพาะ 2 ช่องนี้ · ย้อนได้) แล้วค่อย `update_listed_product`
  - หลังบันทึกชื่อ/รายละเอียดใน ERP: `shops_after` บอกร้านที่ขายอยู่ → AI เสนอส่งต่อ (ข้อ 2)
  - ย้อน (`undo_last` · 1 ชม.) = ส่งค่าเดิมกลับ (`chatUndoCall` ใน lib/listing-update-chat · เทสต์ listing-update-chat.test) — LINE ทั้งชุด · Shopee ชื่อ/รายละเอียด/ราคา · TikTok ชื่อ/รายละเอียด · รูปของ Shopee/TikTok + รูปในรายละเอียด ย้อนจากแชตไม่ได้ (บอกก่อนส่ง) · audit `ai_connect.listing_update`
- **ง ลบร่าง TikTok:** `undo_last` ภายใน 1 ชม. ของร่างใน Seller Center = ลบด้วยตัวลบสินค้าบนร้านกลาง (`runListingRemove` · เก็บสำเนาลงถังขยะ · TikTok กู้คืนได้) · ต้องมีสิทธิ์ `products.platforms.delete` (แอดมิน) · ร่างยังไม่เข้ารายการร้านใน ERP = ให้รอซิงก์
- **ไม่ทำ (เจ้าของไม่เลือก):** ตั้งสต๊อก TikTok จากแชต (ตีกับ BigSeller)
- **สต๊อกบนร้าน (2026-12-04 · `lib/mcp/erp-stock-tools-server.ts`):** `listed_stock` op view / set / buffer — ตัวอ่าน `loadOnlineStockSku` + ตัวส่ง `pushListingStock` ของหน้าสต๊อกออนไลน์ (ไม่มีตัวที่ 2) · "erp" = WH-ONLINE − ออเดอร์ค้าง − ยอดกันไว้ (สูตร buildSyncPlan) · ส่งได้เฉพาะเมื่อ `ONLINE_STOCK_LIVE=1` + แบรนด์ปิดซิงก์ Zort/BigSeller แล้ว (เจ้าของเลือก: ยังซิงก์ = ดูได้แต่ไม่ส่ง) · ครั้งแรกต่อร้าน = 1 รหัส (ui_config `online_stock_claude_trial`) · ยอดกันไว้ = `stock_sync_channels.buffer_qty` · undo_last 1 ชม. ส่งยอดเดิมกลับ · LINE ดูอย่างเดียว (ไม่มีคู่มือ API สต๊อก LINE ที่อ่านได้ — ไม่เดาคำสั่ง)

## แผนโปรโมท — หน้าวางแผนคอนเทนต์ (สเปกภาคผนวก รอบ 6 · 2026-12-07 · เจ้าของเลือกแบบ A + ข้อ 1 2 3 4 6)

แผน = แถว `erp_creative_campaigns` ที่ `kind='plan'` (ไม่มีตารางแผนตัวที่ 2) · แคมเปญใหญ่เดิม = `kind='campaign'` · แผนย่อยอยู่ใต้แคมเปญใหญ่ด้วย `parent_id`
โพสต์/งานผูกแผนผ่าน `campaign_id` เดิม → ช่อง "แคมเปญ" ในโพสต์/งานเลือกแผนได้ (ชื่อขึ้นต้น "แผน · ") · หน้า /tasks/campaigns ซ่อนแผน

| เครื่องมือ | ทำอะไร | สิทธิ์ |
|---|---|---|
| `list_plan_items` | แผนในเดือน/ช่วง + ความคืบหน้าโพสต์/งาน + เลยกำหนด (`overdue_only`) + ยังไม่มีโพสต์ | tasks.view |
| `models_without_plan` | รุ่นที่ยังไม่มีแผนเปิด (วางแผน/กำลังทำ) ในช่วงนั้น + ขาย 30 วัน + สต็อกร้าน/ระบบ (ไม่มีต้นทุน) | tasks.view |
| `model_sales_stock` | ยอดขาย 30/14 วัน · รอส่ง · สต็อกร้าน (lib/online-stock) · สต็อกระบบ (lib/sku-stock) · วันของหมด · แผนที่มี | tasks.view |
| `create_plan_item` | แผน + `posts` (โพสต์ร่างในปฏิทิน: สัปดาห์ละกี่โพสต์) + `tasks` (งานทีม) — ดูตัวอย่างก่อน ยืนยันครั้งเดียวสร้างครบ | tasks.create |
| `update_plan_item` | แก้ช่อง (เก่า → ใหม่) + `add_posts` / `add_tasks` | tasks.edit |
| `delete_plan_item` | ลบแบบเก็บไว้ (โพสต์/งานที่ผูกไว้ไม่ถูกลบ) | tasks.delete |

- ไม่ใส่ `confirm` = ดูตัวอย่าง · `confirm=true` หลังผู้ใช้ตกลง (กติกาอยู่ในเครื่องมือเอง ไม่พึ่งโมเดลจำ)
- ย้อน: `undo="<ชื่อ/ id แผน>"` ภายใน 24 ชม. หรือ `undo_last` (3 ชม.) — สร้าง → ลบแผน + ย้ายโพสต์/งานชุดนั้นไปถัง · แก้ → คืนค่าเดิม + ย้ายโพสต์/งานที่เพิ่มไปถัง · ลบ → กู้คืน
- audit: action `ai_connect.plan` (op create/update/delete + post_ids/task_ids + ai_client) · โพสต์สร้างผ่าน `runContentCreate` · งานผ่าน `createCreativeTask` (+ แม่แบบงาน)
- โพสต์ร่าง: ข้ามวันที่ผ่านมาแล้ว + วัน/แพลตฟอร์มที่แผนนี้มีโพสต์อยู่แล้ว (สั่งซ้ำไม่สร้างซ้ำ) · สูงสุด 60 โพสต์/ครั้ง · `share=true` (ค่าเริ่ม) = 1 โพสต์ลงทุกแพลตฟอร์มของแผน
- โค้ด: `lib/mcp/erp-plan-item-tools-server.ts` · ตรรกะกลาง `lib/content-plan-items(.ts|-server.ts)` · ยอดขาย/สต็อก `lib/model-sales-stock-server.ts` · คู่มือหน้าเว็บ `docs/content-plan-items.md`

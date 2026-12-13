# การ์ด Discord + ช่องพิมพ์ข้อความแจ้งเตือน (ของกลาง)

> ทะเบียน: `discord-card` · `icon-text-box` (lib/shared-parts-registry.ts)

## ใช้ทำอะไร
ตั้งหน้าตาข้อความที่ส่งเข้า Discord ต่อกฎแจ้งเตือน (ป๊อป "กฎแจ้งเตือน" ใน Flow Map / ระบบอัตโนมัติ) และพิมพ์ข้อความที่มีไอคอนเส้นกลางในตัว

| ชิ้น | ไฟล์ | หน้าที่ |
|---|---|---|
| ไอคอนในข้อความ | `lib/msg-icons.ts` | ชุดเริ่มต้น ~70 ตัว 7 หมวด · ค้นทั้งคลัง · `{i:key}` → อีโมจิ (`plainChannelText`) |
| ประกอบการ์ด | `lib/discord-card.ts` | `DiscordCardSpec` · `buildCardMessage` · สีตามสถานะ · ปุ่ม · `cardAfterAction` |
| อีโมจิของบอท | `lib/discord-emoji-server.ts` | วาดไอคอนเป็น PNG สีเทา → อัปโหลดเป็น application emoji ครั้งแรก → จำชื่อ→id ใน `china_app_settings` (`discord_app_emojis`) |
| ปุ่มกดใน Discord | `lib/discord-card-actions-server.ts` + `app/api/discord/interactions` | ยืนยัน / รับทราบ / ตอบกลับ |
| หน้าจอ | `components/discord-card-editor` | `DiscordCardEditor` · `DiscordCardPreview` · `IconTextBox` · `IconText` · `MsgIconPanel` |

## ข้อความที่เก็บ
- ไอคอน = `{i:coin}` · ตัวหนา = `**ข้อความ**` · บรรทัดที่มีแค่ `---` = เส้นคั่น · `• ` = หัวข้อย่อย · ค่าจากเอกสาร = `{เลขที่}` ฯลฯ
- Discord: ไอคอน → `<:erp_coin:id>` (เทา) · เส้นคั่น → ━━━ · ตัวหนาเป็นตัวหนาจริง · ไอคอนในหัวการ์ดย้ายไปบรรทัดแรกของเนื้อหา (Discord ไม่วาดอีโมจิในหัว embed)
- LINE / อีเมล / ในระบบ / ทีวี: `plainChannelText` → ไอคอนเป็นอีโมจิ ตัดเครื่องหมายตัวหนาออก

## การ์ด (`rule.card`)
```ts
{ layout: "line" | "card" | "table", color: "status" | "ok" | "warn" | "bad" | "info" | ..., image: boolean,
  fields: { name, value }[], buttons: ("open"|"pdf"|"confirm"|"ack"|"reply")[], confirm_to?: string }
```
- กฎเก่าที่ไม่มี `card` → ใช้ `DEFAULT_CARD` (การ์ด + ปุ่มเปิดเอกสาร/PDF)
- รูป: ดึงจากเอกสาร (`EV_DOCS[doc].img` — r2 key หรือรูปปก SKU/Parent) · ไม่มี = ไม่มีกล่องรูป
- PDF: `EV_DOCS[doc].print` (เช่น `/print/quotation/{id}`) · เอกสารที่ไม่มีหน้าพิมพ์ ปุ่ม PDF กดเลือกไม่ได้
- คิว: ใส่การ์ดที่ประกอบแล้วใน `vars.card` ของ `enqueueDiscordEvent` — `buildDiscordMessage` ส่งตามนั้น (รายการเดียว · สรุปรายวันยังเป็นข้อความรวม)

## ปุ่มยืนยัน (สิทธิ์ + audit)
- มีเฉพาะเอกสารที่มีประตูสถานะ RPC (`CHAIN_RPC`: ใบเสนอราคา · ใบแจ้งหนี้ · ใบส่งของ · ใบวางบิล) — `confirmTargets(doc)`
- คนกดต้องผูกบัญชี Discord กับ ERP (`erp_discord_links`) ไม่งั้นได้ข้อความชวนผูก
- เปลี่ยนสถานะผ่าน `erp_rpc_as_user` → ฐานข้อมูลเช็ก `erp_can` เอง (ไม่มีสิทธิ์ = แจ้ง "ไม่มีสิทธิ์" เฉพาะคนกด)
- สถานะปัจจุบันต้องอยู่ใน "from" ของเป้าหมาย · ลง audit `discord_card.confirm` (+ `ack` / `reply`)
- กดแล้วการ์ดถูกแก้: ต่อท้ายช่อง "การดำเนินการ" เช่น `✓ ยืนยัน → ลูกค้าตอบรับ โดย ฝน · 13 ธ.ค. 14:05` และปุ่มยืนยันหายไป
- ตอบกลับ: เปิดกล่องพิมพ์ใน Discord → ลงโน้ตของเอกสาร (ถ้าเอกสารมีตารางโน้ต) + ต่อท้ายการ์ด
- ย้อนกลับ: การเปลี่ยนสถานะย้อนได้ที่หน้าเอกสารตามกติกาเดิม (การ์ดที่ส่งแล้วแก้ย้อนไม่ได้)

## ใช้เมื่อไหร่ / ห้ามใช้เมื่อไหร่
- ใช้: ทุกที่ที่ให้ผู้ใช้ตั้งข้อความส่ง Discord ต่อกฎ · ช่องหัวเรื่อง/ข้อความแจ้งเตือนที่อยากมีไอคอน
- ห้าม: ประกอบ embed/ปุ่มเองในหน้า · เปลี่ยนสถานะจากปุ่ม Discord ทางอื่น · พิมพ์อีโมจิแทนไอคอนกลาง

## ข้อจำกัด
- บอทเก็บ application emoji ได้ ~2,000 ตัว (อัปโหลดครั้งละไม่เกิน 12 ตัวต่อการส่ง ที่เหลือใช้อีโมจิแทนรอบนั้น)
- ช่อง (fields) สูงสุด 10 · ชื่อ 60 · ค่า 300 ตัวอักษร
- ตัวตั้งค่าการ์ดในหน้า `/master/automation` (การกระทำ "แจ้งเตือน") ยังไม่ได้ใส่ — ตอนนี้ได้การ์ดค่าเริ่มต้น

เทสต์: `lib/__tests__/msg-icons.test.ts` · `lib/__tests__/discord-card.test.ts`

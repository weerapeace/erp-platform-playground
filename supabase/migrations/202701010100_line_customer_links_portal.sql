-- พอร์ทัลลูกค้า (ข้อ 3 เจ้าของเลือก 2026-12-03): หลายคนต่อร้าน — แอดมินตั้งบทบาท + จำกัดส่วนที่เห็นรายคนได้
-- additive ล้วน · ว่าง/null = เห็นทุกส่วน (พฤติกรรมเดิม)
alter table public.line_customer_links add column if not exists contact_role text;
alter table public.line_customer_links add column if not exists portal_sections text[];
comment on column public.line_customer_links.contact_role is 'บทบาทผู้ติดต่อของร้าน เช่น เจ้าของร้าน/จัดซื้อ/บัญชี (พอร์ทัลลูกค้า)';
comment on column public.line_customer_links.portal_sections is 'ส่วนพอร์ทัลที่คนนี้เห็น (status/order/images/samples/bills) · null/ว่าง = ทุกส่วน';

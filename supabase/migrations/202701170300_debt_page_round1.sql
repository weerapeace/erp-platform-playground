-- หน้า "หนี้" รอบ 1 (สเปกการเงิน 7 · ดีไซน์ภาพ 1-2) — เพิ่มคอลัมน์อย่างเดียว ไม่แก้/ลบข้อมูลเดิม
--   1) loan_contracts.lender_category  ผู้ให้กู้เป็น "ธนาคาร/สถาบัน" หรือ "คนรู้จัก" (แยกหมวดในหน้า "หนี้อยู่ที่ไหนบ้าง")
--      เดิมไม่มีช่องไหนบอกได้ (owner_type = ใครเป็นคนกู้ ไม่ใช่ใครให้กู้) → เติมค่าเริ่มให้ก้อนเดิมจากชื่อผู้ให้กู้ / ประเภทเงินกู้
--   2) loan_contracts.stated_monthly_payment  ยอดผ่อนต่อเดือนตามสัญญา (ที่ผู้ใช้กรอกเอง) — estimated_monthly_payment ระบบคำนวณ แก้ไม่ได้
--   3) loan_contracts.remaining_installments  งวดที่เหลือ (สินเชื่อรถ / จำนำทะเบียน)
--   4) debt_restructures.restructure_kind     รูปแบบการปรับโครงสร้าง (สเปก 7.3)
alter table public.loan_contracts
  add column if not exists lender_category text check (lender_category in ('institution', 'person')),
  add column if not exists stated_monthly_payment numeric check (stated_monthly_payment is null or stated_monthly_payment >= 0),
  add column if not exists remaining_installments integer check (remaining_installments is null or remaining_installments >= 0);

alter table public.debt_restructures
  add column if not exists restructure_kind text check (restructure_kind in
    ('extend', 'reduce_installment', 'payment_holiday', 'consolidate', 'convert', 'reduce_limit', 'rate_change'));

-- ค่าเริ่มของก้อนเดิม (เฉพาะแถวที่ยังว่าง): ชื่อผู้ให้กู้มีคำว่า ธนาคาร / บริษัท / จำกัด / bank / ลีสซิ่ง / สหกรณ์ หรือเป็นสินเชื่อรถ/ลีสซิ่ง/เครื่องจักร = สถาบัน · นอกนั้น = คนรู้จัก
update public.loan_contracts
   set lender_category = case
     when coalesce(lender_name, '') ~* '(ธนาคาร|บริษัท|จำกัด|bank|ลีสซิ่ง|leasing|สหกรณ์|finance)' or loan_type in ('vehicle', 'leasing', 'machine')
       then 'institution' else 'person' end
 where lender_category is null;

-- ทะเบียน field กลาง → แก้ได้ใน drawer หมวด "กรอกทีหลังได้"
with f(field_key, label, label_en, ui, dtype, ord, help, opts) as (values
  ('lender_category', 'ผู้ให้กู้เป็น', 'Lender category', 'select', 'text', 1000, 'ธนาคาร/สถาบัน หรือ คนรู้จัก — ใช้แยกหมวดในหน้าหนี้',
     '{"options":["institution","person"],"labels":{"institution":"ธนาคาร / สถาบันการเงิน","person":"คนรู้จัก / พี่น้อง"}}'::jsonb),
  ('stated_monthly_payment', 'ยอดผ่อนต่อเดือน (ตามสัญญา)', 'Stated monthly payment', 'currency', 'numeric', 1008, 'ใช้เมื่อยังไม่มีตารางผ่อน — ระบบใช้ยอดนี้แทนการประมาณ', '{}'::jsonb),
  ('remaining_installments', 'งวดที่เหลือ', 'Remaining installments', 'number', 'integer', 1009, 'สำหรับสินเชื่อรถ / จำนำทะเบียน', '{}'::jsonb)
)
insert into public.erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
  is_visible, is_required, is_editable, is_filterable, is_sortable, show_in_form, form_column_span, display_order, help_text, options, is_active)
select m.id, f.field_key, f.field_key, f.label, f.label_en, f.ui, f.dtype, 'physical', 'กรอกทีหลังได้',
  false, false, true, f.field_key = 'lender_category', false, true, 1, f.ord, f.help, f.opts, true
from f join public.erp_modules m on m.module_key = 'loan-contracts'
where not exists (select 1 from public.erp_module_fields x where x.module_id = m.id and x.field_key = f.field_key);

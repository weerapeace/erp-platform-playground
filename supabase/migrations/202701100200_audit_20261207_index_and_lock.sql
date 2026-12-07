-- ตรวจทั้งระบบ 2026-12-07 (เจ้าของอนุมัติ "ทำครบทั้ง 2-5")
-- ย้อนกลับ: supabase/security/20261207_index_and_lock_ROLLBACK.sql
--
-- ⚠️ รันช่วงคนใช้น้อย (23:00–01:00 ไทย) — DDL ทำให้ PostgREST รีโหลด schema สะดุด ~10 วินาที
--
-- ก่อนเขียนไฟล์นี้ตรวจแล้วว่า:
--   • ไม่มี view / ฟังก์ชันแบบ invoker ที่อ่านตารางที่ล็อก
--   • pg_stat_statements (ตั้งแต่ 2026-11-12) ไม่มีคำสั่งจาก role authenticated อ่านตารางที่ล็อกเลย
--     (ยกเว้น banks = รายชื่อธนาคาร ไม่ใช่ความลับ → ไม่ล็อก · ใบลดหนี้ หน้าใบวางบิลอ่านด้วยสิทธิ์ผู้ใช้ → ไม่ล็อก)
--   • โค้ดทุกจุดที่อ่าน/เขียนตารางเหล่านี้ใช้ supabaseAdmin() หลังด่าน guardApi อยู่แล้ว

-- ── ข้อ 2: ความเร็ว ─────────────────────────────────────────────
-- คำสั่งที่ใช้เวลาฐานข้อมูลมากที่สุด (assets.r2_key = ANY(...), 82k ครั้ง) ไล่อ่านทั้ง 22k แถวทุกครั้ง
create index if not exists idx_assets_r2_key on public.assets (r2_key) where r2_key is not null;

-- สารบัญซ้ำ (เหลือตัวที่ผูกกับ constraint / ตัวเดียวพอ)
drop index if exists public.attendance_import_rows_batch_row_key_uidx;   -- ซ้ำกับ constraint ..._batch_id_row_key_key
drop index if exists public.platform_category_mappings_cat_pf_uniq;      -- ซ้ำกับ constraint ..._central_category_id_platform_id_key
drop index if exists public.sku_bundle_items_sku_idx;                    -- ซ้ำกับ sku_bundle_items_sku_id_idx

-- ── ข้อ 3: ตารางที่ใครล็อกอินก็เขียนได้ตรง ๆ ────────────────────
-- รายการประจำในทะเบียนเงินเดือน: เดิมใครล็อกอินก็อ่าน/แก้ได้ → เหลือเฉพาะคนมีบทบาทเงินเดือน (แบบเดียวกับ cost_centers)
drop policy if exists payroll_register_recurring_items_select on public.payroll_register_recurring_items;
drop policy if exists payroll_register_recurring_items_write  on public.payroll_register_recurring_items;
create policy payroll_register_recurring_items_payroll_roles on public.payroll_register_recurring_items
  for all to authenticated
  using (has_payroll_role(array['hr','finance','owner','admin']::payroll_role[]))
  with check (has_payroll_role(array['hr','finance','owner','admin']::payroll_role[]));

-- ตัวเลือก dropdown: อ่านได้เหมือนเดิม · เขียนผ่าน /api/lookups (ด่าน guard + audit) เท่านั้น
drop policy if exists erp_lookups_insert on public.erp_lookups;
drop policy if exists erp_lookups_update on public.erp_lookups;
drop policy if exists erp_lookups_delete on public.erp_lookups;
drop policy if exists erp_lookup_types_write on public.erp_lookup_types;

-- ── ข้อ 4: ข้อมูลลับที่ใครล็อกอินก็อ่านตรงได้ ───────────────────
-- เงินกู้ / OD / กระแสเงินสด / หนี้บัตร / ราคาซัพพลายเออร์ / ค่าแรงรายชิ้น / ค่าตั้งระบบ
-- หน้าเว็บอ่านผ่าน API ที่ใช้ service role + ตรวจสิทธิ์อยู่แล้ว → ปิดทางอ่านตรงด้วยสิทธิ์ผู้ใช้
drop policy if exists cf_notes_sel                 on public.cashflow_board_notes;
drop policy if exists cf_manual_sel                on public.cashflow_manual_items;
drop policy if exists cashflow_ob_sel              on public.cashflow_opening_balances;
drop policy if exists cost_centers_sel_auth        on public.cost_centers;          -- ยังเหลือ policy ของบทบาทเงินเดือน
drop policy if exists debt_cards_sel               on public.debt_cards;
drop policy if exists loan_charge_types_sel        on public.loan_charge_types;
drop policy if exists loan_contract_fees_sel       on public.loan_contract_fees;
drop policy if exists loan_contracts_sel           on public.loan_contracts;
drop policy if exists loan_drawdowns_sel           on public.loan_drawdowns;
drop policy if exists loan_inst_sel                on public.loan_installments;
drop policy if exists loan_alloc_sel               on public.loan_payment_allocations;
drop policy if exists loan_payment_lines_sel       on public.loan_payment_lines;
drop policy if exists loan_pay_sel                 on public.loan_payments;
drop policy if exists loan_restructurings_sel      on public.loan_restructurings;
drop policy if exists loan_sched_ver_sel           on public.loan_schedule_versions;
drop policy if exists od_daily_sel                 on public.od_daily_balances;
drop policy if exists od_fac_sel                   on public.od_facilities;
drop policy if exists od_recon_sel                 on public.od_interest_reconciliations;
drop policy if exists od_txn_sel                   on public.od_transactions;
drop policy if exists supplier_price_history_read  on public.supplier_price_history;
drop policy if exists piecework_rate_history_read  on public.piecework_rate_history;
drop policy if exists piecework_jobs_read          on public.piecework_jobs;
drop policy if exists mo_piecework_read            on public.mo_piecework;
drop policy if exists bom_piecework_lines_read     on public.bom_piecework_lines;
drop policy if exists app_settings_read            on public.app_settings;

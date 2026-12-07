-- ย้อนกลับ migration 202701100200_audit_20261207_index_and_lock.sql
-- ใช้เมื่อหน้าใดพังเพราะอ่านตารางไม่ได้ (ได้ข้อมูลว่าง / permission denied) — ย้อนเฉพาะบรรทัดของตารางนั้นก็ได้

-- ข้อ 4: คืนสิทธิ์อ่านให้คนที่ล็อกอิน
create policy cf_notes_sel                on public.cashflow_board_notes        for select to authenticated using (true);
create policy cf_manual_sel               on public.cashflow_manual_items       for select to authenticated using (true);
create policy cashflow_ob_sel             on public.cashflow_opening_balances   for select to authenticated using (true);
create policy cost_centers_sel_auth       on public.cost_centers                for select to authenticated using (true);
create policy debt_cards_sel              on public.debt_cards                  for select to authenticated using (true);
create policy loan_charge_types_sel       on public.loan_charge_types           for select to authenticated using (true);
create policy loan_contract_fees_sel      on public.loan_contract_fees          for select to authenticated using (true);
create policy loan_contracts_sel          on public.loan_contracts              for select to authenticated using (true);
create policy loan_drawdowns_sel          on public.loan_drawdowns              for select to authenticated using (true);
create policy loan_inst_sel               on public.loan_installments           for select to authenticated using (true);
create policy loan_alloc_sel              on public.loan_payment_allocations    for select to authenticated using (true);
create policy loan_payment_lines_sel      on public.loan_payment_lines          for select to authenticated using (true);
create policy loan_pay_sel                on public.loan_payments               for select to authenticated using (true);
create policy loan_restructurings_sel     on public.loan_restructurings         for select to authenticated using (true);
create policy loan_sched_ver_sel          on public.loan_schedule_versions      for select to authenticated using (true);
create policy od_daily_sel                on public.od_daily_balances           for select to authenticated using (true);
create policy od_fac_sel                  on public.od_facilities               for select to authenticated using (true);
create policy od_recon_sel                on public.od_interest_reconciliations for select to authenticated using (true);
create policy od_txn_sel                  on public.od_transactions             for select to authenticated using (true);
create policy supplier_price_history_read on public.supplier_price_history      for select to authenticated using (true);
create policy piecework_rate_history_read on public.piecework_rate_history      for select to authenticated using (true);
create policy piecework_jobs_read         on public.piecework_jobs              for select to authenticated using (true);
create policy mo_piecework_read           on public.mo_piecework                for select to authenticated using (true);
create policy bom_piecework_lines_read    on public.bom_piecework_lines         for select to authenticated using (true);
create policy app_settings_read           on public.app_settings                for select to authenticated using (true);

-- ข้อ 3
drop policy if exists payroll_register_recurring_items_payroll_roles on public.payroll_register_recurring_items;
create policy payroll_register_recurring_items_select on public.payroll_register_recurring_items
  for select using (auth.role() = 'authenticated');
create policy payroll_register_recurring_items_write on public.payroll_register_recurring_items
  for all using (auth.role() = 'authenticated') with check (auth.role() = 'authenticated');
create policy erp_lookups_insert on public.erp_lookups for insert to authenticated with check (true);
create policy erp_lookups_update on public.erp_lookups for update to authenticated using (true);
create policy erp_lookups_delete on public.erp_lookups for delete to authenticated using (true);
create policy erp_lookup_types_write on public.erp_lookup_types for all to authenticated using (true) with check (true);

-- ข้อ 2 (สารบัญ — ปกติไม่ต้องย้อน)
-- drop index if exists public.idx_assets_r2_key;
-- create unique index attendance_import_rows_batch_row_key_uidx on public.attendance_import_rows (batch_id, row_key);
-- create unique index platform_category_mappings_cat_pf_uniq on public.platform_category_mappings (central_category_id, platform_id);
-- create index sku_bundle_items_sku_idx on public.sku_bundle_items (sku_id);

# Preliminary Live-to-Repository Migration Name Reconciliation

**Date:** 2026-12-11  
**Live project:** `lokli-dev` (`bfjbotflpnpaxqdobjwv`)  
**Repository ref:** `integration/production-readiness-2026-12-10` (`0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`)

## Scope and safety

Read-only inventory. This compares normalized migration names after stripping a leading 14-digit timestamp prefix from the repository filename and compares them with the live migration `name` field. It does **not** compare SQL contents, checksums, effects, dependencies, or resulting schema. A name match is a candidate mapping only, never permission to replay or edit migration history.

No live database writes, migrations, resets, schema changes, or data changes were performed.

## Results

- Live migration entries: **209**
- Repository SQL migration files: **203**
- Normalized names present on both sides: **165**
- Unambiguous one-to-one name candidates: **161**
- Ambiguous shared-name groups: **4**
- Live-only normalized names: **39**
- Repository-only normalized names: **38**

The earlier version-only comparison remains: 31 shared version IDs, 178 live-only version IDs, 172 repository-only version IDs. The different name-based counts are expected because migration timestamps were changed/renumbered and some migration names have duplicates. These are two separate comparisons, not contradictory schema verdicts.

## Unambiguous name candidates

| Normalized name | Live version | Repository version | Repository file |
|---|---:|---:|---|
| `add_store_to_existing_organization` | `20261206030336` | `20261206000300` | `supabase/migrations/20261206000300_add_store_to_existing_organization.sql` |
| `allow_delivery_assignment_timeline_event` | `20261207145745` | `20261207125312` | `supabase/migrations/20261207125312_allow_delivery_assignment_timeline_event.sql` |
| `allow_delivery_batch_timeline_events` | `20261210084535` | `20261210084535` | `supabase/migrations/20261210084535_allow_delivery_batch_timeline_events.sql` |
| `allow_partial_dispatch_after_grn` | `20261207080248` | `20261207001000` | `supabase/migrations/20261207001000_allow_partial_dispatch_after_grn.sql` |
| `allow_reserved_order_sales_with_expiry_guards` | `20261207085803` | `20261207002200` | `supabase/migrations/20261207002200_allow_reserved_order_sales_with_expiry_guards.sql` |
| `allow_wallet_payment_refunds` | `20261207112415` | `20261207005100` | `supabase/migrations/20261207005100_allow_wallet_payment_refunds.sql` |
| `apply_batch_expiry_guards_to_order_fulfilment` | `20261207085915` | `20261207002300` | `supabase/migrations/20261207002300_apply_batch_expiry_guards_to_order_fulfilment.sql` |
| `apply_org_owners_to_new_stores` | `20261206032112` | `20261206001000` | `supabase/migrations/20261206001000_apply_org_owners_to_new_stores.sql` |
| `atomic_retailer_store_onboarding` | `20261206025727` | `20261206000200` | `supabase/migrations/20261206000200_atomic_retailer_store_onboarding.sql` |
| `cancel_staged_delivery_batch` | `20261210084316` | `20261210084316` | `supabase/migrations/20261210084316_cancel_staged_delivery_batch.sql` |
| `cancelled_cod_payment_reconciliation` | `20261209174234` | `20261209131000` | `supabase/migrations/20261209131000_cancelled_cod_payment_reconciliation.sql` |
| `cap_partial_cod_invoice_rounding` | `20261210074312` | `20261210074312` | `supabase/migrations/20261210074312_cap_partial_cod_invoice_rounding.sql` |
| `cash_register_manager_reconciliation` | `20261207115920` | `20261207005700` | `supabase/migrations/20261207005700_cash_register_manager_reconciliation.sql` |
| `cash_register_shift_reconciliation` | `20261207115132` | `20261207005300` | `supabase/migrations/20261207005300_cash_register_shift_reconciliation.sql` |
| `catalogue_gtin_and_inactive_match_guard` | `20261208090853` | `20261208202000` | `supabase/migrations/20261208202000_catalogue_gtin_and_inactive_match_guard.sql` |
| `catalogue_import_review_and_provenance` | `20261208090144` | `20261208201000` | `supabase/migrations/20261208201000_catalogue_import_review_and_provenance.sql` |
| `checkout_cod_and_idempotency` | `20261207162738` | `20261207215600` | `supabase/migrations/20261207215600_checkout_cod_and_idempotency.sql` |
| `consume_reserved_stock_on_delivery` | `20261206052213` | `20261206000500` | `supabase/migrations/20261206000500_consume_reserved_stock_on_delivery.sql` |
| `customer_approved_substitution_reservation` | `20261208035020` | `20261208124000` | `supabase/migrations/20261208124000_customer_approved_substitution_reservation.sql` |
| `customer_cart_quantity_and_remove` | `20261208033641` | `20261208091500` | `supabase/migrations/20261208091500_customer_cart_quantity_and_remove.sql` |
| `customer_delivery_proof_metadata` | `20261210084222` | `20261210084222` | `supabase/migrations/20261210084222_customer_delivery_proof_metadata.sql` |
| `customer_directory_includes_pos_history` | `20261207103204` | `20261207004200` | `supabase/migrations/20261207004200_customer_directory_includes_pos_history.sql` |
| `customer_management_permission` | `20261207101910` | `20261207003600` | `supabase/migrations/20261207003600_customer_management_permission.sql` |
| `customer_marketplace_product_media_and_catalog_v2` | `20261208053124` | `20261208170000` | `supabase/migrations/20261208170000_customer_marketplace_product_media_and_catalog_v2.sql` |
| `customer_marketplace_store_postal_code` | `20261208075835` | `20261208180000` | `supabase/migrations/20261208180000_customer_marketplace_store_postal_code.sql` |
| `customer_order_and_substitution_in_app_notifications` | `20261208042555` | `20261208143000` | `supabase/migrations/20261208143000_customer_order_and_substitution_in_app_notifications.sql` |
| `customer_preacceptance_cancellation` | `20261208034326` | `20261208114500` | `supabase/migrations/20261208114500_customer_preacceptance_cancellation.sql` |
| `debit_customer_wallet_for_pos_tender` | `20261208042911` | `20261208153000` | `supabase/migrations/20261208153000_debit_customer_wallet_for_pos_tender.sql` |
| `deduplicate_legacy_group_buy_schema` | `20261207072551` | `20261207070000` | `supabase/migrations/20261207070000_deduplicate_legacy_group_buy_schema.sql` |
| `delivery_batch_failed_attempt_recovery` | `20261210084621` | `20261210084621` | `supabase/migrations/20261210084621_delivery_batch_failed_attempt_recovery.sql` |
| `delivery_batch_otp_null_guard` | `20261210034416` | `20261210034416` | `supabase/migrations/20261210034416_delivery_batch_otp_null_guard.sql` |
| `delivery_batch_proof_storage_scope` | `20261210082017` | `20261210082017` | `supabase/migrations/20261210082017_delivery_batch_proof_storage_scope.sql` |
| `delivery_otp_and_proof_of_delivery` | `20261208042248` | `20261208140000` | `supabase/migrations/20261208140000_delivery_otp_and_proof_of_delivery.sql` |
| `deny_unknown_store_permission_keys` | `20261206035627` | `20261206001900` | `supabase/migrations/20261206001900_deny_unknown_store_permission_keys.sql` |
| `email_based_organization_invitations` | `20261206031347` | `20261206000601` | `supabase/migrations/20261206000601_email_based_organization_invitations.sql` |
| `fifo_batch_cost_and_profitability_report` | `20261208043028` | `20261208154000` | `supabase/migrations/20261208154000_fifo_batch_cost_and_profitability_report.sql` |
| `fix_cod_order_pos_sale_json_loop_targets` | `20261207110544` | `20261207004600` | `supabase/migrations/20261207004600_fix_cod_order_pos_sale_json_loop_targets.sql` |
| `fix_customer_tag_normalization` | `20261207102051` | `20261207003700` | `supabase/migrations/20261207003700_fix_customer_tag_normalization.sql` |
| `fix_email_invitation_validation` | `20261206031714` | `20261206000800` | `supabase/migrations/20261206000800_fix_email_invitation_validation.sql` |
| `fix_invoice_assortment_org_scope` | `20261207094534` | `20261207003000` | `supabase/migrations/20261207003000_fix_invoice_assortment_org_scope.sql` |
| `fix_multi_store_payment_group_status` | `20261207112707` | `20261207005200` | `supabase/migrations/20261207005200_fix_multi_store_payment_group_status.sql` |
| `fix_retailer_onboarding_insert_grants` | `20261209090340` | `20261209145000` | `supabase/migrations/20261209145000_fix_retailer_onboarding_insert_grants.sql` |
| `fix_supplier_dispatch_and_grn_idempotency` | `20261207080111` | `20261207000800` | `supabase/migrations/20261207000800_fix_supplier_dispatch_and_grn_idempotency.sql` |
| `grn_multiple_lot_splits` | `20261207090838` | `20261207002400` | `supabase/migrations/20261207002400_grn_multiple_lot_splits.sql` |
| `group_buy_booking_hardening` | `20261207064105` | `20261207000200` | `supabase/migrations/20261207000200_group_buy_booking_hardening.sql` |
| `group_buy_booking_history_rls` | `20261209124854` | `20261209130500` | `supabase/migrations/20261209130500_group_buy_booking_history_rls.sql` |
| `group_buy_booking_order_conversion` | `20261209124714` | `20261209130000` | `supabase/migrations/20261209130000_group_buy_booking_order_conversion.sql` |
| `group_buy_campaign_summaries` | `20261207064532` | `20261207000400` | `supabase/migrations/20261207000400_group_buy_campaign_summaries.sql` |
| `group_buy_marketplace_and_supplier_procurement` | `20261207064000` | `20261207000100` | `supabase/migrations/20261207000100_group_buy_marketplace_and_supplier_procurement.sql` |
| `harden_cod_replay_and_refund_group_status` | `20261207112306` | `20261207005000` | `supabase/migrations/20261207005000_harden_cod_replay_and_refund_group_status.sql` |
| `harden_delivery_otp_attempts_and_disable_bypass` | `20261208042411` | `20261208141000` | `supabase/migrations/20261208141000_harden_delivery_otp_attempts_and_disable_bypass.sql` |
| `harden_invoice_batch_ledger_and_gst_split` | `20261207094223` | `20261207002900` | `supabase/migrations/20261207002900_harden_invoice_batch_ledger_and_gst_split.sql` |
| `harden_khata_idempotency_and_totals` | `20261207102808` | `20261207003900` | `supabase/migrations/20261207003900_harden_khata_idempotency_and_totals.sql` |
| `harden_private_procurement_objects` | `20261207080313` | `20261207001100` | `supabase/migrations/20261207001100_harden_private_procurement_objects.sql` |
| `harden_product_submission_image_ownership` | `20261208082440` | `20261208191000` | `supabase/migrations/20261208191000_harden_product_submission_image_ownership.sql` |
| `harden_supplier_invoice_review_dispute_path` | `20261208141413` | `20261208141413` | `supabase/migrations/20261208141413_harden_supplier_invoice_review_dispute_path.sql` |
| `india_catalogue_taxonomy_and_import_staging` | `20261208083214` | `20261208200000` | `supabase/migrations/20261208200000_india_catalogue_taxonomy_and_import_staging.sql` |
| `indian_financial_year_document_counters` | `20261207080232` | `20261207000900` | `supabase/migrations/20261207000900_indian_financial_year_document_counters.sql` |
| `indian_pos_payment_methods` | `20261207112037` | `20261207004900` | `supabase/migrations/20261207004900_indian_pos_payment_methods.sql` |
| `inventory_batch_source_movement_link` | `20261210093110` | `20261210150000` | `supabase/migrations/20261210150000_inventory_batch_source_movement_link.sql` |
| `inventory_batch_untracked_reconciliation` | `20261210100922` | `20261210180000` | `supabase/migrations/20261210180000_inventory_batch_untracked_reconciliation.sql` |
| `khata_india_date_and_settled_history` | `20261207102847` | `20261207004000` | `supabase/migrations/20261207004000_khata_india_date_and_settled_history.sql` |
| `link_invoice_grn_items_to_inventory_batches` | `20261207095507` | `20261207003400` | `supabase/migrations/20261207003400_link_invoice_grn_items_to_inventory_batches.sql` |
| `link_pos_credit_ledger_to_bill` | `20261207103718` | `20261207004400` | `supabase/migrations/20261207004400_link_pos_credit_ledger_to_bill.sql` |
| `live_customer_cart_add_item` | `20261207164051` | `20261207222500` | `supabase/migrations/20261207222500_live_customer_cart_add_item.sql` |
| `lokli_atomic_multi_store_checkout` | `20261205195403` | `20261205195403` | `supabase/migrations/20261205195403_lokli_atomic_multi_store_checkout.sql` |
| `lokli_cart_validation_and_fk_index_hardening` | `20261205184552` | `20261205184552` | `supabase/migrations/20261205184552_lokli_cart_validation_and_fk_index_hardening.sql` |
| `lokli_delivery_assignee_completion_and_scoped_queue` | `20261207124730` | `20261207124730` | `supabase/migrations/20261207124730_lokli_delivery_assignee_completion_and_scoped_queue.sql` |
| `lokli_delivery_queue_and_store_team_assignment` | `20261207124704` | `20261207124704` | `supabase/migrations/20261207124704_lokli_delivery_queue_and_store_team_assignment.sql` |
| `lokli_in_app_notifications` | `20261206094050` | `20261206001001` | `supabase/migrations/20261206001001_lokli_in_app_notifications.sql` |
| `lokli_multi_store_cart_checkout_foundation` | `20261205184532` | `20261205184532` | `supabase/migrations/20261205184532_lokli_multi_store_cart_checkout_foundation.sql` |
| `lokli_pos_billing_foundation` | `20261206042129` | `20261206000502` | `supabase/migrations/20261206000502_lokli_pos_billing_foundation.sql` |
| `lokli_store_inventory_foundation` | `20261205201906` | `20261206000100` | `supabase/migrations/20261206000100_lokli_store_inventory_foundation.sql` |
| `lokli_wallet_loyalty_group_buying_foundation` | `20261206094619` | `20261206001100` | `supabase/migrations/20261206001100_lokli_wallet_loyalty_group_buying_foundation.sql` |
| `manual_inventory_batch_inward_with_unit_cost` | `20261208043422` | `20261208155200` | `supabase/migrations/20261208155200_manual_inventory_batch_inward_with_unit_cost.sql` |
| `manual_inventory_inward_batch_tracking` | `20261207085243` | `20261207002000` | `supabase/migrations/20261207002000_manual_inventory_inward_batch_tracking.sql` |
| `manual_reorder_purchase_orders` | `20261207094847` | `20261207003100` | `supabase/migrations/20261207003100_manual_reorder_purchase_orders.sql` |
| `mark_billed_order_items_fulfilled_on_delivery` | `20261208043333` | `20261208155100` | `supabase/migrations/20261208155100_mark_billed_order_items_fulfilled_on_delivery.sql` |
| `monthly_store_report_packs_and_schedule` | `20261207123953` | `20261207006200` | `supabase/migrations/20261207006200_monthly_store_report_packs_and_schedule.sql` |
| `multi_invoice_cod_partial_billing` | `20261210053301` | `20261210120000` | `supabase/migrations/20261210120000_multi_invoice_cod_partial_billing.sql` |
| `multi_invoice_payment_refund_reconciliation` | `20261210050750` | `20261210050750` | `supabase/migrations/20261210050750_multi_invoice_payment_refund_reconciliation.sql` |
| `order_delivery_batch_foundation` | `20261210024208` | `20261210024208` | `supabase/migrations/20261210024208_order_delivery_batch_foundation.sql` |
| `order_delivery_batch_read_rpcs` | `20261210035444` | `20261210035444` | `supabase/migrations/20261210035444_order_delivery_batch_read_rpcs.sql` |
| `order_delivery_batch_workflows` | `20261210034356` | `20261210034356` | `supabase/migrations/20261210034356_order_delivery_batch_workflows.sql` |
| `order_item_billed_quantity_ledger` | `20261210042338` | `20261210042338` | `supabase/migrations/20261210042338_order_item_billed_quantity_ledger.sql` |
| `order_substitution_timeline_events` | `20261208034920` | `20261208123000` | `supabase/migrations/20261208123000_order_substitution_timeline_events.sql` |
| `organization_owner_safeguards` | `20261206031147` | `20261206000400` | `supabase/migrations/20261206000400_organization_owner_safeguards.sql` |
| `owner_safeguards_and_store_access_sync` | `20261206031240` | `20261206000501` | `supabase/migrations/20261206000501_owner_safeguards_and_store_access_sync.sql` |
| `partial_billing_rpc_security_wrapper` | `20261210053413` | `20261210123000` | `supabase/migrations/20261210123000_partial_billing_rpc_security_wrapper.sql` |
| `pos_customer_credit_and_khata_link` | `20261207103048` | `20261207004100` | `supabase/migrations/20261207004100_pos_customer_credit_and_khata_link.sql` |
| `prevent_cashier_self_review` | `20261207120235` | `20261207005800` | `supabase/migrations/20261207005800_prevent_cashier_self_review.sql` |
| `prevent_duplicate_po_invoice_stock_posting` | `20261207095249` | `20261207003300` | `supabase/migrations/20261207003300_prevent_duplicate_po_invoice_stock_posting.sql` |
| `prevent_incomplete_order_delivery` | `20261209185425` | `20261209185425` | `supabase/migrations/20261209185425_prevent_incomplete_order_delivery.sql` |
| `prevent_order_cancellation_after_billing` | `20261210084940` | `20261210084940` | `supabase/migrations/20261210084940_prevent_order_cancellation_after_billing.sql` |
| `product_submission_image_verification` | `20261208104454` | `20261208210000` | `supabase/migrations/20261208210000_product_submission_image_verification.sql` |
| `provider_neutral_online_payment_intents_and_webhook_inbox` | `20261208042830` | `20261208150000` | `supabase/migrations/20261208150000_provider_neutral_online_payment_intents_and_webhook_inbox.sql` |
| `purchase_invoice_grn_conversion` | `20261207093501` | `20261207002600` | `supabase/migrations/20261207002600_purchase_invoice_grn_conversion.sql` |
| `purchase_invoice_grn_reference_guard` | `20261207093819` | `20261207002700` | `supabase/migrations/20261207002700_purchase_invoice_grn_reference_guard.sql` |
| `purchase_invoice_human_review_guardrails` | `20261207092501` | `20261207002500` | `supabase/migrations/20261207002500_purchase_invoice_human_review_guardrails.sql` |
| `purchase_invoice_indian_gst_breakup` | `20261207094118` | `20261207002800` | `supabase/migrations/20261207002800_purchase_invoice_indian_gst_breakup.sql` |
| `purchase_invoice_ocr_intake` | `20261207091706` | `20261207002401` | `supabase/migrations/20261207002401_purchase_invoice_ocr_intake.sql` |
| `purchase_order_source_integrity` | `20261207095103` | `20261207003200` | `supabase/migrations/20261207003200_purchase_order_source_integrity.sql` |
| `reconcile_checkout_group_totals` | `20261208034811` | `20261208122000` | `supabase/migrations/20261208122000_reconcile_checkout_group_totals.sql` |
| `refresh_customer_order_after_delivery_failure` | `20261210084705` | `20261210084705` | `supabase/migrations/20261210084705_refresh_customer_order_after_delivery_failure.sql` |
| `reprice_substituted_order_items` | `20261208034602` | `20261208121500` | `supabase/migrations/20261208121500_reprice_substituted_order_items.sql` |
| `require_delivery_assignment_before_dispatch` | `20261207125043` | `20261207125043` | `supabase/migrations/20261207125043_require_delivery_assignment_before_dispatch.sql` |
| `require_khata_permission_for_pos_credit` | `20261207103222` | `20261207004300` | `supabase/migrations/20261207004300_require_khata_permission_for_pos_credit.sql` |
| `require_open_shift_for_cash_transactions` | `20261207115259` | `20261207005400` | `supabase/migrations/20261207005400_require_open_shift_for_cash_transactions.sql` |
| `retailer_customer_khata_ledger` | `20261207102523` | `20261207003800` | `supabase/migrations/20261207003800_retailer_customer_khata_ledger.sql` |
| `retailer_inventory_batches_and_grn_expiry_tracking` | `20261207082849` | `20261207001800` | `supabase/migrations/20261207001800_retailer_inventory_batches_and_grn_expiry_tracking.sql` |
| `retailer_inventory_controls` | `20261207082306` | `20261207001700` | `supabase/migrations/20261207001700_retailer_inventory_controls.sql` |
| `retailer_order_management` | `20261206051956` | `20261206000401` | `supabase/migrations/20261206000401_retailer_order_management.sql` |
| `retailer_payment_refunds_and_permissions` | `20261207111954` | `20261207004800` | `supabase/migrations/20261207004800_retailer_payment_refunds_and_permissions.sql` |
| `retailer_product_catalogue_submissions` | `20261208082238` | `20261208190000` | `supabase/migrations/20261208190000_retailer_product_catalogue_submissions.sql` |
| `retailer_store_operations_permission_matrix` | `20261206035542` | `20261206001800` | `supabase/migrations/20261206001800_retailer_store_operations_permission_matrix.sql` |
| `retire_legacy_group_buy_schema` | `20261207064824` | `20261207000500` | `supabase/migrations/20261207000500_retire_legacy_group_buy_schema.sql` |
| `revoke_legacy_supplier_adjustment_note_rpc` | `20261210100427` | `20261210170000` | `supabase/migrations/20261210170000_revoke_legacy_supplier_adjustment_note_rpc.sql` |
| `revoke_trigger_function_api_access_and_finalize_delivery_items` | `20261208043304` | `20261208155000` | `supabase/migrations/20261208155000_revoke_trigger_function_api_access_and_finalize_delivery_items.sql` |
| `scheduled_inventory_expiry_alerts` | `20261207085517` | `20261207002100` | `supabase/migrations/20261207002100_scheduled_inventory_expiry_alerts.sql` |
| `search_lokli_master_catalogue` | `20261208082548` | `20261208193000` | `supabase/migrations/20261208193000_search_lokli_master_catalogue.sql` |
| `secure_catalogue_admin_review_as_invoker` | `20261208082535` | `20261208192000` | `supabase/migrations/20261208192000_secure_catalogue_admin_review_as_invoker.sql` |
| `secure_store_creation_with_org_owner_sync` | `20261206032149` | `20261206001101` | `supabase/migrations/20261206001101_secure_store_creation_with_org_owner_sync.sql` |
| `store_customer_relationships_and_directory` | `20261207101849` | `20261207003500` | `supabase/migrations/20261207003500_store_customer_relationships_and_directory.sql` |
| `store_customer_report` | `20261207120616` | `20261207005900` | `supabase/migrations/20261207005900_store_customer_report.sql` |
| `store_inventory_report_include_zero_stock_offers` | `20261207120758` | `20261207006000` | `supabase/migrations/20261207006000_store_inventory_report_include_zero_stock_offers.sql` |
| `store_report_download_ledgers` | `20261207115716` | `20261207005600` | `supabase/migrations/20261207005600_store_report_download_ledgers.sql` |
| `store_report_server_pagination` | `20261207122308` | `20261207006100` | `supabase/migrations/20261207006100_store_report_server_pagination.sql` |
| `store_reports_data_rpc` | `20261207115646` | `20261207005500` | `supabase/migrations/20261207005500_store_reports_data_rpc.sql` |
| `substitution_customer_realtime_refresh` | `20261208034437` | `20261208120000` | `supabase/migrations/20261208120000_substitution_customer_realtime_refresh.sql` |
| `supabase_auth_foundation` | `20261205163912` | `20261205000100` | `supabase/migrations/20261205000100_supabase_auth_foundation.sql` |
| `supabase_public_marketplace_read_api` | `20261207073139` | `20261207080000` | `supabase/migrations/20261207080000_supabase_public_marketplace_read_api.sql` |
| `supplier_adjustment_acceptance_resolves_invoice_dispute` | `20261208165452` | `20261208165329` | `supabase/migrations/20261208165329_supplier_adjustment_acceptance_resolves_invoice_dispute.sql` |
| `supplier_adjustment_note_apply_balance_and_dispute_sync` | `20261208165112` | `20261208165112` | `supabase/migrations/20261208165112_supplier_adjustment_note_apply_balance_and_dispute_sync.sql` |
| `supplier_adjustment_note_payment_reservation_guard` | `20261208190302` | `20261208175100` | `supabase/migrations/20261208175100_supplier_adjustment_note_payment_reservation_guard.sql` |
| `supplier_adjustment_note_private_documents` | `20261208172126` | `20261208172126` | `supabase/migrations/20261208172126_supplier_adjustment_note_private_documents.sql` |
| `supplier_adjustment_note_sku_lines` | `20261208174350` | `20261208174350` | `supabase/migrations/20261208174350_supplier_adjustment_note_sku_lines.sql` |
| `supplier_adjustment_pending_balance_cap` | `20261210093821` | `20261210120100` | `supabase/migrations/20261210120100_supplier_adjustment_pending_balance_cap.sql` |
| `supplier_adjustment_sku_reservation_and_acceptance_guard` | `20261208174732` | `20261208174732` | `supabase/migrations/20261208174732_supplier_adjustment_sku_reservation_and_acceptance_guard.sql` |
| `supplier_adjustment_sku_rpc_authorization_hardening` | `20261208174925` | `20261208174925` | `supabase/migrations/20261208174925_supplier_adjustment_sku_rpc_authorization_hardening.sql` |
| `supplier_adjustment_sku_rpc_balance_fix` | `20261208174419` | `20261208174419` | `supabase/migrations/20261208174419_supplier_adjustment_sku_rpc_balance_fix.sql` |
| `supplier_adjustment_sku_tax_arithmetic_validation` | `20261209042508` | `20261209100000` | `supabase/migrations/20261209100000_supplier_adjustment_sku_tax_arithmetic_validation.sql` |
| `supplier_credit_debit_notes_and_adjustment_ledger` | `20261208165043` | `20261208165043` | `supabase/migrations/20261208165043_supplier_credit_debit_notes_and_adjustment_ledger.sql` |
| `supplier_credit_exposure_accounting_fix` | `20261208132505` | `20261208144000` | `supabase/migrations/20261208144000_supplier_credit_exposure_accounting_fix.sql` |
| `supplier_credit_exposure_across_term_versions` | `20261208132527` | `20261208145000` | `supabase/migrations/20261208145000_supplier_credit_exposure_across_term_versions.sql` |
| `supplier_credit_exposure_followup` | `20261208132448` | `20261208143001` | `supabase/migrations/20261208143001_supplier_credit_exposure_followup.sql` |
| `supplier_dispute_rpc_execute_grants_fix` | `20261208135647` | `20261208135647` | `supabase/migrations/20261208135647_supplier_dispute_rpc_execute_grants_fix.sql` |
| `supplier_group_buy_booking_history_access` | `20261207073838` | `20261207000600` | `supabase/migrations/20261207000600_supplier_group_buy_booking_history_access.sql` |
| `supplier_group_buy_summary_security` | `20261207064441` | `20261207000300` | `supabase/migrations/20261207000300_supplier_group_buy_summary_security.sql` |
| `supplier_invoice_dispute_resolution_and_payment_lock` | `20261208135641` | `20261208135641` | `supabase/migrations/20261208135641_supplier_invoice_dispute_resolution_and_payment_lock.sql` |
| `supplier_invoice_payment_ledger` | `20261207081613` | `20261207001500` | `supabase/migrations/20261207001500_supplier_invoice_payment_ledger.sql` |
| `supplier_invoice_reminder_security_hardening` | `20261208131739` | `20261208134500` | `supabase/migrations/20261208134500_supplier_invoice_reminder_security_hardening.sql` |
| `supplier_invoice_reminders` | `20261208131650` | `20261208133000` | `supabase/migrations/20261208133000_supplier_invoice_reminders.sql` |
| `supplier_invoice_review_scope_and_dispute_note` | `20261207081409` | `20261207001400` | `supabase/migrations/20261207001400_supplier_invoice_review_scope_and_dispute_note.sql` |
| `supplier_payment_idempotency_guard` | `20261207081719` | `20261207001600` | `supabase/migrations/20261207001600_supplier_payment_idempotency_guard.sql` |
| `supplier_payment_idempotency_replay_order` | `20261210094406` | `20261210153000` | `supabase/migrations/20261210153000_supplier_payment_idempotency_replay_order.sql` |
| `supplier_purchase_orders_dispatch_goods_receipts` | `20261207080046` | `20261207000700` | `supabase/migrations/20261207000700_supplier_purchase_orders_dispatch_goods_receipts.sql` |
| `supplier_reminder_private_rpc` | `20261208131808` | `20261208135000` | `supabase/migrations/20261208135000_supplier_reminder_private_rpc.sql` |
| `supplier_tax_invoice_reconciliation` | `20261207081226` | `20261207001300` | `supabase/migrations/20261207001300_supplier_tax_invoice_reconciliation.sql` |
| `sync_coowner_store_memberships` | `20261206032023` | `20261206000901` | `supabase/migrations/20261206000901_sync_coowner_store_memberships.sql` |
| `team_member_directory_and_role_sync` | `20261206031432` | `20261206000700` | `supabase/migrations/20261206000700_team_member_directory_and_role_sync.sql` |
| `true_sql_level_store_report_pagination` | `20261207123937` | `20261207006101` | `supabase/migrations/20261207006101_true_sql_level_store_report_pagination.sql` |

## Ambiguous shared-name groups — manual SQL review required

### `customer_order_tracking_and_dispatch_guard`
- Live: `20261206064022`, `20261206064143`
- Repository: `20261206000701` (supabase/migrations/20261206000701_customer_order_tracking_and_dispatch_guard.sql)

### `order_group_lifecycle_sync`
- Live: `20261208034301`, `20261208034323`
- Repository: `20261208113000` (supabase/migrations/20261208113000_order_group_lifecycle_sync.sql)

### `order_substitution_workflow`
- Live: `20261208034235`, `20261208034258`, `20261208034320`
- Repository: `20261208110000` (supabase/migrations/20261208110000_order_substitution_workflow.sql)

### `profile_policy_deduplication`
- Live: `20261205164021`, `20261205164035`
- Repository: `20261205000200` (supabase/migrations/20261205000200_profile_policy_deduplication.sql)

## Live-only normalized names

- `activate_trade_terms_po_pricing_guard` — `20261208123618`
- `align_paged_inventory_status_with_catalogue` — `20261207124232`
- `apply_accepted_trade_terms_to_purchase_orders_and_invoice_due_dates` — `20261208123550`
- `block_expired_batch_stock_from_sales_and_reservations` — `20261207083012`
- `correct_profitability_cogs_full_costed_lines` — `20261208043044`
- `correct_trade_terms_enforcement_after_po_pricing` — `20261208123612`
- `customer_homepage_live_offers_and_group_deals` — `20261208110736`
- `enforce_supplier_minimum_order_and_credit_limit` — `20261208123601`
- `fix_cart_rpc_fractional_quantity_count` — `20261207164131`
- `group_profitability_by_sale_and_sku_to_avoid_duplicate_costs` — `20261208043505`
- `harden_supplier_credit_exposure` — `20261208132411`
- `harden_supplier_product_submission_scope` — `20261208123219`
- `inventory_batch_fifo_consumption` — `20261207082934`
- `keep_delivery_otp_hashes_private_from_client_roles` — `20261208043543`
- `lock_store_status_to_trusted_backend` — `20261205171636`
- `lokli_catalogue_foundation` — `20261205173422`
- `lokli_catalogue_integrity_guardrails` — `20261205173806`
- `lokli_catalogue_select_policy_consolidation` — `20261205173435`
- `lokli_multi_owner_store_subowner_model` — `20261205172424`
- `lokli_onboarding_rls_policy_consolidation` — `20261205172011`
- `lokli_onboarding_rpc_rls_hardening` — `20261205171943`
- `lokli_org_membership_update_column_grants` — `20261205172529`
- `lokli_organization_store_membership_foundation` — `20261205171608`
- `lokli_owner_assignment_guardrails_and_fk_indexes` — `20261205172437`
- `lokli_trusted_organization_onboarding` — `20261205171858`
- `monthly_report_cron_bypass_auth_context` — `20261207124131`
- `monthly_report_pack_detail_rpc` — `20261207124004`
- `monthly_report_pack_payment_collection_summary` — `20261207124209`
- `monthly_report_pack_reconcile_collections_inventory` — `20261207124249`
- `preserve_cod_state_and_sync_checkout_payment_status` — `20261207110720`
- `private_document_counter_access_review` — `20261207080518`
- `purchase_order_ship_to_store_and_grn_guard` — `20261207080347`
- `restrict_trade_term_response_columns` — `20261208123237`
- `retailer_cod_collection_in_existing_pos_payment_ledger` — `20261207110046`
- `retailer_supplier_relationships_and_scorecards` — `20261207101247`
- `supplier_adjustment_note_pending_balance_reservation` — `20261208190234`
- `supplier_catalogue_submission_metadata_and_terms_hardening` — `20261208123100`
- `supplier_product_submissions_and_trade_terms` — `20261208123047`
- `supplier_trade_terms_counterparty_directory` — `20261208123126`

## Repository-only normalized names

- `align_paged_inventory_report_status` — `20261207006500` (supabase/migrations/20261207006500_align_paged_inventory_report_status.sql)
- `customer_address_default_and_delete` — `20261208094500` (supabase/migrations/20261208094500_customer_address_default_and_delete.sql)
- `enforce_store_scoped_store_visibility` — `20261206001600` (supabase/migrations/20261206001600_enforce_store_scoped_store_visibility.sql)
- `expand_customer_order_notification_types` — `20261211080000` (supabase/migrations/20261211080000_expand_customer_order_notification_types.sql)
- `fix_legacy_delivery_completion_ordering` — `20261211080200` (supabase/migrations/20261211080200_fix_legacy_delivery_completion_ordering.sql)
- `group_profitability_by_sale_and_sku` — `20261208155300` (supabase/migrations/20261208155300_group_profitability_by_sale_and_sku.sql)
- `guard_suspended_store_invitations` — `20261206001300` (supabase/migrations/20261206001300_guard_suspended_store_invitations.sql)
- `harden_store_invitation_listing` — `20261206001500` (supabase/migrations/20261206001500_harden_store_invitation_listing.sql)
- `harden_store_invitation_revocation` — `20261206001400` (supabase/migrations/20261206001400_harden_store_invitation_revocation.sql)
- `inventory_batch_fifo_and_expiry_guards` — `20261207001900` (supabase/migrations/20261207001900_inventory_batch_fifo_and_expiry_guards.sql)
- `keep_delivery_otp_hashes_private` — `20261208155400` (supabase/migrations/20261208155400_keep_delivery_otp_hashes_private.sql)
- `keep_signin_resilient_for_stale_store_invites` — `20261206001700` (supabase/migrations/20261206001700_keep_signin_resilient_for_stale_store_invites.sql)
- `lokli_core_entities_baseline` — `20261205000050` (supabase/migrations/20261205000050_lokli_core_entities_baseline.sql)
- `lokli_identity_schema_baseline` — `20261205000000` (supabase/migrations/20261205000000_lokli_identity_schema_baseline.sql)
- `monthly_report_cron_system_snapshot` — `20261207006300` (supabase/migrations/20261207006300_monthly_report_cron_system_snapshot.sql)
- `monthly_report_pack_collection_and_inventory_reconciliation` — `20261207006600` (supabase/migrations/20261207006600_monthly_report_pack_collection_and_inventory_reconciliation.sql)
- `monthly_report_pack_payment_collections` — `20261207006400` (supabase/migrations/20261207006400_monthly_report_pack_payment_collections.sql)
- `online_order_pos_billing` — `20261206000600` (supabase/migrations/20261206000600_online_order_pos_billing.sql)
- `preserve_cod_status_and_sync_checkout_payment` — `20261207004700` (supabase/migrations/20261207004700_preserve_cod_status_and_sync_checkout_payment.sql)
- `purchase_order_ship_to_store_and_gst_invoice_guard` — `20261207001200` (supabase/migrations/20261207001200_purchase_order_ship_to_store_and_gst_invoice_guard.sql)
- `realtime_store_order_updates` — `20261206000900` (supabase/migrations/20261206000900_realtime_store_order_updates.sql)
- `require_verified_delivery_completion` — `20261211080100` (supabase/migrations/20261211080100_require_verified_delivery_completion.sql)
- `retailer_cod_payment_collection` — `20261207004500` (supabase/migrations/20261207004500_retailer_cod_payment_collection.sql)
- `revoke_public_schema_truncate` — `20261209231000` (supabase/migrations/20261209231000_revoke_public_schema_truncate.sql)
- `secure_order_timeline_columns` — `20261206000801` (supabase/migrations/20261206000801_secure_order_timeline_columns.sql)
- `store_profitability_report` — `20261208154100` (supabase/migrations/20261208154100_store_profitability_report.sql)
- `store_scoped_team_invitations` — `20261206001200` (supabase/migrations/20261206001200_store_scoped_team_invitations.sql)
- `supplier_adjustment_note_financial_role_gates` — `20261210183000` (supabase/migrations/20261210183000_supplier_adjustment_note_financial_role_gates.sql)
- `supplier_invoice_dispute_financial_role_gates` — `20261210182000` (supabase/migrations/20261210182000_supplier_invoice_dispute_financial_role_gates.sql)
- `supplier_invoice_financial_role_and_balance_guards` — `20261210181000` (supabase/migrations/20261210181000_supplier_invoice_financial_role_and_balance_guards.sql)
- `supplier_invoice_payment_ledger_integrity_guard` — `20261210184000` (supabase/migrations/20261210184000_supplier_invoice_payment_ledger_integrity_guard.sql)
- `supplier_invoice_payment_reversal_ledger` — `20261210186000` (supabase/migrations/20261210186000_supplier_invoice_payment_reversal_ledger.sql)
- `supplier_payment_duplicate_reference_guard` — `20261210185000` (supabase/migrations/20261210185000_supplier_payment_duplicate_reference_guard.sql)
- `supplier_retailer_trade_terms_foundation` — `20261208142900` (supabase/migrations/20261208142900_supplier_retailer_trade_terms_foundation.sql)
- `supplier_retailer_trade_terms_workflow` — `20261210110000` (supabase/migrations/20261210110000_supplier_retailer_trade_terms_workflow.sql)
- `supplier_statement_reconciliation` — `20261210187000` (supabase/migrations/20261210187000_supplier_statement_reconciliation.sql)
- `supplier_trade_terms_financial_role_gates` — `20261210115000` (supabase/migrations/20261210115000_supplier_trade_terms_financial_role_gates.sql)
- `validate_cart_update_store_status` — `20261208093000` (supabase/migrations/20261208093000_validate_cart_update_store_status.sql)

## Next required work

1. Retrieve original SQL sources for all live-only and ambiguous entries from source branches, commits, deployment artifacts or backups.
2. Compute SQL hashes and compare normalized SQL effects, not just filenames.
3. Map each live migration to the exact repository file or record it as genuinely absent.
4. Classify every repository-only migration as already represented, not yet applied, superseded, or conflicting.
5. Compare resulting schema objects and validate a clean staging replay before proposing any live change.

**Status: INCOMPLETE / READ-ONLY.** This inventory narrows the search but does not resolve migration lineage. Do not run `db push`, reset, delete migration history, or replay migrations against the live project based on this report.

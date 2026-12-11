# Migration Lineage Candidate Map — SQL Source Blob Evidence

**Date:** 2026-12-11  
**Live project:** `lokli-dev` / `bfjbotflpnpaxqdobjwv`  
**Repository baseline:** `integration/production-readiness-2026-12-10`  
**Baseline commit:** `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`

## Method and limitations

This report maps live migration history entries to repository SQL files using normalized names (strip the repository filename's leading 14-digit timestamp, lowercase, compare with live migration name). It also records the Git blob SHA for each repository SQL file. Git blob SHA identifies the exact committed file content in this repository snapshot; it is **not** a checksum of SQL executed in the live database. The Supabase migration history endpoint exposes version/name metadata, not the original SQL body. Therefore this is source-candidate evidence, not semantic equivalence proof.

No live SQL, schema, data, migration history or policies were changed. No migration was replayed.

## Snapshot counts

- Live history entries: **209**
- Repository SQL migration files: **203**
- Normalized name groups shared: **165**
- Unambiguous one-to-one candidates: **161**
- Ambiguous shared-name groups: **4**
- Live-only normalized names: **39**
- Repository-only normalized names: **38**

## One-to-one candidate mappings

Each row is a candidate only. Compare the SQL file with the original deployed SQL or reconstruct effects from the schema before accepting equivalence.

| Live version | Live name | Repository version | Repository SQL file | Git blob SHA |
|---|---|---|---|---|
| `20261206030336` | `20261206000300_add_store_to_existing_organization` | `20261206000300` | `20261206000300_add_store_to_existing_organization.sql` | `fadc01733847765224137e875e875ab34660debc` |
| `20261207145745` | `allow_delivery_assignment_timeline_event` | `20261207125312` | `20261207125312_allow_delivery_assignment_timeline_event.sql` | `e41181a0c832cc85d377c6bbcc66979b85dc86f6` |
| `20261210084535` | `allow_delivery_batch_timeline_events` | `20261210084535` | `20261210084535_allow_delivery_batch_timeline_events.sql` | `6f48d16323db8aed36b8fbb5c3557e63aeb3ec4b` |
| `20261207080248` | `allow_partial_dispatch_after_grn` | `20261207001000` | `20261207001000_allow_partial_dispatch_after_grn.sql` | `24139635015a8b079c8cd038360fb11188b68cc3` |
| `20261207085803` | `allow_reserved_order_sales_with_expiry_guards` | `20261207002200` | `20261207002200_allow_reserved_order_sales_with_expiry_guards.sql` | `46a85746fc83bfe10af265b7d9728b5492117b6c` |
| `20261207112415` | `allow_wallet_payment_refunds` | `20261207005100` | `20261207005100_allow_wallet_payment_refunds.sql` | `f1f9e1dacb55b48d9d32939bd4955d84b9b9c62a` |
| `20261207085915` | `apply_batch_expiry_guards_to_order_fulfilment` | `20261207002300` | `20261207002300_apply_batch_expiry_guards_to_order_fulfilment.sql` | `6cc8997010beb8866b6bab2a9ed5ecdfec886b2a` |
| `20261206032112` | `20261206001000_apply_org_owners_to_new_stores` | `20261206001000` | `20261206001000_apply_org_owners_to_new_stores.sql` | `0c3c6e12a4a1dc988ae7d3451f318d935ea7175f` |
| `20261206025727` | `20261206000200_atomic_retailer_store_onboarding` | `20261206000200` | `20261206000200_atomic_retailer_store_onboarding.sql` | `a0aa3d4a8444d3c14dc75fd583b9450dfca515ba` |
| `20261210084316` | `cancel_staged_delivery_batch` | `20261210084316` | `20261210084316_cancel_staged_delivery_batch.sql` | `65226775b311ff8e2082d838532ed708ac351139` |
| `20261209174234` | `cancelled_cod_payment_reconciliation` | `20261209131000` | `20261209131000_cancelled_cod_payment_reconciliation.sql` | `52ec675eea9336c38a7d104bf4cfa542066ccf5e` |
| `20261210074312` | `cap_partial_cod_invoice_rounding` | `20261210074312` | `20261210074312_cap_partial_cod_invoice_rounding.sql` | `97aa6b4a4d2967ecdcbf35a25f5202ffcd491cbc` |
| `20261207115920` | `20261207005700_cash_register_manager_reconciliation` | `20261207005700` | `20261207005700_cash_register_manager_reconciliation.sql` | `6e2bd96abf7c74fd78b41554a3dfb9f780279b15` |
| `20261207115132` | `20261207005300_cash_register_shift_reconciliation` | `20261207005300` | `20261207005300_cash_register_shift_reconciliation.sql` | `1aeb507a269d6a37d92ba52897ffb2cb412a191b` |
| `20261208090853` | `catalogue_gtin_and_inactive_match_guard` | `20261208202000` | `20261208202000_catalogue_gtin_and_inactive_match_guard.sql` | `9c55638d34180e6bf528b4e681ab8b85f3153e8e` |
| `20261208090144` | `catalogue_import_review_and_provenance` | `20261208201000` | `20261208201000_catalogue_import_review_and_provenance.sql` | `6115648df7f6d99a5b9f2ac4e29d491831eecddf` |
| `20261207162738` | `checkout_cod_and_idempotency` | `20261207215600` | `20261207215600_checkout_cod_and_idempotency.sql` | `cfb72b26394127bdb6f69a1fa82740eebd8fc610` |
| `20261206052213` | `consume_reserved_stock_on_delivery` | `20261206000500` | `20261206000500_consume_reserved_stock_on_delivery.sql` | `c6d05653e24458085582226ced98b6d1be13f724` |
| `20261208035020` | `customer_approved_substitution_reservation` | `20261208124000` | `20261208124000_customer_approved_substitution_reservation.sql` | `e91ac58eee8199394a0c36ecc32222af1593d6f0` |
| `20261208033641` | `customer_cart_quantity_and_remove` | `20261208091500` | `20261208091500_customer_cart_quantity_and_remove.sql` | `d9f284c0b6eba6479626729ebe30dc79b9de82a5` |
| `20261210084222` | `customer_delivery_proof_metadata` | `20261210084222` | `20261210084222_customer_delivery_proof_metadata.sql` | `5d74cfebd3b0ba63e1d8bd84d7c3cbe2a2cf7893` |
| `20261207103204` | `20261207004200_customer_directory_includes_pos_history` | `20261207004200` | `20261207004200_customer_directory_includes_pos_history.sql` | `417f1796fcf4face455bc0bd9e71e9f0450bd1aa` |
| `20261207101910` | `20261207003600_customer_management_permission` | `20261207003600` | `20261207003600_customer_management_permission.sql` | `50cbbf58a5efa61df23ac45925dff16bcdaf5947` |
| `20261208053124` | `customer_marketplace_product_media_and_catalog_v2` | `20261208170000` | `20261208170000_customer_marketplace_product_media_and_catalog_v2.sql` | `e46f00ba0a71b14f6340aa625f279ebde627b798` |
| `20261208075835` | `customer_marketplace_store_postal_code` | `20261208180000` | `20261208180000_customer_marketplace_store_postal_code.sql` | `b8e3153ee47617529526fd53e2c0bd5c998ac865` |
| `20261208042555` | `customer_order_and_substitution_in_app_notifications` | `20261208143000` | `20261208143000_customer_order_and_substitution_in_app_notifications.sql` | `85f931867e51924004b91d5bbbc5920a05b863cd` |
| `20261208034326` | `customer_preacceptance_cancellation` | `20261208114500` | `20261208114500_customer_preacceptance_cancellation.sql` | `a9f4ee556b4e2b5fc673a2d7c99b0d9d6dbba73e` |
| `20261208042911` | `debit_customer_wallet_for_pos_tender` | `20261208153000` | `20261208153000_debit_customer_wallet_for_pos_tender.sql` | `85141e6e03a5705c235a82661d69db0e04351cca` |
| `20261207072551` | `deduplicate_legacy_group_buy_schema` | `20261207070000` | `20261207070000_deduplicate_legacy_group_buy_schema.sql` | `793d8f898f1e9e402d27e1e7ddecdcefa3050b37` |
| `20261210084621` | `delivery_batch_failed_attempt_recovery` | `20261210084621` | `20261210084621_delivery_batch_failed_attempt_recovery.sql` | `a19b5fbc491ab60611cc9d2f6b7cbab704ddaa16` |
| `20261210034416` | `delivery_batch_otp_null_guard` | `20261210034416` | `20261210034416_delivery_batch_otp_null_guard.sql` | `736f0f1d495ee22fbc97fffea38667a1b3012918` |
| `20261210082017` | `delivery_batch_proof_storage_scope` | `20261210082017` | `20261210082017_delivery_batch_proof_storage_scope.sql` | `98e952be8e73ed5281076a11ce8e024482adb7c1` |
| `20261208042248` | `delivery_otp_and_proof_of_delivery` | `20261208140000` | `20261208140000_delivery_otp_and_proof_of_delivery.sql` | `2c53aedba5cc660b964cfa8eabf5fef699356a88` |
| `20261206035627` | `deny_unknown_store_permission_keys` | `20261206001900` | `20261206001900_deny_unknown_store_permission_keys.sql` | `457c8bbe7da7437b23e5f0ec2e3c741dc503d8f2` |
| `20261206031347` | `20261206000600_email_based_organization_invitations` | `20261206000601` | `20261206000601_email_based_organization_invitations.sql` | `d0f423376c3b8fa0ad1c2533b4dd4bf46c64a89a` |
| `20261208043028` | `fifo_batch_cost_and_profitability_report` | `20261208154000` | `20261208154000_fifo_batch_cost_and_profitability_report.sql` | `6a074167438047cd483675a1f6587e4bccc87142` |
| `20261207110544` | `fix_cod_order_pos_sale_json_loop_targets` | `20261207004600` | `20261207004600_fix_cod_order_pos_sale_json_loop_targets.sql` | `51179e1bc0b24f73dacc832e4e47c0b21bdcc666` |
| `20261207102051` | `20261207003700_fix_customer_tag_normalization` | `20261207003700` | `20261207003700_fix_customer_tag_normalization.sql` | `662f775d98745b375fcd03fac33a0a6376e03bec` |
| `20261206031714` | `20261206000800_fix_email_invitation_validation` | `20261206000800` | `20261206000800_fix_email_invitation_validation.sql` | `6372f34474f73d0a71ab52438b8e2b5344c96616` |
| `20261207094534` | `fix_invoice_assortment_org_scope` | `20261207003000` | `20261207003000_fix_invoice_assortment_org_scope.sql` | `3ecf931036a5b128d891902a897f53cad1410643` |
| `20261207112707` | `fix_multi_store_payment_group_status` | `20261207005200` | `20261207005200_fix_multi_store_payment_group_status.sql` | `edd5f1309a20c77bdbe971dcf211c7c6bc66a401` |
| `20261209090340` | `fix_retailer_onboarding_insert_grants` | `20261209145000` | `20261209145000_fix_retailer_onboarding_insert_grants.sql` | `536f7e793f6194b31696096f19163e3ea1768a96` |
| `20261207080111` | `fix_supplier_dispatch_and_grn_idempotency` | `20261207000800` | `20261207000800_fix_supplier_dispatch_and_grn_idempotency.sql` | `cd4f79cb88180af7fc61ad735529b0b0b3b36b29` |
| `20261207090838` | `grn_multiple_lot_splits` | `20261207002400` | `20261207002400_grn_multiple_lot_splits.sql` | `31a8b72f055fdfe315bc96af5a176bf0e134c5de` |
| `20261207064105` | `group_buy_booking_hardening` | `20261207000200` | `20261207000200_group_buy_booking_hardening.sql` | `4a0c8e74f1dc65021ea833c4de0f3c619f8cca79` |
| `20261209124854` | `group_buy_booking_history_rls` | `20261209130500` | `20261209130500_group_buy_booking_history_rls.sql` | `fa105621a142726104b50be5dcc121c4ff2cd34c` |
| `20261209124714` | `group_buy_booking_order_conversion` | `20261209130000` | `20261209130000_group_buy_booking_order_conversion.sql` | `37d6be3d3addae72eece6049e73de1ac7e4178f0` |
| `20261207064532` | `group_buy_campaign_summaries` | `20261207000400` | `20261207000400_group_buy_campaign_summaries.sql` | `3e39c4ec90e19bb5b2e5c35ad467eb56db8a921a` |
| `20261207064000` | `group_buy_marketplace_and_supplier_procurement` | `20261207000100` | `20261207000100_group_buy_marketplace_and_supplier_procurement.sql` | `681b036e90ca29ef95a98ceea280797f99fe8b41` |
| `20261207112306` | `harden_cod_replay_and_refund_group_status` | `20261207005000` | `20261207005000_harden_cod_replay_and_refund_group_status.sql` | `60067e0a8cb500b388f82018367a0cc5877ca21f` |
| `20261208042411` | `harden_delivery_otp_attempts_and_disable_bypass` | `20261208141000` | `20261208141000_harden_delivery_otp_attempts_and_disable_bypass.sql` | `6b4b2f237db6aa9e7434eae886a1f125f409978e` |
| `20261207094223` | `harden_invoice_batch_ledger_and_gst_split` | `20261207002900` | `20261207002900_harden_invoice_batch_ledger_and_gst_split.sql` | `3d78d850287793b79c0f64551e1124f0b002416b` |
| `20261207102808` | `20261207003900_harden_khata_idempotency_and_totals` | `20261207003900` | `20261207003900_harden_khata_idempotency_and_totals.sql` | `3306a198050a5ef00cf15da4e978e08acb5a5a2c` |
| `20261207080313` | `harden_private_procurement_objects` | `20261207001100` | `20261207001100_harden_private_procurement_objects.sql` | `eace61731442cc5d584bf363c7756728550a1775` |
| `20261208082440` | `harden_product_submission_image_ownership` | `20261208191000` | `20261208191000_harden_product_submission_image_ownership.sql` | `8ffd2771ff2711ab4d13e879ff7599c23e9edc26` |
| `20261208141413` | `harden_supplier_invoice_review_dispute_path` | `20261208141413` | `20261208141413_harden_supplier_invoice_review_dispute_path.sql` | `35a8743c07a7b4003e3b9d1a1b101cb46e8fe3f6` |
| `20261208083214` | `india_catalogue_taxonomy_and_import_staging` | `20261208200000` | `20261208200000_india_catalogue_taxonomy_and_import_staging.sql` | `ac8e7e5967dd69be8da55f0e8381d10980cf6a39` |
| `20261207080232` | `indian_financial_year_document_counters` | `20261207000900` | `20261207000900_indian_financial_year_document_counters.sql` | `67d89c59667b525444e680aebe74eb7cc40c3cc1` |
| `20261207112037` | `indian_pos_payment_methods` | `20261207004900` | `20261207004900_indian_pos_payment_methods.sql` | `b014ebe9e57a78945a350c4eec43947a3a7f47e5` |
| `20261210093110` | `inventory_batch_source_movement_link` | `20261210150000` | `20261210150000_inventory_batch_source_movement_link.sql` | `5e5b7aa5653dbe5219e459c9a4347bf226337ba6` |
| `20261210100922` | `inventory_batch_untracked_reconciliation` | `20261210180000` | `20261210180000_inventory_batch_untracked_reconciliation.sql` | `7b7f3f5965d06619b6253e1da59bf25587da1075` |
| `20261207102847` | `20261207004000_khata_india_date_and_settled_history` | `20261207004000` | `20261207004000_khata_india_date_and_settled_history.sql` | `d90e84d424366f27fd9091288237de15325fdaab` |
| `20261207095507` | `link_invoice_grn_items_to_inventory_batches` | `20261207003400` | `20261207003400_link_invoice_grn_items_to_inventory_batches.sql` | `463e609d38edfe10647bd6ba6fc4e98f15fda228` |
| `20261207103718` | `20261207004400_link_pos_credit_ledger_to_bill` | `20261207004400` | `20261207004400_link_pos_credit_ledger_to_bill.sql` | `eb91eec253d0d61fa7e3c02e899b71c62389f39a` |
| `20261207164051` | `live_customer_cart_add_item` | `20261207222500` | `20261207222500_live_customer_cart_add_item.sql` | `4d4b0c808bbeda369a51e92ab0723779ffa7c6a9` |
| `20261205195403` | `lokli_atomic_multi_store_checkout` | `20261205195403` | `20261205195403_lokli_atomic_multi_store_checkout.sql` | `3e9574ff9a7e1d010b0d979fca2f8b0014febc04` |
| `20261205184552` | `lokli_cart_validation_and_fk_index_hardening` | `20261205184552` | `20261205184552_lokli_cart_validation_and_fk_index_hardening.sql` | `1e547c2aaff96f6d637ec3a56a138afb891ab802` |
| `20261207124730` | `lokli_delivery_assignee_completion_and_scoped_queue` | `20261207124730` | `20261207124730_lokli_delivery_assignee_completion_and_scoped_queue.sql` | `afe1913eef3d46da07083752f23ebe55cf002914` |
| `20261207124704` | `lokli_delivery_queue_and_store_team_assignment` | `20261207124704` | `20261207124704_lokli_delivery_queue_and_store_team_assignment.sql` | `da18e7c041c06c6e6627ad839ac692d39fd4c8ec` |
| `20261206094050` | `lokli_in_app_notifications` | `20261206001001` | `20261206001001_lokli_in_app_notifications.sql` | `25e2156816e3c4006da83eb413979a7440ec4baa` |
| `20261205184532` | `lokli_multi_store_cart_checkout_foundation` | `20261205184532` | `20261205184532_lokli_multi_store_cart_checkout_foundation.sql` | `e51e4b68e656a0eab443c7c4cb607bb404b95fca` |
| `20261206042129` | `lokli_pos_billing_foundation` | `20261206000502` | `20261206000502_lokli_pos_billing_foundation.sql` | `7cded1c234fe64da5f98a86fb0084b2318fd0128` |
| `20261205201906` | `lokli_store_inventory_foundation` | `20261206000100` | `20261206000100_lokli_store_inventory_foundation.sql` | `f29d55b0031f55989586ac7a206220c828ea5100` |
| `20261206094619` | `lokli_wallet_loyalty_group_buying_foundation` | `20261206001100` | `20261206001100_lokli_wallet_loyalty_group_buying_foundation.sql` | `b1542c6dedb87eee90e84a8f23d5ca8dd753e831` |
| `20261208043422` | `manual_inventory_batch_inward_with_unit_cost` | `20261208155200` | `20261208155200_manual_inventory_batch_inward_with_unit_cost.sql` | `e29870cb7ce0df1c10e1c25c0ae629075ec51f49` |
| `20261207085243` | `manual_inventory_inward_batch_tracking` | `20261207002000` | `20261207002000_manual_inventory_inward_batch_tracking.sql` | `0972595a1a7dae85faec06564b987c8460473c1d` |
| `20261207094847` | `manual_reorder_purchase_orders` | `20261207003100` | `20261207003100_manual_reorder_purchase_orders.sql` | `0d146c0d959dc998a136f4bd62d7730ff2c0b0c5` |
| `20261208043333` | `mark_billed_order_items_fulfilled_on_delivery` | `20261208155100` | `20261208155100_mark_billed_order_items_fulfilled_on_delivery.sql` | `27c6de5774083cc520c8279c466eea06931fd0b4` |
| `20261207123953` | `monthly_store_report_packs_and_schedule` | `20261207006200` | `20261207006200_monthly_store_report_packs_and_schedule.sql` | `ba92b798938a7744bd1ed2229981c4fe2d676e44` |
| `20261210053301` | `multi_invoice_cod_partial_billing` | `20261210120000` | `20261210120000_multi_invoice_cod_partial_billing.sql` | `5f0281f9ee5785ebd485ed7153117763e3f31f36` |
| `20261210050750` | `multi_invoice_payment_refund_reconciliation` | `20261210050750` | `20261210050750_multi_invoice_payment_refund_reconciliation.sql` | `de33298886a0058c439f27857b16c2866a33a442` |
| `20261210024208` | `order_delivery_batch_foundation` | `20261210024208` | `20261210024208_order_delivery_batch_foundation.sql` | `9019ca764fd629c758ade75e07f0eeae109e8834` |
| `20261210035444` | `order_delivery_batch_read_rpcs` | `20261210035444` | `20261210035444_order_delivery_batch_read_rpcs.sql` | `61f1430e79326755b86fe7a2dc4a8cea30cd95d7` |
| `20261210034356` | `order_delivery_batch_workflows` | `20261210034356` | `20261210034356_order_delivery_batch_workflows.sql` | `a56b6a39c158716db55bd8f2ba97b2221c0734f7` |
| `20261210042338` | `order_item_billed_quantity_ledger` | `20261210042338` | `20261210042338_order_item_billed_quantity_ledger.sql` | `2736526f29bb62eb33446999c24e5e1877797968` |
| `20261208034920` | `order_substitution_timeline_events` | `20261208123000` | `20261208123000_order_substitution_timeline_events.sql` | `777f67125d2ffaa11db8b4a0a422b2a69855b988` |
| `20261206031147` | `20261206000400_organization_owner_safeguards` | `20261206000400` | `20261206000400_organization_owner_safeguards.sql` | `295973d85104a5bd58cedc130cebf19d492bf1ff` |
| `20261206031240` | `20261206000500_owner_safeguards_and_store_access_sync` | `20261206000501` | `20261206000501_owner_safeguards_and_store_access_sync.sql` | `80a1d5e7cffc3e2a1eb7b55dd99f6e5a018d1d72` |
| `20261210053413` | `partial_billing_rpc_security_wrapper` | `20261210123000` | `20261210123000_partial_billing_rpc_security_wrapper.sql` | `78f2c05f1931eea3a8b42679f8d7b1772bda00c2` |
| `20261207103048` | `20261207004100_pos_customer_credit_and_khata_link` | `20261207004100` | `20261207004100_pos_customer_credit_and_khata_link.sql` | `1b8cb8208e87a40b10215d844048dd5c16bdbcd3` |
| `20261207120235` | `20261207005800_prevent_cashier_self_review` | `20261207005800` | `20261207005800_prevent_cashier_self_review.sql` | `21983f63e00feced6e7028c47dc7966d12206289` |
| `20261207095249` | `prevent_duplicate_po_invoice_stock_posting` | `20261207003300` | `20261207003300_prevent_duplicate_po_invoice_stock_posting.sql` | `379e70631302bbd616eef3702f6c8d1f29e8d152` |
| `20261209185425` | `prevent_incomplete_order_delivery` | `20261209185425` | `20261209185425_prevent_incomplete_order_delivery.sql` | `422cd3efb0a50829b4931bc468232b2678a74509` |
| `20261210084940` | `prevent_order_cancellation_after_billing` | `20261210084940` | `20261210084940_prevent_order_cancellation_after_billing.sql` | `db15c509ba96ef13ac859b58f79c0b13f2c32560` |
| `20261208104454` | `product_submission_image_verification` | `20261208210000` | `20261208210000_product_submission_image_verification.sql` | `807bd8fc4e790a1afe94d4c4f3f68fbffb3ffb38` |
| `20261208042830` | `provider_neutral_online_payment_intents_and_webhook_inbox` | `20261208150000` | `20261208150000_provider_neutral_online_payment_intents_and_webhook_inbox.sql` | `203409a56463fc4b84c0f2731750577552101c2f` |
| `20261207093501` | `purchase_invoice_grn_conversion` | `20261207002600` | `20261207002600_purchase_invoice_grn_conversion.sql` | `b58eaafbe53634afe9d56c1d786596947d81399f` |
| `20261207093819` | `purchase_invoice_grn_reference_guard` | `20261207002700` | `20261207002700_purchase_invoice_grn_reference_guard.sql` | `327c22fb34b9dd62b4f286a2268a8478b2b10d9e` |
| `20261207092501` | `purchase_invoice_human_review_guardrails` | `20261207002500` | `20261207002500_purchase_invoice_human_review_guardrails.sql` | `c80d84fd91d858f9e9d388cb0c6af31eaf1eac5e` |
| `20261207094118` | `purchase_invoice_indian_gst_breakup` | `20261207002800` | `20261207002800_purchase_invoice_indian_gst_breakup.sql` | `5c9bba02bbaf0d124bbed2614a97af99f80c7972` |
| `20261207091706` | `purchase_invoice_ocr_intake` | `20261207002401` | `20261207002401_purchase_invoice_ocr_intake.sql` | `88e64393318b3963ffae0793ed2a48fc0e8333e6` |
| `20261207095103` | `purchase_order_source_integrity` | `20261207003200` | `20261207003200_purchase_order_source_integrity.sql` | `74e3886e622d1ce04c066fac660a506f1ead930d` |
| `20261208034811` | `reconcile_checkout_group_totals` | `20261208122000` | `20261208122000_reconcile_checkout_group_totals.sql` | `fff287e56969ff6c1be2e607cf46a067eae5efec` |
| `20261210084705` | `refresh_customer_order_after_delivery_failure` | `20261210084705` | `20261210084705_refresh_customer_order_after_delivery_failure.sql` | `a58dddf1a08743ca818ed651b099934051a97a29` |
| `20261208034602` | `reprice_substituted_order_items` | `20261208121500` | `20261208121500_reprice_substituted_order_items.sql` | `9cc39d0be6b6c374e97225f2ebc2f9a1621254d7` |
| `20261207125043` | `require_delivery_assignment_before_dispatch` | `20261207125043` | `20261207125043_require_delivery_assignment_before_dispatch.sql` | `e5c95a41b7d68f6356d7edbfb296c2638a0e05b9` |
| `20261207103222` | `20261207004300_require_khata_permission_for_pos_credit` | `20261207004300` | `20261207004300_require_khata_permission_for_pos_credit.sql` | `515bd2e9accaab2bb1193a2c7a81d0953837ba09` |
| `20261207115259` | `20261207005400_require_open_shift_for_cash_transactions` | `20261207005400` | `20261207005400_require_open_shift_for_cash_transactions.sql` | `312b130f7c5b2996cfe3517f28bb5b4c3a2ac7ed` |
| `20261207102523` | `20261207003800_retailer_customer_khata_ledger` | `20261207003800` | `20261207003800_retailer_customer_khata_ledger.sql` | `3ebe8af75841e98e53ba23d9ec771899a7bed346` |
| `20261207082849` | `retailer_inventory_batches_and_grn_expiry_tracking` | `20261207001800` | `20261207001800_retailer_inventory_batches_and_grn_expiry_tracking.sql` | `9321e4bacc86d52a1b6ebff3726d44b78ca7bd13` |
| `20261207082306` | `retailer_inventory_controls` | `20261207001700` | `20261207001700_retailer_inventory_controls.sql` | `790b0b7a90ddf6b57498e607e37d5a85e8b669db` |
| `20261206051956` | `retailer_order_management` | `20261206000401` | `20261206000401_retailer_order_management.sql` | `9895d8f2e0a4b9580eacda065eca61109bc95261` |
| `20261207111954` | `retailer_payment_refunds_and_permissions` | `20261207004800` | `20261207004800_retailer_payment_refunds_and_permissions.sql` | `8d4660be025a3060b6c3607e7c4bcdec7c79d760` |
| `20261208082238` | `retailer_product_catalogue_submissions` | `20261208190000` | `20261208190000_retailer_product_catalogue_submissions.sql` | `af498ac8114911c70c0f8e3cc656d004bbc454ee` |
| `20261206035542` | `retailer_store_operations_permission_matrix` | `20261206001800` | `20261206001800_retailer_store_operations_permission_matrix.sql` | `0ddb72032ac8ced01976b2ee475bfafb3d190323` |
| `20261207064824` | `retire_legacy_group_buy_schema` | `20261207000500` | `20261207000500_retire_legacy_group_buy_schema.sql` | `74ffbdbf0e9fe9730c4e61a3c18b97bd8b8c6abb` |
| `20261210100427` | `revoke_legacy_supplier_adjustment_note_rpc` | `20261210170000` | `20261210170000_revoke_legacy_supplier_adjustment_note_rpc.sql` | `dbe3d6e49ab0b59a62564124aae22cdce2e72f17` |
| `20261208043304` | `revoke_trigger_function_api_access_and_finalize_delivery_items` | `20261208155000` | `20261208155000_revoke_trigger_function_api_access_and_finalize_delivery_items.sql` | `5c04400c28aca1873f79095ac3b8f7c15fe4c905` |
| `20261207085517` | `scheduled_inventory_expiry_alerts` | `20261207002100` | `20261207002100_scheduled_inventory_expiry_alerts.sql` | `75343ef2535d563d8c2d69c0e9e7ae39a9ee6fc1` |
| `20261208082548` | `search_lokli_master_catalogue` | `20261208193000` | `20261208193000_search_lokli_master_catalogue.sql` | `0ed6bd320c3b2be57c446f14c0dcf851246f37e3` |
| `20261208082535` | `secure_catalogue_admin_review_as_invoker` | `20261208192000` | `20261208192000_secure_catalogue_admin_review_as_invoker.sql` | `9b478734dd9ac73f70d030cd03894ac13d72f815` |
| `20261206032149` | `20261206001100_secure_store_creation_with_org_owner_sync` | `20261206001101` | `20261206001101_secure_store_creation_with_org_owner_sync.sql` | `f530cc8f8f8ebc06889cd0286a923d86f58e154a` |
| `20261207101849` | `20261207003500_store_customer_relationships_and_directory` | `20261207003500` | `20261207003500_store_customer_relationships_and_directory.sql` | `cad777132ae48d853ff72c4e5183ce91eb2ef42b` |
| `20261207120616` | `20261207005900_store_customer_report` | `20261207005900` | `20261207005900_store_customer_report.sql` | `f22d648b3987ff9536fb701887e0fed322e592f8` |
| `20261207120758` | `20261207006000_store_inventory_report_include_zero_stock_offers` | `20261207006000` | `20261207006000_store_inventory_report_include_zero_stock_offers.sql` | `d748b2c2fd1b02df578f7f26268209b07816060e` |
| `20261207115716` | `20261207005600_store_report_download_ledgers` | `20261207005600` | `20261207005600_store_report_download_ledgers.sql` | `7864db223096541b9c9209664843e59301574fe5` |
| `20261207122308` | `store_report_server_pagination` | `20261207006100` | `20261207006100_store_report_server_pagination.sql` | `41edc3cf0b5255465ef111b2d4e2634eb440ef6b` |
| `20261207115646` | `20261207005500_store_reports_data_rpc` | `20261207005500` | `20261207005500_store_reports_data_rpc.sql` | `ed86b3a17d2496a0f76a73383b661187d6058c7e` |
| `20261208034437` | `substitution_customer_realtime_refresh` | `20261208120000` | `20261208120000_substitution_customer_realtime_refresh.sql` | `55c8fb2baf1932e303049891b48d7d1a8e7dae0b` |
| `20261205163912` | `supabase_auth_foundation` | `20261205000100` | `20261205000100_supabase_auth_foundation.sql` | `b171a82dbe4e0f3d2de30253ecc8ab4b10318d88` |
| `20261207073139` | `supabase_public_marketplace_read_api` | `20261207080000` | `20261207080000_supabase_public_marketplace_read_api.sql` | `0f211884f2843f3de8cfc8020c7cf1d9f690e66a` |
| `20261208165452` | `supplier_adjustment_acceptance_resolves_invoice_dispute` | `20261208165329` | `20261208165329_supplier_adjustment_acceptance_resolves_invoice_dispute.sql` | `dd2967867183f101d3494534376b96f435785056` |
| `20261208165112` | `supplier_adjustment_note_apply_balance_and_dispute_sync` | `20261208165112` | `20261208165112_supplier_adjustment_note_apply_balance_and_dispute_sync.sql` | `b8f4db53a7f07abc80923ce5dca323ddb394ec23` |
| `20261208190302` | `supplier_adjustment_note_payment_reservation_guard` | `20261208175100` | `20261208175100_supplier_adjustment_note_payment_reservation_guard.sql` | `b5728d7988cb62a3911ad5b6458ff8b4ddd81ae3` |
| `20261208172126` | `supplier_adjustment_note_private_documents` | `20261208172126` | `20261208172126_supplier_adjustment_note_private_documents.sql` | `a3e154cb8a9c8983c35e6e2975959cb887aa1405` |
| `20261208174350` | `supplier_adjustment_note_sku_lines` | `20261208174350` | `20261208174350_supplier_adjustment_note_sku_lines.sql` | `f22644d08b9d4799eec8ed311e86d7f0fdc1ab0d` |
| `20261210093821` | `supplier_adjustment_pending_balance_cap` | `20261210120100` | `20261210120100_supplier_adjustment_pending_balance_cap.sql` | `ef09936459eb91802adea94a569c868d1518fd53` |
| `20261208174732` | `supplier_adjustment_sku_reservation_and_acceptance_guard` | `20261208174732` | `20261208174732_supplier_adjustment_sku_reservation_and_acceptance_guard.sql` | `c71572eb6528b6df6792013db9ef718b30e118f4` |
| `20261208174925` | `supplier_adjustment_sku_rpc_authorization_hardening` | `20261208174925` | `20261208174925_supplier_adjustment_sku_rpc_authorization_hardening.sql` | `c982401c79e2aab96604ebd0729715fc5a74e472` |
| `20261208174419` | `supplier_adjustment_sku_rpc_balance_fix` | `20261208174419` | `20261208174419_supplier_adjustment_sku_rpc_balance_fix.sql` | `8502265db97003e2b72ed7e60bebca6271ba1d4f` |
| `20261209042508` | `supplier_adjustment_sku_tax_arithmetic_validation` | `20261209100000` | `20261209100000_supplier_adjustment_sku_tax_arithmetic_validation.sql` | `e74375f659e3b1ee3819fef2ac5e0229ab21d6a5` |
| `20261208165043` | `supplier_credit_debit_notes_and_adjustment_ledger` | `20261208165043` | `20261208165043_supplier_credit_debit_notes_and_adjustment_ledger.sql` | `e1a95579ec4fbd666de0004bed70365f78f2e7b4` |
| `20261208132505` | `supplier_credit_exposure_accounting_fix` | `20261208144000` | `20261208144000_supplier_credit_exposure_accounting_fix.sql` | `20bf48208de6af708583d6771dc9167e1b2faa68` |
| `20261208132527` | `supplier_credit_exposure_across_term_versions` | `20261208145000` | `20261208145000_supplier_credit_exposure_across_term_versions.sql` | `4d4db9a87e368d911c50005872fd337b742e223a` |
| `20261208132448` | `supplier_credit_exposure_followup` | `20261208143001` | `20261208143001_supplier_credit_exposure_followup.sql` | `5a91d0ce65ad16824cd2e2993cd25d65dc4c9241` |
| `20261208135647` | `supplier_dispute_rpc_execute_grants_fix` | `20261208135647` | `20261208135647_supplier_dispute_rpc_execute_grants_fix.sql` | `489a0d07cc9e28f513d2db0f2294851cb9164013` |
| `20261207073838` | `supplier_group_buy_booking_history_access` | `20261207000600` | `20261207000600_supplier_group_buy_booking_history_access.sql` | `c1638a521972194237f0639fc073d7ed92f2f600` |
| `20261207064441` | `supplier_group_buy_summary_security` | `20261207000300` | `20261207000300_supplier_group_buy_summary_security.sql` | `75bc4c6784ad55dfe82ea96fe7465d2fd4f25122` |
| `20261208135641` | `supplier_invoice_dispute_resolution_and_payment_lock` | `20261208135641` | `20261208135641_supplier_invoice_dispute_resolution_and_payment_lock.sql` | `9d7b8143e69a414bb78558ad5714a68c78e1adbf` |
| `20261207081613` | `supplier_invoice_payment_ledger` | `20261207001500` | `20261207001500_supplier_invoice_payment_ledger.sql` | `6313b89c79f4bd970ad00123b50a5396df4e0927` |
| `20261208131739` | `supplier_invoice_reminder_security_hardening` | `20261208134500` | `20261208134500_supplier_invoice_reminder_security_hardening.sql` | `3405b1249875c66b886c16ee817998d0ff85f90d` |
| `20261208131650` | `supplier_invoice_reminders` | `20261208133000` | `20261208133000_supplier_invoice_reminders.sql` | `dd78cf918cde39815414f4464b92f0238aed3759` |
| `20261207081409` | `supplier_invoice_review_scope_and_dispute_note` | `20261207001400` | `20261207001400_supplier_invoice_review_scope_and_dispute_note.sql` | `7a9510804679ed4526858b3ceb6ff59bf3bbb0a6` |
| `20261207081719` | `supplier_payment_idempotency_guard` | `20261207001600` | `20261207001600_supplier_payment_idempotency_guard.sql` | `927e2ca8bb84dab33ec40b0cacf1add8a0831ceb` |
| `20261210094406` | `supplier_payment_idempotency_replay_order` | `20261210153000` | `20261210153000_supplier_payment_idempotency_replay_order.sql` | `1926163f216a01a6ab21f88ba9e289d8bdfc690e` |
| `20261207080046` | `supplier_purchase_orders_dispatch_goods_receipts` | `20261207000700` | `20261207000700_supplier_purchase_orders_dispatch_goods_receipts.sql` | `7e1919b7cf8ec0a51f6f7f71a19f26dfc1605483` |
| `20261208131808` | `supplier_reminder_private_rpc` | `20261208135000` | `20261208135000_supplier_reminder_private_rpc.sql` | `ed3fbe65d722d24c1321644da81d2c4febd9fd7a` |
| `20261207081226` | `supplier_tax_invoice_reconciliation` | `20261207001300` | `20261207001300_supplier_tax_invoice_reconciliation.sql` | `615891e83bf8536515497e6715b82898747aed99` |
| `20261206032023` | `20261206000900_sync_coowner_store_memberships` | `20261206000901` | `20261206000901_sync_coowner_store_memberships.sql` | `dc3f354c9ecc3a9543c3e6bfaafcd5fb9c37de3d` |
| `20261206031432` | `20261206000700_team_member_directory_and_role_sync` | `20261206000700` | `20261206000700_team_member_directory_and_role_sync.sql` | `ad0958b2712938370170fb4a18f59da18a183017` |
| `20261207123937` | `true_sql_level_store_report_pagination` | `20261207006101` | `20261207006101_true_sql_level_store_report_pagination.sql` | `44e172330aca502a32c4043b430ace4373593784` |

## Ambiguous groups — do not auto-map

### `customer_order_tracking_and_dispatch_guard`
- Live entries: `20261206064022`, `20261206064143`
- Repository candidates: `20261206000701_customer_order_tracking_and_dispatch_guard.sql` (blob `4897e3662fbdb744f87cb62d77cbf5df52f41471`)

### `order_group_lifecycle_sync`
- Live entries: `20261208034301`, `20261208034323`
- Repository candidates: `20261208113000_order_group_lifecycle_sync.sql` (blob `aac10bc7fb6cc4e7f405ffb7f5101a5d8d864f8a`)

### `order_substitution_workflow`
- Live entries: `20261208034235`, `20261208034258`, `20261208034320`
- Repository candidates: `20261208110000_order_substitution_workflow.sql` (blob `2d81330e0c0c227676bc6618fa1b3e6bc07c4a7a`)

### `profile_policy_deduplication`
- Live entries: `20261205164021`, `20261205164035`
- Repository candidates: `20261205000200_profile_policy_deduplication.sql` (blob `1c26f9c55ccc4a21be9106565f39fa6bbaaff35a`)

## Live-only names — original SQL source not present in this baseline snapshot

- `activate_trade_terms_po_pricing_guard`: `20261208123618`
- `align_paged_inventory_status_with_catalogue`: `20261207124232`
- `apply_accepted_trade_terms_to_purchase_orders_and_invoice_due_dates`: `20261208123550`
- `block_expired_batch_stock_from_sales_and_reservations`: `20261207083012`
- `correct_profitability_cogs_full_costed_lines`: `20261208043044`
- `correct_trade_terms_enforcement_after_po_pricing`: `20261208123612`
- `customer_homepage_live_offers_and_group_deals`: `20261208110736`
- `enforce_supplier_minimum_order_and_credit_limit`: `20261208123601`
- `fix_cart_rpc_fractional_quantity_count`: `20261207164131`
- `group_profitability_by_sale_and_sku_to_avoid_duplicate_costs`: `20261208043505`
- `harden_supplier_credit_exposure`: `20261208132411`
- `harden_supplier_product_submission_scope`: `20261208123219`
- `inventory_batch_fifo_consumption`: `20261207082934`
- `keep_delivery_otp_hashes_private_from_client_roles`: `20261208043543`
- `lock_store_status_to_trusted_backend`: `20261205171636`
- `lokli_catalogue_foundation`: `20261205173422`
- `lokli_catalogue_integrity_guardrails`: `20261205173806`
- `lokli_catalogue_select_policy_consolidation`: `20261205173435`
- `lokli_multi_owner_store_subowner_model`: `20261205172424`
- `lokli_onboarding_rls_policy_consolidation`: `20261205172011`
- `lokli_onboarding_rpc_rls_hardening`: `20261205171943`
- `lokli_org_membership_update_column_grants`: `20261205172529`
- `lokli_organization_store_membership_foundation`: `20261205171608`
- `lokli_owner_assignment_guardrails_and_fk_indexes`: `20261205172437`
- `lokli_trusted_organization_onboarding`: `20261205171858`
- `monthly_report_cron_bypass_auth_context`: `20261207124131`
- `monthly_report_pack_detail_rpc`: `20261207124004`
- `monthly_report_pack_payment_collection_summary`: `20261207124209`
- `monthly_report_pack_reconcile_collections_inventory`: `20261207124249`
- `preserve_cod_state_and_sync_checkout_payment_status`: `20261207110720`
- `private_document_counter_access_review`: `20261207080518`
- `purchase_order_ship_to_store_and_grn_guard`: `20261207080347`
- `restrict_trade_term_response_columns`: `20261208123237`
- `retailer_cod_collection_in_existing_pos_payment_ledger`: `20261207110046`
- `retailer_supplier_relationships_and_scorecards`: `20261207101247`
- `supplier_adjustment_note_pending_balance_reservation`: `20261208190234`
- `supplier_catalogue_submission_metadata_and_terms_hardening`: `20261208123100`
- `supplier_product_submissions_and_trade_terms`: `20261208123047`
- `supplier_trade_terms_counterparty_directory`: `20261208123126`

## Repository-only names — disposition required

- `align_paged_inventory_report_status`: `20261207006500_align_paged_inventory_report_status.sql` (blob `2cb811949d1bb327c71f0178417cb9e347d3fef4`)
- `customer_address_default_and_delete`: `20261208094500_customer_address_default_and_delete.sql` (blob `ac9447bbbd60b45141e40658605fe21513c88efc`)
- `enforce_store_scoped_store_visibility`: `20261206001600_enforce_store_scoped_store_visibility.sql` (blob `a2221bd1929ded1e2b236a1e6262c9bc93cd3f5b`)
- `expand_customer_order_notification_types`: `20261211080000_expand_customer_order_notification_types.sql` (blob `cd4aacbe841c1c966f7f9e85c3b4009ee57853d7`)
- `fix_legacy_delivery_completion_ordering`: `20261211080200_fix_legacy_delivery_completion_ordering.sql` (blob `f896d4d4bda1c7b43805931fde3724df6fe6086a`)
- `group_profitability_by_sale_and_sku`: `20261208155300_group_profitability_by_sale_and_sku.sql` (blob `1a408d01bf2e56b07cc698abf4935358799a6a46`)
- `guard_suspended_store_invitations`: `20261206001300_guard_suspended_store_invitations.sql` (blob `7f5591ca98bec0055e675407b9109f3be0a7e2dd`)
- `harden_store_invitation_listing`: `20261206001500_harden_store_invitation_listing.sql` (blob `bab869dfd89efde6db893312396f226b86790e11`)
- `harden_store_invitation_revocation`: `20261206001400_harden_store_invitation_revocation.sql` (blob `af5e61722be9bc7be3d0fbca4bb355a00d3f3353`)
- `inventory_batch_fifo_and_expiry_guards`: `20261207001900_inventory_batch_fifo_and_expiry_guards.sql` (blob `8cd426f1c59188ae6f98cc64090feada794f6cdf`)
- `keep_delivery_otp_hashes_private`: `20261208155400_keep_delivery_otp_hashes_private.sql` (blob `3f88cba2c79afec0f5ae5c7ae60740c6e5d04cf1`)
- `keep_signin_resilient_for_stale_store_invites`: `20261206001700_keep_signin_resilient_for_stale_store_invites.sql` (blob `2b1d19c9f0e93614dad36121b603702c98d4476c`)
- `lokli_core_entities_baseline`: `20261205000050_lokli_core_entities_baseline.sql` (blob `d63bcbf999ba171790aca8b2848cd59ee9be8fa0`)
- `lokli_identity_schema_baseline`: `20261205000000_lokli_identity_schema_baseline.sql` (blob `63a9040d65a3ee91bc82235fd766d5a05dd1c879`)
- `monthly_report_cron_system_snapshot`: `20261207006300_monthly_report_cron_system_snapshot.sql` (blob `afa61ef37552fea846b53f6b57d8c0e264d7a6a3`)
- `monthly_report_pack_collection_and_inventory_reconciliation`: `20261207006600_monthly_report_pack_collection_and_inventory_reconciliation.sql` (blob `5bdbcb5968a20797de537d39c48ee9a1e4651f7d`)
- `monthly_report_pack_payment_collections`: `20261207006400_monthly_report_pack_payment_collections.sql` (blob `10dc99a4e500e8e3f7499265048c5e3348b46d88`)
- `online_order_pos_billing`: `20261206000600_online_order_pos_billing.sql` (blob `b5c6c63fd905bd4dfcb6807c541853d028014027`)
- `preserve_cod_status_and_sync_checkout_payment`: `20261207004700_preserve_cod_status_and_sync_checkout_payment.sql` (blob `59a98832be5c20cc53d0381639dc54a4bed89e96`)
- `purchase_order_ship_to_store_and_gst_invoice_guard`: `20261207001200_purchase_order_ship_to_store_and_gst_invoice_guard.sql` (blob `4d3c5cdf23256486eb3cf09fb30411ad95faf344`)
- `realtime_store_order_updates`: `20261206000900_realtime_store_order_updates.sql` (blob `31ed328274e0339a042253d9423f0c87917fdd68`)
- `require_verified_delivery_completion`: `20261211080100_require_verified_delivery_completion.sql` (blob `d3cb8ecbcaa6a68892bfa03485d14aa09603c95f`)
- `retailer_cod_payment_collection`: `20261207004500_retailer_cod_payment_collection.sql` (blob `558c2c8f6ad06e8525d6b608b4bb35dd65c8e262`)
- `revoke_public_schema_truncate`: `20261209231000_revoke_public_schema_truncate.sql` (blob `39773edf511fd00cd8591cabc433b54f240712d9`)
- `secure_order_timeline_columns`: `20261206000801_secure_order_timeline_columns.sql` (blob `d8d11eee2371bdf6a934d6af83ac54082bcbf9ac`)
- `store_profitability_report`: `20261208154100_store_profitability_report.sql` (blob `3787b8d70a7b650eb18af301d356e667904352a8`)
- `store_scoped_team_invitations`: `20261206001200_store_scoped_team_invitations.sql` (blob `9d75f557fdc77f9892c282f677d5970d31cdc138`)
- `supplier_adjustment_note_financial_role_gates`: `20261210183000_supplier_adjustment_note_financial_role_gates.sql` (blob `6928f65432e5f4709e58acf6ddb2746feda3b4a8`)
- `supplier_invoice_dispute_financial_role_gates`: `20261210182000_supplier_invoice_dispute_financial_role_gates.sql` (blob `2f4a698451caf9f111c92ba8ff7f91de200baf05`)
- `supplier_invoice_financial_role_and_balance_guards`: `20261210181000_supplier_invoice_financial_role_and_balance_guards.sql` (blob `af5645718367d250e318182293e3b6d13a02a873`)
- `supplier_invoice_payment_ledger_integrity_guard`: `20261210184000_supplier_invoice_payment_ledger_integrity_guard.sql` (blob `534ef8ce560a7d5d97ea77d162281516bd79b96a`)
- `supplier_invoice_payment_reversal_ledger`: `20261210186000_supplier_invoice_payment_reversal_ledger.sql` (blob `06fbcfa6c69b6e114bf276e25f87cdeaecbad8af`)
- `supplier_payment_duplicate_reference_guard`: `20261210185000_supplier_payment_duplicate_reference_guard.sql` (blob `811696ac83c85156fce8c8012593d2e2e0150469`)
- `supplier_retailer_trade_terms_foundation`: `20261208142900_supplier_retailer_trade_terms_foundation.sql` (blob `7a6c696fba85ad1576d27db41dd41c05ec74f939`)
- `supplier_retailer_trade_terms_workflow`: `20261210110000_supplier_retailer_trade_terms_workflow.sql` (blob `a8f543c6b8905739f7b2c49ec18b87997d2d2388`)
- `supplier_statement_reconciliation`: `20261210187000_supplier_statement_reconciliation.sql` (blob `dbf6a6ba8b2553c6b1bb6e8513b8aa9e88239b47`)
- `supplier_trade_terms_financial_role_gates`: `20261210115000_supplier_trade_terms_financial_role_gates.sql` (blob `11d9e8e5743f85fe817086e2657ad1dbe77b1e9f`)
- `validate_cart_update_store_status`: `20261208093000_validate_cart_update_store_status.sql` (blob `87d7f16eeb119ed2582609d71cd7470dfad8ef0c`)

## Historical branch sampling

Additional current snapshots inspected during source recovery:
- `integration/lokli-production-2026-12-10`: 199 migration SQL files; 42 live normalized names unmatched.
- `feature/supabase-auth-foundation`: 187 migration SQL files; 39 live normalized names unmatched.
- `feature/free-supabase-ci-db-tests`: 177 migration SQL files; 63 live normalized names unmatched.
- `security/revoke-public-truncate`: 165 migration SQL files.
- `audit/live-migration-lineage-2026-12-11`: 203 migration SQL files (same migration set size as baseline).

The sampled historical snapshots did not establish a complete original-SQL source for all live-only entries. This does not prove the files never existed: they may be in uninspected commits, deleted paths, deployment artifacts, local backups, or generated/applied directly through a remote migration workflow.

## Required next actions

1. Recover original SQL for every live-only name from historical commits/artifacts/backups. Search branch history and PR patches, not only current branch trees.
2. For ambiguous groups, inspect the actual SQL and determine whether the live entries are successive revisions or independent migrations.
3. Compare each recovered SQL body with the candidate repository file; record semantic diffs and object-level effects.
4. Capture a fresh schema-only snapshot (tables, columns, constraints, indexes, functions, triggers, grants, RLS policies and storage policies) and compare against the expected state.
5. Replay a canonical migration sequence in an isolated staging project and run RLS, tenant-isolation and business workflow tests.
6. Prepare a backup/restore rehearsal and an approved live reconciliation plan before any live migration-history or schema operation.

**Status: INCOMPLETE — candidate mapping only.** No migration history repair or live database write is authorized by this report.


## Historical commit recovery pass — 2026-12-11 follow-up

A targeted Git commit-history search was performed for representative live-only migration identifiers, including:
- `lokli_catalogue_foundation`
- `supplier_product_submissions_and_trade_terms`
- `monthly_report_pack_detail_rpc`
- `inventory_batch_fifo_consumption`
- `lock_store_status_to_trusted_backend`
- `apply_accepted_trade_terms_to_purchase_orders`

No matching commit records were returned by the connected GitHub commit-search endpoint for those exact identifiers. This is a bounded search result, **not proof that no historical source exists**; the endpoint may index commit messages rather than every historical file path or deleted-file patch.

The commit-history pass did identify three historical migration-removal commits whose diffs preserve exact SQL bodies for repository-side inventory migration candidates:
- `4fd52f6338ad25a4cda2b0345b26cee971723aaf` — removal of `20261207001800_retailer_inventory_batches_and_grn_expiry_tracking.sql` from that branch snapshot; diff preserves the full SQL patch.
- `d68aac891084d8d4f5e6e6169881265f9146ef3e` — removal of `20261207001900_inventory_batch_fifo_and_expiry_guards.sql`; diff preserves the full SQL patch.
- `b5c9ba5905234cdf064cc7462bcc2740ff7b2c79` — removal of `20261207002000_manual_inventory_inward_batch_tracking.sql`; diff preserves the full SQL patch.

These are **repository-side source artifacts**, not recovered originals for the live-only migration names listed above. They must not be used as substitutes or declared semantically equivalent to live-only migrations. The commit titles indicate source was moved to a feature branch, but this pass did not establish the exact surviving branch ref or verify that it contains all corresponding blobs.

### Recovery result and next source
- Live-only original SQL recovered in this pass: **0 of 39**.
- Repository-side historical SQL patch bodies additionally located: **3**, for the exact files above.
- No migration files were recreated, renamed, or synthesized.
- Next evidence source required: exact feature branch ref containing the moved files, PR file patches/commit ancestry, deployment artifact bundle, or a trusted backup from the original migration authoring/deployment environment.
- Until the 39 live-only originals are sourced or formally dispositioned with schema/effect evidence, DB-01 remains blocked. No `db push`, reset, history edit, or live migration is authorized.


## Full exposed-branch exact-name scan — 2026-12-11 follow-up

A read-only scan examined the migration trees of all **47 currently exposed repository branches** against the 39 exact normalized live-only migration names above. The scan found **one exact normalized-name source candidate**:

- Live history name/version: `private_document_counter_access_review` / `20261207080518`.
- Surviving migration path: `supabase/migrations/20261207001300_private_document_counter_access_review.sql`.
- Found on: `feature/supplier-workspace-foundation` and `main`.
- File Git blob SHA: `4e9c57ecc7c41780b04a8319c903d09750d0ca52`.
- Adding commit: `3d3fc73a37eeb076b141c2a45305a0c4753de101` (2026-12-07), message: “Keep internal document counter in unexposed private schema”.
- File body: disables RLS on `private.lokli_document_counters` and revokes table privileges from `public`, `anon`, and `authenticated`.

**Classification:** source candidate recovered by exact normalized name and verified Git blob/commit. The live migration history exposes only version/name metadata, not the SQL body that was executed; therefore byte-for-byte identity with the live-executed SQL and semantic equivalence remain **unverified**. Do not count this as fully verified original SQL.

The other **38/39** live-only names had no exact normalized-name migration file in the 47 current branch snapshots. This is not a complete historical Git-object or deployment-artifact search; deleted-file history, unexposed refs, local backups, and deployment bundles remain possible sources.

No migrations were recreated, renamed, replayed, or applied. No database or deployment state was changed.

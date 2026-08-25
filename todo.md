# Project TODO

- [x] Configure the Shopify storefront host integration and validate the connected catalog.
- [x] Create shared commerce schema for products, inventory signals, orders, payments, deliveries, and role-specific workspaces.
- [x] Add typed data helpers and tRPC procedures for shared activity and demand-intelligence summaries.
- [x] Persist organizations and role-specific workspace memberships in the shared LOKLI model.
- [x] Build an elegant public LOKLI landing experience that clearly communicates the One Commerce Network proposition.
- [x] Route visitors from the public experience into customer shopping and partner workspaces.
- [x] Build a mobile-first customer catalog, product detail, cart, Shopify checkout handoff, and order-status experience.
- [x] Build a manufacturer workspace with products, inventory signals, order activity, and demand guidance.
- [x] Build a retailer workspace with shared catalog visibility, replenishment signals, and fulfillment activity.
- [x] Add a concise demand-intelligence overview based on shared sales and inventory activity.
- [x] Implement polished responsive navigation, motion, and accessible interaction states across desktop and mobile.
- [x] Add and run Vitest coverage for LOKLI commerce logic and integration wiring.
- [x] Wire manufacturer and retailer workspaces to persisted inventory, orders, payments, and deliveries rather than demand-only indicators.
- [x] Replace the illustrative order-status screen with a real persisted-order lookup experience.
- [x] Verify desktop and mobile layouts, then save a delivery checkpoint.
- [x] Add four-way role selection and post-login routing for manufacturer, retailer, customer, and admin modules.
- [x] Expand the shared platform model to cover companies, stores, catalog, SKUs, procurement, POS, offers, loyalty, finance, delivery, notifications, and analytics.
- [x] Build a desktop-first retailer operating system with retail dashboard, POS, inventory, purchasing, group buying, customer ledger, delivery, and reports.
- [x] Build a distinct enterprise manufacturer module for product/SKU, retailer network, B2B orders, production, warehouses, pricing, promotions, and demand intelligence.
- [x] Upgrade the customer module with local store discovery, coupons, loyalty, order tracking, wallet, and support flows.
- [x] Build an admin operations module for platform oversight, approvals, disputes, financial controls, and analytics.
- [x] Validate all role-specific modules, navigation, sample workflows, and responsive behavior against the supplied specification.
- [x] Add shared platform records for POS, analytics, customer wallet, support, and role-linked sign-in profiles.
- [x] Build dedicated retailer delivery and report views, plus manufacturer product/SKU, warehouse, pricing, and promotion views.
- [x] Surface customer loyalty, wallet, and support journeys without fabricating customer reviews or ratings.
- [x] Expand admin operations with concrete dispute, settlement, control, and analytics queues.
- [x] Validate the upgraded four-role LOKLI prototype on desktop and mobile, run tests, and save the delivery checkpoint.

- [x] Analyze the provided Medo project and document reusable UI, navigation, and workflow patterns.
- [x] Map selected Medo features to LOKLI roles without duplicating or weakening existing commerce flows.
- [x] Implement the selected Medo-informed LOKLI features and shared interactions.
- [x] Add tests and verify desktop/mobile behavior for the integrated Medo-informed experience.
- [x] Save and deliver a new checkpoint for the Medo-informed LOKLI upgrade.
- [x] Add Medo-informed operations records for node health, smart dispatch, quality/lab status, and AI forecast snapshots.
- [x] Expose a direct LOKLI AI Forecasts command-center route and navigation for supply-chain visibility.

- [x] Add a shared accessible hamburger menu for manufacturer, retailer, customer, and admin mobile module navigation.
- [x] Verify menu open, close, route selection, and desktop preservation across all modules.

- [x] Analyze Blinkit customer-experience patterns and map compatible rapid-commerce features to LOKLI.
- [x] Build rapid local discovery with delivery context, categories, search suggestions, and offer-led browsing.
- [x] Add a fast basket experience with progress-to-delivery, checkout readiness, and convenience actions.
- [x] Upgrade product discovery, product detail, and customer navigation for rapid-commerce behavior while preserving Shopify checkout.
- [x] Test and verify the enhanced customer module on desktop and mobile, then save a delivery checkpoint.

- [x] Analyze Blinkit customer-experience patterns and map compatible rapid-commerce features to LOKLI.
- [x] Build rapid local discovery with delivery context, categories, search suggestions, and offer-led browsing.
- [x] Add a fast basket experience with progress-to-delivery, checkout readiness, and convenience actions.
- [x] Upgrade product discovery, product detail, and customer navigation for rapid-commerce behavior while preserving Shopify checkout.
- [x] Test and verify the enhanced customer module on desktop and mobile, then save a delivery checkpoint.

- [x] Add Inventory, POS, Reorder, and Promotion Studio destinations to the retailer hamburger menu.
- [x] Build a retailer inventory view with low-stock alerts and quick-reorder actions.
- [x] Build a retailer POS view for in-store transactions that sync with the shared LOKLI ledger.
- [x] Build a Promotion Studio for retailers to create offers, discounts, store credit, and festival campaigns.
- [x] Verify the new retailer operations on desktop and mobile, then save a delivery checkpoint.

- [x] Add a persisted retailer POS transaction flow that records completed bills to the shared LOKLI ledger/backend and cover it with tests.
- [x] Persist Promotion Studio drafts for offers, discounts, retailer credit, and festival campaigns, and show a reviewable created-campaign list.
- [x] Resolve the lingering getPaymentMetrics runtime export error, re-verify retailer routes on desktop/mobile, and save a new delivery checkpoint.

- [x] Add a visible + Add inventory action to the retailer Inventory section.
- [x] Implement a responsive inventory item-entry form with validation and local list update.
- [x] Test and verify the Add inventory flow on desktop and mobile, then checkpoint the update.

- [x] Preserve and render submitted supplier, current stock, reorder point, and purchase values for added inventory rows.
- [x] Move Add inventory logic into active test coverage and rerun the executed Vitest suite.
- [x] Capture desktop and mobile verification for the completed Add inventory flow, then save a new checkpoint.
- [x] Save a new checkpoint covering the completed Add inventory flow after the verified desktop/mobile review.

- [x] Validate Add Inventory purchase price is a positive number and reject duplicate SKUs.
- [x] Show a visible low-stock alert on inventory rows when current stock is below the reorder point.
- [x] Add active tests, verify desktop/mobile behavior, and publish the validated inventory update.
- [x] Save a checkpoint covering purchase-price validation, unique-SKU validation, and the low-stock alert update after responsive review.

- [x] Add a sample-data-backed toggle to filter the inventory list to low-stock items only.
- [x] Add inline reorder-point editing with validation and immediate row/alert updates.
- [x] Test the filter and inline editing interactions, verify desktop/mobile layouts, and publish the update.
- [x] Save a checkpoint covering the tested low-stock filter and inline reorder-point editing update.

- [x] Add a search bar above the inventory list that filters by product name or SKU.
- [x] Confirm successful inline reorder-point updates with a toast notification.
- [x] Test search and toast behavior, verify desktop/mobile layouts, and publish the update.
- [x] Save a checkpoint covering the inventory search bar and successful reorder-update toast enhancement.

- [x] Ensure the retailer Inventory module provides item search by product name or SKU.
- [x] Ensure the retailer POS module provides item search by product name, SKU, or barcode.
- [x] Test both search flows, verify desktop/mobile layouts, and publish the update.
- [x] Save a checkpoint covering the verified Inventory and POS item-search update.

- [x] Add a live POS autocomplete dropdown that shows matching sample items as the user types.
- [x] Support keyboard navigation and selection while preserving quick-add behavior.
- [x] Test autocomplete interactions, verify desktop/mobile layouts, and publish the update.
- [x] Save a checkpoint covering the verified POS autocomplete dropdown and keyboard-selection update.

- [x] Allow search-added items to be adjusted directly in the POS cart with plus/minus controls.
- [x] Keep cart quantities and bill totals synchronized when quantities change, removing items at zero.
- [x] Test search-to-cart quantity interactions, verify desktop/mobile layouts, and publish the update.
- [x] Save a checkpoint covering POS cart quantity controls and synchronized total/removal behavior.

- [x] Add a Complete Sale action to process the current POS transaction.
- [x] Deduct sold quantities from shared sample inventory and clear the completed cart.
- [x] Test sale processing and inventory synchronization, verify desktop/mobile layouts, and publish the update.
- [x] Apply cart clearing and inventory deduction only after Complete Sale succeeds, with error-safe behavior.
- [x] Add an active interaction test verifying successful sale completion clears the cart and reduces inventory.
- [x] Verify post-sale synchronization visually and save the Complete Sale checkpoint.
- [x] Save a checkpoint covering the success-gated Complete Sale flow.
- [x] Verify the post-sale visual state shows a cleared cart and reduced inventory values.

- [x] Persist POS sale inventory deductions in the database with transaction-safe stock updates.
- [x] Add explicit payment-method confirmation before completing a sale.
- [x] Add printable/shareable receipt output for completed sales.
- [x] Add sale rollback/refund handling that restores inventory safely.
- [x] Add schema/procedure/UI tests, verify desktop/mobile flows, and publish the update.
- [x] Save and publish a checkpoint covering database-backed POS inventory deduction, payment confirmation, receipts, and refunds.

- [x] Add a persisted retailer transaction history query and page for past POS sales.
- [x] Show sale details and initiate refunds directly from transaction history rows.
- [x] Add tests, verify desktop/mobile history layouts, and publish the update.
- [x] Save and publish a checkpoint covering transaction history, direct refund actions, and responsive verification.

- [x] Add date-range filtering to persisted transaction history and keep the summary scoped to the selected range.
- [x] Add CSV export for the currently filtered transaction history.
- [x] Add a daily sales summary with revenue, transaction count, and top-selling items.
- [x] Add original receipt view, print, and email actions to completed transaction rows.
- [x] Test analysis and receipt workflows, verify desktop/mobile layouts, and publish the update.

- [x] Add date-range filtering to transaction history and scope its metrics to the selected range.
- [x] Add CSV export for the currently filtered transaction list.
- [x] Add a daily sales summary with revenue, transaction count, and top-selling items.
- [x] Add original receipt view, print, and email actions for completed sales.
- [x] Test the new analysis and receipt flows, verify desktop/mobile layouts, and publish the update.

- [x] Make the Manufacturer Dashboard interactive with operational cards, alerts, and quick actions.
- [x] Add product/SKU search, retailer onboarding, production-linked purchase orders, plant inventory, and stage-wise production notifications.
- [x] Add C&F/owned warehouse management, distribution activity with live-map-style tracking, and Smart Dispatch inside Distribution.
- [x] Add SKU price/offer search and editing plus SKU-wise scheme creation; remove Promotions and Global Supply Chain navigation.
- [x] Add invoice generation/reporting, payment/credit tracking and reminders, and sales reporting with daily/monthly/yearly views and downloads.
- [x] Merge AI Forecasts and Demand Intelligence into Analytics and refine the analytics experience.
- [x] Add production quality and lab activity management.
- [x] Add active tests, verify desktop/mobile Manufacturer flows, and publish the redesign.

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

- [x] Add richer retailer dashboard quick views for urgent orders, low stock, cash due, and delivery exceptions.
- [x] Replace the retailer Orders placeholder with date-filtered order search, accept/reject actions, and out-of-stock line removal.
- [x] Add loose-product weight and custom-price billing controls to POS / Billing.
- [x] Add product name/brand entry with Google-search-style discovery and manual product creation.
- [x] Upgrade Inventory with scan-bill intake, expiry dates, low-stock actions, and direct purchase-order creation; remove Reorder navigation.
- [x] Rename Purchasing to Group Buying and add retailer group-buying workflows.
- [x] Add supplier directory details including address and GST information.
- [x] Add customer profiles with buying behavior and spend insights.
- [x] Split Udhaar / Ledger into customer credit and supplier ledger sections with customer reminders.
- [x] Expand Payments for customer/supplier payments and COD activity.
- [x] Merge Offers & Coupons into Promotion Studio with offer and coupon start/end dates.
- [x] Upgrade Delivery with order activity, live-map-style tracking, status, returns, and COD views.
- [x] Add Employee management for attendance, leaves, time, incoming, week-offs, and incentives.
- [x] Add store report downloads in Excel and PDF formats.
- [x] Add AI-assisted Analytics with suggestions and generated offer/promotion ideas.
- [x] Add Settings profile and user-management workflows.
- [x] Add active tests and verify all updated retailer routes on desktop and mobile before publishing.

- [x] Implement loose-product billing so custom weight/rate creates a cart line, updates totals, and flows through sale completion and receipt.
- [x] Replace inventory scan-bill and purchase-order toast placeholders with real multi-line intake and PO draft workflows.
- [x] Add a coupon campaign type to Promotion Studio and cover coupon lifecycle behavior in tests.
- [x] Implement a concrete delivery tracking/map panel instead of a toast-only map action.
- [x] Expand Employees and Settings into verifiable management workflows with tests.
- [x] Generate real downloadable Excel/CSV and printable PDF report outputs with test coverage.
- [x] Add AI-assisted retailer analytics suggestions and generated promotion ideas with active tests.
- [x] Verify all updated retailer routes on desktop and mobile after resolving the gaps.

- [x] Store loose-product metadata in receipt lines so weighted items render with a proper name and description through sale completion, receipt view, and refund flow.
- [x] Make scanned bill intake update actual inventory draft/state and convert purchase-order drafting from hardcoded demo rows into editable workflow data.
- [x] Generate report exports from current retailer/store metrics instead of fixed sample values, and add explicit PDF export test coverage.
- [x] Implement real AI-assisted retailer analytics/promotion generation logic or a documented blocked fallback, and test the generated outputs.

- [x] Render and persist loose-product name and description across POS receipt UI, transaction-history receipts, and refund-related flows.
- [x] Update scanned bill intake to mutate actual inventory draft/state, and remove remaining hardcoded PO seed rows in favor of fully editable PO data.
- [x] Drive report exports from derived current store data/state instead of static stats constants, and keep explicit PDF export assertions.
- [x] Implement signal-based analytics/promotion generation logic or document a genuine external blocker, then test the produced outputs.

- [x] Drive Reports exports from actual current retailer state such as transactions, inventory balances, low-stock counts, and operational metrics instead of demo-catalog-derived placeholders.
- [x] Implement genuinely signal-driven retailer analytics/promotion generation from current store metrics or document a concrete external blocker, with tests for generated outputs.

- [x] Add a richer sample live-map tracking panel for retailer orders with route, driver, ETA, and status markers.
- [x] Remove Employees from retailer navigation, route dispatch, and direct app routes while preserving existing employee history in TODO records.
- [x] Expand retailer Reports with service-wise and feature-wise downloadable report choices and outputs.
- [x] Expand retailer Analytics with revenue-generation opportunities, marketing recommendations, store analytics, and forecasting views.
- [x] Add focused tests and verify Delivery, Reports, Analytics, and navigation changes on desktop and mobile before publishing.

- [x] Add a responsive Admin hamburger menu that exposes all Admin sections on mobile while preserving desktop navigation.
- [x] Add Admin menu interaction tests and verify menu open/close and section navigation on desktop and mobile before publishing.

- [x] Add Admin hamburger sections for separate Manufacturer, Retailer, and Customer control workspaces.
- [x] Add Admin profile management, approval management, customer/business exceptions, disputes, returns, support, and operational queues.
- [x] Add Admin backup, policy, audit, audit-report, SLA, flags, and third-party delivery management controls.
- [x] Add India-market controls for KYC/GST, UPI/COD, consent/privacy, regional SLA, and escalation visibility.
- [x] Add Admin interaction tests and verify the full control center on desktop and mobile before publishing.

- [x] Add hamburger navigation destinations for Admin and Customer modules and verify mobile menu access.
- [x] Add detailed Admin audit-log view with date, user, and action-type filters.
- [x] Add real-time-style third-party delivery status updates and automated delayed-SLA escalation controls.
- [x] Add dedicated Admin settings and Customer settings workflows.
- [x] Add role-based Admin permissions with approval thresholds and visible role controls.
- [x] Add focused tests and verify Admin and Customer desktop/mobile journeys before publishing.

- [x] Implement the detailed Admin audit-log view with working date, user, and action-type filters rather than summary-only audit cards.
- [x] Implement real-time-style delivery partner status refresh and explicit automated escalation state for delayed SLAs.

- [x] Add Customer saved-address management with create, edit, delete, default selection, and persistence.
- [x] Add Customer account-security controls and persisted notification preferences.
- [x] Add a dedicated Admin delayed-SLA and escalation dashboard with visual alerts and escalation actions.
- [x] Add Admin sections for settlements, disputes, partner approvals, and platform analytics.
- [x] Make Admin hamburger menu visibility permission-aware by Admin role.
- [x] Add browser-level coverage for hamburger opening and cross-module navigation, then verify desktop/mobile flows before publishing.

- [x] Add a responsive Manufacturer hamburger menu exposing all Manufacturer workspace features.
- [x] Add an interactive Admin audit-log detail drawer with highlighted changes and CSV/PDF export actions.
- [x] Add map-based exact-location pinning to Customer saved addresses and persist the selected coordinates.
- [x] Add interactive revenue and user-growth charts to Admin platform analytics.
- [x] Add focused tests and verify Manufacturer, Admin, and Customer desktop/mobile journeys before publishing.

- [x] Make the hamburger affordance visible and clear at the intended responsive breakpoints, including a desktop-accessible fallback where requested.
- [x] Add Admin Analytics custom start/end date controls and downloadable chart data.
- [x] Add notification badges to Manufacturer hamburger items for pending tasks and unread alerts.
- [x] Add Customer address map autocomplete search and a Use Current Location action.
- [x] Add focused tests and verify hamburger, analytics, and address interactions on desktop and mobile before publishing.

- [x] Connect Customer address autocomplete to the built-in production geocoding service and support accurate selection with fallback states.
- [x] Persist Manufacturer notification counts and Admin analytics exports server-side through protected tRPC procedures.
- [x] Add realtime refresh behavior and subtle reduced-motion-safe animations for Manufacturer pending-task badges.
- [x] Add schema migration, router/UI tests, and responsive verification for the new persistence and realtime workflows.

- [x] Add Manufacturer-to-Retailer loyalty points with configurable earning rules and credit-facility eligibility thresholds.
- [x] Add Retailer-to-Customer loyalty points with customer balance, earning history, and credit eligibility status.
- [x] Add Customer product search autosuggest with keyboard-friendly product suggestions.
- [x] Add a persistent Customer Favorites section for frequently bought products.
- [x] Add hover animations and accessible tooltips to Manufacturer pending-task badges.
- [x] Add tests and responsive verification for loyalty, search, favorites, and badge interactions.

- [x] Automatically award Manufacturer-to-Retailer points after completed orders and Retailer-to-Customer points after successful repayments.
- [x] Add a customer-facing loyalty points history page with balances and auditable earning entries.
- [x] Add a customer-facing loyalty redemption catalog with protected redemption actions and balance checks.
- [x] Add configurable earning rules and custom credit limits for each manufacturer-retailer and retailer-customer partner.
- [x] Add tests and responsive verification for automatic awards, configuration, history, and redemption flows.

- [x] Add Admin credit-facility approval queue with approve/reject decisions and audit context.
- [x] Connect successful repayment events directly to existing customer/supplier ledger settlement actions.
- [x] Add customer reward status notifications and redemption fulfillment tracking with lifecycle states.
- [x] Add a consistent accessible back button to every application page without breaking top-level navigation.
- [x] Add tests and responsive verification for approvals, settlements, notifications, fulfillment, and back navigation.

- [x] Refine the Retailer dashboard into a clearer action-first store operations view.
- [x] Improve Retailer navigation and surface POS, inventory, ledger, loyalty, delivery, and reports priorities.
- [x] Improve core Retailer workflow clarity without regressing existing persisted actions.
- [x] Add Retailer refinement tests and responsive verification before publishing.

- [x] Connect Retailer dashboard status chips to live inventory and delivery procedures with refresh/error states.
- [x] Derive Retailer dashboard sales, order, and payment metrics from persisted transactions.
- [x] Enforce role-based permissions for Retailer dashboard quick actions and provide clear denied states.
- [x] Add tests and responsive verification for live feeds, metrics, and staff permissions.

- [x] Make Retailer back navigation return to the immediately previous page consistently.
- [x] Connect the staff-role selector to persisted workspace memberships and role permissions.
- [x] Add realtime event streaming for Retailer inventory and delivery changes.
- [x] Add date-range filters and store-comparison controls to live Retailer metric cards.
- [x] Add tests and responsive verification for back behavior, memberships, realtime feeds, and dashboard filters.

- [x] Refine the Manufacturer dashboard with action-first live operational context.
- [x] Add Manufacturer quick actions for production, plant inventory, retailer orders, distribution, pricing, and quality.
- [x] Improve Manufacturer feature visibility for supply, finance, network, and forecast priorities.
- [x] Add Manufacturer dashboard tests and responsive verification before publishing.

- [x] Add persisted production-batch output metrics to the Manufacturer dashboard.
- [x] Add Manufacturer dashboard date-range filters and territory comparison controls.
- [x] Connect Manufacturer quick actions to live approval queues and warehouse inventory views.
- [x] Add responsive panels for quality, retailer network, production risk, and dispatch visibility.
- [x] Add tests and responsive verification for the expanded Manufacturer dashboard.

- [x] Add a Manufacturer workspace to discover and invite new retailers on the LOKLI platform.
- [x] Add persisted batch creation and stage-update workflows from the Manufacturer dashboard.
- [x] Add territory-level warehouse stock comparisons for Manufacturer inventory management.
- [x] Connect approval queues to real pending B2B orders and credit-facility requests.
- [x] Add tests and responsive verification for discovery, production, warehouses, and approvals.

- [x] Add Retailer brand discovery for MSME, emerging, neutral, and established brands with search and filters.
- [x] Add brand story and quality-standard metadata to the shared brand discovery experience.
- [x] Add a Customer brand marketplace section with product browsing and purchase actions.
- [x] Preserve existing catalog, basket, checkout, and role navigation behavior.
- [x] Add tests and responsive verification for Retailer and Customer brand flows.

- [x] Connect Retailer brand profiles to persisted manufacturer catalog listings through a protected query.
- [x] Show actual published brand products in Retailer Brand Discovery with an explicit empty-state fallback.
- [x] Add tests and responsive verification for persisted brand catalog loading.
- [x] Add category and pack-size filtering plus SKU sorting to Retailer Brand Discovery.
- [x] Add multi-select SKU controls and a bulk add-to-assortment action for each brand.
- [x] Add accessible hover/focus product detail previews with high-resolution catalog imagery when available.
- [x] Test the new Brand Discovery interactions and verify responsive behavior before publishing.
- [x] Add a dedicated SKU keyword search bar to each brand profile.
- [x] Show success confirmation feedback after bulk SKU assortment additions.
- [x] Add bestseller and newly added badges to selected Brand Discovery SKUs.
- [x] Test the new Brand Discovery refinement and verify responsive behavior before publishing.
- [x] Add a persisted retailer assortment table and protected procedures for saving selected SKUs across sessions.
- [x] Add selected-only filtering and clear-selection controls to Brand Discovery.
- [x] Source SKU merchandising badges from manufacturer-provided metadata instead of hardcoded badge mappings.
- [x] Add migration, API, UI, and responsive regression coverage before publishing.
- [x] Use distinct semantic icons for Retailer Reports and Analytics navigation entries.
- [x] Test and visually verify the updated Retailer navigation before publishing.
- [x] Fix overlapping LOKLI, Store OS, Customer marketplace, Back, and Switch role controls in shared navigation.
- [x] Verify shared navigation spacing and alignment on desktop and mobile before publishing.
- [x] Place the Back button beside the bell action in all full workspace headers.
- [x] Keep Switch role accessible inside the hamburger menu and remove the standalone header control.
- [x] Test navigation behavior and verify the shared header on desktop and mobile before publishing.
- [x] Add a visible active-state indicator when the hamburger menu is open.
- [x] Add unread notification counts to the header bell icon.
- [x] Confirm role switching in a modal before navigating to role selection.
- [x] Show multiple Manufacturer production lines with clear stage-by-stage status.
- [x] Add tests and responsive verification for the navigation and production updates before publishing.
- [x] Add a dropdown notification center opened from the header bell with recent alerts and messages.
- [x] Add interactive hover/focus tooltips to production stage chips with detailed batch information.
- [x] Add Production page filtering and sorting by line status and ETA.
- [x] Add tests and responsive verification for the notification and production workflow updates before publishing.
- [x] Make notification center alerts clickable with direct links to relevant orders or production lines.
- [x] Add territory and production-capacity criteria to Manufacturer Production filtering.
- [x] Persist notification read/unread states and add a Mark all as read action.
- [x] Add schema, API, UI, and responsive regression coverage before publishing.
- [x] Strengthen Customer delivery context with local-area identity and nearby-store availability count.
- [x] Enrich local store discovery cards with truthful business, service, minimum-order, and delivery details.
- [x] Add authentic local brand/MSME storytelling with region filters and maker context.
- [x] Show product availability across nearby stores with comparable price, delivery, and Best value context.
- [x] Add tests and responsive verification for the local-first Customer marketplace update before publishing.
- [x] Audit the current Customer App architecture, routes, persisted commerce data, and role boundaries.
- [x] Define a scalable Customer shopping domain and progressive-disclosure information architecture.
- [x] Redesign the Customer Home around location, search, local stores, categories, recommendations, reorders, offers, local brands, and group buying without overload.
- [x] Build intent-led product search with name, brand, category, pack size, Hinglish, common spelling variation, misspelling, stock, and nearby-store handling.
- [x] Build local store discovery, product comparison, cart, checkout readiness, payment handoff, tracking, and reorder journeys with real underlying logic.
- [x] Add truthful personalization, recently viewed products, local MSME stories, offers, and progressive group-buying discovery.
- [x] Add architecture documentation, database/API/UI tests, accessibility checks, and responsive verification before publishing the Customer App milestone.
- [x] Remove the Customer-facing Group Buying section shown in the supplied screenshot.
- [x] Remove unused Group Buying data and action logic while preserving the rest of Customer discovery.
- [x] Test and visually verify the Customer marketplace after the removal before publishing.
- [x] Replace the removed Customer Group Buying area with a personalized Quick Reorder carousel for frequently purchased daily essentials.
- [x] Derive reorder items from persisted customer favorites and recent activity with a useful new-customer empty state.
- [x] Add tests and responsive verification for Quick Reorder before publishing.
- [x] Audit existing Retailer routes, data models, actions, permissions, and responsive patterns.
- [x] Define Retailer OS operational states, actionable dashboard metrics, and next-action contracts.
- [x] Redesign the Retailer dashboard around sales, pending orders, stock, collections, deliveries, profit, and purchase decisions.
- [x] Strengthen POS, Orders, and Inventory for fast low-typing kirana workflows with real state changes.
- [x] Implement purchase recommendations using velocity, inventory, lead time, MOQ, seasonality, and open purchase orders.
- [x] Connect Suppliers, Customers, Khata/Credit, Payments, Delivery, Offers, Reports, and Business Insights into one role-aware OS.
- [x] Add architecture documentation, tests, accessibility/touch-target checks, and responsive verification before publishing.
- [x] Add supplier MOQ and lead-time inputs to purchase recommendation calculations.
- [x] Show a visual low-stock warning in POS when adding or scanning at-risk items.
- [x] Add one-click Generate Purchase Order for recommended replenishment items.
- [x] Add tests and responsive verification for replenishment and POS warning workflows before publishing.

# Retailer Store OS expansion — current milestone

- [x] Audit current Retailer routes, data contracts, permissions, and tests against the complete kirana Store OS scope.
- [x] Strengthen dashboard decision cards with persisted answers for sales, pending orders, stock risk, collections, purchase actions, fast movers, profit, and delayed deliveries.
- [x] Complete fast POS workflows for barcode/product search, quick add, quantities, discounts, customer selection, cash/UPI/credit, billing, receipts, history, returns, exchanges, and stock deduction.
- [x] Complete dedicated order management with New, Accepted, Preparing, Ready, Out for delivery, Delivered, Cancelled, and Failed states plus next actions.
- [x] Expand inventory intelligence for stock health, reorder quantities, fast/slow/dead stock, value, expiry, damage, movement, and action-led alerts.
- [x] Connect supplier-aware purchasing recommendations to historical sales, velocity, seasonality, lead time, MOQ, open POs, and expected demand.
- [x] Connect Suppliers, Customers, Khata/Credit, Payments, Delivery, Offers, Reports, and Business Insights with real next actions and persisted state where applicable.
- [x] Add comprehensive Retailer unit and interaction tests and verify all Retailer paths responsively before publishing.
- [x] Diagnose why the latest Retailer Store OS changes are not visible to the user on the live or preview URL.
- [x] Verify the published checkpoint, domain, route mapping, and browser cache behavior, then fix any stale-view issue.
- [x] Re-test and document the exact Retailer URL where the updated dashboard and Purchasing/POS changes are visible.

# Retailer workflow refinement — current request

- [x] Add a quick, validated Add Product modal inside POS for new checkout items.
- [x] Add visual low-stock warnings on the Retailer Dashboard with direct Purchasing links.
- [x] Add daily sales PDF and CSV exports in Reports.
- [x] Add tests and responsive verification for the POS, dashboard, and Reports updates.

# Retailer Dashboard decision-first redesign — current request

- [x] Redesign the Retailer Dashboard around nine actionable decisions: today sales, pending orders, stock risk, collections, order actions, purchasing, fast movers, estimated profit, and delayed deliveries.
- [x] Remove or de-emphasize vanity metrics and ensure every dashboard card has a clear operational destination.
- [x] Add dashboard regression tests and verify the redesigned command center on desktop and mobile before publishing.

# Retailer Order Management — current request

- [x] Add a dedicated Order Management destination to the Retailer hamburger menu and deep-link routing.
- [x] Separate retailer orders into New, Accepted, Preparing, Ready, Out for delivery, Delivered, Cancelled, and Failed views.
- [x] Give every active order a clear next action, including Accept, Prepare, Handover, Track, Deliver, Cancel, and Resolve failure where appropriate.
- [x] Add lifecycle tests and verify the compact Order Management workspace on desktop and mobile before publishing.

# Retailer POS redesign — current request

- [x] Audit the existing POS UI, cart, product-entry, payment, receipt, history, return, exchange, and stock-deduction contracts.
- [x] Redesign POS around barcode/search-first entry, quick product addition, large touch targets, and minimal typing.
- [x] Ensure quantity adjustment, discounts, customer selection, Cash, UPI, Credit/Khata, bill generation, and automatic stock deduction use the real checkout path.
- [x] Keep receipt printing, order history, returns, exchanges, and recovery actions accessible without unnecessary navigation.
- [x] Add POS regression tests and verify the redesigned checkout responsively on desktop and mobile before publishing.

# Retailer navigation positioning — current request

- [x] Reorder Retailer desktop and hamburger navigation into the requested daily workflow: Dashboard, POS, Orders, Inventory, Purchasing, Suppliers, Customers, Khata/Credit, Payments, Delivery, Offers, Reports, Business insights.
- [x] Preserve existing route targets, active states, icons, and deep-link compatibility while repositioning the menu.
- [x] Add navigation regression coverage and verify the reordered Retailer menu on desktop and mobile before publishing.

# Retailer inventory intelligence — current request
- [x] Redesign Inventory around current stock, low stock, out of stock, reorder points, and recommended reorder quantities.
- [x] Add fast-moving, slow-moving, dead-stock, stock-value, expiry, damaged-stock, and stock-movement signals with action-led table controls.
- [x] Make low-stock alerts provide a direct Reorder action and keep Purchasing reachable from the inventory workspace.
- [x] Extend Purchase Recommendations with historical-sales input, sales velocity, seasonal factor, supplier lead time, supplier MOQ, open purchase-order cover, expected demand cover, supplier, and estimated cost outputs.
- [x] Add inventory/replenishment regression coverage and verify Inventory and Purchasing responsively on desktop and mobile.

# Retailer intelligent Purchasing — current request
- [x] Redesign Purchasing around recommendation-first replenishment decisions rather than only purchase-order status.
- [x] Surface historical sales, current inventory, sales velocity, seasonality, supplier lead time, supplier MOQ, existing POs, and expected demand for each recommendation.
- [x] Show Product, Current stock, Expected days left, Recommended purchase, Supplier, and Estimated cost in the Purchasing module.
- [x] Connect each recommendation to real supplier-aware PO generation and review actions.
- [x] Add recommendation/Purchasing tests and verify the module responsively before publishing.

# Retailer procurement operations — current request
- [x] Add Receive Stock workflow to reconcile purchase orders against delivered quantities, shortages, damages, and accepted stock.
- [x] Replace seeded purchase recommendations with persisted sales-line aggregation and real supplier catalog data.
- [x] Add printable/shareable purchase orders with supplier confirmation and PO status notifications.
- [x] Add backend and UI regression coverage for procurement workflows and verify responsive behavior.

# Admin Control Tower — current request
- [x] Redesign Admin as a Control Tower with visibility across customers, retailers, manufacturers, delivery partners, products, catalog, orders, inventory, payments, settlements, deliveries, promotions, locations, support, notifications, analytics, roles, and audit logs.
- [x] Add real-time platform KPI cards with period, city, store, and category filters.
- [x] Build a canonical product and variant catalog workspace with brand, category, SKU, barcode, pack size, MRP, images, attributes, tax, and status fields.
- [x] Build a separate promotions engine covering store offers, product discounts, coupons, bundles, Buy X Get Y, group buying tiers, and supplier offers with clear terms.
- [x] Build a verified Local Brands ecosystem with brand stories, locations, verification/FSSAI status, catalog, store availability, and commerce CTAs without fabricating reviews or ratings.
- [x] Add Admin backend/UI tests and verify desktop/mobile behavior before publishing.

# Admin platform architecture — attached requirements
- [x] Add measurable AI insight surfaces for demand, inventory, pricing, customer recommendations, anomalies, suppliers, sales, slow stock, and natural-language business explanations without building a generic chatbot.
- [x] Define a centralized integration-ready notification layer with role-specific notification categories for customers, retailers, suppliers, delivery partners, and admins.
- [x] Expand support operations with issue types, priority, assigned agent, timeline, resolution, and SLA tracking.
- [x] Define explicit permissions for Super admin, Operations admin, Finance admin, Catalog admin, Support admin, retailer owner/staff, supplier owner/staff, delivery partner, and customer roles.
- [x] Document modular core-entity relationships and enforce secure validation, auditability, payment/order/inventory controls, sensitive-data protection, and financially important action logging.

# Admin Control Tower production readiness — current request
- [x] Add role-specific analytics for customer, retailer, supplier, delivery partner, and admin workspaces.
- [x] Add persisted audit-log records for every financial, inventory, permission, and order-state mutation.
- [x] Add explicit supplier and delivery-partner workspaces with role-aware data and notification-adapter boundaries.
- [x] Expand support operations with persisted SLA tracking and unresolved-ticket visibility.
- [x] Connect AI signals to production-model provenance with confidence, freshness, and measurable outcome tracking.
- [x] Add regression tests and responsive verification for the production-readiness milestone.

# Modular architecture hardening — current request
- [x] Map and document clear relationships for the requested core entities without duplicating business records.
- [x] Harden authentication, role-based authorization, secure API access, input validation, payment verification, order-state validation, rate limiting, and sensitive-data protection.
- [x] Ensure financially important actions create persisted audit records: payment changes, refunds, cancellations, inventory adjustments, credit edits, and settlement changes.
- [x] Add resilient retailer workflows with caching, retries, optimistic updates where safe, offline-friendly POS behavior, and reconnect handling.
- [x] Ensure major workflow screens communicate loading, empty, error, offline, success, and partial-data states with next actions.
- [x] Document revenue-neutral extension points and workflow-first product decision criteria.
- [x] Add regression coverage and verify performance-oriented responsive behavior before publishing.

# Modular architecture rebuild — current request
- [x] Repair the shared rate-limit middleware so direct tRPC test contexts without an Express request remain safe.
- [x] Reconcile the current core-entity relationship map, secure API boundaries, validation, and sensitive-data handling with the attached architecture command.
- [x] Complete auditable financial, inventory, order, credit, settlement, and payment mutation coverage without duplicating business data.
- [x] Improve retailer offline-friendly workflows, retry behavior, caching, and explicit loading/empty/error/offline/success/partial states.
- [x] Document the rebuilt architecture, revenue-neutral extension points, and workflow-first feature decision rubric.
- [x] Add regression coverage, run the full validation suite, verify responsive behavior, and publish the rebuild.

# Workflow visibility improvements — current request
- [x] Add a retailer POS indicator for pending offline transactions awaiting reconnect sync.
- [x] Add dynamic group-buy progress to the next price-drop tier for customers.
- [x] Add Admin Control Tower CSV export for the filtered live KPI snapshot.
- [x] Add regression tests and verify the new workflows responsively before publishing.

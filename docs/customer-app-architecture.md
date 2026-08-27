# LOKLI Customer App Architecture

## Product position

LOKLI is a local-commerce network rather than a generic marketplace clone. The Customer App is optimized for the immediate intent loop: identify the delivery area, find a product, compare nearby availability, add to basket, complete checkout, track fulfillment, and reorder. Secondary discovery—local makers, active offers, group buying, favorites, and recently viewed items—appears progressively below the primary shopping task.

## Customer journey

| Stage | Customer need | Current surface | Production contract |
|---|---|---|---|
| Context | Know whether LOKLI serves the area | Gorakhpur · Near you, store count, delivery window | Service-zone and geocoding service |
| Discovery | Find a product in natural language | Search, autosuggest, categories, aliases, pack-size matching | Search index with Hindi/Hinglish synonyms and typo tolerance |
| Choice | Decide which local source is best | Store cards and product-level offer comparison | Retailer inventory, distance, ETA, fees, minimum order |
| Basket | Build a low-friction order | Quick add, favorites, recently viewed, quantity controls | Customer basket and price-lock rules |
| Checkout | Pay with confidence | Connected checkout handoff and visible savings | Payment orchestration, COD/UPI, tax, fraud controls |
| Fulfillment | Know what happens next | Order-status route and local delivery context | Order, dispatch, driver, SLA, and exception events |
| Repeat | Shop again quickly | Buy again, favorites, recently viewed | Purchase history and reorder eligibility |

## Domain boundaries

The Customer App consumes shared catalog, retailer offer, inventory, delivery, order, payment, loyalty, and brand records. It does not own manufacturer production, retailer procurement, or platform governance workflows. Customer actions should create shared commerce records through protected procedures rather than directly mutating another role's workspace state.

The current prototype uses deterministic catalog and local-store records to demonstrate the contract. Ratings, customer counts, testimonials, and other user-generated trust signals are intentionally not invented. Production rollout should replace demo store offers with persisted retailer inventory and service-zone calculations.

## Search behavior

Search normalizes case, spacing, common spelling variants, pack-size tokens, and selected Hinglish terms. It matches product name, brand, category, and pack. When a product is unavailable from one local source, the comparison panel keeps that source visible as unavailable and surfaces nearby available sources plus a Best value option rather than ending the journey at an out-of-stock message.

## Scaling path

1. Introduce a search index over published SKUs with synonym dictionaries per language and region.
2. Add a retailer-offer read model keyed by product, store, service zone, and freshness timestamp.
3. Resolve ETA and fees from live delivery capacity instead of static ranges.
4. Persist customer event signals—recent views, searches, basket additions, and purchases—with consent and retention controls.
5. Add an API boundary for payment, WhatsApp ordering, loyalty, group buying, and AI recommendations without coupling those services to page components.

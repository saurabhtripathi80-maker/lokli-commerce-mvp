CREATE TABLE `commerceOrders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`shopifyOrderId` varchar(128),
	`orderReference` varchar(64) NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`quantity` int NOT NULL DEFAULT 1,
	`amountMinor` int NOT NULL DEFAULT 0,
	`currencyCode` varchar(3) NOT NULL DEFAULT 'USD',
	`orderStatus` enum('received','confirmed','picking','in_transit','delivered','cancelled') NOT NULL DEFAULT 'received',
	`paymentStatus` enum('pending','authorized','paid','refunded','failed') NOT NULL DEFAULT 'pending',
	`deliveryStatus` enum('pending','preparing','in_transit','delivered','exception') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `commerceOrders_id` PRIMARY KEY(`id`),
	CONSTRAINT `commerceOrders_shopifyOrderId_unique` UNIQUE(`shopifyOrderId`),
	CONSTRAINT `commerceOrders_orderReference_unique` UNIQUE(`orderReference`)
);
--> statement-breakpoint
CREATE TABLE `commerceProducts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`shopifyProductId` varchar(128) NOT NULL,
	`handle` varchar(128) NOT NULL,
	`title` varchar(255) NOT NULL,
	`vendor` varchar(255),
	`productType` varchar(128),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `commerceProducts_id` PRIMARY KEY(`id`),
	CONSTRAINT `commerceProducts_shopifyProductId_unique` UNIQUE(`shopifyProductId`),
	CONSTRAINT `commerceProducts_handle_unique` UNIQUE(`handle`)
);
--> statement-breakpoint
CREATE TABLE `deliveryEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`status` enum('pending','preparing','in_transit','delivered','exception') NOT NULL,
	`trackingReference` varchar(128),
	`note` text,
	`occurredAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `deliveryEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `demandEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`eventType` enum('catalog_view','cart_add','checkout_handoff') NOT NULL,
	`quantity` int NOT NULL DEFAULT 1,
	`source` enum('customer','retailer','manufacturer') NOT NULL DEFAULT 'customer',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `demandEvents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `inventorySignals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`ownerRole` enum('manufacturer','retailer') NOT NULL,
	`availableQuantity` int NOT NULL DEFAULT 0,
	`incomingQuantity` int NOT NULL DEFAULT 0,
	`reorderPoint` int NOT NULL DEFAULT 0,
	`status` enum('healthy','watch','reorder','critical') NOT NULL DEFAULT 'healthy',
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `inventorySignals_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `paymentEvents` (
	`id` int AUTO_INCREMENT NOT NULL,
	`orderId` int NOT NULL,
	`status` enum('pending','authorized','paid','refunded','failed') NOT NULL,
	`amountMinor` int NOT NULL,
	`currencyCode` varchar(3) NOT NULL DEFAULT 'USD',
	`occurredAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `paymentEvents_id` PRIMARY KEY(`id`)
);

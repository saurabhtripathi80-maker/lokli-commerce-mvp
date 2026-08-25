CREATE TABLE `posRefunds` (
	`id` int AUTO_INCREMENT NOT NULL,
	`transactionId` int NOT NULL,
	`orderId` int,
	`status` enum('requested','completed','rejected') NOT NULL DEFAULT 'requested',
	`reason` varchar(255) NOT NULL,
	`amountMinor` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `posRefunds_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `posTransactionLines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`transactionId` int NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`quantity` int NOT NULL,
	`refundedQuantity` int NOT NULL DEFAULT 0,
	`unitPriceMinor` int NOT NULL,
	CONSTRAINT `posTransactionLines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `retailerInventoryBalances` (
	`id` int AUTO_INCREMENT NOT NULL,
	`storeId` int NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`availableQuantity` int NOT NULL DEFAULT 0,
	`reorderPoint` int NOT NULL DEFAULT 12,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `retailerInventoryBalances_id` PRIMARY KEY(`id`),
	CONSTRAINT `retailer_inventory_store_product_idx` UNIQUE(`storeId`,`productHandle`)
);

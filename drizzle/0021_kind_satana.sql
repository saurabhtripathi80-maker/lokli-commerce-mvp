CREATE TABLE `supplierCatalog` (
	`id` int AUTO_INCREMENT NOT NULL,
	`supplierCompanyId` int NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`skuId` int,
	`unitPriceMinor` int NOT NULL DEFAULT 0,
	`moq` int NOT NULL DEFAULT 1,
	`leadTimeDays` int NOT NULL DEFAULT 2,
	`active` int NOT NULL DEFAULT 1,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `supplierCatalog_id` PRIMARY KEY(`id`),
	CONSTRAINT `supplier_catalog_supplier_product_idx` UNIQUE(`supplierCompanyId`,`productHandle`)
);
--> statement-breakpoint
ALTER TABLE `purchaseOrderLines` ADD `shortageQuantity` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `purchaseOrderLines` ADD `damagedQuantity` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `purchaseOrders` ADD `confirmationStatus` enum('pending','confirmed','rejected') DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE `purchaseOrders` ADD `confirmationNote` varchar(255);--> statement-breakpoint
ALTER TABLE `purchaseOrders` ADD `confirmedAt` timestamp;--> statement-breakpoint
ALTER TABLE `purchaseOrders` ADD `receivedAt` timestamp;--> statement-breakpoint
ALTER TABLE `purchaseOrders` ADD `receivingNote` varchar(255);
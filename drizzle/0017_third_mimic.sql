CREATE TABLE `retailerAssortments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`retailerCompanyId` int NOT NULL,
	`skuId` int,
	`productHandle` varchar(128) NOT NULL,
	`status` enum('selected','active','removed') NOT NULL DEFAULT 'selected',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `retailerAssortments_id` PRIMARY KEY(`id`),
	CONSTRAINT `retailer_assortments_retailer_product_idx` UNIQUE(`retailerCompanyId`,`productHandle`)
);
--> statement-breakpoint
ALTER TABLE `productSkus` ADD `merchandisingBadge` varchar(32);
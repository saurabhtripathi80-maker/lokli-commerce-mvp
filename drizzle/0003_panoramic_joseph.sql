CREATE TABLE `companies` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`companyType` enum('manufacturer','brand','retailer','distributor') NOT NULL,
	`gstin` varchar(32),
	`phone` varchar(32),
	`city` varchar(128),
	`status` enum('pending','active','suspended') NOT NULL DEFAULT 'pending',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `companies_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ledgerEntries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`storeId` int NOT NULL,
	`customerId` int,
	`supplierCompanyId` int,
	`entryType` enum('customer_credit','customer_payment','supplier_bill','supplier_payment') NOT NULL,
	`amountMinor` int NOT NULL,
	`dueAt` timestamp,
	`status` enum('open','overdue','settled') NOT NULL DEFAULT 'open',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `ledgerEntries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `loyaltyAccounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`customerId` int NOT NULL,
	`points` int NOT NULL DEFAULT 0,
	`tier` enum('member','silver','gold','platinum') NOT NULL DEFAULT 'member',
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `loyaltyAccounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `loyaltyAccounts_customerId_unique` UNIQUE(`customerId`)
);
--> statement-breakpoint
CREATE TABLE `platformNotifications` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`notificationType` varchar(64) NOT NULL,
	`title` varchar(255) NOT NULL,
	`body` text,
	`isRead` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `platformNotifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `platformProfiles` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`platformRole` enum('manufacturer','retailer','customer','admin') NOT NULL,
	`companyId` int,
	`storeId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `platformProfiles_id` PRIMARY KEY(`id`),
	CONSTRAINT `platformProfiles_userId_unique` UNIQUE(`userId`)
);
--> statement-breakpoint
CREATE TABLE `productCategories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(128) NOT NULL,
	`slug` varchar(128) NOT NULL,
	`parentCategoryId` int,
	`imageUrl` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `productCategories_id` PRIMARY KEY(`id`),
	CONSTRAINT `productCategories_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `productSkus` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`categoryId` int,
	`skuCode` varchar(64) NOT NULL,
	`packSize` varchar(64),
	`mrpMinor` int NOT NULL DEFAULT 0,
	`purchasePriceMinor` int NOT NULL DEFAULT 0,
	`sellingPriceMinor` int NOT NULL DEFAULT 0,
	`wholesalePriceMinor` int NOT NULL DEFAULT 0,
	`moq` int NOT NULL DEFAULT 1,
	`gstRate` int NOT NULL DEFAULT 0,
	`barcode` varchar(128),
	`lifecycle` enum('draft','active','out_of_stock','discontinued') NOT NULL DEFAULT 'draft',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `productSkus_id` PRIMARY KEY(`id`),
	CONSTRAINT `productSkus_skuCode_unique` UNIQUE(`skuCode`)
);
--> statement-breakpoint
CREATE TABLE `purchaseOrderLines` (
	`id` int AUTO_INCREMENT NOT NULL,
	`purchaseOrderId` int NOT NULL,
	`skuId` int,
	`productHandle` varchar(128) NOT NULL,
	`quantity` int NOT NULL,
	`unitPriceMinor` int NOT NULL,
	`receivedQuantity` int NOT NULL DEFAULT 0,
	CONSTRAINT `purchaseOrderLines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `purchaseOrders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`purchaseOrderNumber` varchar(64) NOT NULL,
	`retailerCompanyId` int NOT NULL,
	`supplierCompanyId` int NOT NULL,
	`status` enum('draft','submitted','approved','modified','rejected','preparing','dispatched','delivered','invoiced','paid') NOT NULL DEFAULT 'draft',
	`subtotalMinor` int NOT NULL DEFAULT 0,
	`taxMinor` int NOT NULL DEFAULT 0,
	`totalMinor` int NOT NULL DEFAULT 0,
	`currencyCode` varchar(3) NOT NULL DEFAULT 'INR',
	`expectedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `purchaseOrders_id` PRIMARY KEY(`id`),
	CONSTRAINT `purchaseOrders_purchaseOrderNumber_unique` UNIQUE(`purchaseOrderNumber`)
);
--> statement-breakpoint
CREATE TABLE `retailCustomers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`storeId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`phone` varchar(32) NOT NULL,
	`address` text,
	`creditLimitMinor` int NOT NULL DEFAULT 0,
	`outstandingMinor` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `retailCustomers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `retailOffers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`title` varchar(255) NOT NULL,
	`offerType` enum('percentage','fixed','bulk','group_buying','coupon','loyalty') NOT NULL,
	`productHandle` varchar(128),
	`discountValue` int NOT NULL DEFAULT 0,
	`minQuantity` int NOT NULL DEFAULT 1,
	`startsAt` timestamp,
	`endsAt` timestamp,
	`status` enum('draft','active','expired','paused') NOT NULL DEFAULT 'draft',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `retailOffers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `stores` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`address` text,
	`city` varchar(128) NOT NULL,
	`area` varchar(128),
	`openingHours` varchar(128),
	`deliveryRadiusKm` int DEFAULT 0,
	`status` enum('active','closed','suspended') NOT NULL DEFAULT 'active',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `stores_id` PRIMARY KEY(`id`)
);

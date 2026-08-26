CREATE TABLE `loyaltyPartnerRules` (
	`id` int AUTO_INCREMENT NOT NULL,
	`issuerType` enum('manufacturer','retailer') NOT NULL,
	`issuerId` int NOT NULL,
	`beneficiaryType` enum('retailer','customer') NOT NULL,
	`beneficiaryId` int NOT NULL,
	`pointsPerOrder` int NOT NULL DEFAULT 10,
	`pointsPerRepayment` int NOT NULL DEFAULT 25,
	`creditThreshold` int NOT NULL DEFAULT 1000,
	`creditLimitMinor` int NOT NULL DEFAULT 250000,
	`active` int NOT NULL DEFAULT 1,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `loyaltyPartnerRules_id` PRIMARY KEY(`id`),
	CONSTRAINT `loyalty_partner_rule_key_idx` UNIQUE(`issuerType`,`issuerId`,`beneficiaryType`,`beneficiaryId`)
);
--> statement-breakpoint
CREATE TABLE `loyaltyRedemptionItems` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(128) NOT NULL,
	`description` varchar(255) NOT NULL,
	`pointsCost` int NOT NULL,
	`rewardType` enum('discount','delivery','cashback') NOT NULL,
	`rewardValueMinor` int NOT NULL DEFAULT 0,
	`active` int NOT NULL DEFAULT 1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `loyaltyRedemptionItems_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `loyaltyRedemptions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`programId` int NOT NULL,
	`beneficiaryType` enum('retailer','customer') NOT NULL,
	`beneficiaryId` int NOT NULL,
	`itemId` int NOT NULL,
	`pointsSpent` int NOT NULL,
	`status` enum('requested','fulfilled','cancelled') NOT NULL DEFAULT 'requested',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `loyaltyRedemptions_id` PRIMARY KEY(`id`)
);

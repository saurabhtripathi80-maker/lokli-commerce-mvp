CREATE TABLE `loyaltyBalances` (
	`id` int AUTO_INCREMENT NOT NULL,
	`programId` int NOT NULL,
	`beneficiaryType` enum('retailer','customer') NOT NULL,
	`beneficiaryId` int NOT NULL,
	`points` int NOT NULL DEFAULT 0,
	`creditEligible` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `loyaltyBalances_id` PRIMARY KEY(`id`),
	CONSTRAINT `loyalty_program_beneficiary_idx` UNIQUE(`programId`,`beneficiaryType`,`beneficiaryId`)
);
--> statement-breakpoint
CREATE TABLE `loyaltyPrograms` (
	`id` int AUTO_INCREMENT NOT NULL,
	`issuerType` enum('manufacturer','retailer') NOT NULL,
	`issuerId` int NOT NULL,
	`programName` varchar(128) NOT NULL,
	`pointsPerUnit` int NOT NULL DEFAULT 1,
	`creditThreshold` int NOT NULL DEFAULT 1000,
	`creditLimitMinor` int NOT NULL DEFAULT 0,
	`active` int NOT NULL DEFAULT 1,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `loyaltyPrograms_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `loyaltyTransactions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`programId` int NOT NULL,
	`beneficiaryType` enum('retailer','customer') NOT NULL,
	`beneficiaryId` int NOT NULL,
	`pointsDelta` int NOT NULL,
	`source` varchar(128) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `loyaltyTransactions_id` PRIMARY KEY(`id`)
);

CREATE TABLE `creditFacilityRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`issuerType` enum('manufacturer','retailer') NOT NULL,
	`issuerId` int NOT NULL,
	`beneficiaryType` enum('retailer','customer') NOT NULL,
	`beneficiaryId` int NOT NULL,
	`pointsAtRequest` int NOT NULL,
	`requestedLimitMinor` int NOT NULL DEFAULT 0,
	`status` enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
	`reviewedBy` int,
	`reviewNote` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`reviewedAt` timestamp,
	CONSTRAINT `creditFacilityRequests_id` PRIMARY KEY(`id`)
);

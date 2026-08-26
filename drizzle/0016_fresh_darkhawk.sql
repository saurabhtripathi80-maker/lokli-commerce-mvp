CREATE TABLE `productionBatches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`batchNumber` varchar(64) NOT NULL,
	`productHandle` varchar(128) NOT NULL,
	`territory` varchar(128) NOT NULL DEFAULT 'National',
	`plannedQuantity` int NOT NULL DEFAULT 0,
	`producedQuantity` int NOT NULL DEFAULT 0,
	`stage` enum('planned','raw_material','mixing','filling','packaging','completed','delayed') NOT NULL DEFAULT 'planned',
	`startedAt` timestamp,
	`completedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `productionBatches_id` PRIMARY KEY(`id`),
	CONSTRAINT `productionBatches_batchNumber_unique` UNIQUE(`batchNumber`)
);

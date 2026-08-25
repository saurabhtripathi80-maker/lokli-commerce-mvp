CREATE TABLE IF NOT EXISTS `aiForecasts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`skuId` int NOT NULL,
	`nodeId` int NOT NULL,
	`forecastPeriod` varchar(64) NOT NULL,
	`predictedDemand` int NOT NULL,
	`confidenceScore` int NOT NULL,
	`factors` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `aiForecasts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `operationsNodes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`companyId` int NOT NULL,
	`nodeType` enum('manufacturing','distribution','retail','crossdock') NOT NULL,
	`nodeName` varchar(128) NOT NULL,
	`healthStatus` enum('optimal','peak','critical','offline') NOT NULL DEFAULT 'optimal',
	`capacityPercent` int NOT NULL DEFAULT 0,
	`lastSyncAt` timestamp NOT NULL DEFAULT (now()),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `operationsNodes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `qualityLabTests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`skuId` int NOT NULL,
	`batchRef` varchar(64) NOT NULL,
	`testType` varchar(128) NOT NULL,
	`result` enum('pending','pass','fail','review') NOT NULL DEFAULT 'pending',
	`inspectorId` int,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `qualityLabTests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `smartDispatches` (
	`id` int AUTO_INCREMENT NOT NULL,
	`originNodeId` int NOT NULL,
	`destinationNodeId` int NOT NULL,
	`orderId` int,
	`dispatchStatus` enum('planned','loading','transit','arrived','exception') NOT NULL DEFAULT 'planned',
	`etaMinutes` int,
	`driverName` varchar(128),
	`vehicleRef` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `smartDispatches_id` PRIMARY KEY(`id`)
);

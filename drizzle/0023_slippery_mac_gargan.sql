CREATE TABLE `aiSignalOutcomes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`signalType` varchar(64) NOT NULL,
	`entityType` varchar(64) NOT NULL,
	`entityId` varchar(128) NOT NULL,
	`modelName` varchar(128) NOT NULL,
	`modelVersion` varchar(64),
	`confidenceScore` int NOT NULL DEFAULT 0,
	`freshnessAt` timestamp NOT NULL,
	`recommendation` text,
	`outcome` varchar(64),
	`outcomeValue` int,
	`measuredAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `aiSignalOutcomes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `auditLogs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`actorUserId` int,
	`actorRole` varchar(64),
	`actionType` varchar(128) NOT NULL,
	`entityType` varchar(64) NOT NULL,
	`entityId` varchar(128) NOT NULL,
	`beforeState` text,
	`afterState` text,
	`metadata` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `auditLogs_id` PRIMARY KEY(`id`)
);

CREATE TABLE `platformAlertCounts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`alertKey` varchar(64) NOT NULL,
	`count` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `platformAlertCounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `platform_alert_user_key_idx` UNIQUE(`userId`,`alertKey`)
);

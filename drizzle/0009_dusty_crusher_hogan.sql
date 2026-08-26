CREATE TABLE `analyticsExports` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`periodStart` timestamp NOT NULL,
	`periodEnd` timestamp NOT NULL,
	`format` enum('csv','json') NOT NULL,
	`rowCount` int NOT NULL DEFAULT 0,
	`payload` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `analyticsExports_id` PRIMARY KEY(`id`)
);

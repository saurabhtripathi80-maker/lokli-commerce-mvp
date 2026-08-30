ALTER TABLE `supportTickets` ADD `priority` enum('low','normal','high','urgent') DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE `supportTickets` ADD `assignedAgentId` int;--> statement-breakpoint
ALTER TABLE `supportTickets` ADD `slaDueAt` timestamp;--> statement-breakpoint
ALTER TABLE `supportTickets` ADD `timeline` text;--> statement-breakpoint
ALTER TABLE `supportTickets` ADD `resolution` text;
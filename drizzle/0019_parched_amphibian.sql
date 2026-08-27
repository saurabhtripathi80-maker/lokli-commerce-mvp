ALTER TABLE `inventorySignals` ADD `supplierMoq` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `inventorySignals` ADD `supplierLeadTimeDays` int DEFAULT 2 NOT NULL;--> statement-breakpoint
ALTER TABLE `inventorySignals` ADD `supplierName` varchar(255);
ALTER TABLE `platformProfiles` MODIFY `platformRole` enum('manufacturer','retailer','customer','admin','supplier') NOT NULL;
--> statement-breakpoint
ALTER TABLE `companies` MODIFY `companyType` enum('manufacturer','brand','retailer','distributor','supplier') NOT NULL;
--> statement-breakpoint
ALTER TABLE `workspaceMemberships` MODIFY `workspaceRole` enum('manufacturer_manager','retailer_owner','retailer_manager','retailer_cashier','retailer_stock','viewer','supplier_owner','supplier_manager','supplier_catalog','supplier_orders','supplier_finance') NOT NULL;
--> statement-breakpoint
ALTER TABLE `networkOrganizations` MODIFY `networkRole` enum('manufacturer','retailer','supplier') NOT NULL;
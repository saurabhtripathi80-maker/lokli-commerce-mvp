CREATE TABLE `storeProductOffers` (
  `id` int NOT NULL AUTO_INCREMENT,
  `storeId` int NOT NULL,
  `skuId` int NOT NULL,
  `productHandle` varchar(128) NOT NULL,
  `sellingPriceMinor` int NOT NULL,
  `status` enum('draft','published','paused') NOT NULL DEFAULT 'draft',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `store_product_offer_store_sku_unique` (`storeId`, `skuId`),
  KEY `store_product_offer_store_status_idx` (`storeId`, `status`),
  KEY `store_product_offer_handle_idx` (`productHandle`)
);

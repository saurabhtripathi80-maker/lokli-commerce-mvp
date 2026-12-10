CREATE TABLE `customerCarts` (
  `id` int NOT NULL AUTO_INCREMENT,
  `customerUserId` int NOT NULL,
  `status` enum('active','checked_out','abandoned') NOT NULL DEFAULT 'active',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `customer_cart_customer_unique` (`customerUserId`)
);

CREATE TABLE `customerCartStores` (
  `id` int NOT NULL AUTO_INCREMENT,
  `cartId` int NOT NULL,
  `storeId` int NOT NULL,
  `status` enum('active','checked_out','removed') NOT NULL DEFAULT 'active',
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `customer_cart_store_unique` (`cartId`, `storeId`),
  KEY `customer_cart_store_store_idx` (`storeId`, `status`)
);

CREATE TABLE `customerCartLines` (
  `id` int NOT NULL AUTO_INCREMENT,
  `cartStoreId` int NOT NULL,
  `storeId` int NOT NULL,
  `skuId` int NOT NULL,
  `offerId` int NOT NULL,
  `quantity` int NOT NULL DEFAULT 1,
  `createdAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updatedAt` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `customer_cart_store_sku_unique` (`cartStoreId`, `skuId`),
  KEY `customer_cart_lines_store_idx` (`storeId`, `skuId`)
);

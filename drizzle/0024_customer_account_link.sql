ALTER TABLE `retailCustomers`
  ADD COLUMN `customerUserId` int NULL;

CREATE UNIQUE INDEX `retail_customers_customer_user_unique`
  ON `retailCustomers` (`customerUserId`);

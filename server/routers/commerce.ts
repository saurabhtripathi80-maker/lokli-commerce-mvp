import { z } from "zod";
import { listActiveMarketplaceStores, listMarketplaceStoreCatalog } from "../db";
import { publicProcedure, router } from "../_core/trpc";

/**
 * Transitional read-only local marketplace endpoint.
 * Product discovery is being consolidated onto the Supabase catalogue;
 * Shopify storefront products, collections and cart endpoints are retired.
 */
export const commerceRouter = router({
  marketplace: router({
    stores: publicProcedure.query(() => listActiveMarketplaceStores()),
    storeCatalog: publicProcedure
      .input(z.object({ storeId: z.number().int().positive() }))
      .query(({ input }) => listMarketplaceStoreCatalog(input.storeId)),
  }),
});

export type CommerceRouter = typeof commerceRouter;

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("retailer group-buy campaign editing", () => {
  const source = readFileSync("client/src/components/SupabaseRetailerGrowth.tsx", "utf8");

  it("loads persisted campaign items together with campaign summaries", () => {
    expect(source).toContain('from("market_group_buy_items")');
    expect(source).toContain('.in("campaign_id",cs.map(c=>c.id))');
    expect(source).toContain("setCampaignItems((itemResult.data??[]) as CampaignItem[])");
  });

  it("restores saved product and category selections when editing a campaign", () => {
    expect(source).toContain("campaignItems.filter(item=>item.campaign_id===campaign.id)");
    expect(source).toContain('selection_type:item.selection_type');
    expect(source).toContain("discount_percent:String(item.discount_percent)");
    expect(source).toContain("max_quantity_per_customer:String(item.max_quantity_per_customer)");
  });

  it("supports category-wide deals and multiple product items in one campaign bucket", () => {
    expect(source).toContain('addItem("category")');
    expect(source).toContain('addItem("product")');
    expect(source).toContain("one or many products or a whole category");
  });
});

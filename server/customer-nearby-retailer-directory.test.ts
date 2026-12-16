import { describe, expect, it } from "vitest";
import fs from "node:fs";

const read = (path: string) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const directorySql = read("../supabase/migrations/20261216160000_customer_nearby_retailer_directory.sql");
const publicPrivacySql = read("../supabase/migrations/20261216170000_public_directory_hide_draft_street_address.sql");
const marketplace = read("../client/src/components/NativeMarketplaceSection.tsx");
const location = read("../client/src/components/CustomerDeliveryLocation.tsx");
const retailerSettings = read("../client/src/pages/RetailerOnboarding.tsx");

describe("Customer nearby retailer discovery", () => {
  it("publishes retailer listings while keeping draft stores non-orderable", () => {
    expect(directorySql).toContain("o.status in ('pending', 'active')");
    expect(directorySql).toContain("s.status in ('draft', 'active')");
    expect(directorySql).toContain("else 'opening_soon'");
    expect(directorySql).toContain("c.store_status = 'active' and c.organization_status = 'active'");
  });

  it("does not reveal draft street addresses before store activation", () => {
    expect(publicPrivacySql).toContain("case when s.status = 'active' and o.status = 'active' then s.address_line1 end");
    expect(publicPrivacySql).toContain("case when s.status = 'active' and o.status = 'active' then s.address_line2 end");
  });

  it("ranks by matching postal area, locality, city, then distance and recorded delivery time", () => {
    expect(directorySql).toContain("p_postal_code");
    expect(directorySql).toContain("p_locality");
    expect(directorySql).toContain("c.distance_km asc nulls last");
    expect(directorySql).toContain("c.average_minutes asc nulls last");
    expect(directorySql).toContain("interval '30 days'");
  });

  it("requests customer location only after an explicit customer action", () => {
    expect(location).toContain('onClick={useCurrentLocation}');
    expect(location).toContain("navigator.geolocation.getCurrentPosition");
    expect(marketplace).toContain('rpc("get_lokli_customer_nearby_retailers_v1"');
  });

  it("shows all retailer listings and clearly labels opening-soon stores", () => {
    expect(marketplace).toContain("See all retailers");
    expect(marketplace).toContain("Opening soon");
    expect(marketplace).toContain("Delivery time coming soon");
    expect(marketplace).toContain("View mart products");
  });

  it("lets a store owner capture and save the mart's own coordinates", () => {
    expect(retailerSettings).toContain("Use current mart location");
    expect(retailerSettings).toContain("latitude: storeProfileDraft.latitude ? Number(storeProfileDraft.latitude) : null");
    expect(retailerSettings).toContain('latitude,longitude');
  });
});

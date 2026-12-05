import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "./db";
import { loyaltyBalances, loyaltyPartnerRules, loyaltyPrograms, loyaltyRedemptionItems, loyaltyRedemptions, loyaltyTransactions } from "../drizzle/schema";

type IssuerType = "manufacturer" | "retailer";
type BeneficiaryType = "retailer" | "customer";

async function getOrCreateProgram(db: any, issuerType: IssuerType, issuerId: number) {
  const rows = await db.select().from(loyaltyPrograms).where(and(eq(loyaltyPrograms.issuerType, issuerType), eq(loyaltyPrograms.issuerId, issuerId), eq(loyaltyPrograms.active, 1))).limit(1);
  if (rows[0]) return rows[0];
  const [created] = await db.insert(loyaltyPrograms).values({ issuerType, issuerId, programName: issuerType === "manufacturer" ? "Manufacturer partner rewards" : "Retailer customer rewards", pointsPerUnit: 1, creditThreshold: 1000, creditLimitMinor: 250000, active: 1 }).$returningId();
  const createdRows = await db.select().from(loyaltyPrograms).where(eq(loyaltyPrograms.id, created.id)).limit(1);
  return createdRows[0];
}

export async function awardLoyaltyEvent(input: { issuerType: IssuerType; issuerId: number; beneficiaryType: BeneficiaryType; beneficiaryId: number; eventType: "order_completed" | "repayment_success"; sourceReference: string; orderValueMinor?: number }) {
  const db = await getDb();
  if (!db) return { persisted: false, points: 0, creditEligible: false, creditLimitMinor: 0 };
  const program = await getOrCreateProgram(db, input.issuerType, input.issuerId);
  const duplicate = await db.select({ id: loyaltyTransactions.id }).from(loyaltyTransactions).where(and(eq(loyaltyTransactions.programId, program.id), eq(loyaltyTransactions.sourceReference, input.sourceReference))).limit(1);
  if (duplicate[0]) return { persisted: true, duplicate: true, points: 0, creditEligible: false, creditLimitMinor: program.creditLimitMinor };
  const rules = await db.select().from(loyaltyPartnerRules).where(and(eq(loyaltyPartnerRules.issuerType, input.issuerType), eq(loyaltyPartnerRules.issuerId, input.issuerId), eq(loyaltyPartnerRules.beneficiaryType, input.beneficiaryType), eq(loyaltyPartnerRules.beneficiaryId, input.beneficiaryId), eq(loyaltyPartnerRules.active, 1))).limit(1);
  const rule = rules[0];
  const base = input.eventType === "order_completed" ? (rule?.pointsPerOrder ?? 10) : (rule?.pointsPerRepayment ?? 25);
  const points = Math.max(1, Math.round(base * (input.orderValueMinor && input.orderValueMinor > 10000 ? input.orderValueMinor / 10000 : 1)));
  const threshold = rule?.creditThreshold ?? program.creditThreshold;
  const creditLimitMinor = rule?.creditLimitMinor ?? program.creditLimitMinor;
  const balances = await db.select().from(loyaltyBalances).where(and(eq(loyaltyBalances.programId, program.id), eq(loyaltyBalances.beneficiaryType, input.beneficiaryType), eq(loyaltyBalances.beneficiaryId, input.beneficiaryId))).limit(1);
  const nextPoints = (balances[0]?.points ?? 0) + points;
  const creditEligible = nextPoints >= threshold;
  if (balances[0]) await db.update(loyaltyBalances).set({ points: nextPoints, creditEligible: creditEligible ? 1 : 0 }).where(eq(loyaltyBalances.id, balances[0].id));
  else await db.insert(loyaltyBalances).values({ programId: program.id, beneficiaryType: input.beneficiaryType, beneficiaryId: input.beneficiaryId, points: nextPoints, creditEligible: creditEligible ? 1 : 0 });
  await db.insert(loyaltyTransactions).values({ programId: program.id, beneficiaryType: input.beneficiaryType, beneficiaryId: input.beneficiaryId, pointsDelta: points, source: input.eventType, sourceReference: input.sourceReference });
  return { persisted: true, duplicate: false, points: nextPoints, awardedPoints: points, creditEligible, creditLimitMinor };
}

export async function getCustomerLoyalty(customerId: number, storeId: number) {
  const db = await getDb();
  if (!db) return { points: 0, creditEligible: false, creditThreshold: 1000, creditLimitMinor: 0, history: [], catalog: [] };
  const programs = await db.select().from(loyaltyPrograms).where(and(eq(loyaltyPrograms.issuerType, "retailer"), eq(loyaltyPrograms.issuerId, storeId), eq(loyaltyPrograms.active, 1))).limit(1);
  const program = programs[0];
  if (!program) return { points: 0, creditEligible: false, creditThreshold: 1000, creditLimitMinor: 0, history: [], catalog: [], redemptions: [] };
  const [balances, history, catalog, redemptions] = await Promise.all([
    db.select().from(loyaltyBalances).where(and(eq(loyaltyBalances.programId, program.id), eq(loyaltyBalances.beneficiaryType, "customer"), eq(loyaltyBalances.beneficiaryId, customerId))).limit(1),
    db.select().from(loyaltyTransactions).where(and(eq(loyaltyTransactions.programId, program.id), eq(loyaltyTransactions.beneficiaryType, "customer"), eq(loyaltyTransactions.beneficiaryId, customerId))).orderBy(desc(loyaltyTransactions.createdAt)).limit(50),
    db.select().from(loyaltyRedemptionItems).where(eq(loyaltyRedemptionItems.active, 1)).orderBy(loyaltyRedemptionItems.pointsCost),
    db.select().from(loyaltyRedemptions).where(and(eq(loyaltyRedemptions.programId, program.id), eq(loyaltyRedemptions.beneficiaryType, "customer"), eq(loyaltyRedemptions.beneficiaryId, customerId))).orderBy(desc(loyaltyRedemptions.createdAt)).limit(20),
  ]);
  return { points: balances[0]?.points ?? 0, creditEligible: Boolean(balances[0]?.creditEligible), creditThreshold: program.creditThreshold, creditLimitMinor: program.creditLimitMinor, history, catalog, redemptions };
}

export async function redeemCustomerPoints(customerId: number, itemId: number, storeId: number) {
  const db = await getDb();
  if (!db) return { persisted: false, points: 0 };

  const programRows = await db.select().from(loyaltyPrograms).where(and(
    eq(loyaltyPrograms.issuerType, "retailer"),
    eq(loyaltyPrograms.issuerId, storeId),
    eq(loyaltyPrograms.active, 1),
  )).limit(1);
  const program = programRows[0];
  const itemRows = await db.select().from(loyaltyRedemptionItems).where(and(
    eq(loyaltyRedemptionItems.id, itemId),
    eq(loyaltyRedemptionItems.active, 1),
  )).limit(1);
  const item = itemRows[0];
  if (!program || !item) throw new Error("This reward is no longer available.");

  const balanceRows = await db.select().from(loyaltyBalances).where(and(
    eq(loyaltyBalances.programId, program.id),
    eq(loyaltyBalances.beneficiaryType, "customer"),
    eq(loyaltyBalances.beneficiaryId, customerId),
  )).limit(1);
  const balance = balanceRows[0];
  if (!balance || balance.points < item.pointsCost) throw new Error("You need more points for this reward.");

  const next = balance.points - item.pointsCost;
  await db.transaction(async tx => {
    const updateResult = await tx.update(loyaltyBalances).set({
      points: sql`${loyaltyBalances.points} - ${item.pointsCost}`,
      creditEligible: next >= program.creditThreshold ? 1 : 0,
    }).where(and(
      eq(loyaltyBalances.id, balance.id),
      gte(loyaltyBalances.points, item.pointsCost),
    ));
    const affectedRows = Number((updateResult as { affectedRows?: number }).affectedRows ?? 0);
    if (affectedRows !== 1) throw new Error("Your points balance changed. Refresh and try again.");

    const [redemption] = await tx.insert(loyaltyRedemptions).values({
      programId: program.id,
      beneficiaryType: "customer",
      beneficiaryId: customerId,
      itemId,
      pointsSpent: item.pointsCost,
      status: "requested",
    }).$returningId();

    await tx.insert(loyaltyTransactions).values({
      programId: program.id,
      beneficiaryType: "customer",
      beneficiaryId: customerId,
      pointsDelta: -item.pointsCost,
      source: "redemption",
      sourceReference: `redemption-${redemption.id}`,
    });
  });

  return { persisted: true, points: next, redeemed: item.name };
}

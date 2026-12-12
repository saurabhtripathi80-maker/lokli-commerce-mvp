# Live Supabase Migration Lineage Audit — 2026-12-11

## Scope and safety

This is a read-only comparison between the applied migration version identifiers reported by the connected Supabase project `lokli-dev` (`bfjbotflpnpaxqdobjwv`) and SQL migration filenames tracked at integration commit `0628e649a7d98c3e9b6dedeb5c4c1cbaf7a9bb28`.

No database writes, migrations, repairs, resets, or data changes were performed. This audit compares version identifiers only; it does not establish whether two differently named migrations contain equivalent SQL or whether the live schema matches the repository schema.

## Exact comparison

| Measure | Count |
|---|---:|
| Applied versions reported by live Supabase | 209 |
| SQL migration files in integration commit | 203 |
| Version identifiers present in both | 31 |
| Live applied versions with no matching repository filename | 178 |
| Repository migration versions not recorded as applied live | 172 |

The two sets are substantially divergent. Do not run `supabase db push`, reset the project, delete migration history rows, or attempt to replay this repository's migration folder against the live project until the lineage has been reconciled.

## Shared version identifiers

```text
20261205184532
20261205184552
20261205195403
20261207124704
20261207124730
20261207125043
20261208135641
20261208135647
20261208141413
20261208165043
20261208165112
20261208172126
20261208174350
20261208174419
20261208174732
20261208174925
20261209185425
20261210024208
20261210034356
20261210034416
20261210035444
20261210042338
20261210050750
20261210074312
20261210082017
20261210084222
20261210084316
20261210084535
20261210084621
20261210084705
20261210084940
```

## Interpretation

A missing filename match is not proof that a migration's schema change is missing from the live database. It may reflect:
- migration files that were applied from another branch and later renamed or removed;
- equivalent changes represented by different migration versions;
- migrations applied manually or through another deployment path;
- repository history that does not contain the exact live migration source.

Likewise, a repository version absent from the live history is not automatically safe to apply. Its effects may already exist under another migration, may conflict with live objects, or may depend on earlier schema changes not represented in this candidate branch.

## Required reconciliation workflow

1. Obtain a fresh schema-only snapshot of the live project, including tables, columns, constraints, indexes, triggers, functions, grants, RLS policies, and storage policies.
2. Export the full live migration history with both version and name/metadata fields, and preserve the output as an immutable audit artifact.
3. Retrieve the original SQL source for every live-only migration version from its originating branch, deployment artifact, or backup. Do not reconstruct SQL from names.
4. Compare each migration's intended effect against the live schema and the candidate repository schema. Classify it as equivalent, missing, partially applied, superseded, or conflicting.
5. Build a reviewed mapping from live version to canonical repository migration (or an explicit record that no equivalent exists).
6. Create a clean staging project from the proposed canonical migration history and replay it from zero.
7. Validate schema parity and run the complete database security, procurement, POS, inventory, checkout, payment, and delivery test suites.
8. Prepare a verified backup/restore and rollback plan before any live history or schema change.
9. Obtain explicit approval before any production migration-history reconciliation or schema write.

## Acceptance criteria before live repair

- Every one of the 209 live version identifiers is accounted for.
- Every repository-only migration is classified by effect, dependency, and whether it is already represented live.
- No migration is replayed solely because its version is absent.
- A staging replay from an empty database succeeds.
- Schema parity and critical RLS/tenant-isolation tests pass.
- Backup restoration is demonstrated, not merely documented.
- Production change plan and rollback are approved.

## Current decision

**BLOCKED — read-only audit only.** The 178 live-only and 172 repository-only version identifiers require semantic reconciliation. No production database change is authorized by this audit.


## Historical source-recovery follow-up — 2026-12-11

A targeted branch and deletion-commit trace located the inventory migration source on the surviving branch `feature/supplier-procurement-regression-tests`.

| Migration file | Surviving branch blob SHA | Historical deletion commit | Deletion patch blob SHA | Result |
|---|---|---|---|---|
| `20261207001800_retailer_inventory_batches_and_grn_expiry_tracking.sql` | `24396203d119a630124dab9cf48ee7dfe0ae3f5b` | `4fd52f6338ad25a4cda2b0345b26cee971723aaf` | `24396203d119a630124dab9cf48ee7dfe0ae3f5b` | Exact Git blob match |
| `20261207001900_inventory_batch_fifo_and_expiry_guards.sql` | `8cd426f1c59188ae6f98cc64090feada794f6cdf` | `d68aac891084d8d4f5e6e6169881265f9146ef3e` | `8cd426f1c59188ae6f98cc64090feada794f6cdf` | Exact Git blob match |
| `20261207002000_manual_inventory_inward_batch_tracking.sql` | `0972595a1a7dae85faec06564b987c8460473c1d` | `b5c9ba5905234cdf064cc7462bcc2740ff7b2c79` | `0972595a1a7dae85faec06564b987c8460473c1d` | Exact Git blob match |

All three original repository-side SQL blobs are therefore recoverable without reconstructing or editing SQL. The matching hashes establish byte-identical Git blob content between the surviving branch and the historical deletion patches.

**Important boundary:** these three files are repository-side inventory migration candidates, not proof that any of the 39 previously identified live-only migration originals has been recovered. The live migration-history API still does not expose executed SQL bodies. Live-only original SQL recovery remains **0/39** in this pass; the broader 39-name recovery task remains open.

The branch search covered the currently exposed repository branches and the three historical deletion commits. It did not prove that no additional historical branch, backup, artifact, or private source exists.

No migration files were recreated, renamed, cherry-picked, replayed, or applied. No live database state was changed. The production migration gate remains blocked pending original SQL recovery and semantic schema reconciliation.

## Full exposed-branch source scan — 2026-12-11 follow-up

All 47 currently exposed repository branch migration trees were scanned against the 39 live-only normalized names. One exact-name candidate was found:
- `private_document_counter_access_review`, live version `20261207080518`.
- Candidate path `supabase/migrations/20261207001300_private_document_counter_access_review.sql`.
- Branches: `feature/supplier-workspace-foundation` and `main`.
- Blob SHA `4e9c57ecc7c41780b04a8319c903d09750d0ca52`.
- Adding commit `3d3fc73a37eeb076b141c2a45305a0c4753de101`.

This is an exact normalized-name source candidate, **not yet proof of the SQL body executed live**. The live migration-history endpoint does not provide that body. Thus the 39-name search now has 1 candidate located and 38 without an exact-name file in current branch snapshots; fully verified live-original SQL remains **0/39** until deployed-source provenance or semantic evidence confirms the candidate.

The three inventory migration sources recovered earlier remain separate repository-side sources and do not count toward the 39 live-only names. No migration or live database change was made.


## 2026-12-12 read-only corroboration — private document counter candidate

A fresh read-only query against `lokli-dev` reconfirmed **209** applied migration-history rows (oldest version `20261205163912`, newest `20261210100922`).

The previously located repository candidate for live-only name `private_document_counter_access_review` was inspected at commit `3d3fc73a37eeb076b141c2a45305a0c4753de101`:

```sql
alter table private.lokli_document_counters disable row level security;
revoke all on table private.lokli_document_counters from public,anon,authenticated;
```

A fresh read-only catalog query on the live project returned:
- `private.lokli_document_counters.relrowsecurity = false`
- `relforcerowsecurity = false`
- The only table grants returned by `information_schema.role_table_grants` were to `postgres`; no grants to `public`, `anon` or `authenticated` were present.

This is **effect-level corroboration** that the candidate's intended state matches the current live table state. It is not proof that this exact SQL body was the migration executed at live version `20261207080518`; the migration-history endpoint still does not expose executed SQL, and another migration/manual change could have produced the same state.

Updated disposition:
- Live-only migration-name source search: 1 exact-name repository candidate found, 38 names without an exact-name file in the exposed branch scan.
- Exact deployed SQL bodies verified: **0/39**.
- Effect-level candidate corroboration: **1/39**.
- Repository-side recovery of the three inventory migration blobs remains separate and does not count toward the 39 live-only names.

No migration history, schema, grants, policies, data, or live database state was changed. The live reconciliation gate remains blocked.

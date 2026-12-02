# Verify - Doc 01 Individual Private Banking (PB01-PB11), Changes 19-11-26

Scope: Private Banking journey only. Corporate manual review does not apply (PB08 screening path). No paid vendor was
activated. Status per command is in `docs/CHANGES-19-11-26-CHECKLIST.md`.

## Quick verification (no browser)

```
cd web
npx tsc --noEmit
npx vitest run tests/pb-19-11.test.ts      # 28 behavioural checks
node scripts/verify-pb-19-11.mjs           # static presence checks PB01-PB11
```

`scripts/verify-pb-aligned.mjs` belongs to the older "Final Aligned" document and is superseded (several wording
checks intentionally differ now). `tests/legal-entity-bank.test.ts` has 2 failures that pre-date this work
(industry label catalogue change, G08); they are unrelated to PB.

## What changed

Journey and config
- `src/lib/questionnaire/private-banking-config.ts` - new options/bands/keys (placement bands + 50,000 minimum,
  services, wealth, languages, activity states, FX/crypto reasons, amount bands labelled per currency, `PB_STEP`).
- `src/lib/questionnaire/pb-helpers.ts` (new) - currency selection model (Multicurrency is never a code), FX rows,
  name/email/date rules, tax shortcut helpers, exclusion normalisation.
- `src/lib/questionnaire/validate-private-banking.ts` - rewritten for steps 19, 20, 21, 22, 23, 24, 25.
- `src/lib/questionnaire/flows.ts`, `step-meta.ts`, `country-pickers.ts` - flow `[0,1,19,24,20,21,22,23,25,40]`.
- `src/lib/questionnaire/buildTypedData.ts` - private block: no liquid assets, investment, multicurrency, funding
  method/crypto, per-currency direction states, FX pairs, crypto-out, exclusions, search scope, representative.
- `src/components/questionnaire/private-banking/*` - `PrivateBankingQuickCheck`, `PbCountryBlock`, `shared`
  (CurrencyGrid wrapper, name list), `RepresentativeAuthorityPanel`, rewritten `PrivateBankingSteps` and
  `PrivateBankingSummary`.
- `src/components/QuestionnaireWizard.tsx` - new steps, validate-all on submit, Retry save, exclusions panel,
  "Check results", restore of submitted records, step numbering (Personal details is questionnaire step 1).
- `src/lib/catalogues/currencies.ts` - fixed a shared syntax error (`replace(/.../g "")`) that blocked `tsc`.

Server
- `src/lib/quick-check/private-banking.ts`, `src/app/api/public/quick-check/route.ts` - PB Quick Check using the
  matching predicates; aggregate-only, small-group suppression.
- `src/lib/services/authority.ts`, `src/lib/authority/wording.ts`, API routes
  `/api/applications/[id]/authority`, `/api/public/authority/[token]`, `/api/admin/authority/[id]`, page
  `/authority/[token]`, table `representative_authorities` (`drizzle/0002_pb_representative_authority.sql`,
  `src/lib/db/schema.ts`).
- `src/lib/services/exclusions.ts` + `applications.ts` - exclusion lock/apply, authority gate in `patchDraft` and
  `confirmRevision`, scope + exclusion filtering and PB08 clearance inside `computeMatches`.
- `src/lib/services/pb-screening.ts`, `manual-review.ts` - PB08 decision states and review-queue handling.
- `src/lib/services/basket.ts`, `/api/applications/[id]/basket`, `/api/applicants/introductions`,
  `/api/introductions/[id]/test-payment` (non-production), `/api/admin/introductions/[id]/remedy`,
  `/api/payments/webhooks/[gateway]` (confirms paid slots), `introductions.ts` (Sent only after real send,
  `delivery_failed`, no retry of refunded/replaced).
- `src/app/api/applications/[id]/matches/route.ts` + `src/components/applicant/ResultsFlow.tsx` - anonymous results,
  filters/sort/compare, basket, checkout, confirmation, My introductions.

## Manual checks (dev or deployed)

Apply `drizzle/0002_pb_representative_authority.sql` (plus the other 19-11 tables from the shared checklist) first.

1. PB01: Individual -> Quick Check. Pick one nationality: "I also live in X" and "X is one of my countries of tax
   residence" appear; add a second tax country, change residence, confirm the second country stays. Placement
   options: 50k-250k, 250k-500k, Over 500k-1m, Over 1m-5m, Over 5m, Not yet known. On desktop Multicurrency sits under
   GBP (row two with USD). Show preliminary results, check notice text, fee copy, Save Quick Check + refresh date,
   filters with Select all / Done / Widen search. Continue and confirm answers are prefilled.
2. PB02: choose "On behalf of a client": Continue stays blocked with the authority message. Upload a PDF or send the
   link; open `/authority/<token>` (token only arrives by email to the client), type the exact client name, confirm.
   The same draft unlocks, survives reload, and a second request does not create a duplicate. Using the saved draft
   API with a spoofed `pb-authority-status` still fails server-side.
3. PB03/PB04: names with accents/apostrophes/hyphens pass; future DOB fails. Placement 49,999 cannot continue; CHF via
   Other; EUR+GBP+Multicurrency; no "liquid assets" anywhere (including resumed old drafts).
4. PB05/PB06: third-party funding without sender name continues; crypto exchange requires platform, self-custody does
   not; GBP bands show GBP symbols; FX shows only for 2+ currencies/Multicurrency; crypto question shows for EUR only.
   Deselect GBP and confirm no hidden-field errors.
5. PB07: "Progress saved" appears after autosave; simulate failure to see Retry save. Review page: compact rows,
   Edit links, exclusions last, "Check results". After Check results the exclusions field is locked and edits do not
   change the stored list.
6. PB08: with no screening sources retrieved, results show the "under review" message (outage blocks automatic
   clearance). With sources retrieved (admin ingest) and clean names, results open immediately.
7. PB09-PB11: results show reference, type/country, grade, fee; add up to three to the basket; free-only, bank-first,
   three non-banks (EUR 100), bank + two non-banks (EUR 300). Confirm; with a payment due use the test checkout
   (non-production). My introductions shows "N of 3 available", per-slot renewal dates and delivery labels.

## Blocked / outstanding (see checklist for the full list)

- G02 AI receptionist vendor; production email sender; live payment gateway and refunds; live screening source
  ingestion and PEP vendor; SOPHIMA sign-off of authority wording and verification procedures; approved provider
  offer data for the new PB09 predicates; institution approved recipient registry (primary + backup copy).
- Deployed-revision evidence (expected vs actual per command) needs a deployed environment and DB migration.

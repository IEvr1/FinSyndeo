# Verify - Doc 03 Legal Entity Merchant Acquiring (MC01-MC13), Changes 19-11-26

Scope: Merchant acquiring journey only. Banking is a separate application (G01); the applicant route selector has no
"both" option (legacy `account-type = both` drafts only resume on the same merchant flow). Corporate manual review (G04)
is reused unchanged. No paid vendor, production email sender, signing service or payment gateway was activated. Status per
command is in `docs/CHANGES-19-11-26-CHECKLIST.md` ("Doc 03").

## Quick verification (no browser)

```
cd web
npx tsc --noEmit
npx vitest run tests/mc-19-11.test.ts      # 83 behavioural checks (MC01-MC13)
node scripts/verify-mc-19-11.mjs           # static presence checks MC01-MC13
npx vitest run                              # full suite
```

## What changed

Journey and config
- Flow `[0, 1, 61, 62, 63, 2, 7, 8, 9, 11, 4, 40]`: selector, Quick Check (61), Contact and authority (62), Entity details
  (63), Business activity, Payment channels, Customer markets and payment methods, Processing history, Settlement,
  Ownership and control, Review and exclusions. Pages 3, 5 and 10 are retired. Merchant-only ids 61-63 avoid collisions
  with other routes (PB 19-25, CB 26-28, CO 30-39).
- `src/lib/questionnaire/merchant-config.ts` - step map, retired pages/keys, Quick Check keys, method definitions
  (`MerchantMethodRow`), history/settlement/ownership/EU-agent keys and exact UI copy.
- `src/lib/questionnaire/merchant-helpers.ts` (new) - pure helpers: capacity normalisation, authority binding
  (`authorityFingerprint`, `authorityViewMatches`), licence state by industry, website/checkout rules, region/country
  allocation, history months, EU-agent applicability, settlement helpers.
- `src/lib/questionnaire/validate-merchant.ts` - rewritten per page (61, 62, 63, 2, 7, 8, 9, 11, 4) plus `validateMerchantAll`.
- `src/lib/questionnaire/merchant-typed.ts` (new) + `buildTypedData.ts` - active answers only; retired fields and hidden
  branches never reach `requirements`; fixed remote + English; review parties for manual SOPHIMA review.
- `src/lib/catalogues/currencies.ts` - `ISO_4217_FIAT_CODES` / `isKnownIsoCurrencyCode` (rejects ZZZ and crypto tickers).
- `src/lib/questionnaire/flows.ts`, `step-meta.ts` - flow, titles, eyebrows.

UI (`src/components/questionnaire/merchant/*`)
- `MerchantQuickCheck`, `MerchantContactStep`, `MerchantEntityStep`, `IndustryMultiSelect`, `IsoCurrencyPicker`,
  `FutureProviderOptIn` (new); `MerchantSteps` (business activity, ownership/group/EU subsidiary), `ChannelsStep`,
  `MarketSchedule`, `HistoryStep`, `SettlementStep`, `MerchantSummary` (rewritten). `PricingStep` and the combined bank
  step are no longer routed (`BankRequirementsStep.tsx` is retained only as legacy code).
- `src/components/QuestionnaireWizard.tsx` - merchant pages, nav numbering, no entity fields on the selector page,
  exclusions panel + "Check results", validate-all before submit.
- `src/components/questionnaire/ApplicantRouteSelector.tsx` - no bank-assist flags; merchant-only note.

Server
- `src/lib/quick-check/merchant.ts` + `src/app/api/public/quick-check/route.ts` (`route: "merchant"`): same predicates, aggregate
  only, small groups suppressed.
- `src/lib/services/authority.ts`, `src/lib/authority/wording.ts`, `src/app/api/applications/[id]/authority/route.ts`,
  `src/app/authority/[token]/AuthorityConfirm.tsx` - the CB07A corporate authority service reused with a `service`
  (merchant) wording variant and `MC-AUTH-2026-11-19-DRAFT`; `assertMerchantAuthority` binds acceptance to entity,
  representative and signatory.
- `src/lib/services/merchant-rules.ts` + `applications.ts` - own-bank-account gate and full validation on the server
  (`patchDraft`, `confirmRevision`).
- `src/lib/documents/merchant-profile.ts` + `docx-profile.ts` - merchant fields in the Admin DOCX profile.
- `src/lib/services/acquiring-summary.ts`, `src/app/api/applications/[id]/matches/route.ts`,
  `src/components/applicant/ResultsFlow.tsx` - anonymous acquiring capability rows and merchant no-provider message.
- `src/lib/matching/merchant-offering.ts` - MC13 evaluator (pure; not yet bound to published offer data).

## Manual checks (dev or deployed)

No migration is needed for Doc 03 (the corporate authority columns come from `drizzle/0003_cb_corporate_authority.sql`;
the PB/CB/G04 tables from the other 19-11 migrations must be applied first).

1. MC01: Legal entity -> Merchant account. The selector shows only Business bank account, Merchant account, Financing,
   Crypto wallet and the note that banking is a separate application. Continue -> Quick Check. Enter a website, press
   **Review website** (suggestions are editable and marked unverified) or **Continue without a website**. Pick two
   industries, Online + POS, Cards + Local account-to-account, THB, one customer market, a volume band. **Show preliminary
   results**: notice text, fees, Save Quick Check, refresh date, scope (Select all / Done / Widen search). Continue and
   confirm every answer is prefilled on the next pages and card volume/count are empty.
2. MC02: choose Employee: Continue stays blocked until authority is accepted (upload reviewed by Admin or the director
   signs via the emailed link). Reload and Back stay blocked. Accept an upload (Admin API) and the same draft unlocks and
   stays accepted after reload/Back. Change the company name or signatory afterwards: the page shows the approval no longer
   covers the entity and the server refuses further draft saves. Choose Director: declaration + privacy acknowledgement
   unlock intake.
3. MC03/MC04: website unavailable + a one-letter description blocks; Review website information fills ONE description.
   Forex shows licence details; switching to a software industry removes them. Checkout "Use the company website" is only
   offered while the website is available; Forex/gambling show the optional CRM field and "Time from payment to account credit".
4. MC05: EU 60% + UK 40% passes; 59/61 fails. Cards 50% + Wire 40% + Crypto 10% passes; 99/101 fails. ZZZ is rejected as
   a currency. Cards show one EUR volume and one count. List Italy plus European Union: Italy is excluded from the EU
   allocation internally.
5. MC06: 12 months show six rows, 2 show two, "has not started" shows none; "Previously accepted" asks for the last
   month. "Mark all figures unavailable" lets you continue; a blank unmarked row blocks.
6. MC07: no Pricing or Contact and onboarding page in navigation, Review or a resumed older draft.
7. MC08: answer No to the own-bank question: the exact blocking message shows for bank, crypto and Both; the draft is
   saved; posting a later page directly to the draft API is refused by the server.
8. MC09/MC10: owner names and dates of birth appear in Review. Canada + Forex or Gambling shows "EU payment agent
   (subsidiary)"; Cyprus does not; Yes reveals name + EU country and the opt-in; switching to No clears it.
9. MC11: Review -> add exclusions -> **Check results**. After the first Check results the exclusions field is locked.
   The case waits Under review (G04); direct matches API calls return no rows until Admin releases it.
10. MC12/MC13: results are anonymous; with an approved offer revision that publishes `merchantOffering`, cards show
    capabilities/currencies/settlement/terms. `tests/mc-19-11.test.ts` covers the MC13 acceptance cases against the evaluator.

## Blocked / outstanding

- G02 AI receptionist vendor; registry lookup for the incorporation date; paid website extraction (the shared heuristic
  extractor is used); production email sender and signing formalities; SOPHIMA approval of the authority wording; Admin UI
  for authority upload review (API only).
- Approved provider `merchantOffering` data (MC12 capability rows, MC13 binding in `computeMatches`); live payment
  gateway/refunds; approved recipient registry (shared).
- `returnToReviewOnMaterialChange` (G04) is not yet called from the revision flow.
- Deployed-revision evidence (expected vs actual per command) needs a deployed environment.
- Pre-existing, unrelated: `react-hooks/set-state-in-effect` lint error at `QuestionnaireWizard.tsx` page-reset effect.

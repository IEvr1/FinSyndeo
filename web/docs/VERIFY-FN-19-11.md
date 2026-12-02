# Verify - Doc 05 Legal Entity Financing (FN00-FN18, FN00A), Changes 19-11-26

Scope: Legal entity -> Financing only. The corporate manual review (G04), DOCX export (G05), fee/basket engine (G06),
shared catalogues (G08), website review (G03) and the corporate authority service (CB07A) are reused. No paid vendor,
production email sender, signing service or payment gateway was activated. Status per command is in
`docs/CHANGES-19-11-26-CHECKLIST.md` ("Doc 05"). Other routes keep their agreed scope: nothing in the shared
bank / merchant / correspondent / private flows was changed except the surgical, financing-guarded hooks listed below.

## Quick verification (no browser)

```
cd web
npx tsc --noEmit
npx vitest run tests/fn-19-11.test.ts           # behavioural checks FN00-FN18
npx vitest run tests/fn-19-11-render.test.ts    # every financing page/branch renders; removed controls absent
npx vitest run tests/financing-validation.test.ts
node scripts/verify-fn-19-11.mjs                # static presence checks FN00-FN18
npx vitest run                                  # full suite
```

## What changed

Journey and config
- Flow `[0, 1, 64, 65, 66, 2, 12, 13, 14, 39, 4, 5, 40]`: selector, Quick Check (64), Contact and authority (65), Entity
  details (66), Business activity, Financing need, Business and project, Financing and security, Current banking,
  Ownership and control, Relationship language, Review and exclusions. Financing-only ids 64-66 avoid collisions with the
  other routes.
- `src/lib/questionnaire/financing-config.ts` - entity scope + legal-form ids, purposes (stable ids), branches/stages,
  structures, currency/timing/revenue/audit/pledge catalogues, contact keys/capacities, rolling `completedFinancialYears`,
  retired keys, narrative-quality rules, exact UI copy.
- `src/lib/questionnaire/financing-helpers.ts` (new) - capacity/officer rules, authority binding, currency resolution,
  amount formatting, facilities, refinancing targets, audited years, banking, ownership helpers (pure).
- `src/lib/questionnaire/validate-financing.ts` - rewritten per page (64, 65, 66, 2, 12, 13, 14, 39, 4, 5) plus
  `validateFinancingAll` (active fields only; hidden branches never raise errors).
- `src/lib/questionnaire/financing-typed.ts` (new) + `buildTypedData.ts` - active answers only; review parties for manual
  SOPHIMA review; no cross-service / onboarding data.
- `src/lib/questionnaire/flows.ts`, `step-meta.ts` - flow, titles, eyebrows.

UI (`src/components/questionnaire/financing/*`)
- `FinancingQuickCheck`, `FinancingContactStep`, `FinancingOwnership`, `fields`, `website-review` (new);
  `FinancingSteps` (entity, business, need, business and project, security, banking, language - rewritten) and
  `FinancingSummary` (rewritten, compact, every section has Edit).
- `src/components/QuestionnaireWizard.tsx` (surgical): financing pages routed to `FinancingSteps`, exclusions panel and
  "Check results" on the review page, validate-all before submit, out-of-scope draft guard, no entity fields on the
  selector page.

Server
- `src/lib/services/financing-rules.ts` (new) + `applications.ts` - FN01 scope and FN15 validate-all enforced on draft and
  confirmation; material-change fingerprint returns a confirmed revision to review (FN16).
- `src/lib/services/authority.ts`, `src/lib/authority/wording.ts`, `src/app/api/applications/[id]/authority/route.ts` -
  corporate authority reused with `service: "financing"` and wording `FN-AUTH-2026-11-19-DRAFT`;
  `assertFinancingAuthority` binds acceptance to entity, representative, capacity and signatory.
- `src/lib/quick-check/financing.ts` + `src/app/api/public/quick-check/route.ts` (`route: "financing"`): same predicates,
  aggregate only, small groups suppressed.
- `src/lib/documents/financing-profile.ts` + `docx-profile.ts` - financing fields in the Admin DOCX profile.
- `src/lib/matching/financing-offering.ts` - FN17 evaluator (pure; not yet bound to published offer data).

## Manual checks (dev or deployed)

No migration is needed for Doc 05 (the corporate authority columns come from `drizzle/0003_cb_corporate_authority.sql`;
the PB/CB/G04 tables from the other 19-11 migrations must be applied first). Review work submits no real financing and
no introduction.

1. FN00: Legal entity -> Financing. Quick Check opens first. Enter a website and press **Review website** (suggestions
   are editable and marked unverified) or **Continue without a website**. Pick two industries, Project finance (no
   "Other" purpose), tick two structures, an amount and currency (try Other -> CHF). **Show preliminary results**: the
   notice "These are preliminary results. The full assessment may show fewer options, including none.", fees, Save
   Quick Check, refresh date, scope (Select all / Done / Widen search). Continue and confirm everything is prefilled.
2. FN00A: choose Director on a private company: declaration + privacy acknowledgement unlock intake. Choose Partner /
   member on a partnership or LLP: the same. Choose Employee: Continue stays blocked until authority is accepted (upload
   reviewed by Admin or the signatory signs the emailed link). Reload and Back stay blocked/accepted. Change the company
   name, capacity or signatory afterwards: the page shows the approval no longer covers it and the server refuses further
   draft saves. Preview shows the exact email subject/body and authorisation wording.
3. FN01: legal form lists only the three types; a restored draft with PLC/Association/Foundation/Trust/Other keeps its
   value, shows the scope message and is moved back to Entity details; a direct draft/confirm request is refused.
4. FN02: website unavailable + one-letter description blocks; Review website information fills ONE description;
   editing the URL afterwards asks for re-review. Forex shows licence details; Shipping does not. No physical offices
   asks for no country.
5. FN03/FN04: Maritime / vessel finance is its own choice; amount shows 1,250,000 with the currency symbol; Other needs an
   ISO code; use-of-funds shows the purpose example and rejects "a"; only On a specific date shows a date; the
   repayment term can be "I am not yet sure".
6. FN05: Working capital shows Business stage and no vessel/structure fields; Maritime shows Vessel purchase or maritime
   project stage, location and optional vessel details; Project finance shows Financing structure and, after a
   multi-structure Quick Check, asks for the primary structure; switch purpose and confirm stale answers disappear from
   Review.
7. FN06/FN07: reporting currency required (no Needs clarification); profit only (negative) + year continues without
   turnover; turnover 0 is accepted and shown as 0; pre-revenue hides turnover; Review shows the year and actual
   currency. Audited Yes shows five year checkboxes (2025-2021 in 2026) and needs at least one; No hides them.
8. FN08/FN09: No existing financing and No security advance without any text; Yes shows repeatable facilities with their
   own currency/date and the security branch; Refinancing + No existing financing is flagged; Yes -> No leaves nothing in
   Review.
9. FN10-FN13: banking page can be skipped; several institutions can be added; ownership wording changes for company vs
   partnership/LLP; fixed interests No asks for a basis of control; Group Yes shows only an optional name; no onboarding
   or same-institution/personal-account question exists; relationship language is optional.
10. FN14-FN16: Review lists every section with Edit; Institutions to exclude (optional) is last; after Check results the
    list is locked and the case waits Under review (G04); direct matches API calls return no rows until Admin releases
    it; editing a material fact after confirmation returns the revision to review; Admin DOCX contains the financing fields.

## Blocked / outstanding

- G02 AI receptionist vendor; registry lookup for the incorporation date; paid website extraction (the shared heuristic
  extractor is used); production email sender and signing formalities; SOPHIMA approval of the authority wording and
  formalities; Admin UI for authority upload review (API only).
- Approved provider financing offerings: per-tab product records (structure, sector, stage, per-currency amount range)
  must be captured by the provider apply flow before `matchFinancingOffering` can be bound into `computeMatches`
  (FN17); live payment gateway/refunds and the approved recipient registry (shared, FN18).
- Provider-side label "Shipping / vessel finance" shares the stable id `maritime_vessel_finance` with the applicant label
  "Maritime / vessel finance"; the provider apply UI text itself was not changed in this change.
- Deployed-revision evidence (before/after screenshots, two-device restore, role permissions) needs a deployed
  environment.
- Pre-existing, unrelated: `react-hooks/set-state-in-effect` lint error at `QuestionnaireWizard.tsx` page-reset effect;
  the Doc 04 correspondent suite (`tests/cr-19-11.test.ts`) was mid-implementation by another change while this was
  verified.

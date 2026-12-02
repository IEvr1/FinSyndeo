# Verify - Doc 04 Financial Institution Correspondent / Payment Account (CR00-CR11, CR00A), Changes 19-11-26

Scope: Financial institution -> Correspondent / Payment Account journey only. Corporate manual review (G04) is applied to the
route (`"institution"` was added to `CORPORATE_ROUTES`). No paid vendor, production email sender, signing service, public
registry or payment gateway was activated. Status per command is in `docs/CHANGES-19-11-26-CHECKLIST.md` ("Doc 04").
`scripts/verify-correspondent-changes.mjs` belongs to the older correspondent document and is superseded.

## Quick verification (no browser)

```
cd web
npx tsc --noEmit
npx vitest run tests/cr-19-11.test.ts      # 81 behavioural checks (CR00-CR11, CR00A)
node scripts/verify-cr-19-11.mjs           # static presence checks CR00-CR11, CR00A
npx vitest run                             # full suite
```

## What changed

Journey and config
- Flow `[0, 1, 70, 71, 72, 30, 31, 32, 33, 39, 4, 40]`: selector, Quick Check (70), Main contact and authority (71), Institution
  details (72), Institution profile, Underlying clients, Services & flows, Compliance, Existing relationships, Ownership &
  control, Review. Page 5 (Contact and onboarding) is retired. Ids 70-72 are correspondent-only.
- `src/lib/questionnaire/correspondent-config.ts` - rewritten: step map/titles, nine institution types (shared ids) and the
  explicit provider mapping, eight region groups with display labels, account scope (two choices), retired fields/services,
  currency/rail/band helpers (numeric limits), operator choice, tools, contact keys and the client-side authority mirror.
- `src/lib/questionnaire/validate-correspondent.ts` - rewritten per page (70, 71, 72, 30, 31, 32, 33, 39, 4) plus
  `validateCorrespondentAll` and `activeCorrespondentBranch`.
- `src/lib/questionnaire/correspondent-typed.ts` (new) + `buildTypedData.ts` - active answers only; numeric schedules; onboarding
  never exported; review parties; `correspondent-summary.ts` (new) shares the active rows between Review and the Admin DOCX.
- `src/lib/questionnaire/flows.ts`, `step-meta.ts` - flow, titles, eyebrows.

UI (`src/components/questionnaire/correspondent/*`)
- `CorrespondentQuickCheck`, `CorrespondentContactStep`, `ServicesFlowsStep`, `OwnershipStep`, `ResultsNotification`, `shared`
  (new); `CorrespondentSteps`, `CorrespondentSummary` (rewritten).
- `src/components/QuestionnaireWizard.tsx` - pages 70/71, nav numbering (`CO_PRE_STEPS`), selector-only page 1, exclusions panel,
  "Check results", validate-all before submit.
- `src/components/applicant/ResultsFlow.tsx`, `src/app/api/applications/[id]/matches/route.ts` - result groups, tools free,
  notifications.

Server
- `src/lib/quick-check/correspondent.ts` + `src/app/api/public/quick-check/route.ts` (`route: "correspondent"`).
- `src/lib/authority/wording.ts`, `src/lib/services/authority.ts`, `src/app/api/applications/[id]/authority/route.ts` - the CB07A
  corporate authority service reused with `CR-AUTH-2026-11-19-DRAFT`; `assertCorrespondentAuthority` binds acceptance.
- `src/lib/services/correspondent-rules.ts` + `applications.ts` - full validation on the server (`patchDraft`, `confirmRevision`).
- `src/lib/services/manual-review.ts` - `"institution"` waits for manual release.
- `src/lib/matching/correspondent-coverage.ts` + `matching/index.ts` - CR11 evaluator (accounts, rails, limits, regions, access,
  structures, high-risk, pending licence), CR10 tools matching, result groups, `applyCorrespondentDeclarations` hook.
- `src/lib/services/provider-alerts.ts` - CR09 new-provider alert decision + deduplicated email.
- `src/lib/documents/correspondent-profile.ts` + `docx-profile.ts` - Admin DOCX fields.

## Manual checks (dev or deployed)

No migration is needed for Doc 04 (corporate authority columns come from `drizzle/0003_cb_corporate_authority.sql`; the G04
tables from the other 19-11 migrations must be applied first).

1. CR00: Find a Provider -> Financial institution. Quick Check shows the website field first. Enter a URL and press **Review
   website** (suggestions are editable and unverified) or **Continue with manual details**. With an unreachable URL the manual
   fields stay usable. Choose Pending authorisation: accepted, never an active licence. Pick the two-choice scope, regions and
   EUR + CHF (Other). **Show preliminary results**: notice, fees, Save Quick Check, next refresh date, Select all / Done /
   Widen search. A narrow scope with no options offers Widen search / Save / Stop. Continue: everything is pre-filled.
2. CR00A: Employee blocks Continue until authority is accepted (upload reviewed by Admin, or the signatory signs the emailed
   link; the preview shows the exact subject/body/form). Pending, declined and expired states show; reload and Back stay blocked.
   Accept an upload (Admin API): the same draft unlocks without a signature request. Change the company name or signatory:
   the page says the approval no longer covers it and the server refuses further draft saves. Director: declaration + Privacy
   Notice unlock intake.
3. CR01: Institution details shows one dropdown (no default). Bank continues without crypto/MSB questions. MSB + Canada shows
   the three Canadian declarations; MSB + another country does not. CASP/VASP show crypto fields; MiCA only after "Yes" to EU
   crypto activity. Switch back to Bank: the branch disappears from validation, Review and export.
4. CR02: no region -> blocked; the removed country field never appears. Nested processing Yes needs a description; "Our clients
   will also have direct access" needs an explanation; the two are independent.
5. CR03/CR04: operating only hides structures and client schedules; client funds reveals virtual IBANs / omnibus; removing it
   keeps operating values. Ticking Safeguarding without client funds asks for confirmation. Add CHF through Other: it gets its
   own schedule; Multicurrency adds none. A displayed Good to have saves and passes Continue.
6. CR05: "MLRO is based in [country]" works for Internal and External; change the incorporation country: the shortcut clears and
   needs reconfirmation. No DDQ questions anywhere.
7. CR06: UBO rows need name, date of birth, %, Directly/Indirectly (Indirectly reveals intermediary details). Corporate
   shareholders Yes then No leaves no hidden errors or stale Review rows. Listed PLC shows exchange + ticker only.
8. CR07: no onboarding tab; Review shows active answers only; add a website-only exclusion; **Check results** locks the
   exclusions server-side and the case waits Under review (G04); direct matches API calls return no rows until Admin releases it.
9. CR08/CR09: results show the two groups; tools are Free; compare allows three. The notifications checkbox is unchecked,
   **Save preference** confirms only after the server saved, and survives reload.
10. CR10/CR11: tools only after answering Yes; `tests/cr-19-11.test.ts` covers the CR11 acceptance cases against the evaluator.

## Blocked / outstanding

- G02 AI receptionist vendor; public registry lookup / licence verification; paid website extraction (the shared heuristic
  extractor is used); production email sender and signing formalities; SOPHIMA approval of the authority wording; Admin UI for
  authority upload review (API only).
- Approved provider `correspondentOffering` and tools offering data (CR08 tool capability rows, CR10/CR11 binding in
  `computeMatches` without fixtures); `notifyNewProviderMatches` has no provider-approval flow to call it yet; live payment
  gateway/refunds; approved recipient registry (shared).
- `returnToReviewOnMaterialChange` (G04) is not yet called from the revision flow.
- Deployed-revision evidence (expected vs actual per command) needs a deployed environment.
- Pre-existing, unrelated: `react-hooks/set-state-in-effect` lint error at the `QuestionnaireWizard.tsx` page-reset effect; type
  errors in `tests/fn-19-11.test.ts` (another change set).

# Verify - Doc 02 Legal Entity Business Bank Account (CB00-CB11, CB07A), Changes 19-11-26

Scope: Legal entity -> Business bank account journey only. Corporate manual review (G04) applies: every complete
submission stays Under review until an authorised Admin releases the exact revision. No paid vendor, production
email sender or payment gateway was activated. Status per command is in `docs/CHANGES-19-11-26-CHECKLIST.md`.

## Quick verification (no browser)

```
cd web
npx tsc --noEmit
npx vitest run                              # whole suite (tests/cb-19-11.test.ts holds the CB checks)
npx vitest run tests/cb-19-11.test.ts tests/legal-entity-bank.test.ts
node scripts/verify-cb-19-11.mjs            # static presence checks CB00-CB11
```

`scripts/verify-le-bank-aligned.mjs` belongs to the older "Aligned" document and is superseded (several wording
checks intentionally differ now). `tests/legal-entity-bank.test.ts` was updated to the CB keys (per-currency flow
keys, operating account always included, client funds only for the six client-funds industries, identified owners).

## What changed

Journey and config
- `src/lib/questionnaire/legal-entity-bank-config.ts` - step ids (26 Quick Check, 27 Main contact and authority,
  28 Entity details), multi-industry helpers (`selectedIndustries`, resolved through `resolveIndustryId`; `licenceImmediate`
  now checks every selected industry), account choice (`selectedAccounts`: operating always included, client funds only
  when requested and eligible), Other currencies / Multicurrency, per account/currency/direction keys and `flowState`,
  client-funds structure preferences, underlying-client facilities, ownership roles per structure, Directly/Indirectly,
  listed-PLC / control-mode helpers, remote preference and language lists, website confirmation helper.
- `src/lib/questionnaire/validate-legal-entity-bank.ts` - rewritten for steps 26, 27, 28 (1 stays an alias), 2, 3, 39, 4, 5.
- `src/lib/questionnaire/legal-entity-bank-typed.ts` - active-branch typed record (identified owners, entity holders,
  subsidiaries, listing, per-currency schedules, facilities, multicurrency, exclusions, search scope, representative).
- `src/lib/questionnaire/flows.ts`, `buildTypedData.ts` (remote preference -> onboarding methods) - flow
  `[0, 1, 26, 27, 28, 2, 3, 39, 4, 5, 40]`.
- `src/components/questionnaire/legal-entity-bank/*` - `LegalEntityBankQuickCheck`, `LegalEntityBankAuthority`,
  `WebsiteSection`, `SubsidiaryEntries`, `AccountBlocks`, `fields`, rewritten `LegalEntityBankSteps` and
  `LegalEntityBankSummary`.
- `src/components/QuestionnaireWizard.tsx` - new steps, no contact gate for the corporate route, exclusions panel last
  on Review, "Check results", step numbering (Quick Check and authority are not numbered).
- `src/components/questionnaire/CountrySearchSelect.tsx`, `CountryMultiSelect.tsx`, `country-picker-registry.ts` -
  Escape closes the list and keeps selections; one country dropdown open at a time.

Server
- `src/lib/integrations/website-review.ts`, `/api/public/website-review` - in-house website retrieval (SSRF guards:
  public DNS answers only, redirects re-validated, size/time capped, rate limited). No Firecrawl.
- `src/lib/quick-check/legal-entity-bank.ts`, `/api/public/quick-check` (`route: "corporate"`), `private-banking.ts`
  (`aggregateProviders` extracted) - corporate Quick Check, aggregate only.
- `src/lib/authority/wording.ts`, `src/lib/services/authority.ts`, `/api/applications/[id]/authority`,
  `/api/public/authority/[token]`, `/authority/[token]`, `outbox.ts` (subject override), `schema.ts` +
  `drizzle/0003_cb_corporate_authority.sql` - corporate limited authorisation (upload or e-signature, resend, resume link).
- `src/lib/matching/index.ts`, `le-bank-coverage.ts` - every declared industry is matched (worst result decides;
  G08 -> legacy engine labels); explicit underlying-client / Multicurrency declarations.
- `src/lib/documents/legal-entity-bank-profile.ts`, `docx-profile.ts` - complete corporate Admin DOCX fields.

## Manual checks (dev or deployed)

Apply `drizzle/0003_cb_corporate_authority.sql` (and the other 19-11 migrations) first.

1. CB00: Legal entity -> Business bank account. Website first: enter a real site, **Review website information**; confirm
   the summary, source URL and retrieval time are shown, suggestions have a **Use** button and nothing is applied
   silently. With an unreachable or empty site the message asks for a manual description. Pick Forex + Consulting:
   both account choices appear and no general purpose question; pick Consulting only: purposes appear, no client
   funds. Pick Holding: subsidiary question; add one subsidiary with a website and one manual, remove one, attach the
   optional file. Currencies: EUR/GBP row, USD/Multicurrency row, Other -> CHF. Show preliminary results; check the
   notice, fee copy, Save Quick Check + refresh date, Select all / Done / Widen search.
2. CB07A: choose capacity Employee: Continue stays blocked ("Accepted written authority is required..."). Upload an
   authority (Admin accepts it via `/api/admin/authority/[id]`): the same draft unlocks, no signature request is sent.
   Or enter signatory name/email, preview the form and email (subject "Authorisation request for [Applicant legal
   name]"), send the link, open `/authority/<token>` (token arrives by email only), sign with name + capacity; the
   case shows "signed, awaiting acceptance" until Admin accepts (or set `AUTHORITY_SIGNATURE_VERIFICATION=off`);
   the representative then receives the resume link. Reopen the draft while pending: it stays pending. As Director,
   tick "authorised to act" and continue.
3. CB01: Trust -> only the trust fields appear; mark "No registration or reference number is issued." and continue.
   Other -> structure explanation required. Open a country list and press Escape: the list closes and the selection is
   kept; opening another selector closes the first.
4. CB02: change the website address after confirming: the confirmation is cleared and Continue is blocked until
   re-confirmed. Under development / No website requires a reason and a meaningful description.
5. CB03: select EUR + CHF + Multicurrency; each account/currency/direction asks for the state first. Different
   incoming/outgoing countries and counterparties stay separate. Deselect client funds (or remove the last
   qualifying industry): only that account's schedules and the underlying-client facilities disappear.
6. CB04: leave Current banking blank and continue; add and remove rows. On Review, add exclusions by name or website,
   press Check results, reopen: the list is locked.
7. CB05/CB06: PLC Listed Yes hides the owners; Listed No restores them. Partnership and LLP show partner-interest
   wording. Trust: add a corporate trustee (entity row), link an individual; Foundation and Association show their own
   roles. Group Yes shows the optional name and same-institution request.
8. CB07: choose "Remote is a must-have" and confirm an in-person-only provider is excluded; "Remote is preferred"
   keeps it. Review shows only active answers with Edit links.
9. CB08: confirm the case is Under review after Check results; the Admin Word export contains named owners,
   subsidiaries, schedules and facilities and creates no release event.

## Blocked / outstanding (see checklist for the full list)

- G02 AI receptionist vendor; Firecrawl and company registry; SOPHIMA approval of the corporate authority wording and
  signatory formalities; production email sender; qualified e-signature vendor; live payment gateway and refunds.
- Approved provider offer data for virtual IBAN / BaaS / Multicurrency / industry-specific high-risk appetite, and the
  provider-side forms that capture them; approved recipient registry (primary + backup copy); provider alias registry
  for exclusions; director retrieval from public sources.
- Deployed-revision evidence (expected vs actual per command, screenshots) needs a deployed environment and DB
  migration; two-session restore and the dashboard / route / assessment-ID inconsistency need the deployed database.

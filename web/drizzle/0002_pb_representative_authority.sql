-- PB02 representative authority (Changes 19-11-26 / PB doc). Apply with the other 19-11 tables:
-- manual_review_decisions, profile_exports, introduction_opportunity_slots.
CREATE TABLE IF NOT EXISTS "representative_authorities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "application_id" uuid NOT NULL REFERENCES "applications"("id") ON DELETE CASCADE,
  "representative_user_id" uuid NOT NULL,
  "representative_name" text NOT NULL,
  "capacity" text NOT NULL,
  "firm" text,
  "client_name" text NOT NULL,
  "client_email" text NOT NULL,
  "scope" text NOT NULL,
  "wording_version" text NOT NULL,
  "method" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "token_hash" text,
  "evidence_file_name" text,
  "evidence_mime_type" text,
  "evidence_sha256" text,
  "evidence_base64" text,
  "decision_note" text,
  "decided_by_user_id" uuid,
  "requested_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone,
  "decided_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "rep_authority_app_idx" ON "representative_authorities" ("application_id");
CREATE UNIQUE INDEX IF NOT EXISTS "rep_authority_token_idx" ON "representative_authorities" ("token_hash");

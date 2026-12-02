-- CB07A corporate authority (Changes 19-11-26 / CB doc). Extends representative_authorities (PB02) so the same table
-- carries the corporate "limited authorisation" route: signatory name/email in client_name/client_email, the
-- represented entity, the representative's email (resume link on acceptance) and the signature evidence.
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "route" text DEFAULT 'private' NOT NULL;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "representative_email" text;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "subject_name" text;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "subject_identifier" text;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "subject_jurisdiction" text;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "signature_name" text;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "signature_capacity" text;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "signature_sha256" text;
ALTER TABLE "representative_authorities" ADD COLUMN IF NOT EXISTS "resend_count" integer DEFAULT 0 NOT NULL;

ALTER TABLE "challenge_members" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "visibility" text DEFAULT 'public' NOT NULL;
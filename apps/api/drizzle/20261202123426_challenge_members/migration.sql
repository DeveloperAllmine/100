CREATE TABLE "challenge_members" (
	"challengeId" uuid,
	"userId" text,
	"startDate" date NOT NULL,
	"timezone" text NOT NULL,
	"joinedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "challenge_members_pkey" PRIMARY KEY("challengeId","userId")
);
--> statement-breakpoint
-- Eski challenge'lar kişiye özeldi: her biri sahibinin kurduğu, tek üyeli bir challenge olur; başlangıç günü üyeliğe taşınır.
INSERT INTO "challenge_members" ("challengeId", "userId", "startDate", "timezone", "joinedAt")
SELECT "id", "userId", "startDate", "timezone", "createdAt" FROM "challenges";--> statement-breakpoint
ALTER TABLE "photos" DROP CONSTRAINT "photos_challengeId_challenges_id_fkey";--> statement-breakpoint
ALTER TABLE "photos" DROP CONSTRAINT "photos_challengeId_day_unique";--> statement-breakpoint
ALTER TABLE "challenges" DROP CONSTRAINT "challenges_userId_startDate_unique";--> statement-breakpoint
ALTER TABLE "challenges" RENAME COLUMN "userId" TO "ownerId";--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "title" text DEFAULT '100 Days' NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" ALTER COLUMN "title" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "challenges" ADD COLUMN "description" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "photos" ADD COLUMN "userId" text;--> statement-breakpoint
UPDATE "photos" SET "userId" = "challenge_members"."userId" FROM "challenge_members" WHERE "challenge_members"."challengeId" = "photos"."challengeId";--> statement-breakpoint
ALTER TABLE "photos" ALTER COLUMN "userId" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "challenges" DROP COLUMN "startDate";--> statement-breakpoint
ALTER TABLE "challenges" DROP COLUMN "timezone";--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_challengeId_userId_day_unique" UNIQUE("challengeId","userId","day");--> statement-breakpoint
ALTER TABLE "challenge_members" ADD CONSTRAINT "challenge_members_challengeId_challenges_id_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_member_fkey" FOREIGN KEY ("challengeId","userId") REFERENCES "challenge_members"("challengeId","userId") ON DELETE CASCADE;

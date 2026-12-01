CREATE TABLE "challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"userId" text NOT NULL,
	"startDate" date NOT NULL,
	"timezone" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "challenges_userId_startDate_unique" UNIQUE("userId","startDate")
);
--> statement-breakpoint
CREATE TABLE "photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"challengeId" uuid NOT NULL,
	"day" date NOT NULL,
	"key" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "photos_challengeId_day_unique" UNIQUE("challengeId","day")
);
--> statement-breakpoint
ALTER TABLE "photos" ADD CONSTRAINT "photos_challengeId_challenges_id_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE CASCADE;
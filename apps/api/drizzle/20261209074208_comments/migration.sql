CREATE TABLE "comments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"photoId" uuid NOT NULL,
	"userId" text NOT NULL,
	"body" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "comments_photoId_index" ON "comments" ("photoId");--> statement-breakpoint
CREATE INDEX "comments_userId_index" ON "comments" ("userId");--> statement-breakpoint
ALTER TABLE "comments" ADD CONSTRAINT "comments_photoId_photos_id_fkey" FOREIGN KEY ("photoId") REFERENCES "photos"("id") ON DELETE CASCADE;
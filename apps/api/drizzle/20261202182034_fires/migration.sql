CREATE TABLE "fires" (
	"photoId" uuid,
	"userId" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fires_pkey" PRIMARY KEY("photoId","userId")
);
--> statement-breakpoint
ALTER TABLE "fires" ADD CONSTRAINT "fires_photoId_photos_id_fkey" FOREIGN KEY ("photoId") REFERENCES "photos"("id") ON DELETE CASCADE;
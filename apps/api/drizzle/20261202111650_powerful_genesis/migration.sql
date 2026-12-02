CREATE TABLE "follows" (
	"followerId" text,
	"followeeId" text,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "follows_pkey" PRIMARY KEY("followerId","followeeId")
);

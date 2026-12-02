CREATE TABLE "profiles" (
	"userId" text PRIMARY KEY,
	"username" text NOT NULL UNIQUE,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Mevcut kullanıcılar şimdiye kadar gösterilen adı (kimliğin sha256 özetinden user_xxxxxxxx) kullanıcı adı olarak alır.
INSERT INTO "profiles" ("userId", "username")
SELECT "userId", 'user_' || left(encode(sha256(convert_to("userId", 'UTF8')), 'hex'), 8)
FROM (SELECT "userId" FROM "challenges" UNION SELECT "followerId" FROM "follows") AS "users"
ON CONFLICT DO NOTHING;

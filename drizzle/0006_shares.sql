CREATE TABLE "shares" (
	"id" serial PRIMARY KEY NOT NULL,
	"ownerId" integer NOT NULL,
	"viewerId" integer,
	"label" varchar(64) NOT NULL,
	"tokenHash" varchar(64) NOT NULL,
	"showCourse" boolean DEFAULT true NOT NULL,
	"showFeel" boolean DEFAULT false NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"acceptedAt" timestamp,
	"revokedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "shares_tokenHash_unique" UNIQUE("tokenHash")
);
--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_ownerId_users_id_fk" FOREIGN KEY ("ownerId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shares" ADD CONSTRAINT "shares_viewerId_users_id_fk" FOREIGN KEY ("viewerId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shares_ownerId_idx" ON "shares" USING btree ("ownerId");--> statement-breakpoint
CREATE INDEX "shares_viewerId_idx" ON "shares" USING btree ("viewerId");--> statement-breakpoint
CREATE UNIQUE INDEX "shares_owner_viewer_active" ON "shares" USING btree ("ownerId","viewerId") WHERE "revokedAt" IS NULL;--> statement-breakpoint
-- 0004 と同じく、サーバー以外（anon / authenticated）からは触れないようにする
ALTER TABLE "shares" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON TABLE "shares" FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL ON SEQUENCE "shares_id_seq" FROM anon, authenticated;

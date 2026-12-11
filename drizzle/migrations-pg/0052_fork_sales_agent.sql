CREATE TABLE "sales_settings" (
	"user_id" text PRIMARY KEY NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"mailbox_id" text NOT NULL REFERENCES "mailboxes"("id") ON DELETE cascade,
	"enabled" boolean DEFAULT false NOT NULL,
	"drafts" boolean DEFAULT true NOT NULL,
	"wait_days" integer DEFAULT 4 NOT NULL,
	"ignored_domains" text DEFAULT '' NOT NULL,
	"last_run_day" text,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales_suggestions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"ref" text DEFAULT '' NOT NULL,
	"draft_id" text,
	"status" text DEFAULT 'open' NOT NULL,
	"happened_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sales_suggestions_user_idx" ON "sales_suggestions" ("user_id","status");

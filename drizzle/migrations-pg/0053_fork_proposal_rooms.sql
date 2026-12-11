CREATE TABLE "crm_rooms" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"opportunity_id" text NOT NULL REFERENCES "crm_opportunities"("id") ON DELETE cascade,
	"token" text NOT NULL,
	"title" text NOT NULL,
	"message" text DEFAULT '' NOT NULL,
	"files" text DEFAULT '[]' NOT NULL,
	"call_on_open" boolean DEFAULT true NOT NULL,
	"stage_on_open" text,
	"stage_on_accept" text,
	"status" text DEFAULT 'open' NOT NULL,
	"accepted_by" text,
	"expires_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "crm_rooms_token_idx" ON "crm_rooms" ("token");
--> statement-breakpoint
CREATE INDEX "crm_rooms_deal_idx" ON "crm_rooms" ("user_id","opportunity_id");
--> statement-breakpoint
CREATE TABLE "crm_room_events" (
	"id" text PRIMARY KEY NOT NULL,
	"room_id" text NOT NULL REFERENCES "crm_rooms"("id") ON DELETE cascade,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"file_id" text DEFAULT '' NOT NULL,
	"visitor" text DEFAULT '' NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "crm_room_events_room_idx" ON "crm_room_events" ("room_id","created_at");

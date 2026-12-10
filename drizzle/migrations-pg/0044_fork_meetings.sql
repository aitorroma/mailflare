CREATE TABLE "meeting_sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"meeting_id" text NOT NULL,
	"started_at" bigint,
	"ended_at" bigint,
	"participants" text DEFAULT '[]' NOT NULL,
	"transcript" text,
	"summary" text
);
--> statement-breakpoint
CREATE TABLE "meetings" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"title" text NOT NULL,
	"code" text NOT NULL,
	"provider_meeting_id" text NOT NULL,
	"language" text,
	"closed" boolean DEFAULT false NOT NULL,
	"join_count" bigint DEFAULT 0 NOT NULL,
	"last_joined_at" bigint,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "meeting_sessions" ADD CONSTRAINT "meeting_sessions_meeting_id_meetings_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "meetings" ADD CONSTRAINT "meetings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "meeting_sessions_meeting_idx" ON "meeting_sessions" USING btree ("meeting_id","started_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "meetings_code_idx" ON "meetings" USING btree ("code");
--> statement-breakpoint
CREATE INDEX "meetings_user_idx" ON "meetings" USING btree ("user_id","created_at");

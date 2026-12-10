CREATE TABLE "crm_pipelines" (
	"id" text NOT NULL PRIMARY KEY,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"position" bigint DEFAULT 0 NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "crm_pipelines_user_idx" ON "crm_pipelines" ("user_id");
--> statement-breakpoint
CREATE TABLE "crm_stages" (
	"id" text NOT NULL PRIMARY KEY,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"pipeline_id" text NOT NULL REFERENCES "crm_pipelines"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"color" text DEFAULT '#64748b' NOT NULL,
	"probability" bigint DEFAULT 0 NOT NULL,
	"position" bigint DEFAULT 0 NOT NULL,
	"kind" text DEFAULT 'open' NOT NULL,
	"role" text
);
--> statement-breakpoint
CREATE INDEX "crm_stages_pipeline_idx" ON "crm_stages" ("pipeline_id");
--> statement-breakpoint
CREATE TABLE "crm_companies" (
	"id" text NOT NULL PRIMARY KEY,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"name" text NOT NULL,
	"legal_name" text DEFAULT '' NOT NULL,
	"tax_id" text DEFAULT '' NOT NULL,
	"domain" text DEFAULT '' NOT NULL,
	"sector" text DEFAULT '' NOT NULL,
	"address" text DEFAULT '' NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "crm_companies_user_idx" ON "crm_companies" ("user_id");
--> statement-breakpoint
CREATE TABLE "crm_opportunities" (
	"id" text NOT NULL PRIMARY KEY,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"pipeline_id" text NOT NULL REFERENCES "crm_pipelines"("id") ON DELETE cascade,
	"stage_id" text NOT NULL,
	"company_id" text REFERENCES "crm_companies"("id") ON DELETE set null,
	"title" text NOT NULL,
	"amount" bigint DEFAULT 0 NOT NULL,
	"monthly" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"close_date" text,
	"source" text DEFAULT '' NOT NULL,
	"next_step" text DEFAULT '' NOT NULL,
	"next_date" text,
	"tags" text DEFAULT '[]' NOT NULL,
	"lost_reason" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"stage_changed_at" bigint NOT NULL,
	"last_activity_at" bigint NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "crm_opportunities_user_idx" ON "crm_opportunities" ("user_id", "pipeline_id");
--> statement-breakpoint
CREATE TABLE "crm_opportunity_contacts" (
	"id" text NOT NULL PRIMARY KEY,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"opportunity_id" text NOT NULL REFERENCES "crm_opportunities"("id") ON DELETE cascade,
	"contact_id" text NOT NULL REFERENCES "contacts"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX "crm_opportunity_contacts_pair_idx" ON "crm_opportunity_contacts" ("opportunity_id", "contact_id");
--> statement-breakpoint
CREATE INDEX "crm_opportunity_contacts_contact_idx" ON "crm_opportunity_contacts" ("contact_id");
--> statement-breakpoint
CREATE TABLE "crm_activities" (
	"id" text NOT NULL PRIMARY KEY,
	"user_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
	"opportunity_id" text NOT NULL REFERENCES "crm_opportunities"("id") ON DELETE cascade,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"created_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE INDEX "crm_activities_opportunity_idx" ON "crm_activities" ("opportunity_id", "created_at");
--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "opportunity_id" text REFERENCES "crm_opportunities"("id") ON DELETE set null;
--> statement-breakpoint
ALTER TABLE "crm_tasks" ADD COLUMN "priority" text DEFAULT 'normal' NOT NULL;
--> statement-breakpoint
ALTER TABLE "meetings" ADD COLUMN "opportunity_id" text REFERENCES "crm_opportunities"("id") ON DELETE set null;

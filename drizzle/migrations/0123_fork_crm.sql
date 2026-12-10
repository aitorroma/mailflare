CREATE TABLE `crm_records` (
	`contact_id` text PRIMARY KEY NOT NULL REFERENCES `contacts`(`id`) ON DELETE cascade,
	`user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`stage` text DEFAULT 'lead' NOT NULL,
	`company` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`next_step` text DEFAULT '' NOT NULL,
	`next_date` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `crm_records_user_idx` ON `crm_records` (`user_id`);

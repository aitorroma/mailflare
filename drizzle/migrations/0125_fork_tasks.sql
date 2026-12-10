CREATE TABLE `crm_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`title` text NOT NULL,
	`due_date` text,
	`done` integer DEFAULT false NOT NULL,
	`contact_id` text REFERENCES `contacts`(`id`) ON DELETE set null,
	`meeting_id` text REFERENCES `meetings`(`id`) ON DELETE set null,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `crm_tasks_user_idx` ON `crm_tasks` (`user_id`, `done`);

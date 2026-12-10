CREATE TABLE `meetings` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`title` text NOT NULL,
	`code` text NOT NULL,
	`provider_meeting_id` text NOT NULL,
	`language` text,
	`closed` integer DEFAULT 0 NOT NULL,
	`join_count` integer DEFAULT 0 NOT NULL,
	`last_joined_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `meetings_code_idx` ON `meetings` (`code`);
--> statement-breakpoint
CREATE INDEX `meetings_user_idx` ON `meetings` (`user_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `meeting_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`meeting_id` text NOT NULL REFERENCES `meetings`(`id`) ON DELETE cascade,
	`started_at` integer,
	`ended_at` integer,
	`participants` text DEFAULT '[]' NOT NULL,
	`transcript` text,
	`summary` text
);
--> statement-breakpoint
CREATE INDEX `meeting_sessions_meeting_idx` ON `meeting_sessions` (`meeting_id`,`started_at`);

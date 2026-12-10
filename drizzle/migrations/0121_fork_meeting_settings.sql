CREATE TABLE `meeting_settings` (
	`user_id` text PRIMARY KEY NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`model` text,
	`prompt` text
);

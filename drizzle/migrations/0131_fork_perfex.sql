CREATE TABLE `perfex_connections` (
	`user_id` text PRIMARY KEY NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`url` text NOT NULL,
	`token` text NOT NULL,
	`imported_at` integer,
	`created_at` integer NOT NULL
);

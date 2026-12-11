CREATE TABLE `perfex_connections` (
	`user_id` varchar(191) PRIMARY KEY NOT NULL,
	`url` varchar(512) NOT NULL,
	`token` text NOT NULL,
	`imported_at` bigint,
	`created_at` bigint NOT NULL,
	CONSTRAINT `perfex_connections_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);

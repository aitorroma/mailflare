CREATE TABLE `meeting_settings` (
	`user_id` varchar(191) NOT NULL,
	`model` longtext,
	`prompt` longtext,
	CONSTRAINT `meeting_settings_user_id` PRIMARY KEY(`user_id`),
	CONSTRAINT `meeting_settings_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);

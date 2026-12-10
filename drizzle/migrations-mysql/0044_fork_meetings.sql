CREATE TABLE `meeting_sessions` (
	`id` varchar(191) NOT NULL,
	`meeting_id` varchar(191) NOT NULL,
	`started_at` bigint,
	`ended_at` bigint,
	`participants` longtext NOT NULL DEFAULT ('[]'),
	`transcript` longtext,
	`summary` longtext,
	CONSTRAINT `meeting_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `meetings` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`title` longtext NOT NULL,
	`code` varchar(191) NOT NULL,
	`provider_meeting_id` longtext NOT NULL,
	`language` longtext,
	`closed` boolean NOT NULL DEFAULT false,
	`join_count` bigint NOT NULL DEFAULT 0,
	`last_joined_at` bigint,
	`created_at` bigint NOT NULL,
	CONSTRAINT `meetings_id` PRIMARY KEY(`id`),
	CONSTRAINT `meetings_code_idx` UNIQUE(`code`)
);
--> statement-breakpoint
ALTER TABLE `meeting_sessions` ADD CONSTRAINT `meeting_sessions_meeting_id_meetings_id_fk` FOREIGN KEY (`meeting_id`) REFERENCES `meetings`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE `meetings` ADD CONSTRAINT `meetings_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX `meeting_sessions_meeting_idx` ON `meeting_sessions` (`meeting_id`,`started_at`);
--> statement-breakpoint
CREATE INDEX `meetings_user_idx` ON `meetings` (`user_id`,`created_at`);

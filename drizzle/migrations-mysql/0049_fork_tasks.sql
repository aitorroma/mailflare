CREATE TABLE `crm_tasks` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`title` varchar(500) NOT NULL,
	`due_date` varchar(10),
	`done` boolean NOT NULL DEFAULT false,
	`contact_id` varchar(191),
	`meeting_id` varchar(191),
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_tasks_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_tasks_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_tasks_contact_fk` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE set null,
	CONSTRAINT `crm_tasks_meeting_fk` FOREIGN KEY (`meeting_id`) REFERENCES `meetings`(`id`) ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `crm_tasks_user_idx` ON `crm_tasks` (`user_id`, `done`);

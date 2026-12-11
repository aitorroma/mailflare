ALTER TABLE `crm_tasks` ADD `description` text NOT NULL DEFAULT ('');
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `status` varchar(32) NOT NULL DEFAULT 'todo';
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `start_date` varchar(10);
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `due_time` varchar(5);
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `project_id` varchar(191);
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `section_id` varchar(191);
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `parent_id` varchar(191);
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `tags` text NOT NULL DEFAULT ('[]');
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `updated_at` bigint;
--> statement-breakpoint
CREATE TABLE `crm_task_projects` (
	`id` varchar(191) PRIMARY KEY NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`name` varchar(512) NOT NULL,
	`color` varchar(32) NOT NULL,
	`sections` text NOT NULL DEFAULT ('[]'),
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_task_projects_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `crm_task_events` (
	`id` varchar(191) PRIMARY KEY NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`task_id` varchar(191) NOT NULL,
	`field` varchar(64) NOT NULL,
	`old_value` text,
	`new_value` text,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_task_events_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_task_events_task_id_fk` FOREIGN KEY (`task_id`) REFERENCES `crm_tasks`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_task_events_task_idx` ON `crm_task_events` (`task_id`,`created_at`);
--> statement-breakpoint
UPDATE `crm_tasks` SET `status` = 'done' WHERE `done` = 1;
--> statement-breakpoint
UPDATE `crm_tasks` SET `priority` = CASE `priority` WHEN 'high' THEN 'p2' WHEN 'low' THEN 'p4' ELSE 'p3' END;

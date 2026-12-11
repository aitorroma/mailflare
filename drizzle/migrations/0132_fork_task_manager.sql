ALTER TABLE `crm_tasks` ADD `description` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `status` text DEFAULT 'todo' NOT NULL;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `start_date` text;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `due_time` text;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `project_id` text;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `section_id` text;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `parent_id` text;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `tags` text DEFAULT '[]' NOT NULL;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `updated_at` integer;
--> statement-breakpoint
CREATE TABLE `crm_task_projects` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`name` text NOT NULL,
	`color` text NOT NULL,
	`sections` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `crm_task_events` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL REFERENCES `users`(`id`) ON DELETE cascade,
	`task_id` text NOT NULL REFERENCES `crm_tasks`(`id`) ON DELETE cascade,
	`field` text NOT NULL,
	`old_value` text,
	`new_value` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `crm_task_events_task_idx` ON `crm_task_events` (`task_id`,`created_at`);
--> statement-breakpoint
UPDATE `crm_tasks` SET `status` = 'done' WHERE `done` = 1;
--> statement-breakpoint
UPDATE `crm_tasks` SET `priority` = CASE `priority` WHEN 'high' THEN 'p2' WHEN 'low' THEN 'p4' ELSE 'p3' END;

CREATE TABLE `sales_settings` (
	`user_id` varchar(191) PRIMARY KEY NOT NULL,
	`mailbox_id` varchar(191) NOT NULL,
	`enabled` integer DEFAULT 0 NOT NULL,
	`drafts` integer DEFAULT 1 NOT NULL,
	`wait_days` integer DEFAULT 4 NOT NULL,
	`ignored_domains` varchar(2000) DEFAULT '' NOT NULL,
	`last_run_day` text,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `sales_settings_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `sales_settings_mailbox_id_fk` FOREIGN KEY (`mailbox_id`) REFERENCES `mailboxes`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sales_suggestions` (
	`id` varchar(512) PRIMARY KEY NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`detail` varchar(1000) DEFAULT '' NOT NULL,
	`ref` varchar(512) DEFAULT '' NOT NULL,
	`draft_id` text,
	`status` varchar(16) DEFAULT 'open' NOT NULL,
	`happened_at` bigint NOT NULL,
	CONSTRAINT `sales_suggestions_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sales_suggestions_user_idx` ON `sales_suggestions` (`user_id`,`status`);

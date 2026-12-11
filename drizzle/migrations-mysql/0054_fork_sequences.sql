CREATE TABLE `crm_segments` (
	`id` varchar(512) PRIMARY KEY NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`name` text NOT NULL,
	`rules` varchar(4000) DEFAULT '{}' NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_segments_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `crm_sequences` (
	`id` varchar(512) PRIMARY KEY NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`mailbox_id` varchar(191) NOT NULL,
	`name` text NOT NULL,
	`steps` varchar(16000) DEFAULT '[]' NOT NULL,
	`status` varchar(16) DEFAULT 'draft' NOT NULL,
	`daily_limit` integer DEFAULT 20 NOT NULL,
	`base_url` varchar(300) DEFAULT '' NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_sequences_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_sequences_mailbox_id_fk` FOREIGN KEY (`mailbox_id`) REFERENCES `mailboxes`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `crm_enrollments` (
	`id` varchar(512) PRIMARY KEY NOT NULL,
	`sequence_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`email` text NOT NULL,
	`name` varchar(200) DEFAULT '' NOT NULL,
	`company` varchar(200) DEFAULT '' NOT NULL,
	`step` integer DEFAULT 0 NOT NULL,
	`status` varchar(16) DEFAULT 'active' NOT NULL,
	`next_at` bigint NOT NULL,
	`sent_at` bigint,
	`token` varchar(191) NOT NULL,
	`message_id` text,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_enrollments_sequence_id_fk` FOREIGN KEY (`sequence_id`) REFERENCES `crm_sequences`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_enrollments_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_enrollments_due_idx` ON `crm_enrollments` (`sequence_id`,`status`,`next_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `crm_enrollments_token_idx` ON `crm_enrollments` (`token`);
--> statement-breakpoint
CREATE TABLE `crm_unsubscribes` (
	`id` varchar(512) PRIMARY KEY NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`email` text NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_unsubscribes_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);

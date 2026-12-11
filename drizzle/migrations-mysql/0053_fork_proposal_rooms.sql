CREATE TABLE `crm_rooms` (
	`id` varchar(191) PRIMARY KEY NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`opportunity_id` varchar(191) NOT NULL,
	`token` varchar(191) NOT NULL,
	`title` text NOT NULL,
	`message` varchar(4000) DEFAULT '' NOT NULL,
	`files` varchar(4000) DEFAULT '[]' NOT NULL,
	`call_on_open` integer DEFAULT 1 NOT NULL,
	`stage_on_open` text,
	`stage_on_accept` text,
	`status` varchar(16) DEFAULT 'open' NOT NULL,
	`accepted_by` text,
	`expires_at` bigint,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_rooms_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_rooms_opportunity_id_fk` FOREIGN KEY (`opportunity_id`) REFERENCES `crm_opportunities`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crm_rooms_token_idx` ON `crm_rooms` (`token`);
--> statement-breakpoint
CREATE INDEX `crm_rooms_deal_idx` ON `crm_rooms` (`user_id`,`opportunity_id`);
--> statement-breakpoint
CREATE TABLE `crm_room_events` (
	`id` varchar(191) PRIMARY KEY NOT NULL,
	`room_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`kind` text NOT NULL,
	`file_id` varchar(191) DEFAULT '' NOT NULL,
	`visitor` varchar(64) DEFAULT '' NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_room_events_room_id_fk` FOREIGN KEY (`room_id`) REFERENCES `crm_rooms`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_room_events_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_room_events_room_idx` ON `crm_room_events` (`room_id`,`created_at`);

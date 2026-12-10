CREATE TABLE `crm_records` (
	`contact_id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`stage` varchar(32) NOT NULL DEFAULT 'lead',
	`company` varchar(200) NOT NULL DEFAULT '',
	`phone` varchar(60) NOT NULL DEFAULT '',
	`notes` varchar(5000) NOT NULL DEFAULT '',
	`next_step` varchar(300) NOT NULL DEFAULT '',
	`next_date` varchar(10),
	`updated_at` bigint NOT NULL,
	CONSTRAINT `crm_records_contact_id` PRIMARY KEY(`contact_id`),
	CONSTRAINT `crm_records_contact_fk` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_records_user_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_records_user_idx` ON `crm_records` (`user_id`);

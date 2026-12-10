CREATE TABLE `crm_pipelines` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`name` varchar(120) NOT NULL,
	`position` bigint DEFAULT 0 NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_pipelines_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_pipelines_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_pipelines_user_idx` ON `crm_pipelines` (`user_id`);
--> statement-breakpoint
CREATE TABLE `crm_stages` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`pipeline_id` varchar(191) NOT NULL,
	`name` varchar(120) NOT NULL,
	`color` varchar(20) DEFAULT '#64748b' NOT NULL,
	`probability` bigint DEFAULT 0 NOT NULL,
	`position` bigint DEFAULT 0 NOT NULL,
	`kind` varchar(10) DEFAULT 'open' NOT NULL,
	`role` varchar(20),
	CONSTRAINT `crm_stages_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_stages_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_stages_pipeline_id_fk` FOREIGN KEY (`pipeline_id`) REFERENCES `crm_pipelines`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_stages_pipeline_idx` ON `crm_stages` (`pipeline_id`);
--> statement-breakpoint
CREATE TABLE `crm_companies` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`name` varchar(200) NOT NULL,
	`legal_name` varchar(200) DEFAULT '' NOT NULL,
	`tax_id` varchar(40) DEFAULT '' NOT NULL,
	`domain` varchar(190) DEFAULT '' NOT NULL,
	`sector` varchar(120) DEFAULT '' NOT NULL,
	`address` varchar(400) DEFAULT '' NOT NULL,
	`country` varchar(80) DEFAULT '' NOT NULL,
	`phone` varchar(60) DEFAULT '' NOT NULL,
	`notes` longtext NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `crm_companies_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_companies_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_companies_user_idx` ON `crm_companies` (`user_id`);
--> statement-breakpoint
CREATE TABLE `crm_opportunities` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`pipeline_id` varchar(191) NOT NULL,
	`stage_id` varchar(191) NOT NULL,
	`company_id` varchar(191),
	`title` varchar(200) NOT NULL,
	`amount` bigint DEFAULT 0 NOT NULL,
	`monthly` bigint DEFAULT 0 NOT NULL,
	`currency` varchar(3) DEFAULT 'EUR' NOT NULL,
	`close_date` varchar(10),
	`source` varchar(80) DEFAULT '' NOT NULL,
	`next_step` varchar(300) DEFAULT '' NOT NULL,
	`next_date` varchar(10),
	`tags` longtext NOT NULL,
	`lost_reason` varchar(300) DEFAULT '' NOT NULL,
	`description` longtext NOT NULL,
	`stage_changed_at` bigint NOT NULL,
	`last_activity_at` bigint NOT NULL,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `crm_opportunities_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_opportunities_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_opportunities_pipeline_id_fk` FOREIGN KEY (`pipeline_id`) REFERENCES `crm_pipelines`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_opportunities_company_id_fk` FOREIGN KEY (`company_id`) REFERENCES `crm_companies`(`id`) ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `crm_opportunities_user_idx` ON `crm_opportunities` (`user_id`, `pipeline_id`);
--> statement-breakpoint
CREATE TABLE `crm_opportunity_contacts` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`opportunity_id` varchar(191) NOT NULL,
	`contact_id` varchar(191) NOT NULL,
	CONSTRAINT `crm_opportunity_contacts_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_opportunity_contacts_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_opportunity_contacts_opportunity_id_fk` FOREIGN KEY (`opportunity_id`) REFERENCES `crm_opportunities`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_opportunity_contacts_contact_id_fk` FOREIGN KEY (`contact_id`) REFERENCES `contacts`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `crm_opportunity_contacts_pair_idx` ON `crm_opportunity_contacts` (`opportunity_id`, `contact_id`);
--> statement-breakpoint
CREATE INDEX `crm_opportunity_contacts_contact_idx` ON `crm_opportunity_contacts` (`contact_id`);
--> statement-breakpoint
CREATE TABLE `crm_activities` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`opportunity_id` varchar(191) NOT NULL,
	`kind` varchar(20) NOT NULL,
	`body` longtext NOT NULL,
	`created_at` bigint NOT NULL,
	CONSTRAINT `crm_activities_id` PRIMARY KEY(`id`),
	CONSTRAINT `crm_activities_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade,
	CONSTRAINT `crm_activities_opportunity_id_fk` FOREIGN KEY (`opportunity_id`) REFERENCES `crm_opportunities`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `crm_activities_opportunity_idx` ON `crm_activities` (`opportunity_id`, `created_at`);
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `opportunity_id` varchar(191);
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD CONSTRAINT `crm_tasks_opportunity_fk` FOREIGN KEY (`opportunity_id`) REFERENCES `crm_opportunities`(`id`) ON DELETE set null;
--> statement-breakpoint
ALTER TABLE `crm_tasks` ADD `priority` varchar(10) NOT NULL DEFAULT 'normal';
--> statement-breakpoint
ALTER TABLE `meetings` ADD `opportunity_id` varchar(191);
--> statement-breakpoint
ALTER TABLE `meetings` ADD CONSTRAINT `meetings_opportunity_fk` FOREIGN KEY (`opportunity_id`) REFERENCES `crm_opportunities`(`id`) ON DELETE set null;

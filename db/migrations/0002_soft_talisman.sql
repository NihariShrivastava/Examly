CREATE TABLE `test_repository_files` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`file_name` text NOT NULL,
	`file_type` text NOT NULL,
	`r2_key` text NOT NULL,
	`file_size` integer DEFAULT 0 NOT NULL,
	`category` text DEFAULT 'Mixed' NOT NULL,
	`question_count` integer DEFAULT 0 NOT NULL,
	`uploaded_by` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `test_repo_type_idx` ON `test_repository_files` (`file_type`,`created_at`);--> statement-breakpoint
ALTER TABLE `student_profiles` DROP COLUMN `encrypted_password`;
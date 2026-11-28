CREATE TABLE `guest_test_invites` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`guest_user_id` text NOT NULL,
	`guest_name` text NOT NULL,
	`username` text NOT NULL,
	`passkey` text NOT NULL,
	`result_released` integer DEFAULT false NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`guest_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `guest_invites_test_idx` ON `guest_test_invites` (`test_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `guest_invites_test_user_idx` ON `guest_test_invites` (`test_id`,`username`);--> statement-breakpoint
ALTER TABLE `users` ADD `is_guest` integer DEFAULT false NOT NULL;
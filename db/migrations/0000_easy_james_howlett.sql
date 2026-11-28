CREATE TABLE `announcements` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`target_type` text DEFAULT 'all' NOT NULL,
	`target_batch_id` text,
	`target_student_id` text,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`target_batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `attempt_events` (
	`id` text PRIMARY KEY NOT NULL,
	`attempt_id` text NOT NULL,
	`client_event_id` text,
	`type` text NOT NULL,
	`question_id` text,
	`metadata_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `attempt_events_attempt_time_idx` ON `attempt_events` (`attempt_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `attempt_events_client_id_idx` ON `attempt_events` (`attempt_id`,`client_event_id`);--> statement-breakpoint
CREATE TABLE `attempt_live_state` (
	`attempt_id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`student_id` text NOT NULL,
	`current_question_id` text,
	`current_section_id` text,
	`question_index` integer DEFAULT 0 NOT NULL,
	`answered_count` integer DEFAULT 0 NOT NULL,
	`marked_count` integer DEFAULT 0 NOT NULL,
	`last_heartbeat_at` text NOT NULL,
	`visible_state` text DEFAULT 'visible' NOT NULL,
	`tab_switch_count` integer DEFAULT 0 NOT NULL,
	`fullscreen_exit_count` integer DEFAULT 0 NOT NULL,
	`warnings_count` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `live_state_test_idx` ON `attempt_live_state` (`test_id`);--> statement-breakpoint
CREATE TABLE `attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`student_id` text NOT NULL,
	`session_token` text NOT NULL,
	`status` text DEFAULT 'in_progress' NOT NULL,
	`started_at` text NOT NULL,
	`submitted_at` text,
	`extra_time_seconds` integer DEFAULT 0 NOT NULL,
	`paused_at` text,
	`total_paused_seconds` integer DEFAULT 0 NOT NULL,
	`teacher_note` text DEFAULT '' NOT NULL,
	`pending_command_json` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `attempts_test_student_idx` ON `attempts` (`test_id`,`student_id`);--> statement-breakpoint
CREATE INDEX `attempts_status_idx` ON `attempts` (`status`);--> statement-breakpoint
CREATE TABLE `attendance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`batch_id` text NOT NULL,
	`date` text NOT NULL,
	`subject` text NOT NULL,
	`status` text NOT NULL,
	`marked_by` text NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`marked_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `attendance_student_date_sub_idx` ON `attendance_records` (`student_id`,`date`,`subject`);--> statement-breakpoint
CREATE INDEX `attendance_batch_date_idx` ON `attendance_records` (`batch_id`,`date`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`details_json` text DEFAULT '{}' NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_logs_time_idx` ON `audit_logs` (`created_at`);--> statement-breakpoint
CREATE TABLE `batches` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `doubts` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`subject` text NOT NULL,
	`topic` text DEFAULT 'General' NOT NULL,
	`title` text NOT NULL,
	`question_text` text NOT NULL,
	`attachment_key` text,
	`status` text DEFAULT 'open' NOT NULL,
	`reply_text` text,
	`replied_by` text,
	`replied_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`replied_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `doubts_student_status_idx` ON `doubts` (`student_id`,`status`);--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`ip_address` text DEFAULT 'unknown' NOT NULL,
	`success` integer DEFAULT false NOT NULL,
	`attempted_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `login_attempts_user_time_idx` ON `login_attempts` (`username`,`attempted_at`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`link` text,
	`is_read` integer DEFAULT false NOT NULL,
	`dedup_key` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notifications_user_read_idx` ON `notifications` (`user_id`,`is_read`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_dedup_idx` ON `notifications` (`user_id`,`dedup_key`);--> statement-breakpoint
CREATE TABLE `options` (
	`id` text PRIMARY KEY NOT NULL,
	`question_id` text NOT NULL,
	`label` text NOT NULL,
	`content_html` text NOT NULL,
	`is_correct` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `options_question_sort_idx` ON `options` (`question_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`student_id` text NOT NULL,
	`title` text NOT NULL,
	`amount` real NOT NULL,
	`due_date` text NOT NULL,
	`paid_date` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`last_reminder_at` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `payments_student_status_idx` ON `payments` (`student_id`,`status`);--> statement-breakpoint
CREATE TABLE `question_bank` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`prompt_html` text NOT NULL,
	`passage_content` text,
	`options_json` text DEFAULT '[]' NOT NULL,
	`correct_answer_json` text DEFAULT 'null' NOT NULL,
	`explanation_html` text DEFAULT '' NOT NULL,
	`positive_marks` real DEFAULT 3 NOT NULL,
	`negative_marks` real DEFAULT 1 NOT NULL,
	`topic` text DEFAULT 'General' NOT NULL,
	`subtopic` text DEFAULT '' NOT NULL,
	`difficulty` text DEFAULT 'medium' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `qbank_topic_diff_idx` ON `question_bank` (`topic`,`difficulty`);--> statement-breakpoint
CREATE TABLE `questions` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`section_id` text NOT NULL,
	`passage_group_id` text,
	`passage_content` text,
	`type` text NOT NULL,
	`prompt_html` text NOT NULL,
	`positive_marks` real DEFAULT 3 NOT NULL,
	`negative_marks` real DEFAULT 1 NOT NULL,
	`correct_answer_json` text DEFAULT 'null' NOT NULL,
	`explanation_html` text DEFAULT '' NOT NULL,
	`topic` text DEFAULT 'General' NOT NULL,
	`subtopic` text DEFAULT '' NOT NULL,
	`difficulty` text DEFAULT 'medium' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`bank_question_id` text,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`section_id`) REFERENCES `sections`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `questions_test_sec_sort_idx` ON `questions` (`test_id`,`section_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `responses` (
	`id` text PRIMARY KEY NOT NULL,
	`attempt_id` text NOT NULL,
	`question_id` text NOT NULL,
	`answer_json` text,
	`is_marked_for_review` integer DEFAULT false NOT NULL,
	`is_visited` integer DEFAULT true NOT NULL,
	`time_spent_seconds` integer DEFAULT 0 NOT NULL,
	`manual_marks_awarded` real,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`question_id`) REFERENCES `questions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `responses_attempt_question_idx` ON `responses` (`attempt_id`,`question_id`);--> statement-breakpoint
CREATE TABLE `results` (
	`id` text PRIMARY KEY NOT NULL,
	`attempt_id` text NOT NULL,
	`test_id` text NOT NULL,
	`student_id` text NOT NULL,
	`total_score` real NOT NULL,
	`max_score` real NOT NULL,
	`accuracy_pct` real NOT NULL,
	`correct_count` integer NOT NULL,
	`incorrect_count` integer NOT NULL,
	`unattempted_count` integer NOT NULL,
	`section_breakdown_json` text DEFAULT '[]' NOT NULL,
	`topic_breakdown_json` text DEFAULT '[]' NOT NULL,
	`rank` integer,
	`percentile` real,
	`needs_manual_grading` integer DEFAULT false NOT NULL,
	`published_at` text,
	`computed_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`attempt_id`) REFERENCES `attempts`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `results_attempt_idx` ON `results` (`attempt_id`);--> statement-breakpoint
CREATE INDEX `results_test_score_idx` ON `results` (`test_id`,`total_score`);--> statement-breakpoint
CREATE INDEX `results_student_idx` ON `results` (`student_id`);--> statement-breakpoint
CREATE TABLE `sections` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`time_limit_minutes` integer,
	`sort_order` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sections_test_sort_idx` ON `sections` (`test_id`,`sort_order`);--> statement-breakpoint
CREATE TABLE `student_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`batch_id` text,
	`phone` text DEFAULT '',
	`parent_name` text DEFAULT '',
	`parent_phone` text DEFAULT '',
	`dob` text DEFAULT '',
	`address` text DEFAULT '',
	`target_percentile` real,
	`target_college` text DEFAULT '',
	`enrollment_date` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `student_profiles_batch_idx` ON `student_profiles` (`batch_id`);--> statement-breakpoint
CREATE TABLE `study_materials` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`subject` text NOT NULL,
	`topic` text DEFAULT 'General' NOT NULL,
	`file_type` text NOT NULL,
	`r2_key` text,
	`external_url` text,
	`file_size` integer DEFAULT 0 NOT NULL,
	`batch_id` text,
	`uploaded_by` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `materials_subject_batch_idx` ON `study_materials` (`subject`,`batch_id`);--> statement-breakpoint
CREATE TABLE `test_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`test_id` text NOT NULL,
	`student_id` text,
	`batch_id` text,
	`assigned_by` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`test_id`) REFERENCES `tests`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`student_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`assigned_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `assignments_test_idx` ON `test_assignments` (`test_id`);--> statement-breakpoint
CREATE INDEX `assignments_student_idx` ON `test_assignments` (`student_id`);--> statement-breakpoint
CREATE INDEX `assignments_batch_idx` ON `test_assignments` (`batch_id`);--> statement-breakpoint
CREATE TABLE `tests` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`instructions` text DEFAULT '' NOT NULL,
	`category` text DEFAULT 'Full Mock' NOT NULL,
	`duration_minutes` integer DEFAULT 120 NOT NULL,
	`total_marks` real DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`window_start` text NOT NULL,
	`window_end` text NOT NULL,
	`shuffle_questions` integer DEFAULT false NOT NULL,
	`shuffle_options` integer DEFAULT false NOT NULL,
	`single_attempt` integer DEFAULT true NOT NULL,
	`show_result_mode` text DEFAULT 'immediate' NOT NULL,
	`show_solutions` integer DEFAULT true NOT NULL,
	`results_published` integer DEFAULT false NOT NULL,
	`tab_switch_limit` integer DEFAULT 3 NOT NULL,
	`auto_submit_on_tab_limit` integer DEFAULT false NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tests_status_window_idx` ON `tests` (`status`,`window_start`,`window_end`);--> statement-breakpoint
CREATE TABLE `timetable_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`subject` text NOT NULL,
	`topic` text DEFAULT '' NOT NULL,
	`teacher_name` text NOT NULL,
	`room_or_link` text DEFAULT '' NOT NULL,
	`day_of_week` integer NOT NULL,
	`specific_date` text,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`color` text DEFAULT '#6366f1' NOT NULL,
	`is_cancelled` integer DEFAULT false NOT NULL,
	`is_recurring` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `batches`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `timetable_batch_day_idx` ON `timetable_slots` (`batch_id`,`day_of_week`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`email` text,
	`full_name` text NOT NULL,
	`role` text NOT NULL,
	`password_hash` text NOT NULL,
	`password_salt` text NOT NULL,
	`avatar_key` text,
	`status` text DEFAULT 'active' NOT NULL,
	`must_change_password` integer DEFAULT false NOT NULL,
	`parent_access_token` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_username_idx` ON `users` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `users_parent_token_idx` ON `users` (`parent_access_token`);--> statement-breakpoint
CREATE INDEX `users_role_status_idx` ON `users` (`role`,`status`);
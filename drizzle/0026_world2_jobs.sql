CREATE TABLE `world2_jobs` (
	`player_id` text NOT NULL,
	`region` text NOT NULL,
	`started_at` integer,
	`completed_shifts` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`player_id`, `region`)
);

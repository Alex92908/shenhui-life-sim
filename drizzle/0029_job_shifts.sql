CREATE TABLE `job_shifts` (
	`player_id` text NOT NULL,
	`season` text NOT NULL,
	`day` integer NOT NULL,
	`listing_id` text NOT NULL,
	`pay` integer NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `season`, `day`)
);
--> statement-breakpoint
CREATE INDEX `job_shifts_player_season_idx` ON `job_shifts` (`player_id`,`season`);

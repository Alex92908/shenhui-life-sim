CREATE TABLE `world2_daily_visits` (
	`player_id` text NOT NULL,
	`day` text NOT NULL,
	`region` text NOT NULL,
	`place_id` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `day`)
);
--> statement-breakpoint
CREATE INDEX `world2_daily_visits_day_idx` ON `world2_daily_visits` (`day`);

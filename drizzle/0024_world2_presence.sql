CREATE TABLE `world2_presence` (
	`player_id` text PRIMARY KEY NOT NULL,
	`region` text NOT NULL,
	`x` real NOT NULL,
	`z` real NOT NULL,
	`yaw` real DEFAULT 0 NOT NULL,
	`vehicle` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `world2_presence_region_updated_idx` ON `world2_presence` (`region`, `updated_at`);

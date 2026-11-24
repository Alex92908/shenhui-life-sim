CREATE TABLE `world2_homes` (
	`player_id` text NOT NULL,
	`region` text NOT NULL,
	`rented` integer DEFAULT 0 NOT NULL,
	`furniture` text DEFAULT '[]' NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`player_id`, `region`)
);

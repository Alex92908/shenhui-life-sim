CREATE TABLE `world2_transactions` (
	`request_id` text PRIMARY KEY NOT NULL,
	`player_id` text NOT NULL,
	`region` text NOT NULL,
	`item_id` text NOT NULL,
	`status` text NOT NULL,
	`price` integer NOT NULL,
	`balance` integer NOT NULL,
	`error` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `world2_transactions_player_created_idx` ON `world2_transactions` (`player_id`, `created_at`);

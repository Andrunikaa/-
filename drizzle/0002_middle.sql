ALTER TABLE rooms ADD COLUMN proposal TEXT;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN aaccept INTEGER DEFAULT 0;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN baccept INTEGER DEFAULT 0;
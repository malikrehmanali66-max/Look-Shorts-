CREATE TABLE "activity" (
	"id" serial PRIMARY KEY,
	"recipient_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"actor_name" text NOT NULL,
	"actor_avatar" text DEFAULT '' NOT NULL,
	"type" text NOT NULL,
	"short_id" text DEFAULT '' NOT NULL,
	"comment_id" text DEFAULT '' NOT NULL,
	"message" text NOT NULL,
	"read" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app_keys" (
	"name" text PRIMARY KEY,
	"value" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blocks" (
	"blocker_id" text,
	"blocked_id" text,
	"blocked_name" text DEFAULT '' NOT NULL,
	"blocked_handle" text DEFAULT '' NOT NULL,
	"blocked_avatar" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "blocks_pkey" PRIMARY KEY("blocker_id","blocked_id")
);
--> statement-breakpoint
CREATE TABLE "comment_likes" (
	"user_id" text,
	"comment_id" text,
	"short_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "comment_likes_pkey" PRIMARY KEY("user_id","comment_id")
);
--> statement-breakpoint
CREATE TABLE "comment_pins" (
	"short_id" text PRIMARY KEY,
	"comment_id" text NOT NULL,
	"pinned_by" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "comments" (
	"id" text PRIMARY KEY,
	"short_id" text NOT NULL,
	"parent_id" text,
	"author_id" text NOT NULL,
	"author_name" text NOT NULL,
	"author_handle" text DEFAULT '' NOT NULL,
	"author_avatar" text DEFAULT '' NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" text PRIMARY KEY,
	"user_a" text NOT NULL,
	"user_b" text NOT NULL,
	"last_message_at" timestamp DEFAULT now() NOT NULL,
	"last_preview" text DEFAULT '' NOT NULL,
	"last_sender_id" text DEFAULT '' NOT NULL,
	"a_read_at" timestamp,
	"b_read_at" timestamp
);
--> statement-breakpoint
CREATE TABLE "drafts" (
	"id" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_events" (
	"id" serial PRIMARY KEY,
	"stream_id" text NOT NULL,
	"user_id" text NOT NULL,
	"user_name" text NOT NULL,
	"user_avatar" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"gift_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_frames" (
	"stream_id" text PRIMARY KEY,
	"frame" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_streams" (
	"id" text PRIMARY KEY,
	"host_id" text NOT NULL,
	"host_name" text NOT NULL,
	"host_handle" text DEFAULT '' NOT NULL,
	"host_avatar" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"status" text DEFAULT 'live' NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"gifts_total" integer DEFAULT 0 NOT NULL,
	"peak_viewers" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	"last_heartbeat" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_viewers" (
	"stream_id" text,
	"user_id" text,
	"last_seen" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "live_viewers_pkey" PRIMARY KEY("stream_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "media_uploads" (
	"id" text PRIMARY KEY,
	"owner_id" text NOT NULL,
	"kind" text NOT NULL,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"chunk_size" integer NOT NULL,
	"chunks" integer NOT NULL,
	"complete" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" serial PRIMARY KEY,
	"conversation_id" text NOT NULL,
	"sender_id" text NOT NULL,
	"kind" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"short_id" text,
	"media_url" text,
	"poster_url" text,
	"liked" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "not_interested" (
	"user_id" text,
	"short_id" text,
	"author_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "not_interested_pkey" PRIMARY KEY("user_id","short_id")
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"uid" text PRIMARY KEY,
	"display_name" text NOT NULL,
	"handle" text NOT NULL,
	"avatar_url" text DEFAULT '' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"endpoint" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" serial PRIMARY KEY,
	"reporter_id" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"reason" text NOT NULL,
	"details" text DEFAULT '' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saves" (
	"user_id" text,
	"short_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "saves_pkey" PRIMARY KEY("user_id","short_id")
);
--> statement-breakpoint
CREATE TABLE "short_meta" (
	"short_id" text PRIMARY KEY,
	"author_id" text NOT NULL,
	"visibility" text DEFAULT 'public' NOT NULL,
	"allow_comments" boolean DEFAULT true NOT NULL,
	"allow_duet" boolean DEFAULT true NOT NULL,
	"allow_stitch" boolean DEFAULT true NOT NULL,
	"music_id" text,
	"keep_original_sound" boolean DEFAULT true NOT NULL,
	"edits" jsonb DEFAULT '{}' NOT NULL,
	"hashtags" text[] DEFAULT '{}'::text[] NOT NULL,
	"country" text,
	"city" text,
	"remix_of" text,
	"remix_kind" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "short_stats" (
	"short_id" text PRIMARY KEY,
	"views" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"uid" text PRIMARY KEY,
	"theme" text DEFAULT 'dark' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"private_account" boolean DEFAULT false NOT NULL,
	"allow_dms" text DEFAULT 'everyone' NOT NULL,
	"push_enabled" boolean DEFAULT false NOT NULL,
	"push_likes" boolean DEFAULT true NOT NULL,
	"push_comments" boolean DEFAULT true NOT NULL,
	"push_follows" boolean DEFAULT true NOT NULL,
	"push_messages" boolean DEFAULT true NOT NULL,
	"push_mentions" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "activity_recipient_idx" ON "activity" ("recipient_id");--> statement-breakpoint
CREATE INDEX "blocks_blocked_idx" ON "blocks" ("blocked_id");--> statement-breakpoint
CREATE INDEX "comment_likes_short_idx" ON "comment_likes" ("short_id");--> statement-breakpoint
CREATE INDEX "comments_short_idx" ON "comments" ("short_id");--> statement-breakpoint
CREATE INDEX "conversations_a_idx" ON "conversations" ("user_a");--> statement-breakpoint
CREATE INDEX "conversations_b_idx" ON "conversations" ("user_b");--> statement-breakpoint
CREATE INDEX "drafts_user_idx" ON "drafts" ("user_id");--> statement-breakpoint
CREATE INDEX "live_events_stream_idx" ON "live_events" ("stream_id");--> statement-breakpoint
CREATE INDEX "messages_conversation_idx" ON "messages" ("conversation_id");--> statement-breakpoint
CREATE INDEX "push_user_idx" ON "push_subscriptions" ("user_id");--> statement-breakpoint
CREATE INDEX "saves_short_idx" ON "saves" ("short_id");
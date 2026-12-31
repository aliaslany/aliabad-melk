CREATE TABLE "agency_slug_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"old_slug" text NOT NULL,
	"changed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_agency_slug_history_old_slug" UNIQUE("old_slug")
);
--> statement-breakpoint
ALTER TABLE "agencies" ADD COLUMN "public_logo_url" text;--> statement-breakpoint
ALTER TABLE "agencies" ADD COLUMN "public_banner_url" text;--> statement-breakpoint
ALTER TABLE "agencies" ADD COLUMN "working_hours_fa" text;--> statement-breakpoint
ALTER TABLE "agencies" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "agencies" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "agencies" ADD COLUMN "show_consultants_publicly" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "is_publicly_listed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "public_approval_status" text DEFAULT 'NONE' NOT NULL;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "public_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "public_approved_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "public_rejection_reason" text;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD COLUMN "approval_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD COLUMN "revision_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agency_slug_history" ADD CONSTRAINT "agency_slug_history_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_slug_history" ADD CONSTRAINT "agency_slug_history_changed_by_user_id_users_id_fk" FOREIGN KEY ("changed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_agency_slug_history_agency" ON "agency_slug_history" USING btree ("agency_id");--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_public_approved_by_user_id_users_id_fk" FOREIGN KEY ("public_approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
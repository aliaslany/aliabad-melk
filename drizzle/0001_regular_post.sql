CREATE TYPE "public"."form_field_input_type" AS ENUM('TEXT', 'TEXTAREA', 'NUMBER', 'MONEY_TOMAN', 'BOOLEAN', 'SELECT', 'MULTI_SELECT');--> statement-breakpoint
CREATE TYPE "public"."location_request_status" AS ENUM('PENDING', 'APPROVED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."record_location_relation" AS ENUM('PRIMARY_PROPERTY', 'DESIRED_AREA');--> statement-breakpoint
CREATE TYPE "public"."record_version_status" AS ENUM('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'REJECTED');--> statement-breakpoint
ALTER TYPE "public"."case_status" ADD VALUE 'DRAFT' BEFORE 'PENDING_OFFICE_RESPONSE';--> statement-breakpoint
ALTER TYPE "public"."case_status" ADD VALUE 'NEEDS_REVISION' BEFORE 'ACTIVE_HANDLING';--> statement-breakpoint
ALTER TYPE "public"."case_status" ADD VALUE 'APPROVED' BEFORE 'ACTIVE_HANDLING';--> statement-breakpoint
ALTER TYPE "public"."case_status" ADD VALUE 'ARCHIVED';--> statement-breakpoint
ALTER TYPE "public"."office_response_status" ADD VALUE 'NEEDS_REVISION' BEFORE 'NO_RESPONSE';--> statement-breakpoint
CREATE TABLE "form_field_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"label_fa" text NOT NULL,
	"placeholder_fa" text,
	"unit_fa" text,
	"input_type" "form_field_input_type" NOT NULL,
	"options_json" jsonb DEFAULT '[]'::jsonb,
	"section_key" text DEFAULT 'PROPERTY' NOT NULL,
	"validation_json" jsonb DEFAULT '{}'::jsonb,
	"storage_target" text DEFAULT 'PAYLOAD' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_form_field_defs_code" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "form_schema_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"record_kind" text DEFAULT 'BOTH' NOT NULL,
	"deal_type_code" text DEFAULT '*' NOT NULL,
	"property_type_code" text DEFAULT '*' NOT NULL,
	"field_code" text NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"condition_json" jsonb,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "location_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"requested_name_fa" text NOT NULL,
	"suggested_kind" "location_kind" DEFAULT 'NEIGHBORHOOD' NOT NULL,
	"parent_id" uuid,
	"latitude" double precision,
	"longitude" double precision,
	"address_note" text,
	"requested_by_user_id" uuid NOT NULL,
	"status" "location_request_status" DEFAULT 'PENDING' NOT NULL,
	"approved_location_id" uuid,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "record_locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"location_id" uuid,
	"pending_location_request_id" uuid,
	"manual_location_name" text,
	"relation_type" "record_location_relation" NOT NULL,
	"latitude" double precision,
	"longitude" double precision,
	"address_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "record_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"case_id" uuid,
	"agency_id" uuid,
	"customer_user_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"status" "record_version_status" DEFAULT 'PENDING_REVIEW' NOT NULL,
	"is_current" boolean DEFAULT false NOT NULL,
	"snapshot_json" jsonb NOT NULL,
	"document_ids_json" jsonb DEFAULT '[]'::jsonb,
	"change_summary" text,
	"created_by_user_id" uuid NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "review_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid,
	"request_id" uuid NOT NULL,
	"case_id" uuid,
	"version_id" uuid,
	"action_type" text NOT NULL,
	"from_status" text,
	"to_status" text,
	"reason" text,
	"actor_user_id" uuid,
	"actor_role" text,
	"meta_json" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agency_request_cases" ALTER COLUMN "request_received_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ALTER COLUMN "response_deadline_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ALTER COLUMN "selected_duration" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "public_requests" ALTER COLUMN "location_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "public_requests" ALTER COLUMN "selected_duration" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "public_requests" ALTER COLUMN "consent_accepted_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "first_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "last_name" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "aliases_json" jsonb DEFAULT '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "locations" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD COLUMN "sla_paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD COLUMN "revision_note" text;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD COLUMN "requires_next_action" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD COLUMN "next_action_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "public_request_documents" ADD COLUMN "version_id" uuid;--> statement-breakpoint
ALTER TABLE "public_request_documents" ADD COLUMN "replaced_by_document_id" uuid;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "submission_group_id" uuid;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "customer_role_code" text;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "pending_location_request_id" uuid;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "manual_location_name" text;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "address_note" text;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "is_draft" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "public_requests" ADD COLUMN "current_version_id" uuid;--> statement-breakpoint
ALTER TABLE "interactions" ADD COLUMN "requires_next_action" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "form_schema_rules" ADD CONSTRAINT "form_schema_rules_field_code_form_field_definitions_code_fk" FOREIGN KEY ("field_code") REFERENCES "public"."form_field_definitions"("code") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_requests" ADD CONSTRAINT "location_requests_parent_id_locations_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_requests" ADD CONSTRAINT "location_requests_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_requests" ADD CONSTRAINT "location_requests_approved_location_id_locations_id_fk" FOREIGN KEY ("approved_location_id") REFERENCES "public"."locations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "location_requests" ADD CONSTRAINT "location_requests_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_locations" ADD CONSTRAINT "record_locations_request_id_public_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."public_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_locations" ADD CONSTRAINT "record_locations_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_locations" ADD CONSTRAINT "record_locations_pending_location_request_id_location_requests_id_fk" FOREIGN KEY ("pending_location_request_id") REFERENCES "public"."location_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_request_id_public_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."public_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_case_id_agency_request_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."agency_request_cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_actions" ADD CONSTRAINT "review_actions_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_actions" ADD CONSTRAINT "review_actions_request_id_public_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."public_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_actions" ADD CONSTRAINT "review_actions_case_id_agency_request_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."agency_request_cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_actions" ADD CONSTRAINT "review_actions_version_id_record_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."record_versions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_actions" ADD CONSTRAINT "review_actions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_form_schema_rule_tuple" ON "form_schema_rules" USING btree ("record_kind","deal_type_code","property_type_code","field_code");--> statement-breakpoint
CREATE INDEX "idx_form_schema_rules_lookup" ON "form_schema_rules" USING btree ("record_kind","deal_type_code","property_type_code","is_active");--> statement-breakpoint
CREATE INDEX "idx_location_requests_status" ON "location_requests" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "idx_location_requests_user" ON "location_requests" USING btree ("requested_by_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_record_locations_req_rel" ON "record_locations" USING btree ("request_id","relation_type");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_record_versions_req_num" ON "record_versions" USING btree ("request_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_record_versions_case_status" ON "record_versions" USING btree ("case_id","status");--> statement-breakpoint
CREATE INDEX "idx_record_versions_agency_status" ON "record_versions" USING btree ("agency_id","status");--> statement-breakpoint
CREATE INDEX "idx_review_actions_case" ON "review_actions" USING btree ("case_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_review_actions_request" ON "review_actions" USING btree ("request_id","created_at");--> statement-breakpoint
ALTER TABLE "public_requests" ADD CONSTRAINT "public_requests_pending_location_request_id_location_requests_id_fk" FOREIGN KEY ("pending_location_request_id") REFERENCES "public"."location_requests"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_public_requests_group" ON "public_requests" USING btree ("submission_group_id");
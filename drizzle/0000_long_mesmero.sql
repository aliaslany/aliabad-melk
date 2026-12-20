CREATE TYPE "public"."agency_member_role" AS ENUM('AGENCY_MANAGER', 'AGENT');--> statement-breakpoint
CREATE TYPE "public"."agency_status" AS ENUM('PENDING_VERIFICATION', 'APPROVED', 'SUSPENDED', 'REJECTED');--> statement-breakpoint
CREATE TYPE "public"."location_kind" AS ENUM('PROVINCE', 'COUNTY', 'CITY', 'NEIGHBORHOOD', 'VILLAGE', 'SUMMER_AREA');--> statement-breakpoint
CREATE TYPE "public"."customer_source" AS ENUM('WALK_IN', 'PHONE', 'DIVAR', 'INSTAGRAM', 'ALIABAD_MELK_SITE', 'REFERRAL', 'MESSENGER', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."document_visibility" AS ENUM('PRIVATE_RESTRICTED', 'AGENCY_INTERNAL', 'PUBLIC_SAFE');--> statement-breakpoint
CREATE TYPE "public"."listing_status" AS ENUM('ACTIVE', 'NEGOTIATING', 'VISITED', 'SOLD', 'RENTED', 'EXPIRED', 'ARCHIVED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."case_status" AS ENUM('PENDING_OFFICE_RESPONSE', 'ACTIVE_HANDLING', 'REJECTED_BY_OFFICE', 'NO_RESPONSE', 'EXPIRED', 'DEAL_CLOSED', 'CLOSED_BY_CUSTOMER', 'TRANSFERRED');--> statement-breakpoint
CREATE TYPE "public"."handling_duration_code" AS ENUM('3D', '7D', '15D', '1M', '2M', '3M', '6M');--> statement-breakpoint
CREATE TYPE "public"."office_response_status" AS ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'NO_RESPONSE');--> statement-breakpoint
CREATE TYPE "public"."request_kind" AS ENUM('PROPERTY_FILE', 'CLIENT_REQUEST');--> statement-breakpoint
CREATE TYPE "public"."interaction_type" AS ENUM('CALL', 'SMS', 'MESSAGE', 'NEGOTIATION', 'INTERNAL_NOTE', 'STATUS_CHANGE');--> statement-breakpoint
CREATE TYPE "public"."sms_message_status" AS ENUM('QUEUED', 'SENT', 'DELIVERED', 'FAILED', 'SKIPPED_OPT_OUT', 'SKIPPED_DUP');--> statement-breakpoint
CREATE TABLE "agencies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_fa" text NOT NULL,
	"manager_name" text,
	"status" "agency_status" DEFAULT 'PENDING_VERIFICATION' NOT NULL,
	"is_central_default" boolean DEFAULT false NOT NULL,
	"is_published_publicly" boolean DEFAULT false NOT NULL,
	"public_phone" text,
	"public_address" text,
	"public_bio" text,
	"logo_storage_key" text,
	"license_number_encrypted" text,
	"verification_docs_json" jsonb,
	"verified_at" timestamp with time zone,
	"verified_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agency_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "agency_member_role" DEFAULT 'AGENT' NOT NULL,
	"title_fa" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"permissions_json" jsonb DEFAULT '{}'::jsonb,
	"deactivated_at" timestamp with time zone,
	"deactivated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_agency_members_agency_id" UNIQUE("agency_id","id")
);
--> statement-breakpoint
CREATE TABLE "agency_settings" (
	"agency_id" uuid PRIMARY KEY NOT NULL,
	"custom_sms_sender" text,
	"sms_signature" text,
	"default_response_notify_phone" text,
	"pre_sla_warning_hours" integer DEFAULT 4 NOT NULL,
	"default_follow_up_hours" integer DEFAULT 24 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "otp_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"ip_address" text,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"window_reset_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_fa" text NOT NULL,
	"description" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"active_agency_id" uuid,
	"ip_address" text,
	"user_agent" text,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_roles" (
	"user_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"granted_by_user_id" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_roles_user_id_role_id_pk" PRIMARY KEY("user_id","role_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"full_name" text,
	"email" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_banned" boolean DEFAULT false NOT NULL,
	"phone_verified_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "deal_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_fa" text NOT NULL,
	"direction" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feature_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_fa" text NOT NULL,
	"value_type" text DEFAULT 'BOOLEAN' NOT NULL,
	"options_json" jsonb,
	"applies_to_categories_json" jsonb DEFAULT '[]'::jsonb,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "locations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"slug" text NOT NULL,
	"name_fa" text NOT NULL,
	"kind" "location_kind" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_types" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_fa" text NOT NULL,
	"category" text NOT NULL,
	"dynamic_fields_schema_json" jsonb DEFAULT '{}'::jsonb,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agency_customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"linked_user_id" uuid,
	"full_name" text NOT NULL,
	"phone" text NOT NULL,
	"source" "customer_source" DEFAULT 'WALK_IN' NOT NULL,
	"desired_deal_type_id" uuid,
	"desired_property_type_id" uuid,
	"desired_location_ids_json" jsonb DEFAULT '[]'::jsonb,
	"min_budget_toman" bigint,
	"max_budget_toman" bigint,
	"min_rent_toman" bigint,
	"max_rent_toman" bigint,
	"min_area_sqm" integer,
	"max_area_sqm" integer,
	"required_features_json" jsonb DEFAULT '{}'::jsonb,
	"follow_up_status" text DEFAULT 'NEW' NOT NULL,
	"responsible_member_id" uuid,
	"internal_notes" text,
	"sms_opt_out" boolean DEFAULT false NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_agency_customers_agency_id" UNIQUE("agency_id","id")
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid,
	"owner_user_id" uuid,
	"visibility" "document_visibility" DEFAULT 'PRIVATE_RESTRICTED' NOT NULL,
	"category" text NOT NULL,
	"storage_key" text NOT NULL,
	"original_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" text NOT NULL,
	"uploaded_by_user_id" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listing_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_fa" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"file_code" text NOT NULL,
	"deal_type_id" uuid NOT NULL,
	"source_id" uuid,
	"external_ref" text,
	"status" "listing_status" DEFAULT 'ACTIVE' NOT NULL,
	"price_total_toman" bigint,
	"price_per_sqm_toman" bigint,
	"deposit_toman" bigint,
	"monthly_rent_toman" bigint,
	"payment_terms" text,
	"description" text,
	"internal_notes" text,
	"responsible_member_id" uuid,
	"is_active" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_listings_agency_id" UNIQUE("agency_id","id")
);
--> statement-breakpoint
CREATE TABLE "properties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"property_type_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"title" text NOT NULL,
	"area_sqm" integer,
	"land_area_sqm" integer,
	"frontage_meters" double precision,
	"rooms" integer,
	"floor_number" integer,
	"total_floors" integer,
	"build_year_jalali" integer,
	"zoning_status" text,
	"deed_status" text,
	"deed_number_encrypted" text,
	"exact_address_encrypted" text,
	"latitude" double precision,
	"longitude" double precision,
	"extra_specs_json" jsonb DEFAULT '{}'::jsonb,
	"created_by_user_id" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_properties_agency_id" UNIQUE("agency_id","id")
);
--> statement-breakpoint
CREATE TABLE "property_features" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"feature_id" uuid NOT NULL,
	"value_text" text,
	"value_bool" boolean,
	"value_number" double precision
);
--> statement-breakpoint
CREATE TABLE "property_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_cover" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "property_owners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"property_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"phone_encrypted" text NOT NULL,
	"national_id_encrypted" text,
	"ownership_share_pct" double precision,
	"notes_internal" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agency_request_cases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"agency_id" uuid NOT NULL,
	"customer_user_id" uuid NOT NULL,
	"status" "case_status" DEFAULT 'PENDING_OFFICE_RESPONSE' NOT NULL,
	"request_received_at" timestamp with time zone NOT NULL,
	"response_deadline_at" timestamp with time zone NOT NULL,
	"office_responded_at" timestamp with time zone,
	"office_response_status" "office_response_status" DEFAULT 'PENDING' NOT NULL,
	"office_response_by_user_id" uuid,
	"rejection_reason" text,
	"pre_sla_warning_sent_at" timestamp with time zone,
	"selected_duration" "handling_duration_code" NOT NULL,
	"handling_started_at" timestamp with time zone,
	"handling_expires_at" timestamp with time zone,
	"reminder_sent_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"transferred_at" timestamp with time zone,
	"operational_access_revoked_at" timestamp with time zone,
	"allowed_sections_json" jsonb,
	"allowed_document_ids_json" jsonb,
	"previous_case_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_cases_agency_id" UNIQUE("agency_id","id")
);
--> statement-breakpoint
CREATE TABLE "case_transfer_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"from_case_id" uuid NOT NULL,
	"to_case_id" uuid NOT NULL,
	"from_agency_id" uuid NOT NULL,
	"to_agency_id" uuid NOT NULL,
	"initiated_by_user_id" uuid NOT NULL,
	"reason" text,
	"selective_transfer_enabled_at_time" boolean NOT NULL,
	"transferred_sections_json" jsonb NOT NULL,
	"transferred_document_ids_json" jsonb NOT NULL,
	"consent_confirmed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public_request_criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"location_ids_json" jsonb DEFAULT '[]'::jsonb,
	"min_budget_toman" bigint,
	"max_budget_toman" bigint,
	"min_rent_toman" bigint,
	"max_rent_toman" bigint,
	"min_area_sqm" integer,
	"max_area_sqm" integer,
	"min_rooms" integer,
	"features_json" jsonb DEFAULT '{}'::jsonb
);
--> statement-breakpoint
CREATE TABLE "public_request_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"section_key" text DEFAULT 'ATTACHMENTS' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_user_id" uuid NOT NULL,
	"tracking_code" text NOT NULL,
	"kind" "request_kind" NOT NULL,
	"deal_type_id" uuid NOT NULL,
	"property_type_id" uuid NOT NULL,
	"location_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"area_sqm" integer,
	"price_total_toman" bigint,
	"deposit_toman" bigint,
	"monthly_rent_toman" bigint,
	"deed_status" text,
	"exact_address_encrypted" text,
	"owner_contact_encrypted" text,
	"payload_json" jsonb DEFAULT '{}'::jsonb,
	"origin_agency_slug" text,
	"selected_duration" "handling_duration_code" NOT NULL,
	"consent_accepted_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assignment_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"from_member_id" uuid,
	"to_member_id" uuid,
	"action_by_user_id" uuid NOT NULL,
	"action_type" text NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"case_id" uuid NOT NULL,
	"assigned_to_member_id" uuid NOT NULL,
	"assigned_to_user_id" uuid NOT NULL,
	"assigned_by_user_id" uuid NOT NULL,
	"follow_up_due_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "follow_ups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"case_id" uuid,
	"customer_id" uuid,
	"assigned_member_id" uuid NOT NULL,
	"title" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	"outcome" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "interactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"case_id" uuid,
	"customer_id" uuid,
	"listing_id" uuid,
	"type" "interaction_type" NOT NULL,
	"summary" text NOT NULL,
	"outcome" text,
	"is_visible_to_customer" boolean DEFAULT false NOT NULL,
	"next_follow_up_at" timestamp with time zone,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"listing_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"score" integer NOT NULL,
	"breakdown_json" jsonb DEFAULT '{}'::jsonb,
	"status" text DEFAULT 'SUGGESTED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"case_id" uuid,
	"listing_id" uuid,
	"customer_id" uuid,
	"member_id" uuid NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'SCHEDULED' NOT NULL,
	"result_summary" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "agency_expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"category" text NOT NULL,
	"amount_toman" bigint NOT NULL,
	"spent_at" timestamp with time zone NOT NULL,
	"description" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "commission_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"rate_bps" integer,
	"amount_toman" bigint NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"agreement_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"subscription_id" uuid,
	"amount_toman" bigint NOT NULL,
	"gateway" text,
	"reference_code" text,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name_fa" text NOT NULL,
	"price_monthly_toman" bigint DEFAULT 0 NOT NULL,
	"limits_json" jsonb DEFAULT '{}'::jsonb,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"status" text DEFAULT 'ACTIVE' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"case_id" uuid,
	"listing_id" uuid,
	"deal_amount_toman" bigint NOT NULL,
	"contract_date" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'COMPLETED' NOT NULL,
	"notes" text,
	"created_by_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"agency_id" uuid,
	"kind" text NOT NULL,
	"title_fa" text NOT NULL,
	"body_fa" text NOT NULL,
	"meta_json" jsonb DEFAULT '{}'::jsonb,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sms_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid NOT NULL,
	"created_by_user_id" uuid NOT NULL,
	"sender_number" text,
	"message_text" text NOT NULL,
	"selected_listing_ids_json" jsonb DEFAULT '[]'::jsonb,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"estimated_segments" integer DEFAULT 0 NOT NULL,
	"estimated_cost_rial" bigint DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'QUEUED' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sms_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"agency_id" uuid,
	"batch_id" uuid,
	"recipient_user_id" uuid,
	"recipient_phone" text NOT NULL,
	"sender_number" text,
	"event_code" text NOT NULL,
	"provider" text DEFAULT 'melipayamak' NOT NULL,
	"provider_rec_id" text,
	"provider_status_code" text,
	"body_text" text,
	"segments" integer DEFAULT 1 NOT NULL,
	"cost_rial" bigint DEFAULT 0 NOT NULL,
	"dedup_key" text,
	"status" "sms_message_status" DEFAULT 'QUEUED' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_retry_at" timestamp with time zone,
	"sent_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sms_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_code" text NOT NULL,
	"name_fa" text NOT NULL,
	"melipayamak_body_id" text,
	"body_preview_fa" text NOT NULL,
	"param_order_json" jsonb DEFAULT '[]'::jsonb,
	"is_system" boolean DEFAULT true NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"agency_id" uuid,
	"resource_type" text NOT NULL,
	"resource_id" text NOT NULL,
	"is_break_glass" boolean DEFAULT false NOT NULL,
	"justification" text,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"agency_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"reason" text,
	"diff_json" jsonb DEFAULT '{}'::jsonb,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consent_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"agency_id" uuid,
	"phone" text,
	"consent_type" text NOT NULL,
	"granted" boolean NOT NULL,
	"policy_version" text DEFAULT 'v1' NOT NULL,
	"meta_json" jsonb DEFAULT '{}'::jsonb,
	"ip_address" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "file_access_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"agency_id" uuid,
	"user_id" uuid,
	"can_download" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"granted_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "system_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value_json" jsonb NOT NULL,
	"description" text,
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agencies" ADD CONSTRAINT "agencies_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_members" ADD CONSTRAINT "agency_members_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_members" ADD CONSTRAINT "agency_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_members" ADD CONSTRAINT "agency_members_deactivated_by_user_id_users_id_fk" FOREIGN KEY ("deactivated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_settings" ADD CONSTRAINT "agency_settings_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_granted_by_user_id_users_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_customers" ADD CONSTRAINT "agency_customers_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_customers" ADD CONSTRAINT "agency_customers_linked_user_id_users_id_fk" FOREIGN KEY ("linked_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_customers" ADD CONSTRAINT "agency_customers_desired_deal_type_id_deal_types_id_fk" FOREIGN KEY ("desired_deal_type_id") REFERENCES "public"."deal_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_customers" ADD CONSTRAINT "agency_customers_desired_property_type_id_property_types_id_fk" FOREIGN KEY ("desired_property_type_id") REFERENCES "public"."property_types"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_customers" ADD CONSTRAINT "fk_agency_customers_member_same_agency" FOREIGN KEY ("agency_id","responsible_member_id") REFERENCES "public"."agency_members"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_user_id_users_id_fk" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_deal_type_id_deal_types_id_fk" FOREIGN KEY ("deal_type_id") REFERENCES "public"."deal_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "listings_source_id_listing_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."listing_sources"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "fk_listings_property_same_agency" FOREIGN KEY ("agency_id","property_id") REFERENCES "public"."properties"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "listings" ADD CONSTRAINT "fk_listings_member_same_agency" FOREIGN KEY ("agency_id","responsible_member_id") REFERENCES "public"."agency_members"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_property_type_id_property_types_id_fk" FOREIGN KEY ("property_type_id") REFERENCES "public"."property_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "properties" ADD CONSTRAINT "properties_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_features" ADD CONSTRAINT "property_features_feature_id_feature_definitions_id_fk" FOREIGN KEY ("feature_id") REFERENCES "public"."feature_definitions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_features" ADD CONSTRAINT "fk_property_features_property_same_agency" FOREIGN KEY ("agency_id","property_id") REFERENCES "public"."properties"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_images" ADD CONSTRAINT "property_images_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_images" ADD CONSTRAINT "fk_property_images_property_same_agency" FOREIGN KEY ("agency_id","property_id") REFERENCES "public"."properties"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "property_owners" ADD CONSTRAINT "fk_property_owners_property_same_agency" FOREIGN KEY ("agency_id","property_id") REFERENCES "public"."properties"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD CONSTRAINT "agency_request_cases_request_id_public_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."public_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD CONSTRAINT "agency_request_cases_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD CONSTRAINT "agency_request_cases_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_request_cases" ADD CONSTRAINT "agency_request_cases_office_response_by_user_id_users_id_fk" FOREIGN KEY ("office_response_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_transfer_history" ADD CONSTRAINT "case_transfer_history_request_id_public_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."public_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_transfer_history" ADD CONSTRAINT "case_transfer_history_from_case_id_agency_request_cases_id_fk" FOREIGN KEY ("from_case_id") REFERENCES "public"."agency_request_cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_transfer_history" ADD CONSTRAINT "case_transfer_history_to_case_id_agency_request_cases_id_fk" FOREIGN KEY ("to_case_id") REFERENCES "public"."agency_request_cases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_transfer_history" ADD CONSTRAINT "case_transfer_history_from_agency_id_agencies_id_fk" FOREIGN KEY ("from_agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_transfer_history" ADD CONSTRAINT "case_transfer_history_to_agency_id_agencies_id_fk" FOREIGN KEY ("to_agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_transfer_history" ADD CONSTRAINT "case_transfer_history_initiated_by_user_id_users_id_fk" FOREIGN KEY ("initiated_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_request_criteria" ADD CONSTRAINT "public_request_criteria_request_id_public_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."public_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_request_documents" ADD CONSTRAINT "public_request_documents_request_id_public_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."public_requests"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_request_documents" ADD CONSTRAINT "public_request_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_requests" ADD CONSTRAINT "public_requests_customer_user_id_users_id_fk" FOREIGN KEY ("customer_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_requests" ADD CONSTRAINT "public_requests_deal_type_id_deal_types_id_fk" FOREIGN KEY ("deal_type_id") REFERENCES "public"."deal_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_requests" ADD CONSTRAINT "public_requests_property_type_id_property_types_id_fk" FOREIGN KEY ("property_type_id") REFERENCES "public"."property_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_requests" ADD CONSTRAINT "public_requests_location_id_locations_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_history" ADD CONSTRAINT "assignment_history_action_by_user_id_users_id_fk" FOREIGN KEY ("action_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_history" ADD CONSTRAINT "fk_assign_history_case_same_agency" FOREIGN KEY ("agency_id","case_id") REFERENCES "public"."agency_request_cases"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_to_user_id_users_id_fk" FOREIGN KEY ("assigned_to_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_assigned_by_user_id_users_id_fk" FOREIGN KEY ("assigned_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "fk_assignments_case_same_agency" FOREIGN KEY ("agency_id","case_id") REFERENCES "public"."agency_request_cases"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "fk_assignments_member_same_agency" FOREIGN KEY ("agency_id","assigned_to_member_id") REFERENCES "public"."agency_members"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "fk_follow_ups_member_same_agency" FOREIGN KEY ("agency_id","assigned_member_id") REFERENCES "public"."agency_members"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "fk_matches_listing_same_agency" FOREIGN KEY ("agency_id","listing_id") REFERENCES "public"."listings"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "fk_matches_customer_same_agency" FOREIGN KEY ("agency_id","customer_id") REFERENCES "public"."agency_customers"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "visits_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visits" ADD CONSTRAINT "fk_visits_member_same_agency" FOREIGN KEY ("agency_id","member_id") REFERENCES "public"."agency_members"("agency_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_expenses" ADD CONSTRAINT "agency_expenses_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agency_expenses" ADD CONSTRAINT "agency_expenses_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_records" ADD CONSTRAINT "commission_records_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commission_records" ADD CONSTRAINT "commission_records_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_case_id_agency_request_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."agency_request_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_batches" ADD CONSTRAINT "sms_batches_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_batches" ADD CONSTRAINT "sms_batches_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_batch_id_sms_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."sms_batches"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_messages" ADD CONSTRAINT "sms_messages_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sms_templates" ADD CONSTRAINT "sms_templates_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_logs" ADD CONSTRAINT "access_logs_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_records" ADD CONSTRAINT "consent_records_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_access_permissions" ADD CONSTRAINT "file_access_permissions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_access_permissions" ADD CONSTRAINT "file_access_permissions_agency_id_agencies_id_fk" FOREIGN KEY ("agency_id") REFERENCES "public"."agencies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_access_permissions" ADD CONSTRAINT "file_access_permissions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "file_access_permissions" ADD CONSTRAINT "file_access_permissions_granted_by_user_id_users_id_fk" FOREIGN KEY ("granted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_agencies_slug" ON "agencies" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_agencies_public" ON "agencies" USING btree ("status","is_published_publicly");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_agency_members_agency_user" ON "agency_members" USING btree ("agency_id","user_id");--> statement-breakpoint
CREATE INDEX "idx_agency_members_user" ON "agency_members" USING btree ("user_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_otp_phone_created" ON "otp_codes" USING btree ("phone","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_roles_code" ON "roles" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sessions_token_hash" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "idx_sessions_user" ON "sessions" USING btree ("user_id","revoked_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_users_phone" ON "users" USING btree ("phone");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_deal_types_code" ON "deal_types" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_feature_definitions_code" ON "feature_definitions" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_locations_slug" ON "locations" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "idx_locations_parent" ON "locations" USING btree ("parent_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_property_types_code" ON "property_types" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_agency_customers_agency_phone" ON "agency_customers" USING btree ("agency_id","phone");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_documents_storage_key" ON "documents" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "idx_documents_agency" ON "documents" USING btree ("agency_id","visibility");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_listing_sources_code" ON "listing_sources" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_listings_agency_file_code" ON "listings" USING btree ("agency_id","file_code");--> statement-breakpoint
CREATE INDEX "idx_listings_agency_status_deal" ON "listings" USING btree ("agency_id","status","deal_type_id");--> statement-breakpoint
CREATE INDEX "idx_properties_agency_loc_type" ON "properties" USING btree ("agency_id","location_id","property_type_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_property_feature" ON "property_features" USING btree ("property_id","feature_id");--> statement-breakpoint
CREATE INDEX "idx_property_images_prop" ON "property_images" USING btree ("agency_id","property_id");--> statement-breakpoint
CREATE INDEX "idx_property_owners_prop" ON "property_owners" USING btree ("agency_id","property_id");--> statement-breakpoint
CREATE INDEX "idx_cases_agency_status" ON "agency_request_cases" USING btree ("agency_id","status");--> statement-breakpoint
CREATE INDEX "idx_cases_sla_due" ON "agency_request_cases" USING btree ("status","response_deadline_at");--> statement-breakpoint
CREATE INDEX "idx_cases_handling_due" ON "agency_request_cases" USING btree ("status","handling_expires_at");--> statement-breakpoint
CREATE INDEX "idx_cases_customer" ON "agency_request_cases" USING btree ("customer_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_transfer_history_request" ON "case_transfer_history" USING btree ("request_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_request_criteria_request" ON "public_request_criteria" USING btree ("request_id");--> statement-breakpoint
CREATE INDEX "idx_request_docs_request" ON "public_request_documents" USING btree ("request_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_public_requests_tracking" ON "public_requests" USING btree ("tracking_code");--> statement-breakpoint
CREATE INDEX "idx_public_requests_customer" ON "public_requests" USING btree ("customer_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_assign_history_case" ON "assignment_history" USING btree ("agency_id","case_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_assignments_active_user" ON "assignments" USING btree ("agency_id","assigned_to_user_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_assignments_case" ON "assignments" USING btree ("agency_id","case_id","is_active");--> statement-breakpoint
CREATE INDEX "idx_follow_ups_due" ON "follow_ups" USING btree ("agency_id","assigned_member_id","due_at");--> statement-breakpoint
CREATE INDEX "idx_interactions_case" ON "interactions" USING btree ("agency_id","case_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_matches_pair" ON "matches" USING btree ("agency_id","listing_id","customer_id");--> statement-breakpoint
CREATE INDEX "idx_visits_schedule" ON "visits" USING btree ("agency_id","scheduled_at");--> statement-breakpoint
CREATE INDEX "idx_expenses_agency_date" ON "agency_expenses" USING btree ("agency_id","spent_at");--> statement-breakpoint
CREATE INDEX "idx_commissions_agency_tx" ON "commission_records" USING btree ("agency_id","transaction_id");--> statement-breakpoint
CREATE INDEX "idx_payments_agency" ON "payments" USING btree ("agency_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_plans_code" ON "plans" USING btree ("code");--> statement-breakpoint
CREATE INDEX "idx_subscriptions_agency" ON "subscriptions" USING btree ("agency_id","status");--> statement-breakpoint
CREATE INDEX "idx_transactions_agency" ON "transactions" USING btree ("agency_id","contract_date");--> statement-breakpoint
CREATE INDEX "idx_notifications_user_read" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "idx_sms_batches_agency" ON "sms_batches" USING btree ("agency_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sms_messages_dedup" ON "sms_messages" USING btree ("dedup_key");--> statement-breakpoint
CREATE INDEX "idx_sms_messages_queue" ON "sms_messages" USING btree ("status","next_retry_at");--> statement-breakpoint
CREATE INDEX "idx_sms_messages_agency" ON "sms_messages" USING btree ("agency_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_sms_messages_rec_id" ON "sms_messages" USING btree ("provider_rec_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sms_templates_event_code" ON "sms_templates" USING btree ("event_code");--> statement-breakpoint
CREATE INDEX "idx_access_logs_resource" ON "access_logs" USING btree ("resource_type","resource_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_agency_time" ON "audit_logs" USING btree ("agency_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_audit_logs_actor_time" ON "audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_consent_phone_type" ON "consent_records" USING btree ("phone","consent_type","recorded_at");--> statement-breakpoint
CREATE INDEX "idx_file_perms_doc_user" ON "file_access_permissions" USING btree ("document_id","user_id","revoked_at");
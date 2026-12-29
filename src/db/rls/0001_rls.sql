-- Aliabad Melk — Row-Level Security (RLS) & Strict Multi-Tenant Isolation
-- Safe to re-run (idempotent). Execute as migrator/superuser after Drizzle migrations.

-- 1. Helper functions (return NULL cleanly when session config is unset or empty)
CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_current_agency_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.agency_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_current_agency_role() RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.agency_role', true), '');
$$;

CREATE OR REPLACE FUNCTION app_is_central_admin() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.is_central_admin', true) = 'true', false);
$$;

CREATE OR REPLACE FUNCTION app_is_system_job() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.is_system_job', true) = 'true', false);
$$;

CREATE OR REPLACE FUNCTION app_is_break_glass() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(current_setting('app.is_break_glass', true) = 'true', false);
$$;

CREATE OR REPLACE FUNCTION app_is_central_default_agency(target_agency_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(
    (SELECT is_central_default FROM agencies WHERE id = target_agency_id),
    false
  );
$$;

-- Helper: true when caller has manager-level operational scope on target agency
CREATE OR REPLACE FUNCTION app_can_manage_agency(target_agency_id uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app_is_system_job()
    OR (
      target_agency_id = app_current_agency_id()
      AND app_current_agency_role() = 'AGENCY_MANAGER'
    )
    OR (
      app_is_central_admin()
      AND app_is_central_default_agency(target_agency_id)
    );
$$;

-- Helper: true when caller may read agency-level CRM tables (Break-glass allowed ONLY for audited reads)
CREATE OR REPLACE FUNCTION app_can_read_agency(target_agency_id uuid) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT app_can_manage_agency(target_agency_id)
    OR (app_is_central_admin() AND app_is_break_glass());
$$;

-- 2. Enable & force RLS on all tenant-owned, case, and operational tables
ALTER TABLE properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE properties FORCE ROW LEVEL SECURITY;

ALTER TABLE property_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_owners FORCE ROW LEVEL SECURITY;

ALTER TABLE property_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_features FORCE ROW LEVEL SECURITY;

ALTER TABLE property_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE property_images FORCE ROW LEVEL SECURITY;

ALTER TABLE listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE listings FORCE ROW LEVEL SECURITY;

ALTER TABLE agency_customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_customers FORCE ROW LEVEL SECURITY;

ALTER TABLE agency_request_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_request_cases FORCE ROW LEVEL SECURITY;

ALTER TABLE case_transfer_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_transfer_history FORCE ROW LEVEL SECURITY;

ALTER TABLE matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches FORCE ROW LEVEL SECURITY;

ALTER TABLE assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignments FORCE ROW LEVEL SECURITY;

ALTER TABLE assignment_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE assignment_history FORCE ROW LEVEL SECURITY;

ALTER TABLE follow_ups ENABLE ROW LEVEL SECURITY;
ALTER TABLE follow_ups FORCE ROW LEVEL SECURITY;

ALTER TABLE visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE visits FORCE ROW LEVEL SECURITY;

ALTER TABLE interactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE interactions FORCE ROW LEVEL SECURITY;

ALTER TABLE transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE transactions FORCE ROW LEVEL SECURITY;

ALTER TABLE commission_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE commission_records FORCE ROW LEVEL SECURITY;

ALTER TABLE agency_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_expenses FORCE ROW LEVEL SECURITY;

ALTER TABLE sms_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_batches FORCE ROW LEVEL SECURITY;

ALTER TABLE sms_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_messages FORCE ROW LEVEL SECURITY;

ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents FORCE ROW LEVEL SECURITY;

-- 3. Strict tenant-only CRM policies (Agency Manager + central default; Agents CANNOT browse office banks!)
DO $$
DECLARE
  tbl text;
  strict_manager_tables text[] := ARRAY[
    'properties',
    'property_owners',
    'property_features',
    'property_images',
    'listings',
    'agency_customers',
    'matches',
    'transactions',
    'commission_records',
    'agency_expenses',
    'sms_batches'
  ];
BEGIN
  FOREACH tbl IN ARRAY strict_manager_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select_policy ON %I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_insert_policy ON %I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_update_policy ON %I', tbl, tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_delete_policy ON %I', tbl, tbl);

    EXECUTE format(
      'CREATE POLICY %I_select_policy ON %I FOR SELECT USING (app_can_read_agency(agency_id))',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_insert_policy ON %I FOR INSERT WITH CHECK (app_can_manage_agency(agency_id))',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_update_policy ON %I FOR UPDATE USING (app_can_manage_agency(agency_id)) WITH CHECK (app_can_manage_agency(agency_id))',
      tbl, tbl
    );
    EXECUTE format(
      'CREATE POLICY %I_delete_policy ON %I FOR DELETE USING (app_can_manage_agency(agency_id))',
      tbl, tbl
    );
  END LOOP;
END $$;

-- 4. Assignments (NO recursion: checks own agency_id / assigned_to_user_id directly)
DROP POLICY IF EXISTS assignments_select_policy ON assignments;
DROP POLICY IF EXISTS assignments_insert_policy ON assignments;
DROP POLICY IF EXISTS assignments_update_policy ON assignments;
DROP POLICY IF EXISTS assignments_delete_policy ON assignments;

CREATE POLICY assignments_select_policy ON assignments FOR SELECT USING (
  app_can_read_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND assigned_to_user_id = app_current_user_id()
  )
);
CREATE POLICY assignments_insert_policy ON assignments FOR INSERT WITH CHECK (
  app_can_manage_agency(agency_id)
);
CREATE POLICY assignments_update_policy ON assignments FOR UPDATE USING (
  app_can_manage_agency(agency_id)
) WITH CHECK (
  app_can_manage_agency(agency_id)
);
CREATE POLICY assignments_delete_policy ON assignments FOR DELETE USING (
  app_can_manage_agency(agency_id)
);

-- Assignment history: append-only for managers/system jobs; agents can view history only for their agency cases assigned to them
DROP POLICY IF EXISTS assignment_history_select_policy ON assignment_history;
DROP POLICY IF EXISTS assignment_history_insert_policy ON assignment_history;

CREATE POLICY assignment_history_select_policy ON assignment_history FOR SELECT USING (
  app_can_read_agency(agency_id)
);
CREATE POLICY assignment_history_insert_policy ON assignment_history FOR INSERT WITH CHECK (
  app_can_manage_agency(agency_id)
);

-- 5. Agency request cases: Manager (own agency), Agent (ONLY actively assigned cases), Customer (own cases), Central Admin (default agency or break-glass read)
DROP POLICY IF EXISTS cases_select_policy ON agency_request_cases;
DROP POLICY IF EXISTS cases_insert_policy ON agency_request_cases;
DROP POLICY IF EXISTS cases_update_policy ON agency_request_cases;

CREATE POLICY cases_select_policy ON agency_request_cases FOR SELECT USING (
  app_can_read_agency(agency_id)
  OR customer_user_id = app_current_user_id()
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.agency_id = agency_request_cases.agency_id
        AND a.case_id = agency_request_cases.id
        AND a.assigned_to_user_id = app_current_user_id()
        AND a.is_active = true
    )
  )
);

CREATE POLICY cases_insert_policy ON agency_request_cases FOR INSERT WITH CHECK (
  app_is_system_job()
  OR customer_user_id = app_current_user_id()
  OR app_can_manage_agency(agency_id)
);

-- Operational updates blocked when case access is revoked (EXPIRED / TRANSFERRED) unless customer/system job acts
CREATE POLICY cases_update_policy ON agency_request_cases FOR UPDATE USING (
  app_is_system_job()
  OR customer_user_id = app_current_user_id()
  OR (
    app_can_manage_agency(agency_id)
    AND operational_access_revoked_at IS NULL
  )
) WITH CHECK (
  app_is_system_job()
  OR customer_user_id = app_current_user_id()
  OR app_can_manage_agency(agency_id)
);

-- Case transfer history: visible to customer, either involved agency manager (for audit), central admin, or system job
DROP POLICY IF EXISTS transfer_history_select_policy ON case_transfer_history;
DROP POLICY IF EXISTS transfer_history_insert_policy ON case_transfer_history;

CREATE POLICY transfer_history_select_policy ON case_transfer_history FOR SELECT USING (
  app_is_system_job()
  OR app_is_central_admin()
  OR from_agency_id = app_current_agency_id()
  OR to_agency_id = app_current_agency_id()
  OR initiated_by_user_id = app_current_user_id()
);
CREATE POLICY transfer_history_insert_policy ON case_transfer_history FOR INSERT WITH CHECK (
  app_is_system_job()
  OR initiated_by_user_id = app_current_user_id()
);

-- 6. Agent-scoped activity tables (follow_ups, visits, interactions)
DROP POLICY IF EXISTS follow_ups_select_policy ON follow_ups;
DROP POLICY IF EXISTS follow_ups_insert_policy ON follow_ups;
DROP POLICY IF EXISTS follow_ups_update_policy ON follow_ups;

CREATE POLICY follow_ups_select_policy ON follow_ups FOR SELECT USING (
  app_can_read_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM agency_members m
      WHERE m.id = follow_ups.assigned_member_id
        AND m.agency_id = follow_ups.agency_id
        AND m.user_id = app_current_user_id()
        AND m.is_active = true
    )
  )
);
CREATE POLICY follow_ups_insert_policy ON follow_ups FOR INSERT WITH CHECK (
  app_can_manage_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.agency_id = follow_ups.agency_id
        AND a.case_id = follow_ups.case_id
        AND a.assigned_to_user_id = app_current_user_id()
        AND a.is_active = true
    )
  )
);
CREATE POLICY follow_ups_update_policy ON follow_ups FOR UPDATE USING (
  app_can_manage_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM agency_members m
      WHERE m.id = follow_ups.assigned_member_id
        AND m.agency_id = follow_ups.agency_id
        AND m.user_id = app_current_user_id()
        AND m.is_active = true
    )
  )
) WITH CHECK (
  app_can_manage_agency(agency_id)
  OR agency_id = app_current_agency_id()
);

DROP POLICY IF EXISTS visits_select_policy ON visits;
DROP POLICY IF EXISTS visits_insert_policy ON visits;
DROP POLICY IF EXISTS visits_update_policy ON visits;

CREATE POLICY visits_select_policy ON visits FOR SELECT USING (
  app_can_read_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM agency_members m
      WHERE m.id = visits.member_id
        AND m.agency_id = visits.agency_id
        AND m.user_id = app_current_user_id()
        AND m.is_active = true
    )
  )
);
CREATE POLICY visits_insert_policy ON visits FOR INSERT WITH CHECK (
  app_can_manage_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.agency_id = visits.agency_id
        AND a.case_id = visits.case_id
        AND a.assigned_to_user_id = app_current_user_id()
        AND a.is_active = true
    )
  )
);
CREATE POLICY visits_update_policy ON visits FOR UPDATE USING (
  app_can_manage_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM agency_members m
      WHERE m.id = visits.member_id
        AND m.agency_id = visits.agency_id
        AND m.user_id = app_current_user_id()
        AND m.is_active = true
    )
  )
) WITH CHECK (
  app_can_manage_agency(agency_id)
  OR agency_id = app_current_agency_id()
);

DROP POLICY IF EXISTS interactions_select_policy ON interactions;
DROP POLICY IF EXISTS interactions_insert_policy ON interactions;

CREATE POLICY interactions_select_policy ON interactions FOR SELECT USING (
  app_can_read_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.agency_id = interactions.agency_id
        AND a.case_id = interactions.case_id
        AND a.assigned_to_user_id = app_current_user_id()
        AND a.is_active = true
    )
  )
  OR (
    is_visible_to_customer = true
    AND EXISTS (
      SELECT 1 FROM agency_request_cases c
      WHERE c.id = interactions.case_id
        AND c.customer_user_id = app_current_user_id()
    )
  )
);
CREATE POLICY interactions_insert_policy ON interactions FOR INSERT WITH CHECK (
  app_can_manage_agency(agency_id)
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.agency_id = interactions.agency_id
        AND a.case_id = interactions.case_id
        AND a.assigned_to_user_id = app_current_user_id()
        AND a.is_active = true
    )
  )
);

-- 7. SMS messages (system messages have agency_id IS NULL -> visible only to system/central admin)
DROP POLICY IF EXISTS sms_messages_select_policy ON sms_messages;
DROP POLICY IF EXISTS sms_messages_insert_policy ON sms_messages;
DROP POLICY IF EXISTS sms_messages_update_policy ON sms_messages;

CREATE POLICY sms_messages_select_policy ON sms_messages FOR SELECT USING (
  app_is_system_job()
  OR app_is_central_admin()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
);
CREATE POLICY sms_messages_insert_policy ON sms_messages FOR INSERT WITH CHECK (
  app_is_system_job()
  OR app_is_central_admin()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
);
CREATE POLICY sms_messages_update_policy ON sms_messages FOR UPDATE USING (
  app_is_system_job()
) WITH CHECK (
  app_is_system_job()
);

-- 8. Documents (private docs visible only to owner, owning agency manager, explicit permission, central break-glass, or system job)
DROP POLICY IF EXISTS documents_select_policy ON documents;
DROP POLICY IF EXISTS documents_insert_policy ON documents;

CREATE POLICY documents_select_policy ON documents FOR SELECT USING (
  app_is_system_job()
  OR visibility = 'PUBLIC_SAFE'
  OR owner_user_id = app_current_user_id()
  OR (agency_id IS NOT NULL AND app_can_read_agency(agency_id))
  OR EXISTS (
    SELECT 1 FROM file_access_permissions fap
    WHERE fap.document_id = documents.id
      AND fap.revoked_at IS NULL
      AND (fap.expires_at IS NULL OR fap.expires_at > now())
      AND (
        fap.user_id = app_current_user_id()
        OR (fap.agency_id IS NOT NULL AND app_can_manage_agency(fap.agency_id))
      )
  )
);
CREATE POLICY documents_insert_policy ON documents FOR INSERT WITH CHECK (
  app_is_system_job()
  OR app_is_central_admin()
  OR uploaded_by_user_id = app_current_user_id()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
);

-- 9. v2 Workflow & Location Governance RLS
ALTER TABLE location_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE location_requests FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS location_requests_select_policy ON location_requests;
DROP POLICY IF EXISTS location_requests_insert_policy ON location_requests;
DROP POLICY IF EXISTS location_requests_update_policy ON location_requests;

CREATE POLICY location_requests_select_policy ON location_requests FOR SELECT USING (
  app_is_system_job()
  OR app_is_central_admin()
  OR requested_by_user_id = app_current_user_id()
);
CREATE POLICY location_requests_insert_policy ON location_requests FOR INSERT WITH CHECK (
  app_is_system_job()
  OR requested_by_user_id = app_current_user_id()
);
CREATE POLICY location_requests_update_policy ON location_requests FOR UPDATE USING (
  app_is_system_job()
  OR app_is_central_admin()
) WITH CHECK (
  app_is_system_job()
  OR app_is_central_admin()
);

ALTER TABLE record_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE record_locations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS record_locations_select_policy ON record_locations;
DROP POLICY IF EXISTS record_locations_insert_policy ON record_locations;
DROP POLICY IF EXISTS record_locations_delete_policy ON record_locations;

CREATE POLICY record_locations_select_policy ON record_locations FOR SELECT USING (
  app_is_system_job()
  OR app_is_central_admin()
  OR EXISTS (
    SELECT 1 FROM public_requests r
    WHERE r.id = record_locations.request_id
      AND r.customer_user_id = app_current_user_id()
  )
  OR EXISTS (
    SELECT 1 FROM agency_request_cases c
    WHERE c.request_id = record_locations.request_id
      AND (
        app_can_read_agency(c.agency_id)
        OR (
          c.agency_id = app_current_agency_id()
          AND app_current_agency_role() = 'AGENT'
          AND EXISTS (
            SELECT 1 FROM assignments a
            WHERE a.agency_id = c.agency_id
              AND a.case_id = c.id
              AND a.assigned_to_user_id = app_current_user_id()
              AND a.is_active = true
          )
        )
      )
  )
);
CREATE POLICY record_locations_insert_policy ON record_locations FOR INSERT WITH CHECK (
  app_is_system_job()
  OR EXISTS (
    SELECT 1 FROM public_requests r
    WHERE r.id = record_locations.request_id
      AND r.customer_user_id = app_current_user_id()
  )
);
CREATE POLICY record_locations_delete_policy ON record_locations FOR DELETE USING (
  app_is_system_job()
  OR EXISTS (
    SELECT 1 FROM public_requests r
    WHERE r.id = record_locations.request_id
      AND r.customer_user_id = app_current_user_id()
      AND r.is_draft = true
  )
);

ALTER TABLE record_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE record_versions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS record_versions_select_policy ON record_versions;
DROP POLICY IF EXISTS record_versions_insert_policy ON record_versions;
DROP POLICY IF EXISTS record_versions_update_policy ON record_versions;

CREATE POLICY record_versions_select_policy ON record_versions FOR SELECT USING (
  app_is_system_job()
  OR customer_user_id = app_current_user_id()
  OR (agency_id IS NOT NULL AND app_can_read_agency(agency_id))
  OR (
    agency_id = app_current_agency_id()
    AND app_current_agency_role() = 'AGENT'
    AND is_current = true
    AND status = 'APPROVED'
    AND EXISTS (
      SELECT 1 FROM assignments a
      WHERE a.agency_id = record_versions.agency_id
        AND a.case_id = record_versions.case_id
        AND a.assigned_to_user_id = app_current_user_id()
        AND a.is_active = true
    )
  )
);
CREATE POLICY record_versions_insert_policy ON record_versions FOR INSERT WITH CHECK (
  app_is_system_job()
  OR customer_user_id = app_current_user_id()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
);
CREATE POLICY record_versions_update_policy ON record_versions FOR UPDATE USING (
  app_is_system_job()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
  OR (customer_user_id = app_current_user_id() AND status = 'DRAFT')
) WITH CHECK (
  app_is_system_job()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
  OR customer_user_id = app_current_user_id()
);

ALTER TABLE review_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_actions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS review_actions_select_policy ON review_actions;
DROP POLICY IF EXISTS review_actions_insert_policy ON review_actions;

CREATE POLICY review_actions_select_policy ON review_actions FOR SELECT USING (
  app_is_system_job()
  OR app_is_central_admin()
  OR (agency_id IS NOT NULL AND app_can_read_agency(agency_id))
  OR EXISTS (
    SELECT 1 FROM public_requests r
    WHERE r.id = review_actions.request_id
      AND r.customer_user_id = app_current_user_id()
  )
);
CREATE POLICY review_actions_insert_policy ON review_actions FOR INSERT WITH CHECK (
  app_is_system_job()
  OR app_is_central_admin()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
  OR EXISTS (
    SELECT 1 FROM public_requests r
    WHERE r.id = review_actions.request_id
      AND r.customer_user_id = app_current_user_id()
  )
);

-- Notifications: strict per-user read/update isolation
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_select_policy ON notifications;
DROP POLICY IF EXISTS notifications_insert_policy ON notifications;
DROP POLICY IF EXISTS notifications_update_policy ON notifications;

CREATE POLICY notifications_select_policy ON notifications FOR SELECT USING (
  app_is_system_job()
  OR app_is_central_admin()
  OR user_id = app_current_user_id()
);
CREATE POLICY notifications_insert_policy ON notifications FOR INSERT WITH CHECK (
  app_is_system_job()
  OR app_is_central_admin()
  OR user_id = app_current_user_id()
  OR (agency_id IS NOT NULL AND app_can_manage_agency(agency_id))
);
CREATE POLICY notifications_update_policy ON notifications FOR UPDATE USING (
  app_is_system_job()
  OR user_id = app_current_user_id()
) WITH CHECK (
  app_is_system_job()
  OR user_id = app_current_user_id()
);

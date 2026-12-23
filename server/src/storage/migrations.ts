export interface Migration {
  readonly version: string;
  readonly statements: readonly string[];
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: '0001_initial_storage',
    statements: [
      `CREATE OR REPLACE FUNCTION valid_charge_sheet_list(
         items text[],
         min_items integer,
         max_items integer,
         max_item_length integer
       ) RETURNS boolean
       LANGUAGE sql IMMUTABLE AS $$
         SELECT COALESCE(
           items IS NOT NULL
           AND cardinality(items) BETWEEN min_items AND max_items
           AND NOT EXISTS (
             SELECT 1 FROM unnest(items) AS item
             WHERE item IS NULL
                OR char_length(item) < 1
                OR char_length(item) > max_item_length
                OR btrim(item, E' \\t\\n\\r\\f\\v') = ''
           ),
           false
         );
       $$`,
      `CREATE TABLE charge_sheets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        case_id text NOT NULL CONSTRAINT charge_sheets_case_id_valid CHECK (char_length(case_id) BETWEEN 1 AND 64 AND btrim(case_id) <> ''),
        title text NOT NULL CONSTRAINT charge_sheets_title_valid CHECK (char_length(title) BETWEEN 1 AND 200 AND btrim(title) <> ''),
        source text NOT NULL CONSTRAINT charge_sheets_source_valid CHECK (char_length(source) BETWEEN 1 AND 300 AND btrim(source) <> ''),
        defendant text NOT NULL CONSTRAINT charge_sheets_defendant_valid CHECK (char_length(defendant) BETWEEN 1 AND 150 AND btrim(defendant) <> ''),
        affected_party text NOT NULL CONSTRAINT charge_sheets_affected_party_valid CHECK (char_length(affected_party) BETWEEN 1 AND 150 AND btrim(affected_party) <> ''),
        act text NOT NULL CONSTRAINT charge_sheets_act_valid CHECK (char_length(act) BETWEEN 1 AND 2000 AND btrim(act) <> ''),
        question text NOT NULL CONSTRAINT charge_sheets_question_valid CHECK (char_length(question) BETWEEN 1 AND 1000 AND btrim(question) <> ''),
        allowed_verdicts text[] NOT NULL CONSTRAINT charge_sheets_allowed_verdicts_valid CHECK (
          cardinality(allowed_verdicts) = 2
          AND allowed_verdicts <@ ARRAY['JUSTIFIED', 'NOT JUSTIFIED']::text[]
          AND allowed_verdicts @> ARRAY['JUSTIFIED', 'NOT JUSTIFIED']::text[]
        ),
        judgment_type text NOT NULL CONSTRAINT charge_sheets_judgment_type_valid CHECK (char_length(judgment_type) BETWEEN 1 AND 1000 AND btrim(judgment_type) <> ''),
        agreed_facts text[] NOT NULL CONSTRAINT charge_sheets_agreed_facts_valid CHECK (valid_charge_sheet_list(agreed_facts, 1, 20, 1000)),
        open_questions text[] NOT NULL CONSTRAINT charge_sheets_open_questions_valid CHECK (valid_charge_sheet_list(open_questions, 1, 20, 1000)),
        note_to_judges text NOT NULL CONSTRAINT charge_sheets_note_to_judges_valid CHECK (char_length(note_to_judges) BETWEEN 1 AND 2000 AND btrim(note_to_judges) <> ''),
        evidence_rules text[] NOT NULL CONSTRAINT charge_sheets_evidence_rules_valid CHECK (valid_charge_sheet_list(evidence_rules, 1, 15, 1000)),
        exclusions text[] NOT NULL CONSTRAINT charge_sheets_exclusions_valid CHECK (valid_charge_sheet_list(exclusions, 1, 15, 1000)),
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE OR REPLACE FUNCTION reject_charge_sheet_change() RETURNS trigger
       LANGUAGE plpgsql AS $$
       BEGIN
         RAISE EXCEPTION 'Charge sheets cannot be changed after they are saved.'
           USING ERRCODE = '23514', CONSTRAINT = 'charge_sheets_immutable';
       END;
       $$`,
      `CREATE TRIGGER charge_sheets_immutable
       BEFORE UPDATE OR DELETE ON charge_sheets
       FOR EACH ROW EXECUTE FUNCTION reject_charge_sheet_change()`,
      `CREATE TABLE runs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        charge_sheet_id uuid NOT NULL REFERENCES charge_sheets(id) ON DELETE RESTRICT,
        is_active boolean NOT NULL DEFAULT false,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        started_at timestamptz,
        completed_at timestamptz
      )`,
      `CREATE UNIQUE INDEX runs_one_active_idx ON runs (is_active) WHERE is_active`,
      `CREATE TABLE agent_attempts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        run_id uuid NOT NULL REFERENCES runs(id) ON DELETE RESTRICT,
        agent_key text NOT NULL CONSTRAINT agent_attempts_agent_key_valid CHECK (agent_key IN ('jon-snow', 'tyrion-lannister', 'daenerys-targaryen', 'grey-worm', 'judge-a', 'judge-b', 'judge-c')),
        stage text NOT NULL CONSTRAINT agent_attempts_stage_valid CHECK (stage IN ('ADVOCATE', 'JUDGE')),
        attempt_number integer NOT NULL CONSTRAINT agent_attempts_attempt_number_positive CHECK (attempt_number > 0),
        retry_of_attempt_id uuid REFERENCES agent_attempts(id) ON DELETE RESTRICT,
        status text NOT NULL CONSTRAINT agent_attempts_status_valid CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED')),
        input_snapshot jsonb NOT NULL CONSTRAINT agent_attempts_input_snapshot_object CHECK (jsonb_typeof(input_snapshot) = 'object'),
        raw_response text,
        parsed_output jsonb,
        failure_code text,
        failure_summary text,
        failure_details jsonb,
        provider_metadata jsonb,
        created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
        started_at timestamptz,
        provider_call_started_at timestamptz,
        finished_at timestamptz,
        CONSTRAINT agent_attempts_stage_matches_agent CHECK (
          (stage = 'ADVOCATE' AND agent_key IN ('jon-snow', 'tyrion-lannister', 'daenerys-targaryen', 'grey-worm'))
          OR (stage = 'JUDGE' AND agent_key IN ('judge-a', 'judge-b', 'judge-c'))
        ),
        CONSTRAINT agent_attempts_attempt_state_valid CHECK (
          (status = 'COMPLETED' AND parsed_output IS NOT NULL AND failure_code IS NULL AND failure_summary IS NULL AND failure_details IS NULL)
          OR (status = 'FAILED' AND parsed_output IS NULL AND failure_code IS NOT NULL AND btrim(failure_code) <> '' AND failure_summary IS NOT NULL AND btrim(failure_summary) <> '')
          OR (status IN ('PENDING', 'RUNNING') AND parsed_output IS NULL AND failure_code IS NULL AND failure_summary IS NULL AND failure_details IS NULL)
        ),
        CONSTRAINT agent_attempts_attempt_number_unique UNIQUE (run_id, agent_key, attempt_number)
      )`,
      `CREATE UNIQUE INDEX agent_attempts_one_unfinished_idx
       ON agent_attempts (run_id, agent_key)
       WHERE status IN ('PENDING', 'RUNNING')`,
      `CREATE INDEX agent_attempts_run_id_idx ON agent_attempts (run_id)`,
      `CREATE OR REPLACE FUNCTION validate_attempt_change() RETURNS trigger
       LANGUAGE plpgsql AS $$
       DECLARE
         v_completed_advocates integer;
         v_retry agent_attempts%ROWTYPE;
         v_has_later_attempt boolean;
       BEGIN
         IF TG_OP = 'INSERT' THEN
           IF NEW.status <> 'PENDING' THEN
             RAISE EXCEPTION 'New agent attempts must start as PENDING.'
               USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_insert_pending';
           END IF;

           IF NEW.attempt_number = 1 AND NEW.retry_of_attempt_id IS NOT NULL THEN
             RAISE EXCEPTION 'Attempt 1 cannot have a retry_of_attempt_id.'
               USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_first_attempt_no_retry';
           END IF;

           IF NEW.attempt_number > 1 AND NEW.retry_of_attempt_id IS NULL THEN
             RAISE EXCEPTION 'Attempts after attempt 1 must have a retry_of_attempt_id.'
               USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_later_attempt_requires_retry';
           END IF;

           IF NEW.stage = 'JUDGE' THEN
             SELECT count(DISTINCT a.agent_key) INTO v_completed_advocates
             FROM agent_attempts a
             WHERE a.run_id = NEW.run_id AND a.stage = 'ADVOCATE' AND a.status = 'COMPLETED';
             IF v_completed_advocates <> 4 THEN
               RAISE EXCEPTION 'No judge attempt may start until all four advocates have completed.'
                 USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_judge_gate';
             END IF;
           END IF;

           IF EXISTS (
             SELECT 1 FROM agent_attempts a
             WHERE a.run_id = NEW.run_id AND a.agent_key = NEW.agent_key AND a.status = 'COMPLETED'
           ) THEN
             RAISE EXCEPTION 'An agent that already has a completed attempt cannot be attempted again in the same run.'
               USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_completed_agent_immutable';
           END IF;

           IF NEW.retry_of_attempt_id IS NOT NULL THEN
             SELECT * INTO v_retry
             FROM agent_attempts a
             WHERE a.id = NEW.retry_of_attempt_id;
             IF NOT FOUND THEN
               RAISE EXCEPTION 'A retry must reference the latest FAILED attempt for the same agent in the same run.'
                 USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_retry_latest_failed';
             END IF;

             SELECT EXISTS (
               SELECT 1 FROM agent_attempts a
               WHERE a.run_id = NEW.run_id
                 AND a.agent_key = NEW.agent_key
                 AND a.attempt_number > v_retry.attempt_number
             ) INTO v_has_later_attempt;
             IF v_retry.run_id IS DISTINCT FROM NEW.run_id
                OR v_retry.agent_key IS DISTINCT FROM NEW.agent_key
                OR v_retry.stage IS DISTINCT FROM NEW.stage
                OR v_retry.status <> 'FAILED'
                OR v_has_later_attempt THEN
               RAISE EXCEPTION 'A retry must reference the latest FAILED attempt for the same agent in the same run.'
                 USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_retry_latest_failed';
             END IF;

             IF NEW.attempt_number IS DISTINCT FROM v_retry.attempt_number + 1 THEN
               RAISE EXCEPTION 'A retry attempt number must be the next number after the failed attempt.'
                 USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_retry_attempt_number';
             END IF;

             IF NEW.input_snapshot IS DISTINCT FROM v_retry.input_snapshot THEN
               RAISE EXCEPTION 'A retry must copy the failed attempt input snapshot exactly.'
                 USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_retry_input_snapshot';
             END IF;
           END IF;

           RETURN NEW;
         END IF;

         IF NEW.run_id IS DISTINCT FROM OLD.run_id
            OR NEW.agent_key IS DISTINCT FROM OLD.agent_key
            OR NEW.stage IS DISTINCT FROM OLD.stage
            OR NEW.attempt_number IS DISTINCT FROM OLD.attempt_number
            OR NEW.retry_of_attempt_id IS DISTINCT FROM OLD.retry_of_attempt_id
            OR NEW.input_snapshot IS DISTINCT FROM OLD.input_snapshot
            OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
           RAISE EXCEPTION 'Agent attempt identity and input snapshot cannot be changed after they are saved.'
             USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_input_snapshot_immutable';
         END IF;

         IF OLD.status IN ('COMPLETED', 'FAILED') THEN
           RAISE EXCEPTION 'Finished attempts cannot be changed.'
             USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_terminal_immutable';
         END IF;

         IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
           (OLD.status = 'PENDING' AND NEW.status IN ('RUNNING', 'FAILED'))
           OR (OLD.status = 'RUNNING' AND NEW.status IN ('COMPLETED', 'FAILED'))
         ) THEN
           RAISE EXCEPTION 'Attempt status may only change PENDING to RUNNING or FAILED, or RUNNING to COMPLETED or FAILED.'
             USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_status_transition';
         END IF;

         RETURN NEW;
       END;
       $$`,
      `CREATE TRIGGER agent_attempts_validate
       BEFORE INSERT OR UPDATE ON agent_attempts
       FOR EACH ROW EXECUTE FUNCTION validate_attempt_change()`,
      `CREATE OR REPLACE FUNCTION reject_attempt_delete() RETURNS trigger
       LANGUAGE plpgsql AS $$
       BEGIN
         RAISE EXCEPTION 'Agent attempts cannot be deleted.'
           USING ERRCODE = '23514', CONSTRAINT = 'agent_attempts_append_only';
       END;
       $$`,
      `CREATE TRIGGER agent_attempts_no_delete
       BEFORE DELETE ON agent_attempts
       FOR EACH ROW EXECUTE FUNCTION reject_attempt_delete()`,
      `CREATE OR REPLACE FUNCTION prevent_manual_run_activity() RETURNS trigger
       LANGUAGE plpgsql AS $$
       BEGIN
         IF TG_OP = 'INSERT' THEN
           IF NEW.is_active THEN
             RAISE EXCEPTION 'runs.is_active is maintained by database triggers.'
               USING ERRCODE = '23514', CONSTRAINT = 'runs_is_active_trigger_managed';
           END IF;
         ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
           IF pg_trigger_depth() < 2 THEN
             RAISE EXCEPTION 'runs.is_active is maintained by database triggers.'
               USING ERRCODE = '23514', CONSTRAINT = 'runs_is_active_trigger_managed';
           END IF;
         END IF;
         RETURN NEW;
       END;
       $$`,
      `CREATE TRIGGER runs_prevent_manual_activity
       BEFORE INSERT OR UPDATE ON runs
       FOR EACH ROW EXECUTE FUNCTION prevent_manual_run_activity()`,
      `CREATE OR REPLACE FUNCTION refresh_run_activity(p_run_id uuid) RETURNS void
       LANGUAGE plpgsql AS $$
       DECLARE
         v_locked_run uuid;
         v_active boolean;
       BEGIN
         SELECT id INTO v_locked_run FROM runs WHERE id = p_run_id FOR UPDATE;
         IF v_locked_run IS NULL THEN
           RETURN;
         END IF;

         SELECT (
           EXISTS (
             SELECT 1 FROM agent_attempts a
             WHERE a.run_id = p_run_id AND a.status IN ('PENDING', 'RUNNING')
           )
           OR (
             NOT EXISTS (
               SELECT 1 FROM agent_attempts j
               WHERE j.run_id = p_run_id AND j.stage = 'JUDGE'
             )
             AND (
               SELECT count(DISTINCT a.agent_key) FROM agent_attempts a
               WHERE a.run_id = p_run_id AND a.stage = 'ADVOCATE' AND a.status = 'COMPLETED'
             ) = 4
           )
         ) INTO v_active;

         UPDATE runs
         SET is_active = v_active
         WHERE id = p_run_id AND is_active IS DISTINCT FROM v_active;
       END;
       $$`,
      `CREATE OR REPLACE FUNCTION refresh_run_activity_from_attempt() RETURNS trigger
       LANGUAGE plpgsql AS $$
       BEGIN
         IF TG_OP = 'DELETE' THEN
           PERFORM refresh_run_activity(OLD.run_id);
           RETURN OLD;
         END IF;
         PERFORM refresh_run_activity(NEW.run_id);
         RETURN NEW;
       END;
       $$`,
      `CREATE TRIGGER agent_attempts_refresh_activity
       AFTER INSERT OR UPDATE OR DELETE ON agent_attempts
       FOR EACH ROW EXECUTE FUNCTION refresh_run_activity_from_attempt()`,
      `CREATE TABLE model_call_usage (
        day_utc date PRIMARY KEY,
        calls integer NOT NULL DEFAULT 0 CONSTRAINT model_call_usage_calls_nonnegative CHECK (calls >= 0),
        updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
    ],
  },
  {
    version: '0002_run_version',
    statements: [
      // Existing rows and the previously deployed insert (which names no
      // version) keep working as version 1.
      `ALTER TABLE runs
         ADD COLUMN version integer NOT NULL DEFAULT 1
         CONSTRAINT runs_version_valid CHECK (version IN (1, 2))`,
      `CREATE OR REPLACE FUNCTION reject_run_version_change() RETURNS trigger
       LANGUAGE plpgsql AS $$
       BEGIN
         IF NEW.version IS DISTINCT FROM OLD.version THEN
           RAISE EXCEPTION 'A run version cannot change after the run is created.'
             USING ERRCODE = '23514', CONSTRAINT = 'runs_version_immutable';
         END IF;
         RETURN NEW;
       END;
       $$`,
      `CREATE TRIGGER runs_version_immutable
       BEFORE UPDATE OF version ON runs
       FOR EACH ROW EXECUTE FUNCTION reject_run_version_change()`,
    ],
  },
];

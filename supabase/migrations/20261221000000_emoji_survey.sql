-- =============================================================================
-- Emoji research survey — database schema, validation and security
--
-- Security model
--   * Participants (anon role) have NO direct access to any table. They can only
--     call two functions: start_session() and submit_survey(). Both validate all
--     input and can never read data back.
--   * Researchers sign in with Supabase Auth (email + password) AND must be listed
--     in public.researchers. Only they can read data (RLS) and call the
--     researcher functions (import_ai_responses, delete_participant).
--   * Survey content (questions + emoji set) is registered per survey_version with
--     register_survey_version(), which is callable only from the SQL editor /
--     service role. The backend validates every answer against it.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.survey_versions (
  survey_version  text primary key,
  emoji_set       text[] not null check (cardinality(emoji_set) = 20),
  question_count  int    not null check (question_count > 0),
  registered_at   timestamptz not null default now()
);

create table public.survey_questions (
  survey_version  text not null references public.survey_versions(survey_version) on delete cascade,
  question_id     text not null,
  position        int  not null,          -- 1-based position in the configured order
  segments        text[] not null,
  slot_count      int  not null check (slot_count in (1, 2)),
  primary key (survey_version, question_id),
  unique (survey_version, position),
  check (cardinality(segments) = slot_count + 1)
);

create table public.participants (
  participant_id      uuid primary key,
  source              text not null check (source in ('human', 'ai')),
  survey_version      text not null references public.survey_versions(survey_version),
  gender              text check (gender in ('female', 'male', 'other', 'prefer_not_to_say')),
  age                 int  check (age between 10 and 120),
  consent             boolean,
  status              text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  started_at          timestamptz not null default now(),
  completed_at        timestamptz,
  -- AI metadata (source = 'ai' only)
  ai_run_id           text,
  ai_model_name       text,
  ai_model_version    text,
  ai_generation_date  date,
  ai_prompt_version   text,
  imported_at         timestamptz,
  created_at          timestamptz not null default now(),
  check ((status = 'completed') = (completed_at is not null)),
  check (source <> 'human' or (consent is true and gender is not null and age is not null and ai_run_id is null)),
  check (source <> 'ai' or (ai_run_id is not null and ai_model_name is not null and ai_model_version is not null
                            and ai_generation_date is not null and ai_prompt_version is not null and status = 'completed'))
);

create unique index participants_ai_run_unique on public.participants (survey_version, ai_run_id) where source = 'ai';
create index participants_status_idx on public.participants (status, source);

create table public.responses (
  participant_id           uuid not null references public.participants(participant_id) on delete cascade,
  question_id              text not null,
  question_text            text not null,  -- template, slots shown as [1] and [2]
  presentation_order       int  not null check (presentation_order >= 1),
  slot_count               int  not null check (slot_count in (1, 2)),
  emoji_1                  text not null,
  emotion_1                text not null check (emotion_1 in ('positive', 'negative')),
  emoji_2                  text,
  emotion_2                text check (emotion_2 in ('positive', 'negative')),
  completed_text           text not null,
  emoji_presentation_order text[] not null,
  time_spent_seconds       numeric(9, 1) check (time_spent_seconds >= 0),
  created_at               timestamptz not null default now(),
  primary key (participant_id, question_id),
  unique (participant_id, presentation_order),
  check (
    (slot_count = 1 and emoji_2 is null and emotion_2 is null) or
    (slot_count = 2 and emoji_2 is not null and emotion_2 is not null and emoji_2 <> emoji_1)
  )
);

create table public.researchers (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  note      text,
  added_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security: nothing is readable unless you are a researcher
-- ---------------------------------------------------------------------------

alter table public.survey_versions  enable row level security;
alter table public.survey_questions enable row level security;
alter table public.participants     enable row level security;
alter table public.responses        enable row level security;
alter table public.researchers      enable row level security;

revoke all on public.survey_versions, public.survey_questions, public.participants,
              public.responses, public.researchers from anon, authenticated, public;
grant select on public.survey_versions, public.survey_questions, public.participants,
                public.responses, public.researchers to authenticated;

create or replace function public.is_researcher()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.researchers r where r.user_id = (select auth.uid()));
$$;

create policy researchers_read_versions  on public.survey_versions  for select to authenticated using ((select public.is_researcher()));
create policy researchers_read_questions on public.survey_questions for select to authenticated using ((select public.is_researcher()));
create policy researchers_read_participants on public.participants  for select to authenticated using ((select public.is_researcher()));
create policy researchers_read_responses on public.responses        for select to authenticated using ((select public.is_researcher()));
create policy researchers_read_self      on public.researchers      for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public._fail(msg text)
returns void language plpgsql as $$
begin
  raise exception using errcode = '22023', message = msg;
end;
$$;

-- Validates an answers array and inserts the rows into public.responses.
-- p_is_ai = true: presentation order and emoji order are the configured ones, no timing.
create or replace function public._insert_answers(p_participant_id uuid, p_version text, p_answers jsonb, p_is_ai boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_set        text[];
  v_count      int;
  v_ans        jsonb;
  v_q          public.survey_questions%rowtype;
  v_seen       text[] := '{}';
  v_orders     int[]  := '{}';
  v_e1 text; v_m1 text; v_e2 text; v_m2 text;
  v_order      int;
  v_emoji_ord  text[];
  v_time       numeric;
  v_template   text;
  v_completed  text;
begin
  select emoji_set, question_count into v_set, v_count
  from public.survey_versions where survey_version = p_version;
  if v_set is null then perform public._fail('Unknown survey_version: ' || coalesce(p_version, 'null')); end if;

  if jsonb_typeof(p_answers) is distinct from 'array' then perform public._fail('answers must be an array'); end if;
  if jsonb_array_length(p_answers) <> v_count then
    perform public._fail(format('Expected %s answers, got %s', v_count, jsonb_array_length(p_answers)));
  end if;

  for v_ans in select * from jsonb_array_elements(p_answers) loop
    select * into v_q from public.survey_questions
     where survey_version = p_version and question_id = v_ans->>'question_id';
    if not found then perform public._fail('Unknown question_id: ' || coalesce(v_ans->>'question_id', 'null')); end if;
    if v_q.question_id = any(v_seen) then perform public._fail('Duplicate answer for ' || v_q.question_id); end if;
    v_seen := v_seen || v_q.question_id;

    v_e1 := v_ans->>'emoji_1';  v_m1 := v_ans->>'emotion_1';
    v_e2 := v_ans->>'emoji_2';  v_m2 := v_ans->>'emotion_2';

    if v_e1 is null or not (v_e1 = any(v_set)) then
      perform public._fail(v_q.question_id || ': emoji_1 is missing or not in the emoji set'); end if;
    if v_m1 is null or v_m1 not in ('positive', 'negative') then
      perform public._fail(v_q.question_id || ': emotion_1 must be positive or negative'); end if;
    if v_q.slot_count = 2 then
      if v_e2 is null or not (v_e2 = any(v_set)) then
        perform public._fail(v_q.question_id || ': emoji_2 is missing or not in the emoji set'); end if;
      if v_e2 = v_e1 then perform public._fail(v_q.question_id || ': the same emoji cannot be used twice'); end if;
      if v_m2 is null or v_m2 not in ('positive', 'negative') then
        perform public._fail(v_q.question_id || ': emotion_2 must be positive or negative'); end if;
    else
      if v_e2 is not null or v_m2 is not null then
        perform public._fail(v_q.question_id || ': this question has only one slot'); end if;
    end if;

    if p_is_ai then
      v_order := v_q.position;
      v_emoji_ord := v_set;
      v_time := null;
    else
      if jsonb_typeof(v_ans->'presentation_order') is distinct from 'number' then
        perform public._fail(v_q.question_id || ': presentation_order is required'); end if;
      v_order := (v_ans->>'presentation_order')::int;
      if v_order < 1 or v_order > v_count or v_order = any(v_orders) then
        perform public._fail(v_q.question_id || ': invalid presentation_order'); end if;
      v_orders := v_orders || v_order;

      if jsonb_typeof(v_ans->'emoji_presentation_order') is distinct from 'array' then
        perform public._fail(v_q.question_id || ': emoji_presentation_order is required'); end if;
      select coalesce(array_agg(x order by ord), '{}') into v_emoji_ord
        from jsonb_array_elements_text(v_ans->'emoji_presentation_order') with ordinality as t(x, ord);
      if cardinality(v_emoji_ord) <> 20
         or (select count(distinct x) from unnest(v_emoji_ord) x) <> 20
         or not (v_emoji_ord <@ v_set) then
        perform public._fail(v_q.question_id || ': emoji_presentation_order must be a permutation of the emoji set'); end if;

      if jsonb_typeof(v_ans->'time_spent_seconds') is distinct from 'number' then
        perform public._fail(v_q.question_id || ': time_spent_seconds is required'); end if;
      v_time := round((v_ans->>'time_spent_seconds')::numeric, 1);
      if v_time < 0 or v_time > 86400 then perform public._fail(v_q.question_id || ': invalid time_spent_seconds'); end if;
    end if;

    -- Build the template and completed text on the server from the registered segments.
    v_template  := v_q.segments[1] || '[1]' || v_q.segments[2];
    v_completed := v_q.segments[1] || v_e1   || v_q.segments[2];
    if v_q.slot_count = 2 then
      v_template  := v_template  || '[2]' || v_q.segments[3];
      v_completed := v_completed || v_e2  || v_q.segments[3];
    end if;

    insert into public.responses (participant_id, question_id, question_text, presentation_order, slot_count,
                                  emoji_1, emotion_1, emoji_2, emotion_2, completed_text,
                                  emoji_presentation_order, time_spent_seconds)
    values (p_participant_id, v_q.question_id, v_template, v_order, v_q.slot_count,
            v_e1, v_m1, case when v_q.slot_count = 2 then v_e2 end, case when v_q.slot_count = 2 then v_m2 end,
            v_completed, v_emoji_ord, v_time);
  end loop;
end;
$$;

create or replace function public._check_demographics(p_gender text, p_age int, p_consent boolean)
returns void language plpgsql as $$
begin
  if p_consent is not true then perform public._fail('Consent is required'); end if;
  if p_gender is null or p_gender not in ('female', 'male', 'other', 'prefer_not_to_say') then
    perform public._fail('Invalid gender'); end if;
  if p_age is null or p_age < 10 or p_age > 120 then perform public._fail('Invalid age'); end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Participant functions (callable by anon)
-- ---------------------------------------------------------------------------

-- Records that a participant gave consent and started (used to list incomplete sessions).
create or replace function public.start_session(
  p_participant_id uuid, p_survey_version text, p_gender text, p_age int, p_consent boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  perform public._check_demographics(p_gender, p_age, p_consent);
  if not exists (select 1 from public.survey_versions where survey_version = p_survey_version) then
    perform public._fail('Unknown survey_version: ' || coalesce(p_survey_version, 'null')); end if;

  insert into public.participants (participant_id, source, survey_version, gender, age, consent, status)
  values (p_participant_id, 'human', p_survey_version, p_gender, p_age, p_consent, 'in_progress')
  on conflict (participant_id) do update
    set gender = excluded.gender, age = excluded.age
    where public.participants.status = 'in_progress' and public.participants.source = 'human';
  return jsonb_build_object('status', 'started');
end;
$$;

-- Saves a complete survey atomically. Idempotent: calling it again for a participant
-- that is already completed changes nothing and reports 'already_saved'.
create or replace function public.submit_survey(
  p_participant_id uuid, p_survey_version text, p_gender text, p_age int, p_consent boolean,
  p_started_at timestamptz, p_answers jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_existing public.participants%rowtype;
  v_started  timestamptz;
begin
  if p_participant_id is null then perform public._fail('participant_id is required'); end if;
  -- Serialise concurrent submissions for the same participant (double clicks, retries).
  perform pg_advisory_xact_lock(hashtextextended(p_participant_id::text, 0));

  select * into v_existing from public.participants where participant_id = p_participant_id;
  if found and v_existing.source <> 'human' then perform public._fail('Invalid participant'); end if;
  if found and v_existing.status = 'completed' then
    return jsonb_build_object('status', 'already_saved', 'completed_at', v_existing.completed_at);
  end if;

  perform public._check_demographics(p_gender, p_age, p_consent);
  if not exists (select 1 from public.survey_versions where survey_version = p_survey_version) then
    perform public._fail('Unknown survey_version: ' || coalesce(p_survey_version, 'null')); end if;

  v_started := case when p_started_at is null or p_started_at > now() or p_started_at < now() - interval '2 days'
                    then now() else p_started_at end;

  insert into public.participants (participant_id, source, survey_version, gender, age, consent, status, started_at)
  values (p_participant_id, 'human', p_survey_version, p_gender, p_age, p_consent, 'in_progress', v_started)
  on conflict (participant_id) do update
    set gender = excluded.gender, age = excluded.age, survey_version = excluded.survey_version;

  delete from public.responses where participant_id = p_participant_id;
  perform public._insert_answers(p_participant_id, p_survey_version, p_answers, false);

  update public.participants set status = 'completed', completed_at = now()
   where participant_id = p_participant_id
  returning * into v_existing;

  return jsonb_build_object('status', 'saved', 'completed_at', v_existing.completed_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- Researcher functions
-- ---------------------------------------------------------------------------

-- Imports AI runs. Payload: {"survey_version": "...", "runs": [{"ai_run_id", "model_name",
-- "model_version", "generation_date", "prompt_version", "answers": [...]}]}
-- All-or-nothing: any invalid run aborts the whole import.
create or replace function public.import_ai_responses(p_payload jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_version text := p_payload->>'survey_version';
  v_run     jsonb;
  v_id      uuid;
  v_ids     jsonb := '[]';
  v_date    date;
begin
  if not public.is_researcher() then raise exception using errcode = '42501', message = 'Researcher access required'; end if;
  if jsonb_typeof(p_payload->'runs') is distinct from 'array' or jsonb_array_length(p_payload->'runs') = 0 then
    perform public._fail('runs must be a non-empty array'); end if;

  for v_run in select * from jsonb_array_elements(p_payload->'runs') loop
    if coalesce(trim(v_run->>'ai_run_id'), '') = '' then perform public._fail('ai_run_id is required'); end if;
    if coalesce(trim(v_run->>'model_name'), '') = '' or coalesce(trim(v_run->>'model_version'), '') = ''
       or coalesce(trim(v_run->>'prompt_version'), '') = '' then
      perform public._fail((v_run->>'ai_run_id') || ': model_name, model_version and prompt_version are required'); end if;
    begin
      v_date := (v_run->>'generation_date')::date;
    exception when others then
      perform public._fail((v_run->>'ai_run_id') || ': generation_date must be YYYY-MM-DD');
    end;
    if v_date is null then perform public._fail((v_run->>'ai_run_id') || ': generation_date is required'); end if;
    if exists (select 1 from public.participants
                where source = 'ai' and survey_version = v_version and ai_run_id = v_run->>'ai_run_id') then
      perform public._fail('AI run already imported: ' || (v_run->>'ai_run_id')); end if;

    v_id := gen_random_uuid();
    insert into public.participants (participant_id, source, survey_version, status, started_at, completed_at,
                                     ai_run_id, ai_model_name, ai_model_version, ai_generation_date,
                                     ai_prompt_version, imported_at)
    values (v_id, 'ai', v_version, 'completed', now(), now(),
            trim(v_run->>'ai_run_id'), trim(v_run->>'model_name'), trim(v_run->>'model_version'), v_date,
            trim(v_run->>'prompt_version'), now());
    perform public._insert_answers(v_id, v_version, v_run->'answers', true);
    v_ids := v_ids || to_jsonb(v_id);
  end loop;

  return jsonb_build_object('status', 'imported', 'participant_ids', v_ids);
end;
$$;

-- Removes one participant (e.g. test submissions made before launch).
create or replace function public.delete_participant(p_participant_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_researcher() then raise exception using errcode = '42501', message = 'Researcher access required'; end if;
  delete from public.participants where participant_id = p_participant_id;
  return jsonb_build_object('status', case when found then 'deleted' else 'not_found' end);
end;
$$;

-- ---------------------------------------------------------------------------
-- Content registration (SQL editor / service role only — not exposed to the app)
-- ---------------------------------------------------------------------------

-- p_questions: [{"id": "Q01", "segments": ["...", ""], "slotCount": 1}, ...] in display order.
create or replace function public.register_survey_version(p_version text, p_emojis text[], p_questions jsonb)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_q   jsonb;
  v_pos int := 0;
  v_old_emojis text[];
  v_old_questions jsonb;
  v_new_questions jsonb;
begin
  select emoji_set into v_old_emojis from public.survey_versions where survey_version = p_version;
  if v_old_emojis is not null then
    select coalesce(jsonb_agg(jsonb_build_object('id', question_id, 'segments', to_jsonb(segments), 'slotCount', slot_count)
                              order by position), '[]')
      into v_old_questions from public.survey_questions where survey_version = p_version;
    select coalesce(jsonb_agg(jsonb_build_object('id', q->>'id', 'segments', q->'segments', 'slotCount', (q->>'slotCount')::int)
                              order by ord), '[]')
      into v_new_questions from jsonb_array_elements(p_questions) with ordinality t(q, ord);
    if v_old_emojis = p_emojis and v_old_questions = v_new_questions then
      return 'unchanged: ' || p_version;
    end if;
    if exists (select 1 from public.participants where survey_version = p_version) then
      raise exception 'Survey version % already has data and its content differs. Change SURVEY_VERSION in survey.config.ts (e.g. v2) and regenerate.', p_version;
    end if;
    delete from public.survey_versions where survey_version = p_version;
  end if;

  insert into public.survey_versions (survey_version, emoji_set, question_count)
  values (p_version, p_emojis, jsonb_array_length(p_questions));

  for v_q in select * from jsonb_array_elements(p_questions) loop
    v_pos := v_pos + 1;
    insert into public.survey_questions (survey_version, question_id, position, segments, slot_count)
    values (p_version, v_q->>'id', v_pos,
            array(select jsonb_array_elements_text(v_q->'segments')), (v_q->>'slotCount')::int);
  end loop;
  return 'registered: ' || p_version;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges (Supabase grants EXECUTE to anon by default — undo that)
-- ---------------------------------------------------------------------------

revoke execute on function public._fail(text) from public, anon, authenticated;
revoke execute on function public._insert_answers(uuid, text, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public._check_demographics(text, int, boolean) from public, anon, authenticated;
revoke execute on function public.register_survey_version(text, text[], jsonb) from public, anon, authenticated;
revoke execute on function public.is_researcher() from public, anon;
revoke execute on function public.start_session(uuid, text, text, int, boolean) from public;
revoke execute on function public.submit_survey(uuid, text, text, int, boolean, timestamptz, jsonb) from public;
revoke execute on function public.import_ai_responses(jsonb) from public, anon;
revoke execute on function public.delete_participant(uuid) from public, anon;

grant execute on function public.is_researcher() to authenticated;
grant execute on function public.start_session(uuid, text, text, int, boolean) to anon, authenticated;
grant execute on function public.submit_survey(uuid, text, text, int, boolean, timestamptz, jsonb) to anon, authenticated;
grant execute on function public.import_ai_responses(jsonb) to authenticated;
grant execute on function public.delete_participant(uuid) to authenticated;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.clinic_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null check (char_length(name) between 1 and 120),
  affiliation text not null check (affiliation in ('Student', 'Faculty', 'Staff')),
  identifier text not null check (char_length(identifier) between 1 and 80),
  phone text not null default '' check (char_length(phone) <= 30),
  consent boolean not null default false check (consent),
  role text not null default 'patient' check (role in ('patient', 'staff', 'admin')),
  reminders boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.clinic_profiles
  drop constraint if exists clinic_profiles_affiliation_check;

alter table public.clinic_profiles
  add constraint clinic_profiles_affiliation_check
  check (affiliation in ('Student', 'Faculty', 'Staff', 'Clinic Staff'));

alter table public.clinic_profiles
  drop constraint if exists clinic_profiles_role_check;

alter table public.clinic_profiles
  add constraint clinic_profiles_role_check
  check (role in ('patient', 'staff', 'admin'));

create table if not exists public.clinic_services (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  duration integer not null default 30 check (duration between 10 and 180),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.clinic_services (name)
select service.name
from (values ('Oral Extraction'), ('Oral Consultation')) as service(name)
where not exists (
  select 1
  from public.clinic_services existing
  where lower(existing.name) = lower(service.name)
);

create table if not exists public.clinic_providers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.clinic_providers (name)
select 'Dr. Dino Roel T. Operiano, Dentist I'
where not exists (
  select 1
  from public.clinic_providers
  where lower(trim(name)) = lower(trim('Dr. Dino Roel T. Operiano, Dentist I'))
);

create table if not exists public.clinic_slots (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.clinic_services (id),
  provider_id uuid references public.clinic_providers (id),
  starts_at timestamptz not null,
  booked boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

update public.clinic_slots
set provider_id = (
  select id
  from public.clinic_providers
  where lower(trim(name)) = lower(trim('Dr. Dino Roel T. Operiano, Dentist I'))
)
where provider_id is null;

alter table public.clinic_slots
  alter column provider_id set not null;

create unique index if not exists clinic_providers_name_unique
  on public.clinic_providers (lower(trim(name)));

create unique index if not exists clinic_active_slots_provider_time_unique
  on public.clinic_slots (provider_id, starts_at)
  where active;

create table if not exists public.clinic_intakes (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.clinic_profiles (id),
  concern text not null check (char_length(trim(concern)) between 1 and 3000),
  pain integer not null check (pain between 0 and 10),
  symptoms text not null default '' check (char_length(symptoms) <= 3000),
  review_flag boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.clinic_appointments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.clinic_profiles (id),
  slot_id uuid not null references public.clinic_slots (id),
  intake_id uuid references public.clinic_intakes (id),
  ticket text not null unique,
  status text not null default 'Requested' check (
    status in ('Requested', 'Confirmed', 'Waiting', 'Called', 'In consultation', 'Completed', 'Cancelled')
  ),
  priority text not null default 'Routine' check (priority in ('Urgent', 'Priority', 'Routine')),
  reason text not null default '',
  cancel_requested boolean not null default false,
  arrived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists clinic_one_active_appointment_per_slot
  on public.clinic_appointments (slot_id)
  where status <> 'Cancelled';

create table if not exists public.clinic_queue_tickets (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null unique references public.clinic_appointments (id) on delete cascade,
  ticket text not null unique,
  status text not null check (status in ('Waiting', 'Called', 'In consultation', 'Completed', 'Cancelled')),
  rank integer not null,
  arrived_at timestamptz not null
);

create table if not exists public.clinic_audit_log (
  id uuid primary key default gen_random_uuid(),
  event text not null,
  actor_id uuid references public.clinic_profiles (id) on delete set null,
  appointment_id uuid references public.clinic_appointments (id) on delete set null,
  reason text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.clinic_visit_records (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.clinic_profiles (id),
  appointment_id uuid references public.clinic_appointments (id),
  title text not null,
  summary text not null,
  instructions text not null default '',
  visited_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.clinic_assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.clinic_profiles (id) on delete cascade,
  consent_version text not null,
  consented_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '90 days')
);

alter table public.clinic_assistant_conversations
  drop constraint if exists clinic_assistant_conversations_consent_version_check;
alter table public.clinic_assistant_conversations
  add constraint clinic_assistant_conversations_consent_version_check
  check (consent_version in ('assistant-monitor-90d-v1', 'assistant-ollama-v1'));

create table if not exists public.clinic_assistant_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.clinic_assistant_conversations (id) on delete cascade,
  patient_id uuid not null references public.clinic_profiles (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(trim(content)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index if not exists clinic_slots_starts_at_idx on public.clinic_slots (starts_at);
create index if not exists clinic_intakes_patient_created_idx on public.clinic_intakes (patient_id, created_at desc);
create index if not exists clinic_appointments_patient_created_idx on public.clinic_appointments (patient_id, created_at desc);
create index if not exists clinic_visit_records_patient_visited_idx on public.clinic_visit_records (patient_id, visited_at desc);
create index if not exists clinic_assistant_conversations_patient_last_message_idx
  on public.clinic_assistant_conversations (patient_id, last_message_at desc);
create index if not exists clinic_assistant_conversations_expires_idx
  on public.clinic_assistant_conversations (expires_at);
create index if not exists clinic_assistant_messages_conversation_created_idx
  on public.clinic_assistant_messages (conversation_id, created_at);

create or replace function public.clinic_is_staff()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.clinic_profiles p
    where p.id = auth.uid() and p.role = 'staff'
  );
$$;

create or replace function public.clinic_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.clinic_profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

create or replace function public.clinic_is_patient()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.clinic_profiles p
    where p.id = auth.uid() and p.role = 'patient'
  );
$$;

create or replace function public.clinic_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.clinic_sync_assistant_message()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.clinic_assistant_conversations
  set last_message_at = greatest(last_message_at, new.created_at)
  where id = new.conversation_id
    and patient_id = new.patient_id;
  return new;
end;
$$;

drop trigger if exists clinic_assistant_messages_sync on public.clinic_assistant_messages;
create trigger clinic_assistant_messages_sync
after insert on public.clinic_assistant_messages
for each row execute function public.clinic_sync_assistant_message();

drop trigger if exists clinic_profiles_touch_updated_at on public.clinic_profiles;
create trigger clinic_profiles_touch_updated_at
before update on public.clinic_profiles
for each row execute function public.clinic_touch_updated_at();

drop trigger if exists clinic_appointments_touch_updated_at on public.clinic_appointments;
create trigger clinic_appointments_touch_updated_at
before update on public.clinic_appointments
for each row execute function public.clinic_touch_updated_at();

create or replace function public.clinic_sync_auth_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.clinic_profiles (id, email, name, affiliation, identifier, consent, role)
  values (
    new.id,
    lower(new.email),
    left(coalesce(new.raw_user_meta_data ->> 'name', ''), 120),
    case
      when new.raw_user_meta_data ->> 'affiliation'
        in ('Student', 'Faculty', 'Staff', 'Clinic Staff')
        then new.raw_user_meta_data ->> 'affiliation'
      else 'Student'
    end,
    left(coalesce(new.raw_user_meta_data ->> 'identifier', ''), 80),
    coalesce((new.raw_user_meta_data ->> 'consent')::boolean, false),
    case
      when new.raw_app_meta_data ->> 'clinic_role' in ('staff', 'admin')
        then new.raw_app_meta_data ->> 'clinic_role'
      else 'patient'
    end
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists clinic_auth_user_profile on auth.users;
create trigger clinic_auth_user_profile
after insert or update of email, last_sign_in_at on auth.users
for each row execute function public.clinic_sync_auth_profile();

create or replace function public.clinic_slot_is_allowed(
  p_service_id uuid,
  p_starts_at timestamptz
)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  service_name text;
  local_start timestamp without time zone;
  local_day integer;
  local_time time without time zone;
begin
  if p_service_id is null or p_starts_at is null then
    return false;
  end if;

  select lower(trim(s.name))
  into service_name
  from public.clinic_services s
  where s.id = p_service_id and s.active;

  if not found then
    return false;
  end if;

  local_start := p_starts_at at time zone 'Asia/Manila';
  local_day := extract(isodow from local_start)::integer;
  local_time := local_start::time;

  if local_day between 1 and 4 then
    return (
      service_name = 'oral extraction'
      and local_time >= time '08:30'
      and local_time < time '11:30'
    ) or (
      service_name = 'oral consultation'
      and (
        (local_time >= time '08:00' and local_time < time '12:00')
        or (local_time >= time '13:00' and local_time < time '17:00')
      )
    );
  end if;

  if local_day = 5 then
    return service_name = 'oral consultation'
      and (
        (local_time >= time '08:00' and local_time < time '12:00')
        or (local_time >= time '13:00' and local_time < time '17:00')
      );
  end if;

  return false;
end;
$$;

create or replace function public.clinic_submit_intake(
  p_concern text,
  p_pain integer,
  p_symptoms text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_id uuid;
begin
  if not public.clinic_is_patient() then
    raise exception 'Patient authorization is required.';
  end if;
  if p_concern is null or char_length(trim(p_concern)) not between 1 and 3000
    or p_pain is null or p_pain not between 0 and 10
    or p_symptoms is null or char_length(p_symptoms) > 3000 then
    raise exception 'Provide a concern, pain level from 0 to 10, and symptom details.';
  end if;

  insert into public.clinic_intakes (patient_id, concern, pain, symptoms, review_flag)
  values (
    auth.uid(),
    trim(p_concern),
    p_pain,
    p_symptoms,
    p_pain >= 7 or (p_concern || ' ' || p_symptoms) ~* '(swelling|bleeding|injury|breath|swallow)'
  )
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.clinic_extraction_daily_booking_counts(p_dates date[])
returns table(booking_date date, booking_count integer)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.clinic_is_patient()
    and not public.clinic_is_staff()
    and not public.clinic_is_admin() then
    raise exception 'Clinic authorization is required.';
  end if;
  if p_dates is null or cardinality(p_dates) > 100 then
    raise exception 'Request no more than 100 clinic dates.';
  end if;

  return query
  select requested.booking_date, count(a.id)::integer
  from (
    select distinct requested_date
    from unnest(p_dates) as dates(requested_date)
    where requested_date is not null
  ) requested(booking_date)
  left join public.clinic_slots s
    on (s.starts_at at time zone 'Asia/Manila')::date = requested.booking_date
  left join public.clinic_services service
    on service.id = s.service_id
    and lower(trim(service.name)) = 'oral extraction'
  left join public.clinic_appointments a
    on a.slot_id = s.id
    and a.status <> 'Cancelled'
    and service.id is not null
  group by requested.booking_date;
end;
$$;

create or replace function public.clinic_book_appointment(
  p_slot_id uuid,
  p_intake_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  selected_slot public.clinic_slots%rowtype;
  new_appointment_id uuid;
  is_friday boolean;
  selected_service_name text;
  extraction_date date;
  daily_extraction_bookings integer;
begin
  if not public.clinic_is_patient() then
    raise exception 'Patient authorization is required.';
  end if;

  select * into selected_slot
  from public.clinic_slots
  where id = p_slot_id
  for update;

  if not found or not selected_slot.active or selected_slot.booked or selected_slot.starts_at <= now()
    or not exists (
      select 1 from public.clinic_services s
      where s.id = selected_slot.service_id and s.active
    ) then
    raise exception 'This appointment time is no longer available.';
  end if;
  if not public.clinic_slot_is_allowed(selected_slot.service_id, selected_slot.starts_at) then
    raise exception 'This service is not available at the selected date and time.';
  end if;
  select lower(trim(s.name))
  into selected_service_name
  from public.clinic_services s
  where s.id = selected_slot.service_id;

  if selected_service_name = 'oral extraction' then
    extraction_date := (selected_slot.starts_at at time zone 'Asia/Manila')::date;
    perform pg_advisory_xact_lock(
      hashtextextended('clinic_extraction_daily_limit:' || extraction_date::text, 0)
    );
    select counts.booking_count
    into daily_extraction_bookings
    from public.clinic_extraction_daily_booking_counts(array[extraction_date]) counts;
    if daily_extraction_bookings >= 5 then
      raise exception 'Oral Extraction is limited to 5 patients per day.';
    end if;
  end if;

  is_friday := extract(
    isodow from selected_slot.starts_at at time zone 'Asia/Manila'
  ) = 5;
  if is_friday and not exists (
    select 1
    from public.clinic_profiles p
    where p.id = auth.uid()
      and p.affiliation in ('Staff', 'Faculty')
  ) then
    raise exception 'Friday appointments are only available to Staff and Faculty.';
  end if;
  if p_intake_id is not null and not exists (
    select 1 from public.clinic_intakes i
    where i.id = p_intake_id and i.patient_id = auth.uid()
  ) then
    raise exception 'The intake must belong to this patient.';
  end if;

  insert into public.clinic_appointments (patient_id, slot_id, intake_id, ticket)
  values (auth.uid(), p_slot_id, p_intake_id, 'D-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)))
  returning id into new_appointment_id;
  return new_appointment_id;
exception
  when unique_violation then
    raise exception 'This appointment time is no longer available.';
end;
$$;

create or replace function public.clinic_cancel_appointment(p_appointment_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  selected_appointment public.clinic_appointments%rowtype;
begin
  if not public.clinic_is_patient() then
    raise exception 'Patient authorization is required.';
  end if;

  select * into selected_appointment
  from public.clinic_appointments
  where id = p_appointment_id and patient_id = auth.uid()
  for update;

  if not found then
    raise exception 'Appointment not found.';
  end if;
  if selected_appointment.status not in ('Requested', 'Confirmed') then
    raise exception 'Contact reception to leave an active queue.';
  end if;

  update public.clinic_appointments
  set status = 'Cancelled', cancel_requested = true
  where id = p_appointment_id;
end;
$$;

create or replace function public.clinic_review_appointment(
  p_appointment_id uuid,
  p_status text,
  p_priority text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  old_appointment public.clinic_appointments%rowtype;
begin
  if not public.clinic_is_staff() then
    raise exception 'Staff authorization is required.';
  end if;
  if p_status not in ('Requested', 'Confirmed', 'Waiting', 'Called', 'In consultation', 'Completed', 'Cancelled')
    or p_priority not in ('Urgent', 'Priority', 'Routine')
    or p_reason is null or char_length(trim(p_reason)) = 0 or char_length(p_reason) > 3000 then
    raise exception 'Choose a valid status and priority, and record your reason.';
  end if;

  select * into old_appointment
  from public.clinic_appointments
  where id = p_appointment_id
  for update;
  if not found then
    raise exception 'Appointment not found.';
  end if;
  if p_priority <> old_appointment.priority and char_length(trim(p_reason)) = 0 then
    raise exception 'A priority change requires a clinical reason.';
  end if;

  update public.clinic_appointments
  set status = p_status,
      priority = p_priority,
      reason = trim(p_reason),
      arrived_at = case
        when p_status = 'Waiting' and arrived_at is null then now()
        else arrived_at
      end
  where id = p_appointment_id;
end;
$$;

create or replace function public.clinic_advance_queue(
  p_completed_appointment_id uuid default null
)
returns table (completed_ticket text, called_ticket text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  completed_ticket_value text;
  called_ticket_value text;
  next_appointment_id uuid;
begin
  if not public.clinic_is_staff() then
    raise exception 'Staff authorization is required.';
  end if;

  perform pg_advisory_xact_lock(hashtext('clinic_queue_advance'));

  if p_completed_appointment_id is not null then
    select a.ticket into completed_ticket_value
    from public.clinic_appointments a
    where a.id = p_completed_appointment_id
      and a.status = 'In consultation'
      and a.arrived_at is not null
    for update;

    if not found then
      raise exception 'Select a patient currently in consultation.';
    end if;

    update public.clinic_appointments
    set status = 'Completed',
        reason = 'Visit completed by clinic staff from queue.'
    where id = p_completed_appointment_id;
  end if;

  select a.ticket into called_ticket_value
  from public.clinic_appointments a
  where a.status = 'Called' and a.arrived_at is not null
  order by a.arrived_at, a.ticket
  limit 1
  for update;

  if not found then
    select a.id, a.ticket
      into next_appointment_id, called_ticket_value
    from public.clinic_appointments a
    where a.status = 'Waiting' and a.arrived_at is not null
    order by
      case a.priority
        when 'Urgent' then 0
        when 'Priority' then 1
        else 2
      end,
      a.arrived_at,
      a.ticket
    limit 1
    for update skip locked;

    if found then
      update public.clinic_appointments
      set status = 'Called',
          reason = 'Patient called by clinic staff from queue.'
      where id = next_appointment_id;
    end if;
  end if;

  return query select completed_ticket_value, called_ticket_value;
end;
$$;

drop function if exists public.clinic_create_slot(uuid, timestamptz);

create or replace function public.clinic_create_slot(
  p_service_id uuid,
  p_starts_at timestamptz,
  p_provider_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  new_slot_id uuid;
begin
  if not public.clinic_is_admin() then
    raise exception 'Administrator authorization is required.';
  end if;
  if p_starts_at is null or p_starts_at <= now()
    or not exists (select 1 from public.clinic_services where id = p_service_id and active) then
    raise exception 'Choose a service and a future date and time.';
  end if;
  if not public.clinic_slot_is_allowed(p_service_id, p_starts_at) then
    raise exception 'This service is not available at the selected date and time.';
  end if;
  if not exists (
    select 1 from public.clinic_providers
    where id = p_provider_id and active
  ) then
    raise exception 'Choose an active doctor.';
  end if;

  insert into public.clinic_slots (service_id, provider_id, starts_at, active)
  values (p_service_id, p_provider_id, p_starts_at, true)
  returning id into new_slot_id;
  return new_slot_id;
exception
  when unique_violation then
    raise exception 'This doctor already has an appointment at that time.';
end;
$$;

create or replace function public.clinic_sync_appointment()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  actor uuid := auth.uid();
begin
  update public.clinic_slots s
  set booked = exists (
    select 1 from public.clinic_appointments a
    where a.slot_id = s.id and a.status <> 'Cancelled'
  )
  where s.id = new.slot_id;

  insert into public.clinic_audit_log (event, actor_id, appointment_id, reason)
  values (
    case when tg_op = 'INSERT' then 'Appointment requested' else 'Appointment ' || new.status end,
    actor,
    new.id,
    new.reason
  );

  if new.arrived_at is not null
    and new.status in ('Waiting', 'Called', 'In consultation', 'Completed', 'Cancelled') then
    insert into public.clinic_queue_tickets (appointment_id, ticket, status, rank, arrived_at)
    values (
      new.id,
      new.ticket,
      new.status,
      case
        when new.status = 'In consultation' then -2
        when new.status = 'Called' then -1
        when new.priority = 'Urgent' then 0
        when new.priority = 'Priority' then 1
        else 2
      end,
      new.arrived_at
    )
    on conflict (appointment_id) do update
      set status = excluded.status,
          rank = excluded.rank,
          arrived_at = excluded.arrived_at;
  elsif new.status = 'Cancelled' then
    update public.clinic_queue_tickets
    set status = 'Cancelled'
    where appointment_id = new.id;
  elsif new.status in ('Requested', 'Confirmed') then
    delete from public.clinic_queue_tickets
    where appointment_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists clinic_appointments_sync on public.clinic_appointments;
create trigger clinic_appointments_sync
after insert or update on public.clinic_appointments
for each row execute function public.clinic_sync_appointment();

create or replace view public.clinic_public_queue
with (security_invoker = true)
as
select id, ticket, status, arrived_at
from public.clinic_queue_tickets
where status in ('Waiting', 'Called', 'In consultation');

create or replace function public.clinic_staff_queue()
returns table (id uuid, ticket text, appointment_id uuid, status text, rank integer, arrived_at timestamptz)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.clinic_is_staff() then
    raise exception 'Staff authorization is required.';
  end if;
  return query
    select q.id, q.ticket, q.appointment_id, q.status, q.rank, q.arrived_at
    from public.clinic_queue_tickets q
    where q.status in ('Waiting', 'Called', 'In consultation')
    order by q.rank, q.arrived_at;
end;
$$;

alter table public.clinic_profiles enable row level security;
alter table public.clinic_services enable row level security;
alter table public.clinic_providers enable row level security;
alter table public.clinic_slots enable row level security;
alter table public.clinic_intakes enable row level security;
alter table public.clinic_appointments enable row level security;
alter table public.clinic_queue_tickets enable row level security;
alter table public.clinic_audit_log enable row level security;
alter table public.clinic_visit_records enable row level security;
alter table public.clinic_assistant_conversations enable row level security;
alter table public.clinic_assistant_messages enable row level security;

drop policy if exists clinic_profiles_select on public.clinic_profiles;
create policy clinic_profiles_select on public.clinic_profiles
for select to authenticated
using (id = auth.uid() or public.clinic_is_staff());

drop policy if exists clinic_profiles_update_self on public.clinic_profiles;
create policy clinic_profiles_update_self on public.clinic_profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

drop policy if exists clinic_services_select on public.clinic_services;
create policy clinic_services_select on public.clinic_services
for select to authenticated using (true);

drop policy if exists clinic_services_staff_write on public.clinic_services;
drop policy if exists clinic_services_admin_write on public.clinic_services;
create policy clinic_services_admin_write on public.clinic_services
for all to authenticated
using (public.clinic_is_admin())
with check (public.clinic_is_admin());

drop policy if exists clinic_providers_select on public.clinic_providers;
create policy clinic_providers_select on public.clinic_providers
for select to authenticated using (true);

drop policy if exists clinic_providers_staff_write on public.clinic_providers;
drop policy if exists clinic_providers_admin_write on public.clinic_providers;
create policy clinic_providers_admin_write on public.clinic_providers
for all to authenticated
using (public.clinic_is_admin())
with check (public.clinic_is_admin());

drop policy if exists clinic_slots_select on public.clinic_slots;
create policy clinic_slots_select on public.clinic_slots
for select to authenticated using (true);

drop policy if exists clinic_slots_staff_write on public.clinic_slots;
drop policy if exists clinic_slots_admin_write on public.clinic_slots;
create policy clinic_slots_admin_write on public.clinic_slots
for all to authenticated
using (public.clinic_is_admin())
with check (public.clinic_is_admin());

drop policy if exists clinic_intakes_select on public.clinic_intakes;
create policy clinic_intakes_select on public.clinic_intakes
for select to authenticated
using (
  (patient_id = auth.uid() and public.clinic_is_patient())
  or public.clinic_is_staff()
);

drop policy if exists clinic_appointments_select on public.clinic_appointments;
create policy clinic_appointments_select on public.clinic_appointments
for select to authenticated
using (
  (patient_id = auth.uid() and public.clinic_is_patient())
  or public.clinic_is_staff()
);

drop policy if exists clinic_queue_select on public.clinic_queue_tickets;
create policy clinic_queue_select on public.clinic_queue_tickets
for select to authenticated
using (status in ('Waiting', 'Called', 'In consultation') or public.clinic_is_staff());

drop policy if exists clinic_audit_staff_select on public.clinic_audit_log;

drop policy if exists clinic_audit_admin_select on public.clinic_audit_log;
create policy clinic_audit_admin_select on public.clinic_audit_log
for select to authenticated using (public.clinic_is_admin());

drop policy if exists clinic_visit_records_select on public.clinic_visit_records;
create policy clinic_visit_records_select on public.clinic_visit_records
for select to authenticated
using (
  (patient_id = auth.uid() and public.clinic_is_patient())
  or public.clinic_is_staff()
);

drop policy if exists clinic_visit_records_staff_write on public.clinic_visit_records;
create policy clinic_visit_records_staff_write on public.clinic_visit_records
for all to authenticated
using (public.clinic_is_staff())
with check (public.clinic_is_staff());

drop policy if exists clinic_assistant_conversations_select on public.clinic_assistant_conversations;
create policy clinic_assistant_conversations_select on public.clinic_assistant_conversations
for select to authenticated
using (
  (patient_id = auth.uid() and public.clinic_is_patient())
  or public.clinic_is_staff()
);

drop policy if exists clinic_assistant_conversations_insert on public.clinic_assistant_conversations;
create policy clinic_assistant_conversations_insert on public.clinic_assistant_conversations
for insert to authenticated
with check (
  patient_id = auth.uid()
  and public.clinic_is_patient()
  and consent_version in ('assistant-monitor-90d-v1', 'assistant-ollama-v1')
);

drop policy if exists clinic_assistant_messages_select on public.clinic_assistant_messages;
create policy clinic_assistant_messages_select on public.clinic_assistant_messages
for select to authenticated
using (
  (patient_id = auth.uid() and public.clinic_is_patient())
  or public.clinic_is_staff()
);

drop policy if exists clinic_assistant_messages_insert on public.clinic_assistant_messages;
create policy clinic_assistant_messages_insert on public.clinic_assistant_messages
for insert to authenticated
with check (
  patient_id = auth.uid()
  and public.clinic_is_patient()
  and exists (
    select 1
    from public.clinic_assistant_conversations c
    where c.id = conversation_id
      and c.patient_id = auth.uid()
      and c.expires_at > now()
  )
);

revoke all on public.clinic_profiles, public.clinic_services, public.clinic_providers,
  public.clinic_slots, public.clinic_intakes, public.clinic_appointments,
  public.clinic_queue_tickets, public.clinic_audit_log, public.clinic_visit_records,
  public.clinic_assistant_conversations, public.clinic_assistant_messages
from anon, authenticated;

grant select on public.clinic_profiles, public.clinic_services, public.clinic_providers,
  public.clinic_slots, public.clinic_intakes, public.clinic_appointments,
  public.clinic_audit_log, public.clinic_visit_records to authenticated;
grant update (name, phone) on public.clinic_profiles to authenticated;
grant insert, update, delete on public.clinic_services, public.clinic_providers to authenticated;
grant insert, update, delete on public.clinic_slots to authenticated;
grant insert, update, delete on public.clinic_visit_records to authenticated;
grant select (id, ticket, status, arrived_at) on public.clinic_queue_tickets to authenticated;
grant select on public.clinic_public_queue to authenticated;
grant select on public.clinic_assistant_conversations, public.clinic_assistant_messages to authenticated;
grant insert (id, patient_id, consent_version) on public.clinic_assistant_conversations to authenticated;
grant insert (conversation_id, patient_id, role, content) on public.clinic_assistant_messages to authenticated;

revoke all on function public.clinic_is_staff() from public, anon;
revoke all on function public.clinic_is_admin() from public, anon;
revoke all on function public.clinic_is_patient() from public, anon;
revoke all on function public.clinic_submit_intake(text, integer, text) from public, anon;
revoke all on function public.clinic_book_appointment(uuid, uuid) from public, anon;
revoke all on function public.clinic_extraction_daily_booking_counts(date[]) from public, anon;
revoke all on function public.clinic_cancel_appointment(uuid) from public, anon;
revoke all on function public.clinic_review_appointment(uuid, text, text, text) from public, anon;
revoke all on function public.clinic_advance_queue(uuid) from public, anon;
revoke all on function public.clinic_slot_is_allowed(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.clinic_create_slot(uuid, timestamptz, uuid) from public, anon;
revoke all on function public.clinic_staff_queue() from public, anon;
grant execute on function public.clinic_is_staff() to authenticated;
grant execute on function public.clinic_is_admin() to authenticated;
grant execute on function public.clinic_is_patient() to authenticated;
grant execute on function public.clinic_submit_intake(text, integer, text) to authenticated;
grant execute on function public.clinic_book_appointment(uuid, uuid) to authenticated;
grant execute on function public.clinic_extraction_daily_booking_counts(date[]) to authenticated;
grant execute on function public.clinic_cancel_appointment(uuid) to authenticated;
grant execute on function public.clinic_review_appointment(uuid, text, text, text) to authenticated;
grant execute on function public.clinic_advance_queue(uuid) to authenticated;
grant execute on function public.clinic_create_slot(uuid, timestamptz, uuid) to authenticated;
grant execute on function public.clinic_staff_queue() to authenticated;

do $$
declare
  table_name text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'The Supabase Realtime publication is missing.';
  end if;

  foreach table_name in array array[
    'clinic_profiles',
    'clinic_services',
    'clinic_slots',
    'clinic_intakes',
    'clinic_appointments',
    'clinic_queue_tickets',
    'clinic_audit_log',
    'clinic_visit_records',
    'clinic_assistant_messages'
  ] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end;
$$;

create or replace function public.clinic_purge_expired_assistant_conversations()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.clinic_assistant_conversations
  where expires_at <= now();
end;
$$;

revoke all on function public.clinic_purge_expired_assistant_conversations() from public, anon, authenticated;

do $$
declare
  existing_job record;
begin
  for existing_job in
    select jobid from cron.job where jobname = 'clinic-assistant-transcript-retention'
  loop
    perform cron.unschedule(existing_job.jobid);
  end loop;

  perform cron.schedule(
    'clinic-assistant-transcript-retention',
    '0 * * * *',
    'select public.clinic_purge_expired_assistant_conversations()'
  );
end;
$$;

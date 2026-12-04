begin;
create function explorer_private.explorer_trainer_activity(p_cohort uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.explorer_is_admin() then
  raise exception 'Adminisztrátori jogosultság szükséges.' using errcode='42501';
 end if;
 return (
  select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at desc), '[]'::jsonb)
  from (
   select user_id, 'case'::text as kind, day_id, case_id as reference, submitted_at as created_at,
     null::text as label
   from explorer_private.case_submissions where cohort_id = p_cohort
   union all
   select user_id, 'reflection', day_id, null, updated_at, null
   from explorer_private.day_reflections where cohort_id = p_cohort
   union all
   select b.user_id, 'visit_booking', null, null, b.created_at, v.program || ' · ' || d.day::text
   from explorer_private.visit_bookings b
   join explorer_private.visit_days d on d.id = b.day_id
   join explorer_private.visits v on v.id = d.visit_id
   join public.explorer_memberships m on m.cohort_id = p_cohort and m.user_id = b.user_id
   where m.status in ('approved','suspended') and (v.cohort_id = p_cohort or v.scope = 'all')
   union all
   select user_id, 'visit_report', null, null, created_at, title
   from explorer_private.visit_reports where cohort_id = p_cohort
  ) e
 );
end $$;

create function public.explorer_trainer_activity(p_cohort uuid) returns jsonb
language sql stable security invoker set search_path='' as $$
 select explorer_private.explorer_trainer_activity(p_cohort)
$$;
revoke all on function explorer_private.explorer_trainer_activity(uuid), public.explorer_trainer_activity(uuid)
 from public, anon, authenticated;
grant execute on function explorer_private.explorer_trainer_activity(uuid), public.explorer_trainer_activity(uuid)
 to authenticated;
commit;

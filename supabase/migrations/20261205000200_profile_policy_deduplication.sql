-- Keep the pre-existing, equivalent profile policies and remove duplicate names
-- introduced during the Auth foundation rollout.
drop policy if exists profiles_select_own on public.profiles;
drop policy if exists profiles_update_own on public.profiles;

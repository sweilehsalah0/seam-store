-- Run after the store owner has registered at /account.
-- Replace the phone with the verified Supabase Auth phone in E.164 format.
insert into public.user_roles (user_id, role)
select id, 'admin'
from auth.users
where phone = '+213XXXXXXXXX'
on conflict (user_id) do update set role = 'admin';

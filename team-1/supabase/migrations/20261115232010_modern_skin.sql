-- Onboarding offers a "Modern" fridge style, backed by a new skin id.
alter table public.profiles drop constraint if exists profiles_skin_check;
alter table public.profiles add constraint profiles_skin_check
  check (skin in ('classic', 'spooky', 'mint', 'cabin', 'night', 'modern'));

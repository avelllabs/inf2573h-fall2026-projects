-- Fridge skins were replaced by app themes, which are kept on the phone. Nothing reads this column
-- any more. Apply only after every phone runs a build without skins: older builds select it when
-- loading the profile.
alter table public.profiles drop constraint if exists profiles_skin_check;
alter table public.profiles drop column if exists skin;

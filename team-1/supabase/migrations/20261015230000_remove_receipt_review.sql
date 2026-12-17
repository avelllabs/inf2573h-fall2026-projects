-- Receipt scanning now goes through the Gemini `haul` function only; remove the Jev review quota.
drop function if exists public.reserve_receipt_review(uuid);
drop schema if exists receipt_review_private cascade;

-- Telegram alerts come with Pro as well as Premium.
update public.subscription_plans
   set features = features || jsonb_build_object('telegram', code in ('pro', 'premium'));

-- Telegram alerts become a Premium feature, and the Free plan gets tighter
-- limits so the paid plans are clearly worth it. (While payments are off,
-- everyone still gets Premium features: see getEntitlements.)
update public.subscription_plans
   set features = features || jsonb_build_object('telegram', code = 'premium');

update public.subscription_plans
   set limits = limits || '{"active_applications": 10, "saved_opportunities": 20}'::jsonb
 where code = 'free';

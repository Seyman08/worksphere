-- 0035 African employers' job boards, tried on each main job system. The
-- right one keeps working; wrong guesses are dropped automatically after
-- about a week of failing (see pruneBoards). New ones are also found from
-- links in jobs we already have.
create or replace function pg_temp.add_boards(p_key text, p_field text, p_ids text[]) returns void language sql as $$
  update public.opportunity_sources s
  set config = jsonb_set(coalesce(s.config, '{}'::jsonb), array[p_field],
    coalesce(s.config -> p_field, '[]'::jsonb) || coalesce((
      select jsonb_agg(jsonb_build_object('id', i))
      from unnest(p_ids) i
      where not exists (select 1 from jsonb_array_elements(coalesce(s.config -> p_field, '[]'::jsonb)) e where lower(coalesce(e ->> 'id', e #>> '{}')) = lower(i))
    ), '[]'::jsonb))
  where s.key = p_key;
$$;
select pg_temp.add_boards('greenhouse', 'boards', array['andela', 'flutterwave', 'paystack', 'moniepoint', 'kuda', 'kudabank', 'piggyvest', 'cowrywise', 'carbon', 'paga', 'opay', 'palmpay', 'interswitch', 'chippercash', 'lemfi', 'raenest', 'grey', 'mkopa', 'yoco', 'takealot', 'jumia', 'twiga', 'wave', 'sendwave', 'zepz', 'moove', 'bboxx', 'sunking', 'copia', 'helium', 'heliumhealth', 'bumpa', 'yellowcard', 'edenlife', 'sterling', 'flutterwavego', 'trove', 'risevest', 'bamboo', 'cleva', 'mono', 'okra', 'seamlesshr', 'terragon', 'tingo', 'semicolon', 'decagon', 'ajocard', 'brass', 'sudo']);
select pg_temp.add_boards('lever', 'sites', array['andela', 'flutterwave', 'paystack', 'moniepoint', 'kuda', 'kudabank', 'piggyvest', 'cowrywise', 'carbon', 'paga', 'opay', 'palmpay', 'interswitch', 'chippercash', 'lemfi', 'raenest', 'grey', 'mkopa', 'yoco', 'takealot', 'jumia', 'twiga', 'wave', 'sendwave', 'zepz', 'moove', 'bboxx', 'sunking', 'copia', 'helium', 'heliumhealth', 'bumpa', 'yellowcard', 'edenlife', 'sterling', 'flutterwavego', 'trove', 'risevest', 'bamboo', 'cleva', 'mono', 'okra', 'seamlesshr', 'terragon', 'tingo', 'semicolon', 'decagon', 'ajocard', 'brass', 'sudo']);
select pg_temp.add_boards('ashby', 'boards', array['andela', 'flutterwave', 'paystack', 'moniepoint', 'kuda', 'kudabank', 'piggyvest', 'cowrywise', 'carbon', 'paga', 'opay', 'palmpay', 'interswitch', 'chippercash', 'lemfi', 'raenest', 'grey', 'mkopa', 'yoco', 'takealot', 'jumia', 'twiga', 'wave', 'sendwave', 'zepz', 'moove', 'bboxx', 'sunking', 'copia', 'helium', 'heliumhealth', 'bumpa', 'yellowcard', 'edenlife', 'sterling', 'flutterwavego', 'trove', 'risevest', 'bamboo', 'cleva', 'mono', 'okra', 'seamlesshr', 'terragon', 'tingo', 'semicolon', 'decagon', 'ajocard', 'brass', 'sudo']);
select pg_temp.add_boards('workable', 'accounts', array['andela', 'flutterwave', 'paystack', 'moniepoint', 'kuda', 'kudabank', 'piggyvest', 'cowrywise', 'carbon', 'paga', 'opay', 'palmpay', 'interswitch', 'chippercash', 'lemfi', 'raenest', 'grey', 'mkopa', 'yoco', 'takealot', 'jumia', 'twiga', 'wave', 'sendwave', 'zepz', 'moove', 'bboxx', 'sunking', 'copia', 'helium', 'heliumhealth', 'bumpa', 'yellowcard', 'edenlife', 'sterling', 'flutterwavego', 'trove', 'risevest', 'bamboo', 'cleva', 'mono', 'okra', 'seamlesshr', 'terragon', 'tingo', 'semicolon', 'decagon', 'ajocard', 'brass', 'sudo']);
select pg_temp.add_boards('smartrecruiters', 'companies', array['Jumia', 'MTN', 'Interswitch', 'Dangote', 'Unilever', 'Nestle', 'Guinness', 'Diageo', 'Visa', 'Mastercard']);

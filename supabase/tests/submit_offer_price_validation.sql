-- Tests for the price checks in public.rpc_submit_offer.
-- Everything runs inside one transaction that is always rolled back, so no
-- test offer, vote or rate-limit entry is ever kept.
--
-- Result: the run ends with the notice/error text
--   "OK: submit-offer price validation tests passed (rolled back)"
-- Any other error text names the failing case.
BEGIN;

DO $test$
DECLARE
  o public.offers;
  rejected boolean;
  c record;
BEGIN
  -- 1. Bundle prices survive submission and readback exactly.
  FOR c IN
    SELECT * FROM (VALUES
      ('Oreo and Puff Cookies: two for $9', '2 for $9',
       'US Target Circle. Buy two qualifying packages for $4.50 each. Check local availability.'),
      ('Select Coca-Cola mini cans: two packs for $12', '2 for $12',
       'US Target Circle. Buy two eligible packs for $6 each. Check pack sizes and local availability.')
    ) AS t(title, label, description)
  LOOP
    o := public.rpc_submit_offer(gen_random_uuid(), c.title, 'Target', 'https://example.com/test',
      NULL, c.label, c.description, 'food', now(), NULL, NULL, NULL);
    SELECT * INTO o FROM public.offers WHERE id = o.id;
    IF o.title IS DISTINCT FROM c.title OR o.discount_label IS DISTINCT FROM c.label
       OR o.description IS DISTINCT FROM c.description THEN
      RAISE EXCEPTION 'FAIL readback changed: % | % | %', o.title, o.discount_label, o.description;
    END IF;
  END LOOP;

  -- 2. Ordinary discounts, free offers and non-US currencies are accepted unchanged.
  FOR c IN
    SELECT * FROM (VALUES
      ('10% off select Kerrygold butter', '10% off', 'Check qualifying packages.'),
      ('Free plan for small teams', 'Free', 'No card needed. Free forever.'),
      ('Free trial for 14 days', '14-day free trial', ''),
      ('Deux pour 9,50 €', '2 pour 9,50 €', 'Achetez-en deux pour 4,75 € chacun.'),
      ('Two for £9 at Tesco', '2 for £9', 'Buy two for £4.50 each.'),
      ('Airtime bundle', 'KSh 500 off', 'Save KSh 500 on orders over KSh 2,000.'),
      ('Half price hosting', '$0.50 first month', 'Then ₹499 or ¥800 per month. Great for each new site.'),
      ('Version 2.5 upgrade deal', 'Up to 76% off', 'Visit example.com for details. Costs 0.50 each.')
    ) AS t(title, label, description)
  LOOP
    o := public.rpc_submit_offer(gen_random_uuid(), c.title, 'Shop', 'https://example.com/test',
      NULL, c.label, c.description, 'other', now(), NULL, NULL, NULL);
    SELECT * INTO o FROM public.offers WHERE id = o.id;
    IF o.title IS DISTINCT FROM c.title OR o.discount_label IS DISTINCT FROM c.label
       OR o.description IS DISTINCT FROM c.description THEN
      RAISE EXCEPTION 'FAIL valid offer changed: % | % | %', o.title, o.discount_label, o.description;
    END IF;
  END LOOP;

  -- 3. Incomplete bundle prices and malformed amounts are rejected.
  FOR c IN
    SELECT * FROM (VALUES
      ('Oreo and Puff Cookies: two for $9', '2 for', 'Fine description.'),
      ('Oreo and Puff Cookies: two for $9', '2 for $', 'Fine description.'),
      ('Oreo and Puff Cookies: two for', '2 for $9', 'Fine description.'),
      ('Select Coca-Cola mini cans: two packs for', '2 for $12', 'Fine description.'),
      ('Oreo and Puff Cookies: two for $9', '2 for $9', 'Buy two qualifying packages for .50 each.'),
      ('Coca-Cola mini cans: two packs for $12', '2 for $12', 'Check pack sizes. Buy two at  each.'),
      ('Cookies: buy two for each', '2 for $9', 'Fine description.'),
      ('Cookies: two for $9', '2 for .50', 'Fine description.')
    ) AS t(title, label, description)
  LOOP
    rejected := false;
    BEGIN
      PERFORM public.rpc_submit_offer(gen_random_uuid(), c.title, 'Target', 'https://example.com/test',
        NULL, c.label, c.description, 'food', now(), NULL, NULL, NULL);
    EXCEPTION WHEN raise_exception THEN
      rejected := true;
    END;
    IF NOT rejected THEN
      RAISE EXCEPTION 'FAIL accepted a broken price: % | % | %', c.title, c.label, c.description;
    END IF;
  END LOOP;

  -- 4. Visitors still cannot write to the offers table directly.
  IF has_table_privilege('anon', 'public.offers', 'INSERT')
     OR has_table_privilege('anon', 'public.offers', 'UPDATE')
     OR has_table_privilege('anon', 'public.offers', 'DELETE')
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public'
                AND tablename = 'offers' AND cmd <> 'SELECT') THEN
    RAISE EXCEPTION 'FAIL public can write to offers directly';
  END IF;

  -- Force the rollback even when the runner ignores the ROLLBACK below.
  RAISE EXCEPTION 'OK: submit-offer price validation tests passed (rolled back)';
END
$test$;

ROLLBACK;

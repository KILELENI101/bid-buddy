CREATE OR REPLACE FUNCTION public.rpc_submit_offer(_visitor_key uuid, _title text, _merchant text, _url text, _coupon_code text, _discount_label text, _description text, _category text, _starts_at timestamp with time zone, _expires_at timestamp with time zone, _tint text, _initials text)
 RETURNS offers
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  created public.offers;
  -- Text that stops right before a price: "2 for", "two packs for", "2 for $".
  dangling_price constant text := '\m(for|at)\s*[$€£¥₹]?\s*$';
  -- A bundle with the unit price missing: "buy two at each", "two packages for each",
  -- or a gap where the amount was dropped: "at  each".
  missing_amount constant text :=
    '(\m([0-9]+|two|three|four|five|six|ten)\s+([a-z-]+\s+){0,3}(for|at)\s+each\M)|(\m(for|at)\s{2,}each\M)';
  -- An amount with no digit before the decimal point: "for .50 each".
  bare_decimal constant text := '(^|\s)\.[0-9]';
BEGIN
  PERFORM public.enforce_rate_limit('submit', _visitor_key::text, 5, 60);

  _title := btrim(_title);
  _merchant := btrim(_merchant);
  _url := btrim(_url);
  _discount_label := btrim(_discount_label);
  _description := btrim(coalesce(_description, ''));
  _category := btrim(_category);

  IF length(_title) < 3 OR length(_title) > 140 THEN RAISE EXCEPTION 'Title must be 3-140 characters.'; END IF;
  IF length(_merchant) < 1 OR length(_merchant) > 80 THEN RAISE EXCEPTION 'Merchant must be 1-80 characters.'; END IF;
  IF _url !~* '^https?://' OR length(_url) > 500 THEN RAISE EXCEPTION 'URL must be a valid http(s) link.'; END IF;
  IF length(_discount_label) < 1 OR length(_discount_label) > 40 THEN RAISE EXCEPTION 'Discount label must be 1-40 characters.'; END IF;
  IF length(_description) > 400 THEN RAISE EXCEPTION 'Description must be 400 characters or fewer.'; END IF;
  IF length(_category) < 1 OR length(_category) > 40 THEN RAISE EXCEPTION 'Category must be 1-40 characters.'; END IF;
  IF _coupon_code IS NOT NULL AND length(btrim(_coupon_code)) > 60 THEN RAISE EXCEPTION 'Coupon code must be 60 characters or fewer.'; END IF;

  IF _discount_label ~* dangling_price THEN
    RAISE EXCEPTION 'Discount label is missing its price. Write the full offer, for example "2 for $9".';
  END IF;
  IF _title ~* dangling_price THEN
    RAISE EXCEPTION 'Title is missing its price. Write the full offer, for example "two for $9".';
  END IF;
  IF _title ~* missing_amount OR _discount_label ~* missing_amount OR _description ~* missing_amount THEN
    RAISE EXCEPTION 'A price is missing its amount. Write it in full, for example "for $4.50 each".';
  END IF;
  IF _title ~ bare_decimal OR _discount_label ~ bare_decimal OR _description ~ bare_decimal THEN
    RAISE EXCEPTION 'A price looks incomplete. Write the full amount, for example "$4.50" or "0.50".';
  END IF;

  INSERT INTO public.offers (
    title, merchant, url, coupon_code, discount_label, description,
    category, starts_at, expires_at, tint, initials, owner_key
  ) VALUES (
    _title, _merchant, _url, nullif(btrim(coalesce(_coupon_code, '')), ''), _discount_label, _description,
    _category, coalesce(_starts_at, now()), _expires_at,
    coalesce(nullif(left(_tint, 60), ''), 'oklch(0.55 0.13 300)'),
    coalesce(nullif(upper(left(_initials, 4)), ''), 'OF'),
    _visitor_key::text
  ) RETURNING * INTO created;

  RETURN created;
END;
$function$;
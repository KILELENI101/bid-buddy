import { supabase } from "@/integrations/supabase/client";


export type Category = { id: string; label: string };

export const categories: Category[] = [
  { id: "all", label: "All" },
  { id: "software", label: "Software" },
  { id: "ai-tools", label: "AI tools" },
  { id: "saas", label: "SaaS" },
  { id: "hosting", label: "Hosting & domains" },
  { id: "marketing", label: "Marketing" },
  { id: "seo", label: "SEO" },
  { id: "design", label: "Design" },
  { id: "courses", label: "Courses & education" },
  { id: "finance", label: "Finance" },
  { id: "crypto", label: "Crypto" },
  { id: "retail", label: "Retail" },
  { id: "fashion", label: "Fashion" },
  { id: "electronics", label: "Electronics" },
  { id: "home", label: "Home & garden" },
  { id: "food", label: "Food & drink" },
  { id: "travel", label: "Travel" },
  { id: "health", label: "Health & fitness" },
  { id: "beauty", label: "Beauty" },
  { id: "pets", label: "Pets" },
  { id: "kids", label: "Kids & baby" },
  { id: "sports", label: "Sports & outdoors" },
  { id: "auto", label: "Automotive" },
  { id: "gaming", label: "Gaming" },
  { id: "entertainment", label: "Entertainment" },
  { id: "mobile", label: "Mobile & telecom" },
  { id: "business", label: "Business" },
  { id: "freelance", label: "Freelance & jobs" },
  { id: "events", label: "Events & tickets" },
  { id: "other", label: "Other" },
];

/** Turns any free-text niche into a stable category id. */
export function slugifyCategory(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
}

const titleCase = (id: string) =>
  id
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

export const categoryLabel = (id: string) =>
  categories.find((c) => c.id === id)?.label ?? titleCase(id);

/** Built-in categories plus any custom niche already used by a posted deal. */
export function allCategories(offers: { category: string }[]): Category[] {
  const known = new Set(categories.map((c) => c.id));
  const extra: Category[] = [];
  for (const o of offers) {
    if (!o.category || known.has(o.category)) continue;
    known.add(o.category);
    extra.push({ id: o.category, label: categoryLabel(o.category) });
  }
  extra.sort((a, b) => a.label.localeCompare(b.label));
  return [...categories, ...extra];
}


export type Offer = {
  id: string;
  title: string;
  merchant: string;
  url: string;
  coupon_code: string | null;
  discount_label: string;
  description: string;
  category: string;
  starts_at: string;
  expires_at: string | null;
  vote_count: number;
  clicks: number;
  views: number;
  tint: string;
  initials: string;
  owner_key: string | null;
  created_at: string;
};

export type RankedOffer = Offer & { rank: number };

export type Vote = { id: string; offer_id: string; voter_key: string; created_at: string };

export type RankTarget = {
  id: string;
  offer_id: string;
  owner_key: string;
  target_rank: number;
  created_at: string;
};

export const DAILY_VOTE_CREDITS = 10;

const VISITOR_STORAGE_KEY = "topoffer:visitor";

/** Browser-only. Returns a stable anonymous UUID for this visitor. */
export function readVisitorKey(): string {
  if (typeof window === "undefined") return "";
  let key = window.localStorage.getItem(VISITOR_STORAGE_KEY);
  if (!key) {
    key = crypto.randomUUID();
    window.localStorage.setItem(VISITOR_STORAGE_KEY, key);
  }
  return key;
}

const TINTS = [
  "oklch(0.62 0.17 275)",
  "oklch(0.6 0.14 175)",
  "oklch(0.58 0.2 300)",
  "oklch(0.72 0.17 60)",
  "oklch(0.65 0.16 20)",
  "oklch(0.5 0.12 200)",
  "oklch(0.7 0.16 330)",
  "oklch(0.62 0.15 145)",
];

export function tintFor(seed: string) {
  let n = 0;
  for (const ch of seed) n = (n + ch.charCodeAt(0)) % 9973;
  return TINTS[n % TINTS.length] as string;
}

export function initialsFor(value: string) {
  const parts = value
    .replace(/https?:\/\//, "")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  const letters = (parts[0]?.[0] ?? "O") + (parts[1]?.[0] ?? parts[0]?.[1] ?? "F");
  return letters.toUpperCase();
}

export const isLive = (o: Offer, now = Date.now()) =>
  new Date(o.starts_at).getTime() <= now && !isExpired(o, now);

export const isUpcoming = (o: Offer, now = Date.now()) =>
  new Date(o.starts_at).getTime() > now;

export const isExpired = (o: Offer, now = Date.now()) =>
  o.expires_at != null && new Date(o.expires_at).getTime() < now;

const time = (iso: string) => new Date(iso).getTime();
const byId = (a: Offer, b: Offer) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Board order: most clicks, then most votes, then newest, then id so ties never shuffle. */
export function compareOffers(a: Offer, b: Offer) {
  return (
    b.clicks - a.clicks ||
    b.vote_count - a.vote_count ||
    time(b.created_at) - time(a.created_at) ||
    byId(a, b)
  );
}

/** Assigns each deal its board rank using the default order. */
export function rankOffers(offers: Offer[]): RankedOffer[] {
  return [...offers].sort(compareOffers).map((o, i) => ({ ...o, rank: i + 1 }));
}

export const SORTS = [
  { id: "top", label: "Most clicks" },
  { id: "votes", label: "Most votes" },
  { id: "newest", label: "Newest" },
  { id: "ending", label: "Ending soon" },
] as const;

export type SortId = (typeof SORTS)[number]["id"];

export function isSortId(value: unknown): value is SortId {
  return typeof value === "string" && SORTS.some((s) => s.id === value);
}

/** Reorders deals for display; ranks already assigned stay with their deal. */
export function sortOffers<T extends Offer>(offers: T[], sort: SortId): T[] {
  if (sort === "top") return [...offers].sort(compareOffers);
  if (sort === "votes") {
    return [...offers].sort(
      (a, b) =>
        b.vote_count - a.vote_count ||
        b.clicks - a.clicks ||
        time(b.created_at) - time(a.created_at) ||
        byId(a, b),
    );
  }
  if (sort === "newest") {
    return [...offers].sort((a, b) => time(b.created_at) - time(a.created_at) || byId(a, b));
  }
  // Ending soon: dated deals by nearest expiry, deals with no end date last.
  return [...offers].sort((a, b) => {
    if (a.expires_at && b.expires_at) {
      return time(a.expires_at) - time(b.expires_at) || compareOffers(a, b);
    }
    if (a.expires_at) return -1;
    if (b.expires_at) return 1;
    return compareOffers(a, b);
  });
}

/** Live totals for the board: expired and not-yet-started deals are left out. */
export function boardTotals(offers: Offer[], now = Date.now()) {
  const live = offers.filter((o) => isLive(o, now));
  return {
    deals: live.length,
    clicks: live.reduce((sum, o) => sum + o.clicks, 0),
    votes: live.reduce((sum, o) => sum + o.vote_count, 0),
  };
}

/**
 * What a deal needs to pass the deal holding a higher spot: clicks to lead outright,
 * and, only when clicks are level, the votes that would break the tie.
 */
export function gapToOutrank(offer: Offer, holder: Offer): { clicks: number; votes: number | null } {
  return {
    clicks: Math.max(holder.clicks - offer.clicks + 1, 1),
    votes:
      holder.clicks === offer.clicks ? Math.max(holder.vote_count - offer.vote_count + 1, 1) : null,
  };
}

export function gapLabel(gap: { clicks: number; votes: number | null }) {
  const clicks = `${gap.clicks} more click${gap.clicks === 1 ? "" : "s"}`;
  return gap.votes === null
    ? clicks
    : `${clicks} or ${gap.votes} more vote${gap.votes === 1 ? "" : "s"}`;
}

export function timeLeft(iso: string | null) {
  if (!iso) return "no end date";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 24) return `${Math.max(hours, 1)}h left`;
  const days = Math.floor(hours / 24);
  return `${days}d left`;
}

export function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export const dayStart = (iso: string) => new Date(iso).toISOString().slice(0, 10);

// ——— data access ———
// Reads use the public (anon) client and are capped; every write goes through
// the secure server endpoint in offers.functions.ts.

/** Hard cap on how many offers a browser ever pulls down. */
export const MAX_PUBLIC_OFFERS = 500;

export const CLICK_TRACKING_ENABLED =
  import.meta.env['VITE_ENABLE_CLICK_TRACKING'] === "true";

export async function fetchOffers(): Promise<Offer[]> {
  const { data, error } = await supabase
    .from("offers")
    .select("*")
    .order("clicks", { ascending: false })
    .order("vote_count", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(MAX_PUBLIC_OFFERS);
  if (error) throw error;
  return (data ?? []) as Offer[];
}

export async function fetchMyVotes(voterKey: string): Promise<Vote[]> {
  if (!voterKey) return [];
  return (await callRpc<Vote[] | null>("rpc_my_votes", { _visitor_key: voterKey })) ?? [];
}

export async function fetchMyTargets(ownerKey: string): Promise<RankTarget[]> {
  if (!ownerKey) return [];
  return (await callRpc<RankTarget[] | null>("rpc_my_targets", { _visitor_key: ownerKey })) ?? [];
}

/**
 * Writes go through SECURITY DEFINER database functions. They validate input,
 * rate limit per visitor and log abuse events server-side, so the browser only
 * ever needs the publishable key — no service-role key anywhere.
 */
type RpcClient = {
  rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};
const rpcClient = supabase as unknown as RpcClient;

async function callRpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpcClient.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export async function toggleVote(offerId: string, voterKey: string): Promise<"added" | "removed"> {
  return callRpc<"added" | "removed">("rpc_toggle_vote", {
    _offer_id: offerId,
    _visitor_key: voterKey,
  });
}

export type NewOffer = {
  title: string;
  merchant: string;
  url: string;
  coupon_code: string | null;
  discount_label: string;
  description: string;
  category: string;
  starts_at: string;
  expires_at: string | null;
};

export async function submitOffer(offer: NewOffer, ownerKey: string): Promise<Offer> {
  return callRpc<Offer>("rpc_submit_offer", {
    _visitor_key: ownerKey,
    _title: offer.title,
    _merchant: offer.merchant,
    _url: offer.url,
    _coupon_code: offer.coupon_code,
    _discount_label: offer.discount_label,
    _description: offer.description,
    _category: offer.category,
    _starts_at: offer.starts_at,
    _expires_at: offer.expires_at,
    _tint: tintFor(offer.merchant + offer.title),
    _initials: initialsFor(offer.merchant || offer.title),
  });
}

export async function saveTarget(offerId: string, ownerKey: string, targetRank: number) {
  await callRpc("rpc_save_rank_target", {
    _offer_id: offerId,
    _visitor_key: ownerKey,
    _target_rank: targetRank,
  });
}

export async function removeTarget(offerId: string, ownerKey: string) {
  await callRpc("rpc_save_rank_target", {
    _offer_id: offerId,
    _visitor_key: ownerKey,
    _target_rank: null,
  });
}

export async function registerClick(offer: Offer, visitorKey: string) {
  if (!CLICK_TRACKING_ENABLED || !visitorKey) return;
  await callRpc("rpc_register_click", { _offer_id: offer.id, _visitor_key: visitorKey });
}

/** Reads one deal's saved counters, to reconcile the screen after a tracked click. */
export async function fetchOfferCounts(
  offerId: string,
): Promise<{ clicks: number; vote_count: number } | null> {
  const { data, error } = await supabase
    .from("offers")
    .select("clicks, vote_count")
    .eq("id", offerId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Counts one impression per deal per browser session, so conversion rates mean something. */
const SEEN_STORAGE_KEY = "topoffer:seen";

export async function registerViews(offerIds: string[], visitorKey: string) {
  if (!CLICK_TRACKING_ENABLED || !visitorKey || typeof window === "undefined") return;
  let seen: string[] = [];
  try {
    seen = JSON.parse(window.sessionStorage.getItem(SEEN_STORAGE_KEY) ?? "[]") as string[];
  } catch {
    seen = [];
  }
  const fresh = offerIds.filter((id) => !seen.includes(id)).slice(0, 40);
  if (fresh.length === 0) return;
  window.sessionStorage.setItem(SEEN_STORAGE_KEY, JSON.stringify([...seen, ...fresh]));
  for (const id of fresh) {
    try {
      await callRpc("rpc_register_view", { _offer_id: id, _visitor_key: visitorKey });
    } catch {
      return;
    }
  }
}

export const conversionRate = (offer: Offer) =>
  offer.views > 0 ? offer.clicks / offer.views : 0;

export const formatPercent = (value: number) =>
  `${(value * 100).toFixed(value >= 0.1 ? 0 : 1)}%`;


// ——— visitor traffic ———

export type VisitorStats = {
  visitors: number;
  returning: number;
  visits: number;
  today: number;
  week: number;
};

const VISIT_SESSION_KEY = "topoffer:visit-logged";

/** Records one visit per browser session for the traffic dashboard. */
export async function registerVisit(visitorKey: string) {
  if (!visitorKey || typeof window === "undefined") return;
  if (window.sessionStorage.getItem(VISIT_SESSION_KEY)) return;
  window.sessionStorage.setItem(VISIT_SESSION_KEY, "1");
  try {
    await callRpc("rpc_register_visit", { _visitor_key: visitorKey });
  } catch {
    return;
  }
}

export async function fetchVisitorStats(): Promise<VisitorStats> {
  const data = await callRpc<VisitorStats | null>("rpc_visitor_stats", {});
  return data ?? { visitors: 0, returning: 0, visits: 0, today: 0, week: 0 };
}

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, Globe, CalendarClock, Loader2, Plus, RotateCw, X } from "lucide-react";
import { PAGE_SIZE, Pagination } from "@/components/pagination";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { inRange, isRangeId } from "@/lib/ranges";
import { OfferRow } from "@/components/offer-row";
import { Tile } from "@/components/brand";
import { JsonLd } from "@/components/structured-data";
import { useMyVotes, useOffers, useToggleVote, useVisitorKey } from "@/hooks/use-offer-data";
import {
  SORTS,
  allCategories,
  boardTotals,
  isLive,
  isSortId,
  isUpcoming,
  rankOffers,
  sortOffers,
  slugifyCategory,
  submitOffer,
  timeLeft,
  type NewOffer,
  type RankedOffer,
} from "@/lib/offers";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "TOPOFFER — the community-ranked deals board" },
      {
        name: "description",
        content:
          "Post offers, deals and coupon codes in any niche. Clicks and votes decide the ranking, so the best discount holds #1.",
      },
      { property: "og:title", content: "TOPOFFER — the community-ranked deals board" },
      {
        property: "og:description",
        content: "Post deals and coupon codes. Clicks and votes decide the ranking — the best offer holds #1.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    category?: string | undefined;
    range?: string | undefined;
    q?: string | undefined;
    sort?: string | undefined;
    page?: number | undefined;
  } => {
    const page = Number(search["page"]);
    return {
      category: typeof search["category"] === "string" ? (search["category"] as string) : undefined,
      range: typeof search["range"] === "string" ? (search["range"] as string) : undefined,
      q: typeof search["q"] === "string" ? (search["q"] as string) : undefined,
      sort: typeof search["sort"] === "string" ? (search["sort"] as string) : undefined,
      page: Number.isInteger(page) && page > 1 ? page : undefined,
    };
  },
  component: Home,
});

/** Separator lines are drawn before these ranks. */
const TIER_MARKS = [11, 21, 31, 41, 51];



const emptyForm = {
  title: "",
  merchant: "",
  url: "",
  discount_label: "",
  coupon_code: "",
  description: "",
  category: "",
  customCategory: "",
  expires_at: "",
  neverExpires: true,
};

const inputClass =
  "h-13 rounded-full border border-border bg-card px-4 text-sm outline-none placeholder:text-muted-foreground focus:ring-2 focus:ring-ring/40";

function Home() {
  const { category, range: rangeParam, q, sort: sortParam, page: pageParam } = Route.useSearch();
  const navigate = useNavigate({ from: "/" });
  const visitorKey = useVisitorKey();
  const queryClient = useQueryClient();

  const { data: offers = [], isLoading, isFetching, error, refetch } = useOffers();
  const { data: myVotes = [] } = useMyVotes(visitorKey);
  const vote = useToggleVote(visitorKey);

  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const page = pageParam ?? 1;
  const sort = isSortId(sortParam) ? sortParam : "top";
  const setPage = (n: number) => {
    navigate({ search: (prev) => ({ ...prev, page: n > 1 ? n : undefined }), resetScroll: false });
    document.getElementById("board-top")?.scrollIntoView({ block: "start" });
  };
  const range = isRangeId(rangeParam) ? rangeParam : "all";
  const query = (q ?? "").trim().toLowerCase();

  const boardCategories = useMemo(() => allCategories(offers), [offers]);
  const active =
    category && boardCategories.some((c) => c.id === category) ? category : "all";
  const setActive = (id: string) => {
    navigate({
      search: (prev) => ({ ...prev, category: id, page: undefined }),
      resetScroll: false,
    });
  };

  const votedIds = useMemo(() => new Set(myVotes.map((v) => v.offer_id)), [myVotes]);

  const board = useMemo(() => {
    const live = offers.filter((o) => isLive(o) && inRange(o.created_at, range));
    const scoped = active === "all" ? live : live.filter((o) => o.category === active);
    const searched = query
      ? scoped.filter((o) =>
          `${o.title} ${o.merchant} ${o.coupon_code ?? ""} ${o.description}`
            .toLowerCase()
            .includes(query),
        )
      : scoped;
    return rankOffers(searched);
  }, [offers, active, range, query]);



  const pageCount = Math.max(1, Math.ceil(board.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  // Ranks come from the default order; another sort only changes the order they are shown in.
  const shown = useMemo(() => sortOffers(board, sort), [board, sort]);
  const pageOffers = shown.slice(pageStart, pageStart + PAGE_SIZE);
  const showPodium = sort === "top" && currentPage === 1;
  const podium = showPodium ? pageOffers.slice(0, 3) : [];
  const rest = showPodium ? pageOffers.slice(3) : pageOffers;

  const upcoming = useMemo(
    () =>
      offers
        .filter((o) => isUpcoming(o))
        .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
        .slice(0, 3),
    [offers],
  );

  const listSchema =
    pageOffers.length > 0
      ? {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: "Top-ranked deals on TOPOFFER",
          url: "https://top1deal.dev/",
          numberOfItems: board.length,
          itemListElement: pageOffers.slice(0, 50).map((offer, i) => ({
            "@type": "ListItem",
            position: pageStart + i + 1,
            item: {
              "@type": "Offer",
              name: offer.title,
              description: offer.description,
              url: offer.url,
              availability: "https://schema.org/InStock",
              seller: { "@type": "Organization", name: offer.merchant },
              ...(offer.coupon_code ? { couponCode: offer.coupon_code } : {}),
              ...(offer.expires_at ? { validThrough: offer.expires_at } : {}),
            },
          })),
        }
      : null;

  const totals = boardTotals(offers);

  const onVote = (id: string) => {
    if (!visitorKey) return;
    vote.mutate(id, {
      onSuccess: (result) => toast.success(result === "added" ? "Vote counted" : "Vote removed"),
      onError: () => toast.error("Couldn't save your vote. Try again."),
    });
  };

  const renderRow = (offer: RankedOffer) => (
    <div key={offer.id}>
      {sort === "top" && TIER_MARKS.includes(offer.rank) ? (
        <div className="flex items-center gap-3 py-4" aria-hidden="true">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Top {offer.rank - 1}
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>
      ) : null}
      <OfferRow
        offer={offer}
        voted={votedIds.has(offer.id)}
        pending={vote.isPending}
        onVote={onVote}
        mine={!!visitorKey && offer.owner_key === visitorKey}
      />
    </div>
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.url.trim()) {
      toast.error("A deal needs a title and a link.");
      return;
    }
    if (!form.discount_label.trim()) {
      toast.error("Add the discount, e.g. “30% off”.");
      return;
    }
    const chosenCategory =
      form.category === "__custom"
        ? slugifyCategory(form.customCategory)
        : form.category;
    if (!chosenCategory) {
      toast.error(
        form.category === "__custom"
          ? "Name your niche, e.g. “3D printing”."
          : "Pick a category for your deal.",
      );
      return;
    }
    if (!form.neverExpires && !form.expires_at) {
      toast.error("Add an expiry date or mark the deal as never expiring.");
      return;
    }
    const url = form.url.trim().startsWith("http") ? form.url.trim() : `https://${form.url.trim()}`;
    let merchant = form.merchant.trim();
    if (!merchant) {
      try {
        merchant = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        toast.error("That link doesn't look valid.");
        return;
      }
    }
    const payload: NewOffer = {
      title: form.title.trim(),
      merchant,
      url,
      coupon_code: form.coupon_code.trim() ? form.coupon_code.trim().toUpperCase() : null,
      discount_label: form.discount_label.trim(),
      description: form.description.trim() || "Submitted by a member of the community.",
      category: chosenCategory,
      starts_at: new Date().toISOString(),
      expires_at:
        !form.neverExpires && form.expires_at ? new Date(form.expires_at).toISOString() : null,
    };
    setSaving(true);
    try {
      await submitOffer(payload, visitorKey);
      await queryClient.invalidateQueries({ queryKey: ["offers"] });
      setForm(emptyForm);
      setFormOpen(false);
      setActive(chosenCategory);
      toast.success("Deal published", {
        description: "It's live on the board — clicks and votes decide how high it climbs.",
      });
    } catch {
      toast.error("Couldn't publish that deal. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen">
      <SiteHeader scope="board" />

      {listSchema ? <JsonLd data={listSchema} /> : null}

      <main className="mx-auto w-full max-w-6xl px-5">
        <div className="flex justify-center">
          <div
            data-testid="live-counts"
            aria-live="polite"
            className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-full border border-border bg-card px-4 py-1.5 text-xs text-muted-foreground shadow-card"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Loading live counts…</span>
              </>
            ) : error ? (
              <>
                <span>Couldn't load live counts.</span>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  disabled={isFetching}
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline disabled:opacity-60"
                >
                  <RotateCw className={`h-3 w-3 ${isFetching ? "animate-spin" : ""}`} />
                  Retry
                </button>
              </>
            ) : (
              <>
                <span className="h-1.5 w-1.5 rounded-full bg-live live-dot" />
                <span className="font-semibold text-foreground">
                  {totals.deals.toLocaleString("en-US")} active deals
                </span>
                <span aria-hidden="true">·</span>
                <span>{totals.clicks.toLocaleString("en-US")} clicks</span>
                <span aria-hidden="true">·</span>
                <span>{totals.votes.toLocaleString("en-US")} votes</span>
              </>
            )}
          </div>
        </div>

        <h1 className="mt-8 text-center text-4xl font-bold tracking-tight sm:text-5xl">
          The best offer wins <span className="text-primary">#1</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-center text-sm text-muted-foreground">
          Post an offer, deal or coupon code in any niche. Clicks and votes move it up the board —
          no bidding, no paid placement, no account needed.
        </p>

        <div className="mt-8">
          {formOpen ? (
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={handleSubmit}>
              <input
                autoFocus
                aria-label="Deal title"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Deal title — e.g. “Acme Pro — 40% off annual”"
                className={`${inputClass} sm:col-span-2`}
              />
              <div className="relative">
                <Globe className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  aria-label="Link to the offer"
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  placeholder="Link to the offer"
                  className={`${inputClass} w-full pl-11 pr-4`}
                />
              </div>
              <input
                aria-label="Discount"
                value={form.discount_label}
                onChange={(e) => setForm({ ...form, discount_label: e.target.value })}
                placeholder="Discount — 30% off, BOGO, free trial…"
                className={inputClass}
              />
              <input
                aria-label="Coupon code (optional)"
                value={form.coupon_code}
                onChange={(e) => setForm({ ...form, coupon_code: e.target.value })}
                placeholder="Coupon code (optional)"
                className={`${inputClass} uppercase placeholder:normal-case`}
              />
              <div className="relative">
                <select
                  aria-label="Deal category"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-13 w-full appearance-none rounded-full border border-border bg-card pl-4 pr-10 text-sm outline-none focus:ring-2 focus:ring-ring/40"
                >
                  <option value="" disabled>
                    Choose a category
                  </option>
                  {boardCategories
                    .filter((c) => c.id !== "all")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  <option value="__custom">+ My own niche…</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              </div>
              {form.category === "__custom" ? (
                <input
                  aria-label="Your own niche name"
                  value={form.customCategory}
                  onChange={(e) => setForm({ ...form, customCategory: e.target.value })}
                  placeholder="Name your niche — e.g. “3D printing”"
                  className={`${inputClass} sm:col-start-2`}
                />
              ) : null}
              <input
                aria-label="Deal description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="One line on what you get"
                className={inputClass}
              />

              <div className="flex flex-col gap-2">
                <label className="flex h-13 items-center gap-3 rounded-full border border-border bg-card px-4 text-sm text-muted-foreground">
                  Expires
                  <input
                    type="date"
                    disabled={form.neverExpires}
                    value={form.expires_at}
                    onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                    className="flex-1 bg-transparent text-foreground outline-none disabled:opacity-40"
                  />
                </label>
                <label className="flex items-center gap-2 px-4 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={form.neverExpires}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        neverExpires: e.target.checked,
                        expires_at: e.target.checked ? "" : form.expires_at,
                      })
                    }
                    className="h-4 w-4 accent-[var(--primary)]"
                  />
                  Never expires
                </label>
              </div>
              <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row">
                <button
                  disabled={saving}
                  className="h-13 flex-1 rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-pop transition-transform hover:-translate-y-0.5 disabled:opacity-60"
                >
                  {saving ? "Publishing…" : "Publish deal"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setForm(emptyForm);
                  }}
                  className="flex h-13 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-6 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="flex h-13 w-full items-center justify-center gap-2 rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-pop transition-transform hover:-translate-y-0.5"
            >
              <Plus className="h-4 w-4" />
              Post this deal
            </button>
          )}
        </div>

        <div id="board-top" className="mt-10 scroll-mt-4" />




        {error ? (
          <div className="mt-6 rounded-xl bg-surface p-6 text-center text-sm text-muted-foreground">
            <p>Couldn't load the board.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
            >
              <RotateCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
              Try again
            </button>
          </div>
        ) : null}

        {podium.length > 0 ? (
          <section className="mt-6 space-y-2" aria-labelledby="podium-heading">
            <h2 id="podium-heading" className="text-lg font-bold">
              Podium — the top 3 deals
            </h2>
            {podium.map(renderRow)}
          </section>
        ) : null}


        {isLoading ? (
          <section className="mt-6 space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 animate-pulse rounded-xl bg-surface" />
            ))}
          </section>
        ) : null}

        {upcoming.length > 0 ? (
          <section className="mt-10">
            <div className="flex items-baseline justify-between">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <CalendarClock className="h-4 w-4 text-primary" />
                Starting soon
              </h2>
              <Link to="/today" className="text-sm text-muted-foreground hover:text-foreground">
                My dashboard
              </Link>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {upcoming.map((o) => (
                <div
                  key={o.id}
                  className="flex gap-3 rounded-xl border border-border bg-card p-4 shadow-card"
                >
                  <Tile initials={o.initials} tint={o.tint} size="sm" />
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold">{o.title}</h3>
                    <p className="line-clamp-2 text-xs text-muted-foreground">{o.description}</p>
                    <p className="mt-1 text-sm font-bold text-primary">{o.discount_label}</p>
                    <p className="text-xs text-muted-foreground">
                      opens {new Date(o.starts_at).toLocaleDateString()} · {timeLeft(o.expires_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-10 space-y-2" aria-labelledby="all-deals-heading">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="all-deals-heading" className="text-lg font-bold">
              All ranked deals
            </h2>
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              Sort by
              <select
                aria-label="Sort deals"
                value={sort}
                onChange={(e) =>
                  navigate({
                    search: (prev) => ({
                      ...prev,
                      sort: e.target.value === "top" ? undefined : e.target.value,
                      page: undefined,
                    }),
                    resetScroll: false,
                  })
                }
                className="h-9 rounded-full border border-border bg-card px-3 text-sm font-semibold text-foreground outline-none focus:ring-2 focus:ring-ring/40"
              >
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {rest.map(renderRow)}
          {!isLoading && board.length === 0 ? (
            <p className="rounded-xl bg-surface p-8 text-center text-sm text-muted-foreground">
              No live deals in this category yet — post one and it starts at #1.
            </p>
          ) : null}
        </section>


        <Pagination
          page={currentPage}
          pageCount={pageCount}
          onPage={setPage}
          label="Board pagination"
        />

        <section
          className="mt-14 rounded-3xl border border-border bg-card p-6 shadow-card sm:p-8"
          aria-labelledby="seo-heading"
        >
          <h2 id="seo-heading" className="text-2xl font-bold tracking-tight">
            Free AI and software deals, ranked by real people
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            TOPOFFER collects free plans, generous trials, student packs, discounts and coupon
            codes for AI tools, developer software, hosting, design apps, marketing and SEO
            platforms, and online courses. Nothing is sponsored: deals are ranked by how many people
            open them, then by votes, so the ones worth your time float to the top.
          </p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            <div>
              <h3 className="text-sm font-bold">Free AI tools</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Free tiers and trials for chat assistants, image tools and AI coding helpers.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-bold">Software &amp; hosting</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Developer tools, hosting, domains and databases with free plans or student perks.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-bold">Coupon codes</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Codes posted by the community, with the discount and expiry shown up front.
              </p>
            </div>
          </div>
          <nav className="mt-6 flex flex-wrap gap-2" aria-label="Explore TOPOFFER">
            <Link
              to="/deals"
              className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
            >
              Browse the deals feed
            </Link>
            <Link
              to="/calendar"
              className="rounded-full border border-border px-4 py-2 text-sm font-semibold hover:bg-secondary"
            >
              See what expires next
            </Link>
            <Link
              to="/categories"
              className="rounded-full border border-border px-4 py-2 text-sm font-semibold hover:bg-secondary"
            >
              All categories
            </Link>
          </nav>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

import { describe, expect, it } from "vitest";
import { boardTotals, gapToOutrank, rankOffers, sortOffers, type Offer } from "@/lib/offers";

const NOW = new Date("2026-12-27T12:00:00Z").getTime();

const offer = (id: string, patch: Partial<Offer> = {}): Offer => ({
  id,
  title: id,
  merchant: "m",
  url: "https://example.com",
  coupon_code: null,
  discount_label: "Free",
  description: "",
  category: "other",
  starts_at: "2026-01-01T00:00:00Z",
  expires_at: null,
  vote_count: 0,
  clicks: 0,
  views: 0,
  tint: "",
  initials: "",
  owner_key: null,
  created_at: "2026-06-01T00:00:00Z",
  ...patch,
});

const ids = (list: Offer[]) => list.map((o) => o.id);

describe("default board ranking", () => {
  it("orders by most clicks, then most votes, then newest, then id", () => {
    const ranked = rankOffers([
      offer("tie-b"),
      offer("tie-a"),
      offer("newer", { created_at: "2026-07-01T00:00:00Z" }),
      offer("voted", { vote_count: 9 }),
      offer("clicked", { clicks: 1 }),
      offer("clicked-and-voted", { clicks: 1, vote_count: 2 }),
    ]);
    expect(ids(ranked)).toEqual([
      "clicked-and-voted",
      "clicked",
      "voted",
      "newer",
      "tie-a",
      "tie-b",
    ]);
    expect(ranked.map((o) => o.rank)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe("alternative sorts", () => {
  const list = [
    offer("a", { clicks: 5, vote_count: 1, expires_at: "2027-03-01T00:00:00Z" }),
    offer("b", { vote_count: 7, created_at: "2026-09-01T00:00:00Z" }),
    offer("c", { clicks: 2, expires_at: "2027-01-05T00:00:00Z" }),
  ];
  it("most votes puts votes ahead of clicks", () => {
    expect(ids(sortOffers(list, "votes"))).toEqual(["b", "a", "c"]);
  });
  it("newest uses the posting date", () => {
    expect(ids(sortOffers(list, "newest"))[0]).toBe("b");
  });
  it("ending soon lists the nearest expiry first and no-end-date deals last", () => {
    expect(ids(sortOffers(list, "ending"))).toEqual(["c", "a", "b"]);
  });
});

describe("live counts", () => {
  it("leave out expired and upcoming deals", () => {
    const totals = boardTotals(
      [
        offer("live", { clicks: 3, vote_count: 2 }),
        offer("expired", { clicks: 10, vote_count: 10, expires_at: "2026-12-01T00:00:00Z" }),
        offer("upcoming", { clicks: 20, vote_count: 20, starts_at: "2027-02-01T00:00:00Z" }),
      ],
      NOW,
    );
    expect(totals).toEqual({ deals: 1, clicks: 3, votes: 2 });
  });
});

describe("rank goal gap", () => {
  it("needs clicks to lead when the holder has more clicks", () => {
    expect(gapToOutrank(offer("me", { clicks: 1 }), offer("them", { clicks: 4 }))).toEqual({
      clicks: 4,
      votes: null,
    });
  });
  it("offers votes as a tie-break when clicks are level", () => {
    expect(
      gapToOutrank(offer("me", { clicks: 2, vote_count: 1 }), offer("them", { clicks: 2, vote_count: 3 })),
    ).toEqual({ clicks: 1, votes: 3 });
  });
});

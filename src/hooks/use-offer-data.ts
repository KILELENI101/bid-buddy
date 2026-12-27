import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CLICK_TRACKING_ENABLED,
  fetchMyTargets,
  fetchOfferCounts,
  registerClick,
  type Offer,
  fetchVisitorStats,
  fetchMyVotes,
  fetchOffers,
  readVisitorKey,
  registerVisit,
  toggleVote,
} from "@/lib/offers";

/** Anonymous visitor id from localStorage. Empty string until hydrated. */
export function useVisitorKey() {
  const [key, setKey] = useState("");
  useEffect(() => {
    setKey(readVisitorKey());
  }, []);
  return key;
}

export function useOffers() {
  return useQuery({ queryKey: ["offers"], queryFn: fetchOffers, staleTime: 5 * 60_000, refetchOnWindowFocus: false, gcTime: 10 * 60_000 });
}

export function useMyVotes(voterKey: string) {
  return useQuery({
    queryKey: ["votes", voterKey],
    queryFn: () => fetchMyVotes(voterKey),
    enabled: voterKey !== "",
  });
}

export function useMyTargets(ownerKey: string) {
  return useQuery({
    queryKey: ["targets", ownerKey],
    queryFn: () => fetchMyTargets(ownerKey),
    enabled: ownerKey !== "",
  });
}

export function useToggleVote(voterKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (offerId: string) => toggleVote(offerId, voterKey),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["offers"] });
      void qc.invalidateQueries({ queryKey: ["votes", voterKey] });
    },
  });
}

/** Deals whose click is being saved right now, so one activation is never counted twice. */
const clicksInFlight = new Set<string>();

/**
 * Counts a "Get deal" activation: the visible count and ranking move at once, the click is
 * saved, then the saved number replaces the estimate. A failed save is undone on screen.
 * Never throws, so the merchant link always opens.
 */
export function useTrackClick() {
  const qc = useQueryClient();
  return useCallback(
    (offer: Offer) => {
      const visitorKey = readVisitorKey();
      if (!CLICK_TRACKING_ENABLED || !visitorKey || clicksInFlight.has(offer.id)) return;
      clicksInFlight.add(offer.id);

      const patch = (change: (o: Offer) => Offer) =>
        qc.setQueryData<Offer[]>(["offers"], (list) =>
          list?.map((o) => (o.id === offer.id ? change(o) : o)),
        );

      patch((o) => ({ ...o, clicks: o.clicks + 1 }));
      registerClick(offer, visitorKey)
        .then(
          async () => {
            const saved = await fetchOfferCounts(offer.id).catch(() => null);
            if (saved) patch((o) => ({ ...o, ...saved }));
          },
          () => patch((o) => ({ ...o, clicks: Math.max(o.clicks - 1, 0) })),
        )
        .finally(() => clicksInFlight.delete(offer.id));
    },
    [qc],
  );
}

/** Logs this browser's visit once per session, for the traffic dashboard. */
export function useTrackVisit(visitorKey: string) {
  useEffect(() => {
    if (!visitorKey) return;
    void registerVisit(visitorKey);
  }, [visitorKey]);
}

export function useVisitorStats() {
  return useQuery({
    queryKey: ["visitor-stats"],
    queryFn: fetchVisitorStats,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
}

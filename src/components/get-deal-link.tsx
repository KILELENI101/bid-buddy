import { ArrowUpRight } from "lucide-react";
import { useTrackClick } from "@/hooks/use-offer-data";
import type { Offer } from "@/lib/offers";

/** Outbound merchant link. Tracking runs alongside the navigation and can never block it. */
export function GetDealLink({ offer }: { offer: Offer }) {
  const trackClick = useTrackClick();
  const track = () => {
    try {
      trackClick(offer);
    } catch {
      // The link must open even when tracking is unavailable.
    }
  };

  return (
    <a
      href={offer.url}
      target="_blank"
      rel="nofollow noopener"
      onClick={track}
      onAuxClick={(e) => {
        if (e.button === 1) track();
      }}
      className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-transform hover:-translate-y-0.5"
    >
      Get deal <ArrowUpRight className="h-3 w-3" />
    </a>
  );
}

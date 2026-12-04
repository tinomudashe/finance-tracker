import { useEffect, useState } from "react";

export const BP_SM = "(min-width: 640px)";
export const BP_MD = "(min-width: 768px)";
export const BP_LG = "(min-width: 1024px)";

function getInitialMatch(query: string, fallback = false): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return fallback;
  }
  return window.matchMedia(query).matches;
}

/**
 * Event-driven media query hook backed strictly by `window.matchMedia` `"change"` events.
 * Fires ONLY when a CSS breakpoint is crossed — zero `window.innerWidth` resize polling.
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  const [matches, setMatches] = useState<boolean>(() => getInitialMatch(query, fallback));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }

    const media = window.matchMedia(query);
    setMatches(media.matches);

    const listener = (e: MediaQueryListEvent) => setMatches(e.matches);
    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    }

    media.addListener(listener);
    return () => media.removeListener(listener);
  }, [query]);

  return matches;
}

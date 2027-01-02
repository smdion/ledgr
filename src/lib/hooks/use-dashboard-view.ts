"use client";

import { useSyncExternalStore } from "react";
import {
  DASHBOARD_VIEW_COOKIE,
  type DashboardView,
} from "@/lib/config/dashboard-view";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/** The pick made since this page loaded. Kept out of the component: hiding amounts remounts the
 *  page, and going back to it can reuse the HTML drawn before the pick. */
let picked: DashboardView | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function pickDashboardView(view: DashboardView) {
  document.cookie = `${DASHBOARD_VIEW_COOKIE}=${view};path=/;max-age=${ONE_YEAR_SECONDS};samesite=lax`;
  picked = view;
  listeners.forEach((listener) => listener());
}

/** The Dashboard's view in this browser: `saved` is the cookie as the server read it, null before
 *  the first pick. */
export function useDashboardView(saved: DashboardView | null) {
  const view = useSyncExternalStore(
    subscribe,
    () => picked ?? saved,
    () => saved,
  );
  return [view, pickDashboardView] as const;
}

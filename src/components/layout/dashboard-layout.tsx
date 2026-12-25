"use client";

import { createContext, useContext, useState } from "react";
import { IconButton } from "@/components/ui/button";
import { Sidebar } from "./sidebar";

/** Opens the phone menu; null outside the dashboard layout. */
const OpenMenuContext = createContext<(() => void) | null>(null);

/** The phone menu button, at the start of the header bar below `md`. */
export function MenuButton() {
  const openMenu = useContext(OpenMenuContext);
  if (!openMenu) return null;
  return (
    <IconButton
      aria-label="Open navigation menu"
      onClick={openMenu}
      className="touch-target text-primary md:hidden print:hidden"
    >
      <svg
        aria-hidden="true"
        className="h-5 w-5"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M4 6h16M4 12h16M4 18h16"
        />
      </svg>
    </IconButton>
  );
}

export function DashboardLayout({
  user,
  isDemoOnly,
  children,
}: {
  user: { name: string; role: string };
  isDemoOnly?: boolean;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="flex min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-1/2 focus:z-50 focus:-translate-x-1/2 focus:rounded-md focus:bg-blue-600 focus:px-4 focus:py-2 focus:text-sm focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>
      <Sidebar
        user={user}
        isDemoOnly={isDemoOnly}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
      />
      <main
        id="main-content"
        tabIndex={-1}
        className="bg-surface-sunken text-primary flex-1 overflow-auto outline-none"
      >
        <OpenMenuContext value={() => setMobileOpen(true)}>
          {children}
        </OpenMenuContext>
      </main>
    </div>
  );
}

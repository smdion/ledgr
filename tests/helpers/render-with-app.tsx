/**
 * Render a component or hook inside the app's real user provider.
 *
 * The test names who is signed in: a role and the permissions they hold.
 * `useUser`, `isAdmin`, `hasPermission` and `canTakeStep` then run as in the
 * app, so a test proves the page's real gate. Never mock `user-context`
 * beside this helper: a mocked gate can pass a check the real one refuses.
 */
import type { ReactElement, ReactNode } from "react";
import {
  render,
  renderHook,
  type RenderHookOptions,
  type RenderOptions,
} from "@testing-library/react";
import { UserProvider } from "@/lib/context/user-context";
import type { Permission } from "@/lib/config/permissions";

/** Who is signed in. An admin holds every permission. */
export type AppUser = {
  role: "admin" | "viewer";
  permissions?: Permission[];
  name?: string;
};

function appProviders({ role, permissions = [], name = "Test" }: AppUser) {
  const user = { name, role, permissions };
  return function AppProviders({ children }: { children: ReactNode }) {
    return <UserProvider user={user}>{children}</UserProvider>;
  };
}

/** `render` inside the real user provider. A rerender keeps the same user. */
export function renderWithApp(
  ui: ReactElement,
  user: AppUser,
  options: Omit<RenderOptions, "wrapper"> = {},
) {
  return render(ui, { ...options, wrapper: appProviders(user) });
}

/** `renderHook` inside the real user provider. */
export function renderHookWithApp<Result, Props>(
  hook: (props: Props) => Result,
  user: AppUser,
  options: Omit<RenderHookOptions<Props>, "wrapper"> = {},
) {
  return renderHook(hook, { ...options, wrapper: appProviders(user) });
}

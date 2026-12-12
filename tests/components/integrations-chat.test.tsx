/**
 * Settings → Integrations → Chat: the key form with no key saved, the key's
 * buttons once one is, and the four settings saved through
 * settings.appSettings.upsert.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as trpcMock from "./trpc-mock";
import { UserProvider } from "@/lib/context/user-context";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const SETTINGS = {
  enabled: true,
  model: "claude-sonnet-5-5" as const,
  dailyQuestionCap: 50,
  toolCallCap: 8,
};

beforeEach(() => {
  trpcMock.resetTrpcMock();
  trpcMock.setQuery("chat.getSettings", SETTINGS);
  for (const path of [
    "chat.saveKey",
    "chat.removeKey",
    "settings.appSettings.upsert",
  ] as const)
    trpcMock.holdMutation(path);
});

async function renderCard() {
  const { ChatCard } = await import("@/components/settings/integrations-chat");
  render(
    <UserProvider user={{ name: "Alex", role: "admin", permissions: [] }}>
      <ChatCard />
    </UserProvider>,
  );
}

const NO_KEY = { credentials: "none", available: false } as const;
const KEY_SAVED = { credentials: "ok", available: true } as const;

describe("ChatCard", () => {
  it("asks for a key when none is saved, and saves the one entered", async () => {
    trpcMock.setQuery("chat.getStatus", NO_KEY);
    await renderCard();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    fireEvent.change(screen.getByLabelText("API Key"), {
      target: { value: "sk-invented" },
    });
    fireEvent.click(screen.getByRole("button", { name: /connect/i }));
    expect(trpcMock.mutationCalls("chat.saveKey")).toEqual([
      { apiKey: "sk-invented" },
    ]);
  });

  it("offers to change or remove a saved key, never showing it", async () => {
    trpcMock.setQuery("chat.getStatus", KEY_SAVED);
    await renderCard();
    expect(screen.queryByLabelText("API Key")).toBeNull();
    expect(screen.getByRole("button", { name: "Change Key" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Remove" })).toBeVisible();
  });

  it("saves chat off through the app settings", async () => {
    trpcMock.setQuery("chat.getStatus", KEY_SAVED);
    await renderCard();
    fireEvent.click(screen.getByRole("switch", { name: "Chat on" }));
    expect(trpcMock.mutationCalls("settings.appSettings.upsert")).toEqual([
      { key: "chat_enabled", value: false },
    ]);
  });

  it("shows the model and both caps as they apply", async () => {
    trpcMock.setQuery("chat.getStatus", KEY_SAVED);
    await renderCard();
    expect(screen.getByText("claude-sonnet-5-5")).toBeVisible();
    expect(screen.getByText("50")).toBeVisible();
    expect(screen.getByText("8")).toBeVisible();
  });
});

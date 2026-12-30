/**
 * Settings → Integrations → Chat: the key form with no key saved, the key's
 * buttons once one is, and the four settings saved through
 * settings.appSettings.upsert.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import * as trpcMock from "./trpc-mock";
import { renderWithApp } from "../helpers/render-with-app";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const SONNET = {
  id: "claude-sonnet-5-5",
  name: "Claude Sonnet 5.5",
  efforts: ["low" as const, "medium" as const, "high" as const],
  maxTokens: null,
};
const SMALL = {
  id: "claude-small-1",
  name: "Claude Small",
  efforts: [],
  maxTokens: 64_000,
};

const SETTINGS = {
  enabled: true,
  allowedModels: [SONNET],
  model: SONNET,
  effort: "medium" as const,
  dailyQuestionCap: 50,
  toolCallCap: 8,
};

beforeEach(() => {
  trpcMock.resetTrpcMock();
  trpcMock.setQuery("chat.getSettings", SETTINGS);
  for (const path of [
    "chat.saveKey",
    "chat.removeKey",
    "chat.setAllowedModels",
    "chat.setModel",
    "chat.setEffort",
    "settings.appSettings.upsert",
  ] as const)
    trpcMock.holdMutation(path);
});

async function renderCard() {
  const { ChatCard } = await import("@/components/settings/integrations-chat");
  renderWithApp(<ChatCard />, { name: "Alex", role: "admin" });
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

  it("says names go with each question, Ledgr saves no conversation, and links to Help", async () => {
    trpcMock.setQuery("chat.getStatus", NO_KEY);
    await renderCard();
    expect(
      screen.getByText(
        /names, figures and single transactions \(date, payee, category, account, amount\)/,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(/Nothing double-checks the chat's figures/),
    ).toBeVisible();
    expect(screen.getByText(/Ledgr saves no conversation/)).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Is the chat secure?" }),
    ).toHaveAttribute("href", "/help");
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

  it("shows the model, its effort and both caps as they apply", async () => {
    trpcMock.setQuery("chat.getStatus", KEY_SAVED);
    trpcMock.setQuery("chat.listModels", { models: [SMALL, SONNET] });
    await renderCard();
    expect(screen.getByLabelText("Model")).toHaveValue(SONNET.id);
    expect(screen.getByLabelText("Effort")).toHaveValue("medium");
    expect(screen.getByText("50")).toBeVisible();
    expect(screen.getByText("8")).toBeVisible();
  });

  it("lists a new model unticked, and saves a tick", async () => {
    trpcMock.setQuery("chat.getStatus", KEY_SAVED);
    trpcMock.setQuery("chat.listModels", { models: [SMALL, SONNET] });
    await renderCard();
    // The model in use can't be switched off.
    expect(screen.getByRole("switch", { name: SONNET.name })).toBeDisabled();
    const small = screen.getByRole("switch", { name: SMALL.name });
    expect(small).not.toBeChecked();
    fireEvent.click(small);
    expect(trpcMock.mutationCalls("chat.setAllowedModels")).toEqual([
      { ids: [SONNET.id, SMALL.id] },
    ]);
  });

  it("saves the model in use and its effort", async () => {
    trpcMock.setQuery("chat.getStatus", KEY_SAVED);
    trpcMock.setQuery("chat.getSettings", {
      ...SETTINGS,
      allowedModels: [SONNET, SMALL],
    });
    trpcMock.setQuery("chat.listModels", { models: [SMALL, SONNET] });
    await renderCard();
    fireEvent.change(screen.getByLabelText("Model"), {
      target: { value: SMALL.id },
    });
    fireEvent.change(screen.getByLabelText("Effort"), {
      target: { value: "high" },
    });
    expect(trpcMock.mutationCalls("chat.setModel")).toEqual([{ id: SMALL.id }]);
    expect(trpcMock.mutationCalls("chat.setEffort")).toEqual([
      { effort: "high" },
    ]);
  });

  it("keeps the current choice when the list can't be fetched", async () => {
    trpcMock.setQuery("chat.getStatus", KEY_SAVED);
    trpcMock.setQuery("chat.listModels", { models: null });
    await renderCard();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Couldn't fetch the model list",
    );
    expect(screen.getByRole("switch", { name: SONNET.name })).toBeChecked();
    expect(screen.getByLabelText("Model")).toHaveValue(SONNET.id);
  });

  it("offers no effort for a model without one", async () => {
    trpcMock.setQuery("chat.getStatus", NO_KEY);
    trpcMock.setQuery("chat.getSettings", {
      ...SETTINGS,
      allowedModels: [SMALL],
      model: SMALL,
      effort: null,
    });
    await renderCard();
    expect(screen.queryByLabelText("Effort")).toBeNull();
    expect(screen.getByText("Not offered by this model")).toBeVisible();
  });
});

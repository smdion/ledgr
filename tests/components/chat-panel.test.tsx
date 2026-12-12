/**
 * The chat button and drawer: the button shows only while the chat is
 * available; the drawer loads on the first open, sends the whole thread to
 * /api/chat with each question, keeps it only while open, and says so
 * plainly when the route isn't there.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as trpcMock from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const reply = (status: number, body: unknown) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );

beforeEach(() => {
  trpcMock.resetTrpcMock();
  fetchMock.mockReset();
});

async function renderButton() {
  const { ChatButton } = await import("@/components/chat/chat-button");
  return render(<ChatButton />);
}

async function ask(question: string) {
  fireEvent.change(screen.getByLabelText("Question"), {
    target: { value: question },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
}

describe("ChatButton", () => {
  it("is hidden while the chat isn't available", async () => {
    trpcMock.setQuery("chat.getStatus", {
      credentials: "ok",
      available: false,
    });
    await renderButton();
    expect(screen.queryByRole("button", { name: /ask/i })).toBeNull();
  });

  it("is hidden before the status loads", async () => {
    await renderButton();
    expect(screen.queryByRole("button", { name: /ask/i })).toBeNull();
  });

  it("opens the drawer, which sends the whole thread with each question", async () => {
    trpcMock.setQuery("chat.getStatus", { credentials: "ok", available: true });
    await renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
    await screen.findByRole("dialog");

    fetchMock.mockReturnValueOnce(reply(200, { answer: "First answer" }));
    await ask("First question");
    expect(await screen.findByText("First answer")).toBeVisible();

    fetchMock.mockReturnValueOnce(reply(200, { answer: "Second answer" }));
    await ask("And then?");
    expect(await screen.findByText("Second answer")).toBeVisible();
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe("/api/chat");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      messages: [
        { role: "user", content: "First question" },
        { role: "assistant", content: "First answer" },
        { role: "user", content: "And then?" },
      ],
    });
  });

  it("clears the thread when the drawer closes", async () => {
    trpcMock.setQuery("chat.getStatus", { credentials: "ok", available: true });
    await renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
    await screen.findByRole("dialog");
    fetchMock.mockReturnValueOnce(reply(200, { answer: "An answer" }));
    await ask("A question");
    await screen.findByText("An answer");

    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
    await screen.findByRole("dialog");
    expect(screen.queryByText("An answer")).toBeNull();
    expect(screen.queryByText("A question")).toBeNull();
  });

  it("says the chat isn't available when the route isn't there, keeping the question", async () => {
    trpcMock.setQuery("chat.getStatus", { credentials: "ok", available: true });
    await renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
    await screen.findByRole("dialog");
    fetchMock.mockReturnValueOnce(reply(404, {}));
    await ask("Anyone there?");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The chat isn't available on this server yet.",
    );
    expect(screen.getByLabelText("Question")).toHaveValue("Anyone there?");
  });

  it("shows the route's own refusal, such as the daily cap", async () => {
    trpcMock.setQuery("chat.getStatus", { credentials: "ok", available: true });
    await renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
    await screen.findByRole("dialog");
    fetchMock.mockReturnValueOnce(
      reply(429, { error: "You've asked 50 questions today." }),
    );
    await ask("One more?");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "You've asked 50 questions today.",
    );
  });
});

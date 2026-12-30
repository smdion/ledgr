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

/** A streamed reply the test writes to, an event at a time. */
function streamed() {
  const encoder = new TextEncoder();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c;
    },
  });
  const response = new Response(body, {
    headers: { "Content-Type": "application/x-ndjson" },
  });
  const write = (text: string) => controller.enqueue(encoder.encode(text));
  const send = (event: object) => write(`${JSON.stringify(event)}\n`);
  return { response, write, send, end: () => controller.close() };
}

/** A whole stream that ends in `answer`. */
function answered(answer: string) {
  const stream = streamed();
  stream.send({ type: "answer", answer });
  stream.end();
  return Promise.resolve(stream.response);
}

async function open() {
  trpcMock.setQuery("chat.getStatus", { credentials: "ok", available: true });
  await renderButton();
  fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
  await screen.findByRole("dialog");
}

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

    fetchMock.mockReturnValueOnce(answered("First answer"));
    await ask("First question");
    expect(await screen.findByText("First answer")).toBeVisible();

    fetchMock.mockReturnValueOnce(answered("Second answer"));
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

  it("folds what an answer came from under it, the query as it ran", async () => {
    await open();
    const stream = streamed();
    stream.send({
      type: "answer",
      answer: "Groceries came to $190.",
      lookedAt: [
        { said: "Groceries this year", detail: "select sum(spent) from t" },
        { said: "Read the Expenses page's card" },
      ],
    });
    stream.end();
    fetchMock.mockResolvedValueOnce(stream.response);
    await ask("How much on groceries?");
    expect(await screen.findByText("Groceries came to $190.")).toBeVisible();
    const query = screen.getByText("select sum(spent) from t");
    expect(query).not.toBeVisible();
    fireEvent.click(screen.getByText("What I looked at"));
    expect(screen.getByText("Groceries this year")).toBeVisible();
    expect(screen.getByText("Read the Expenses page's card")).toBeVisible();
  });

  it("opens on an intro that says what the chat can do and that it is in beta, gone once a question is asked", async () => {
    trpcMock.setQuery("chat.getStatus", { credentials: "ok", available: true });
    await renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
    await screen.findByRole("dialog");
    const lines = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(lines).toEqual([
      "Ask about your own figures: retirement, what-ifs of your plan, pay and savings, budget and spending, net worth, investments and how Ledgr works.",
      "It can't change your settings or data.",
      "Nothing double-checks its figures, and it can be wrong. Check a figure that matters on its page.",
      "Chat is in beta: it doesn't cover every page yet.",
    ]);
    expect(
      screen.getByText("The conversation clears when you close this panel."),
    ).toBeVisible();

    fetchMock.mockReturnValueOnce(answered("An answer"));
    await ask("A question");
    await screen.findByText("An answer");
    expect(screen.queryByText(/Chat is in beta/)).toBeNull();
  });

  it("clears the thread when the drawer closes", async () => {
    trpcMock.setQuery("chat.getStatus", { credentials: "ok", available: true });
    await renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Ask Ledgr" }));
    await screen.findByRole("dialog");
    fetchMock.mockReturnValueOnce(answered("An answer"));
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

  it("shows the answer as it is written, then the answer itself", async () => {
    await open();
    const stream = streamed();
    fetchMock.mockResolvedValueOnce(stream.response);
    await ask("What is Rent?");
    stream.send({ type: "text", text: "Looking it up." });
    expect(await screen.findByText("Looking it up.")).toBeVisible();
    stream.send({ type: "discard" });
    stream.send({ type: "ping" });
    // An event cut across two reads.
    stream.write('{"type":"text","te');
    stream.write('xt":"Rent is"}\n');
    expect(await screen.findByText("Rent is")).toBeVisible();
    expect(screen.queryByText("Looking it up.")).toBeNull();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    stream.send({ type: "answer", answer: "Rent is $2,000." });
    stream.end();
    expect(await screen.findByText("Rent is $2,000.")).toBeVisible();
    expect(screen.queryByText("Rent is")).toBeNull();
  });

  it("drops a half-written answer that ends in an error or breaks off", async () => {
    await open();
    for (const [finish, shown] of [
      [{ type: "error", error: "The chat couldn't answer." }, "couldn't"],
      [null, "couldn't be reached"],
    ] as const) {
      const stream = streamed();
      fetchMock.mockResolvedValueOnce(stream.response);
      await ask("Tell me more");
      stream.send({ type: "text", text: "Half an" });
      expect(await screen.findByText("Half an")).toBeVisible();
      if (finish) stream.send(finish);
      stream.end();
      expect(await screen.findByRole("alert")).toHaveTextContent(shown);
      expect(screen.queryByText("Half an")).toBeNull();
      expect(screen.getByLabelText("Question")).toHaveValue("Tell me more");
    }
  });

  it("stops the request when the drawer closes", async () => {
    await open();
    fetchMock.mockResolvedValueOnce(streamed().response);
    await ask("A long one");
    const signal = (fetchMock.mock.calls[0]![1] as RequestInit).signal;
    expect(signal?.aborted).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(signal?.aborted).toBe(true);
  });
});

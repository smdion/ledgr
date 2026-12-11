/** The chat route: off on a demo server. Its setup (the stored Anthropic
 *  key, the admin settings and the daily cap) is wired where those live;
 *  with none, the route answers that the chat isn't available. */
import { createContext } from "@/server/trpc";
import { createChatRoute, refuse } from "./handler";

const answer = createChatRoute({
  context: createContext,
  loadSetup: async () => null,
});

export async function POST(request: Request): Promise<Response> {
  if (process.env.DEMO_ONLY === "true")
    return refuse(403, "The chat is off on the demo.");
  return answer(request);
}

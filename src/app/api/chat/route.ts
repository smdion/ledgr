/** The chat route: off on a demo server. Its setup is the stored Anthropic
 *  key and the admin settings; with no key or chat off, the route answers
 *  that the chat isn't available. */
import { getAnthropicApiKey } from "@/lib/anthropic/connection";
import { activeProfileNames } from "@/server/data/active-profile-names";
import { loadChatSettings } from "@/server/data/chat-settings";
import { consumeChatQuestion } from "@/server/data/chat-usage";
import { createContext } from "@/server/trpc";
import { claudeModel } from "@/server/tools/claude-model";
import { createChatRoute, refuse } from "./handler";

const answer = createChatRoute({
  context: createContext,
  loadSetup: async (db) => {
    const apiKey = await getAnthropicApiKey(db);
    if (!apiKey) return null;
    const settings = await loadChatSettings(db);
    if (!settings.enabled) return null;
    return {
      model: claudeModel(apiKey),
      asks: {
        id: settings.model.id,
        effort: settings.effort,
        maxTokens: settings.model.maxTokens,
      },
      toolCallCap: settings.toolCallCap,
      profiles: await activeProfileNames(db),
      takeQuestion: (userId, day) =>
        consumeChatQuestion(db, userId, day, settings.dailyQuestionCap),
    };
  },
});

export async function POST(request: Request): Promise<Response> {
  if (process.env.DEMO_ONLY === "true")
    return refuse(403, "The chat is off on the demo.");
  return answer(request);
}

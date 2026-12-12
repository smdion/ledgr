"use client";

/** Settings card for the in-app chat: the Anthropic API key, on/off, the model and the two caps. Same layout as TiingoCard. */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { errorText } from "@/lib/utils/mutation-error";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { InlineEdit } from "@/components/ui/inline-edit";
import { FormError } from "@/components/ui/form-error";
import {
  SK_CHAT_DAILY_QUESTION_CAP,
  SK_CHAT_ENABLED,
  SK_CHAT_MODEL,
  SK_CHAT_TOOL_CALL_CAP,
} from "@/lib/constants/settings-keys";
import {
  SecretConnectForm,
  UnreadableNote,
} from "./integrations/connection-card";

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="text-secondary text-sm font-medium">{title}</div>
        <div className="text-faint text-xs">{description}</div>
      </div>
      <div className="whitespace-nowrap">{children}</div>
    </div>
  );
}

export function ChatCard() {
  const utils = trpc.useUtils();
  const [apiKey, setApiKey] = useState("");
  const [showUpdateKey, setShowUpdateKey] = useState(false);
  const { data: status } = trpc.chat.getStatus.useQuery();
  const { data: settings } = trpc.chat.getSettings.useQuery();
  const keySet = status?.credentials === "ok";

  const invalidate = () => {
    void utils.chat.invalidate();
  };
  const saveKey = trpc.chat.saveKey.useMutation({
    onSuccess: () => {
      invalidate();
      setApiKey("");
      setShowUpdateKey(false);
    },
  });
  const removeKey = trpc.chat.removeKey.useMutation({ onSuccess: invalidate });
  const upsert = trpc.settings.appSettings.upsert.useMutation({
    onSuccess: invalidate,
  });
  const save = (key: string, value: boolean | number | string) =>
    upsert.mutate({ key, value });
  const saveCount = (key: string) => (raw: string) => {
    const n = Number(raw);
    if (Number.isInteger(n)) save(key, n);
  };

  return (
    <Card title="Chat">
      <div className="space-y-4">
        <p className="text-muted text-xs">
          Lets everyone signed in ask questions about this household&apos;s
          figures in a panel on every page. Questions and the figures the
          answers need are sent to{" "}
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary underline"
          >
            Anthropic
          </a>{" "}
          with this key. Nothing is stored: closing the panel clears the
          conversation. Off on a demo.
        </p>

        <UnreadableNote service="anthropic" status={status} />
        {(!keySet || showUpdateKey) && (
          <SecretConnectForm
            inputId="anthropic-api-key"
            label="API Key"
            placeholder="API key from your Anthropic account"
            value={apiKey}
            onChange={setApiKey}
            onConnect={() => {
              if (apiKey) saveKey.mutate({ apiKey });
            }}
            pending={saveKey.isPending}
            showCancel={showUpdateKey}
            onCancel={() => setShowUpdateKey(false)}
            errorMessage={saveKey.isError ? errorText(saveKey.error) : null}
          />
        )}

        {keySet && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowUpdateKey(!showUpdateKey)}
            >
              {showUpdateKey ? "Hide" : "Change Key"}
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                const ask =
                  "Remove the Anthropic key? The chat goes away. Saved versions keep their copy, so revoke the key at Anthropic too.";
                if (confirm(ask)) removeKey.mutate();
              }}
              disabled={removeKey.isPending}
            >
              Remove
            </Button>
          </div>
        )}

        {settings && (
          <div className="border-subtle space-y-3 border-t pt-3">
            <SettingRow
              title="Chat on"
              description="Shows the chat button when a key is saved."
            >
              <Toggle
                ariaLabel="Chat on"
                isChecked={settings.enabled}
                onChange={(on) => save(SK_CHAT_ENABLED, on)}
              />
            </SettingRow>
            <SettingRow
              title="Model"
              description="The Claude model that answers."
            >
              <InlineEdit
                ariaLabel="Model"
                value={settings.model}
                onSave={(v) => save(SK_CHAT_MODEL, v.trim())}
              />
            </SettingRow>
            <SettingRow
              title="Questions a day"
              description="Each person's limit, reset at midnight in the household's time zone."
            >
              <InlineEdit
                ariaLabel="Questions a day"
                type="number"
                value={String(settings.dailyQuestionCap)}
                onSave={saveCount(SK_CHAT_DAILY_QUESTION_CAP)}
              />
            </SettingRow>
            <SettingRow
              title="Lookups a question"
              description="At this many, the chat answers with what it has."
            >
              <InlineEdit
                ariaLabel="Lookups a question"
                type="number"
                value={String(settings.toolCallCap)}
                onSave={saveCount(SK_CHAT_TOOL_CALL_CAP)}
              />
            </SettingRow>
            <FormError error={upsert.error} />
          </div>
        )}
      </div>
    </Card>
  );
}

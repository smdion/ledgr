"use client";

/** Settings card for the in-app chat: the Anthropic API key, on/off, the model choice and the two caps. Same layout as TiingoCard. */
import { useState } from "react";
import Link from "next/link";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { JOIN_REFRESH } from "@/lib/refresh-after-save";
import {
  CHAT_EFFORT_LABELS,
  CHAT_EFFORTS,
  type ChatEffort,
} from "@/lib/config/chat-models";
import { errorText } from "@/lib/utils/mutation-error";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { confirm } from "@/components/ui/confirm-dialog";
import { Toggle } from "@/components/ui/toggle";
import { InlineEdit } from "@/components/ui/inline-edit";
import { FormError } from "@/components/ui/form-error";
import {
  SK_CHAT_DAILY_QUESTION_CAP,
  SK_CHAT_ENABLED,
  SK_CHAT_TOOL_CALL_CAP,
} from "@/lib/constants/settings-keys";
import {
  SecretConnectForm,
  UnreadableNote,
} from "./integrations/connection-card";

function ChatOptionRow({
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

const SELECT_CLASS =
  "bg-surface-primary text-secondary rounded border px-2 py-1 text-sm";

/** The model choice: the models allowed (switched on from Anthropic's live list), the one in use and its effort. */
function ModelSettings({
  settings,
  keySet,
}: {
  settings: RouterOutputs["chat"]["getSettings"];
  keySet: boolean;
}) {
  const utils = trpc.useUtils();
  const list = trpc.chat.listModels.useQuery(undefined, {
    enabled: keySet,
    retry: false,
    staleTime: 5 * 60_000,
  });
  // Pending until the settings are read again: a next tick starts from them. Only the settings:
  // the model list comes from Anthropic, and a pick doesn't wait for it.
  const onSuccess = () =>
    utils.chat.getSettings.invalidate(undefined, undefined, JOIN_REFRESH);
  const setAllowed = trpc.chat.setAllowedModels.useMutation({ onSuccess });
  const setModel = trpc.chat.setModel.useMutation({ onSuccess });
  const setEffort = trpc.chat.setEffort.useMutation({ onSuccess });

  const { allowedModels, model, effort } = settings;
  const live = list.data?.models ?? null;
  const failed = keySet && (list.isError || list.data?.models === null);
  const allowedIds = new Set(allowedModels.map((m) => m.id));
  // The live list, then the allowed models that are missing from it.
  const listed = [
    ...(live ?? []),
    ...allowedModels.filter((m) => !live?.some((other) => other.id === m.id)),
  ];
  const tick = (id: string, on: boolean) =>
    setAllowed.mutate({
      ids: on
        ? [...allowedIds, id]
        : [...allowedIds].filter((other) => other !== id),
    });
  const levels = CHAT_EFFORTS.filter((level) => model.efforts.includes(level));
  const chooseEffort = (value: string) => {
    const level: ChatEffort | undefined = levels.find((l) => l === value);
    if (level) setEffort.mutate({ effort: level });
  };

  return (
    <>
      <fieldset className="space-y-1">
        <legend className="text-secondary text-sm font-medium">
          Allowed models
        </legend>
        <p className="text-faint text-xs">
          The chat uses no other model. The model in use stays allowed.
        </p>
        {failed && (
          <p className="text-muted text-xs" role="status">
            Couldn&apos;t fetch the model list from Anthropic. The current
            choice stays.
          </p>
        )}
        <div className="max-h-48 space-y-1 overflow-y-auto">
          {listed.map((m) => (
            <div key={m.id}>
              <Toggle
                label={m.name}
                isChecked={allowedIds.has(m.id)}
                disabled={m.id === model.id || setAllowed.isPending}
                onChange={(on) => tick(m.id, on)}
              />
            </div>
          ))}
        </div>
      </fieldset>
      <ChatOptionRow title="Model" description="The Claude model that answers.">
        <select
          aria-label="Model"
          className={SELECT_CLASS}
          value={model.id}
          disabled={setModel.isPending}
          onChange={(e) => setModel.mutate({ id: e.target.value })}
        >
          {allowedModels.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </ChatOptionRow>
      <ChatOptionRow
        title="Effort"
        description="How hard the model works on an answer. Higher levels take longer and cost more."
      >
        {levels.length === 0 ? (
          <span className="text-muted text-sm">Not offered by this model</span>
        ) : (
          <select
            aria-label="Effort"
            className={SELECT_CLASS}
            value={effort ?? ""}
            disabled={setEffort.isPending}
            onChange={(e) => chooseEffort(e.target.value)}
          >
            {effort === null && <option value="">Model default</option>}
            {levels.map((level) => (
              <option key={level} value={level}>
                {CHAT_EFFORT_LABELS[level]}
              </option>
            ))}
          </select>
        )}
      </ChatOptionRow>
      <FormError
        error={setAllowed.error ?? setModel.error ?? setEffort.error}
      />
    </>
  );
}

export function ChatCard() {
  const [apiKey, setApiKey] = useState("");
  const [showUpdateKey, setShowUpdateKey] = useState(false);
  const { data: status } = trpc.chat.getStatus.useQuery();
  const { data: settings } = trpc.chat.getSettings.useQuery();
  const keySet = status?.credentials === "ok";

  const saveKey = trpc.chat.saveKey.useMutation({
    onSuccess: () => {
      setApiKey("");
      setShowUpdateKey(false);
    },
  });
  const removeKey = trpc.chat.removeKey.useMutation();
  const upsert = trpc.settings.appSettings.upsert.useMutation();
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
          figures in a panel on every page. Each question is sent, with the
          names, figures and single transactions (date, payee, category,
          account, amount) its answer needs, to{" "}
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-primary underline"
          >
            Anthropic
          </a>{" "}
          with this key. Nothing double-checks the chat&apos;s figures. Ledgr
          saves no conversation: closing the panel clears it. Off on a demo.
          Help&apos;s{" "}
          <Link href="/help" className="hover:text-primary underline">
            Is the chat secure?
          </Link>{" "}
          says what is sent and kept.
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
              onClick={async () => {
                const ask =
                  "Remove the Anthropic key? The chat goes away. Saved versions keep their copy, so revoke the key at Anthropic too.";
                if (await confirm(ask, "Remove key")) removeKey.mutate();
              }}
              disabled={removeKey.isPending}
            >
              Remove
            </Button>
          </div>
        )}

        {settings && (
          <div className="border-subtle space-y-3 border-t pt-3">
            <ChatOptionRow
              title="Chat on"
              description="Shows the chat button when a key is saved."
            >
              <Toggle
                ariaLabel="Chat on"
                isChecked={settings.enabled}
                onChange={(on) => save(SK_CHAT_ENABLED, on)}
              />
            </ChatOptionRow>
            <ModelSettings settings={settings} keySet={keySet} />
            <ChatOptionRow
              title="Questions a day"
              description="Each person's limit, reset at midnight in the household's time zone."
            >
              <InlineEdit
                ariaLabel="Questions a day"
                type="number"
                value={String(settings.dailyQuestionCap)}
                onSave={saveCount(SK_CHAT_DAILY_QUESTION_CAP)}
              />
            </ChatOptionRow>
            <ChatOptionRow
              title="Lookups a question"
              description="At this many, the chat answers with what it has."
            >
              <InlineEdit
                ariaLabel="Lookups a question"
                type="number"
                value={String(settings.toolCallCap)}
                onSave={saveCount(SK_CHAT_TOOL_CALL_CAP)}
              />
            </ChatOptionRow>
            <FormError error={upsert.error} />
          </div>
        )}
      </div>
    </Card>
  );
}

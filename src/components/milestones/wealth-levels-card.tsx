"use client";

import { useState } from "react";
import { Card, ProgressBar } from "@/components/ui/card";
import { PublishedSource } from "@/components/growth/published-source";
import { MetIcon, OpeningLadderRow } from "@/components/milestones/ladder-row";
import {
  MONEY_GUY_NAPKIN_SOURCE,
  WEALTH_LEVELS,
  WEALTH_LEVELS_GUIDE,
} from "@/lib/config/milestones";
import {
  levelCell,
  levelHeadline,
  nextLevelWords,
  WEALTH_LEVELS_SOURCE,
  type CardFacts,
} from "@/lib/pure/advice/milestones/wealth-level-words";

/** Money Guy's five levels of wealth and the way to the next one: what has built up, where the FOO
 *  steps are what is done today. */
export function WealthLevelsCard({ facts }: { facts: CardFacts }) {
  const next = nextLevelWords(facts);
  return (
    <Card
      title="Levels of Wealth"
      subtitle="What those habits have built up over time"
      titleAs="h2"
      className="flex flex-col"
    >
      <p className="text-primary mb-3 text-2xl font-semibold">
        {levelHeadline(facts)}
      </p>
      <ol aria-label="Levels" className="space-y-0.5">
        {WEALTH_LEVELS.map((definition) => (
          <LevelRow
            key={definition.level}
            definition={definition}
            facts={facts}
          />
        ))}
      </ol>

      <div className="border-surface-divider mt-3 border-t pt-3">
        {next ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <h3 className="text-primary text-sm font-medium">{next.title}</h3>
              {next.toGo && (
                <span className="text-secondary text-xs tabular-nums">
                  {next.toGo}
                </span>
              )}
            </div>
            {next.progress !== null && (
              <div className="mt-1.5">
                <ProgressBar
                  value={next.progress}
                  ariaLabel={next.title}
                  bare
                  small
                />
              </div>
            )}
            <ul
              aria-label={next.title}
              className="text-secondary mt-2 space-y-1 text-xs"
            >
              {next.needs.map(({ met, text }) => (
                <li key={text} className="flex gap-2">
                  <MetIcon isMet={met} />
                  <span className="pt-0.5">{text}</span>
                </li>
              ))}
            </ul>
            {next.closing && (
              <p className="text-secondary mt-2 text-xs">{next.closing}</p>
            )}
          </>
        ) : (
          <p className="text-secondary text-xs">
            You&apos;ve reached the last level.
          </p>
        )}
      </div>

      <div className="text-muted mt-auto space-y-1 pt-3 text-xs">
        <p>{WEALTH_LEVELS_SOURCE}</p>
        <PublishedSource source={WEALTH_LEVELS_GUIDE} />
        <PublishedSource source={MONEY_GUY_NAPKIN_SOURCE} />
      </div>
    </Card>
  );
}

/** One level, which opens into what it means and the test it is judged by. */
function LevelRow({
  definition: { level, name, meaning, test, testBy },
  facts,
}: {
  definition: (typeof WEALTH_LEVELS)[number];
  facts: CardFacts;
}) {
  const [open, setOpen] = useState(false);
  const { met, isHere, text } = levelCell(level, facts);
  return (
    <OpeningLadderRow
      open={open}
      onToggle={() => setOpen(!open)}
      label={`Level ${level}`}
      name={name}
      figure={text}
      isMet={met}
      current={isHere ? { text: "You're here", color: "green" } : null}
    >
      <div className="text-secondary space-y-1.5 text-xs">
        <p>{meaning}</p>
        <p>
          <span className="text-primary font-medium">
            {testBy}&apos;s test:{" "}
          </span>
          {test}
        </p>
      </div>
    </OpeningLadderRow>
  );
}

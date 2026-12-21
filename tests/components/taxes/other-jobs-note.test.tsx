import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { OtherJobsNotes } from "@/components/taxes/other-jobs-note";

type People = Parameters<typeof OtherJobsNotes>[0]["people"];

const person = (id: number, name: string, other: string[]) => ({
  person: { id, name },
  job: { employerName: `${name} Co` },
  otherCurrentJobs: other,
});

describe("OtherJobsNotes", () => {
  it("names the other jobs counted for a person with a second current job, and no one else", () => {
    const rows = [
      person(1, "Ana", ["Side Gig", "Weekend"]),
      person(2, "Ben", []),
    ];
    // eslint-disable-next-line no-restricted-syntax -- invented summary people hold only the fields the note reads
    const people = rows as unknown as People;
    render(<OtherJobsNotes people={people} />);
    expect(
      screen.getByText(/Ana's pay from Side Gig, Weekend/),
    ).toHaveTextContent(
      "Ana's pay from Side Gig, Weekend counts here too, beside Ana Co's. If one of them has ended, give it an end date under Historical → Jobs.",
    );
    expect(screen.queryByText(/Ben's pay/)).toBeNull();
  });
});

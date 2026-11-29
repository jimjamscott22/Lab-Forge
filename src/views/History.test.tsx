import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../api/client";
import { attemptCard } from "../test/fixtures";

const mocks = vi.hoisted(() => ({ listAttempts: vi.fn() }));
vi.mock("../api/client", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/client")>();
  return { ...original, api: { ...original.api, ...mocks } };
});

import { History } from "./History";
import type { AttemptCard } from "../api/types";

const page = (attempts: AttemptCard[], truncated = false) => ({ attempts, truncated });

beforeEach(() => mocks.listAttempts.mockReset());

const open = attemptCard({
  attemptId: 9,
  status: "in_progress",
  completedAt: null,
  stepsCompleted: 1,
  startedAt: "2026-11-25T10:00:00.000Z",
});
const done = attemptCard({ attemptId: 7, challengeVersion: 2 });

describe("History", () => {
  it("lists attempts newest first and opens one", async () => {
    mocks.listAttempts.mockResolvedValue(page([open, done]));
    const navigate = vi.fn();
    const user = userEvent.setup();
    render(<History navigate={navigate} />);
    expect(await screen.findByRole("heading", { name: "Attempt history" })).toBeInTheDocument();
    const [first, second] = screen.getAllByRole("listitem");
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(within(first!).getByText("In progress, 1 of 4 steps done")).toBeInTheDocument();
    expect(within(second!).getByText(/^Completed /)).toBeInTheDocument();
    expect(within(second!).getByText(/Version 2/)).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "Open attempt: Read a DNS timeout and retry, In progress, 1 of 4 steps done",
      }),
    );
    expect(navigate).toHaveBeenCalledWith({ name: "attempt", attemptId: 9 });
  });

  it("filters to one challenge and offers all attempts", async () => {
    mocks.listAttempts.mockResolvedValue(page([done]));
    const navigate = vi.fn();
    const user = userEvent.setup();
    render(<History challengeId={1} navigate={navigate} />);
    expect(
      await screen.findByRole("heading", { name: "Attempt history: Read a DNS timeout and retry" }),
    ).toBeInTheDocument();
    expect(mocks.listAttempts).toHaveBeenCalledWith(1);
    await user.click(screen.getByRole("button", { name: "Show all attempts" }));
    expect(navigate).toHaveBeenCalledWith({ name: "history" });
  });

  it("explains an empty history", async () => {
    mocks.listAttempts.mockResolvedValue(page([]));
    const navigate = vi.fn();
    const user = userEvent.setup();
    render(<History navigate={navigate} />);
    expect(await screen.findByText("You have not started any attempts yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Browse challenges" }));
    expect(navigate).toHaveBeenCalledWith({ name: "challenges" });
  });

  it("shows the error and a way back to all attempts", async () => {
    // Queue one rejection per load; a persistent mockRejectedValue trips Vitest's
    // unhandled-rejection tracking even though useLoad catches every call.
    const notFound = new AppError("not_found", "Challenge not found.");
    mocks.listAttempts.mockRejectedValueOnce(notFound).mockRejectedValueOnce(notFound);
    const navigate = vi.fn();
    const user = userEvent.setup();
    render(<History challengeId={5} navigate={navigate} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Challenge not found.");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(mocks.listAttempts).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole("alert")).toHaveTextContent("Challenge not found.");
    await user.click(screen.getByRole("button", { name: "Show all attempts" }));
    expect(navigate).toHaveBeenCalledWith({ name: "history" });
  });

  it("says when only the most recent attempts are shown", async () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => attemptCard({ attemptId: i + 1 }));
    mocks.listAttempts.mockResolvedValue(page(many(200), true));
    const { unmount } = render(<History navigate={vi.fn()} />);
    expect(await screen.findByText("Showing the 200 most recent attempts.")).toBeInTheDocument();
    unmount();

    // Exactly 200 with nothing left out: no notice.
    mocks.listAttempts.mockResolvedValue(page(many(200)));
    render(<History navigate={vi.fn()} />);
    await screen.findByRole("heading", { name: "Attempt history" });
    expect(screen.queryByText(/most recent attempts/)).not.toBeInTheDocument();
  });

  it("explains an empty history for one challenge", async () => {
    mocks.listAttempts.mockResolvedValue(page([]));
    render(<History challengeId={3} navigate={vi.fn()} />);
    expect(await screen.findByText("No attempts on this challenge yet.")).toBeInTheDocument();
    expect(screen.queryByText("You have not started any attempts yet.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show all attempts" })).toBeInTheDocument();
  });

  it("never shows the previous list while switching to all attempts", async () => {
    mocks.listAttempts.mockResolvedValueOnce(page([done]));
    const { rerender } = render(<History challengeId={1} navigate={vi.fn()} />);
    await screen.findByRole("heading", { name: "Attempt history: Read a DNS timeout and retry" });

    mocks.listAttempts.mockReturnValueOnce(new Promise(() => {}));
    rerender(<History navigate={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading attempt history");
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });
});

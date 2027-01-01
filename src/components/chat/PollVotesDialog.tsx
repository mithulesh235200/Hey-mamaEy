import { useMemo } from "react";
import { useEscapeClose } from "@/lib/a11y";
import { BarChart2, CheckCheck, Users, X } from "lucide-react";
import { type Message } from "@/lib/heymama";
import { POLL_VOTE_PREFIX, parseVoteIndices, readPoll } from "@/lib/polls";
import { pollOptionLabel } from "@/lib/rsvp";

type Props = {
  /** The poll message itself (question + option order come from its text). */
  message: Message;
  /** Full room message list — vote messages hide from chat but live here. */
  messages: Message[];
  /** reader id → display name (ChatPanel's memberNamesById). */
  namesById: Map<string, string>;
  /**
   * The person looking at the dialog — quiz marks (✅/❌) only appear once
   * THEY have answered or the poll closed, so peeking early can't spoil it.
   */
  currentUserId?: string;
  onClose: () => void;
};

type Voter = { name: string; at: number; correct: boolean };

function formatStamp(ts: number): string {
  const date = new Date(ts);
  const sameDay = date.toDateString() === new Date().toDateString();
  return sameDay
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

/**
 * WhatsApp-style "View votes": every option with the people who picked it
 * and when. Votes are ordinary messages (`__poll_vote__:<pollId>:<indices>`)
 * hidden from the chat — the latest vote per member wins, so a changed
 * vote moves them instead of counting twice. Multi-answer voters appear
 * under every option they chose; the header counts unique people.
 */
export function PollVotesDialog({ message, messages, namesById, currentUserId, onClose }: Props) {
  const poll = message.text ? readPoll(message.text) : null;

  const { groups, totalVoters, myIndices } = useMemo(() => {
    if (!poll) return { groups: [], totalVoters: 0, myIndices: [] as number[] };
    const votePrefix = `${POLL_VOTE_PREFIX}${message.id}:`;
    const latest = new Map<string, { options: number[]; at: number }>();
    for (const m of messages) {
      if (!m.text?.startsWith(votePrefix)) continue;
      const options = parseVoteIndices(m.text.slice(votePrefix.length)).filter(
        (index) => index < poll.options.length,
      );
      if (options.length === 0) continue;
      const prev = latest.get(m.authorId);
      if (!prev || m.createdAt >= prev.at) latest.set(m.authorId, { options, at: m.createdAt });
    }
    const mapped = poll.options.map((label, index) => {
      const voters: Voter[] = [...latest.entries()]
        .filter(([, vote]) => vote.options.includes(index))
        .map(([id, vote]) => ({
          name: namesById.get(id) || id.slice(0, 12) || "Member",
          at: vote.at,
          correct: poll.correctIndex !== null && vote.options.includes(poll.correctIndex),
        }))
        .sort((a, b) => a.at - b.at);
      return { label, voters };
    });
    const mine = currentUserId ? (latest.get(currentUserId)?.options ?? []) : [];
    return { groups: mapped, totalVoters: latest.size, myIndices: mine };
  }, [poll, messages, namesById, message.id, currentUserId]);

  // Quiz answers only surface for a viewer who already played (or once the
  // creator closed it) — otherwise opening the list would reveal the key.
  const revealQuiz = Boolean(poll && (poll.closed || myIndices.length > 0));

  // Escape closes — layered, so anything opened on top unwinds first.
  useEscapeClose(onClose);

  return (
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Poll votes"
        className="flex max-h-[85vh] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <BarChart2 className="size-4 text-primary" aria-hidden="true" /> Poll votes
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close poll votes"
            className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="border-b border-border bg-background/40 px-4 py-3">
          <p className="text-xs font-semibold leading-snug text-foreground">
            {poll?.question ?? "Poll"}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
            <Users className="size-3.5 shrink-0" aria-hidden="true" />
            {totalVoters} {totalVoters === 1 ? "vote" : "votes"} · latest vote per person
          </p>
        </div>

        <div className="thin-scroll overflow-y-auto px-4 py-3">
          {!poll && <p className="text-xs text-muted-foreground">This poll couldn't be read.</p>}
          {poll && totalVoters === 0 && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              No votes yet — this list updates on its own as people vote.
            </p>
          )}
          <div className="space-y-3">
            {groups.map((group, index) => (
              <div key={`${index}-${group.label}`}>
                <p className="flex items-center justify-between gap-2 text-[0.6875rem] font-semibold text-foreground">
                  <span className="min-w-0 truncate">
                    {pollOptionLabel(group.label)}
                    {revealQuiz && poll?.quiz && poll.correctIndex === index ? " ✅" : ""}
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {group.voters.length}
                  </span>
                </p>
                {group.voters.length === 0 ? (
                  <p className="mt-1 text-[0.6875rem] text-muted-foreground">No votes</p>
                ) : (
                  <ul className="mt-1 space-y-0.5">
                    {group.voters.map((voter) => (
                      <li
                        key={`${voter.name}-${voter.at}`}
                        className="flex items-center gap-2.5 rounded-lg px-1 py-1"
                      >
                        <span
                          aria-hidden="true"
                          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[0.625rem] font-bold text-primary"
                        >
                          {voter.name.trim().charAt(0).toUpperCase() || "?"}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[0.6875rem] font-medium text-foreground">
                          {voter.name}
                        </span>
                        {revealQuiz && poll?.quiz && (
                          <span
                            className={`shrink-0 text-[0.6875rem] font-bold ${
                              voter.correct ? "text-emerald-500" : "text-rose-500"
                            }`}
                            title={voter.correct ? "Answered correctly" : "Wrong answer"}
                          >
                            {voter.correct ? "✅" : "❌"}
                          </span>
                        )}
                        <span className="shrink-0 text-[0.625rem] text-muted-foreground">
                          {formatStamp(voter.at)}
                        </span>
                        <CheckCheck className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

/** The quiet way in to the look back. Shown only when offerLookBack says so. */
export default function LookBackCard({
  connectionId,
  themName,
}: {
  connectionId: string;
  themName: string | null;
}) {
  return (
    <Link
      href={`/connections/${connectionId}/look-back`}
      className="card card-hover mt-6 flex items-center gap-3 !p-4"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-200">
        <Icon name="book" className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg text-ink">
          What you and {themName ?? "your person"} have told each other
        </span>
        <span className="block text-sm text-ink-soft">
          To read together at New Year, with one question for the year ahead.
        </span>
      </span>
      <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-ink-faint" />
    </Link>
  );
}

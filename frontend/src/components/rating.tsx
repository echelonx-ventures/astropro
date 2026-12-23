import { Star } from 'lucide-react';

/** Stars, or "New": 0.0 would look like a bad rating instead of none yet. */
export function Rating({ average, count }: { average: number; count: number }) {
  if (count === 0) return <span className="text-sm text-muted-foreground">New, no reviews yet</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <Star className="h-4 w-4 fill-current text-yellow-500" aria-hidden="true" />
      <span>
        <span className="font-medium">{average.toFixed(1)}</span> ({count} {count === 1 ? 'review' : 'reviews'})
      </span>
    </span>
  );
}

'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { DataView, EmptyState, FilterSelect, PageHeader, Pager } from '@/components/data-view';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { consultantsApi } from '@/lib/api';
import type { Review } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { formatDate } from '@/lib/utils/format';
import { useT } from '@/lib/i18n/use-t';

const RATINGS = [5, 4, 3, 2, 1];

export default function ConsultantReviewsPage() {
  const t = useT();
  const [rating, setRating] = useState('');
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['consultant', 'reviews', { rating, page }],
    queryFn: () => consultantsApi.getReviews({ rating, page }),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader title={t('Reviews')} description={t('Your replies are shown publicly under the review.')}>
        <FilterSelect
          label={t('Rating')}
          value={rating}
          onChange={(value) => {
            setRating(value);
            setPage(1);
          }}
          options={[
            { value: '', label: t('All ratings') },
            ...RATINGS.map((stars) => ({ value: String(stars), label: t('{stars} stars', { stars }) })),
          ]}
        />
      </PageHeader>

      <DataView query={query}>
        {({ items, totalPages, ratingCounts }) => {
          const total = RATINGS.reduce((sum, stars) => sum + (ratingCounts[stars] ?? 0), 0);
          const average = RATINGS.reduce((sum, stars) => sum + stars * (ratingCounts[stars] ?? 0), 0) / (total || 1);
          return (
            <>
              {total > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>
                      {total === 1 ? t('{average} of 5, from {total} review', { average: average.toFixed(1), total }) : t('{average} of 5, from {total} reviews', { average: average.toFixed(1), total })}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {RATINGS.map((stars) => (
                      <div key={stars} className="flex items-center gap-3 text-sm">
                        <span className="w-14">{t('{stars} stars', { stars })}</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full bg-yellow-400"
                            style={{ width: `${((ratingCounts[stars] ?? 0) / total) * 100}%` }}
                          />
                        </div>
                        <span className="w-8 text-right">{ratingCounts[stars] ?? 0}</span>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {items.length === 0 ? (
                <Card>
                  <EmptyState title={rating ? t('No reviews with this rating') : t('No reviews yet')}>
                    {!rating && t('Customers can review you after a completed consultation.')}
                  </EmptyState>
                </Card>
              ) : (
                <ul className="space-y-4">
                  {items.map((review) => (
                    <ReviewCard key={review.id} review={review} />
                  ))}
                </ul>
              )}
              <Pager page={page} totalPages={totalPages} onChange={setPage} />
            </>
          );
        }}
      </DataView>
    </div>
  );
}

function ReviewCard({ review }: { review: Review }) {
  const t = useT();
  const [isReplying, setIsReplying] = useState(false);
  const [text, setText] = useState(review.response ?? '');
  const respond = useAction(() => consultantsApi.respondToReview(review.id, text.trim()), {
    success: t('Reply published'),
    onSuccess: () => setIsReplying(false),
  });

  return (
    <li>
      <Card>
        <CardContent className="space-y-3 pt-6 text-sm">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-medium">
                {review.user.firstName} {review.user.lastName}
              </p>
              <p className="text-muted-foreground">{formatDate(review.createdAt)}</p>
            </div>
            <span className="flex" role="img" aria-label={t('{rating} of 5 stars', { rating: review.rating })}>
              {RATINGS.map((_, i) => (
                <Star
                  key={i}
                  className={i < review.rating ? 'h-4 w-4 fill-yellow-400 text-yellow-400' : 'h-4 w-4 text-muted-foreground/40'}
                />
              ))}
            </span>
          </div>
          {review.title && <p className="font-medium">{review.title}</p>}
          {review.comment && <p className="whitespace-pre-wrap">{review.comment}</p>}

          {isReplying ? (
            <div className="space-y-2">
              <Label htmlFor={`reply-${review.id}`}>{t('Your reply')}</Label>
              <Textarea
                id={`reply-${review.id}`}
                rows={3}
                maxLength={2000}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
              <div className="flex gap-2">
                <Button size="sm" disabled={!text.trim() || respond.isPending} onClick={() => respond.mutate(undefined)}>
                  {t('Publish reply')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setIsReplying(false)}>
                  {t('Back')}
                </Button>
              </div>
            </div>
          ) : (
            <>
              {review.response && (
                <div className="rounded-lg bg-muted p-3">
                  <p className="font-medium">{t('Your reply')}</p>
                  <p className="whitespace-pre-wrap">{review.response}</p>
                </div>
              )}
              <Button size="sm" variant="outline" onClick={() => setIsReplying(true)}>
                {review.response ? t('Change reply') : t('Reply')}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </li>
  );
}

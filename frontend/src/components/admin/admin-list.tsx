'use client';

import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DataTable, DataView, EmptyState, FilterSelect, PageHeader, Pager } from '@/components/data-view';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import type { PaginatedResponse } from '@/lib/api/types';
import { useDebounced } from '@/lib/hooks/use-debounced';
import { humanize } from '@/lib/utils/format';

interface Filter {
  name: string;
  /** Shown when nothing is chosen, such as "All statuses". */
  all: string;
  values: string[];
}

/** Page and search, plus what was chosen in the filters. */
interface ListQuery {
  page: number;
  search: string;
}

/** A searchable, filtered and paged table: what every admin list is. */
export function AdminList<T extends { id: string }>({
  name,
  title,
  description,
  searchHint,
  filters = [],
  initial = {},
  load,
  head,
  row,
}: {
  name: string;
  title: string;
  description?: string;
  searchHint: string;
  filters?: Filter[];
  initial?: Record<string, string>;
  load: (query: ListQuery) => Promise<PaginatedResponse<T>>;
  head: string[];
  row: (item: T) => ReactNode;
}) {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState(initial);
  const [page, setPage] = useState(1);
  const search = useDebounced(text.trim());
  const request: ListQuery = { ...chosen, search, page };
  const query = useQuery({
    queryKey: ['admin', name, request],
    queryFn: () => load(request),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-6">
      <PageHeader title={title} description={description} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          type="search"
          aria-label="Search"
          placeholder={searchHint}
          maxLength={100}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setPage(1);
          }}
        />
        {filters.map((filter) => (
          <FilterSelect
            key={filter.name}
            label={filter.all}
            value={chosen[filter.name] ?? ''}
            onChange={(value) => {
              setChosen({ ...chosen, [filter.name]: value });
              setPage(1);
            }}
            options={[
              { value: '', label: filter.all },
              ...filter.values.map((value) => ({ value, label: humanize(value) })),
            ]}
          />
        ))}
      </div>
      <Card>
        <DataView query={query}>
          {({ items, total, totalPages }) =>
            items.length === 0 ? (
              <EmptyState title="Nothing found" />
            ) : (
              <>
                <p className="px-4 py-2 text-sm text-muted-foreground">{total} found</p>
                <DataTable head={head}>
                  {items.map((item) => (
                    <tr key={item.id}>{row(item)}</tr>
                  ))}
                </DataTable>
                <Pager page={page} totalPages={totalPages} onChange={setPage} />
              </>
            )
          }
        </DataView>
      </Card>
    </div>
  );
}

export function Person({ user }: { user: { firstName: string; lastName: string; email: string } }) {
  return (
    <>
      {user.firstName} {user.lastName}
      <div className="text-muted-foreground">{user.email}</div>
    </>
  );
}

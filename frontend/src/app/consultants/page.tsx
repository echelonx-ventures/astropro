'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { consultantsApi } from '@/lib/api';
import type { Consultant, ConsultantFilters } from '@/lib/api/types';
import {
  Card,
  CardContent,
  CardFooter,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Search,
  Filter,
  MapPin,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { FieldBadge } from '@/components/field-badge';
import { useFields } from '@/lib/hooks/use-fields';
import { Rating } from '@/components/rating';
import { cn } from '@/lib/utils/cn';
import { useAuth } from '@/components/providers/auth-provider';
import { currencyName } from '@/lib/currencies';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { formatMoney } from '@/lib/utils/format';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { mark } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';

const SORT_OPTIONS = [
  { value: 'ratingAvg-desc', label: mark('Highest rated') },
  { value: 'price-asc', label: mark('Price: low to high') },
  { value: 'price-desc', label: mark('Price: high to low') },
  { value: 'experience-desc', label: mark('Most experienced') },
] as const;

export default function ConsultantsDirectory() {
  const t = useT();
  const [consultants, setConsultants] = useState<Consultant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [filters, setFilters] = useState<ConsultantFilters>({
    page: 1,
    limit: 12,
    sortBy: 'ratingAvg',
    sortOrder: 'desc',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const { fields } = useFields();
  const { user } = useAuth();
  const currencies = useSiteSettings()?.currencies ?? [];
  const ownCurrency = user?.currency ?? currencies[0]?.code;
  const page = filters.page ?? 1;

  // The home page links here with a field already chosen.
  useEffect(() => {
    const domain = new URLSearchParams(window.location.search).get('domain');
    if (domain) setFilters((prev) => ({ ...prev, domain }));
  }, []);

  useEffect(() => {
    fetchConsultants();
  }, [filters]);

  const fetchConsultants = async () => {
    try {
      setIsLoading(true);
      setLoadFailed(false);
      const data = await consultantsApi.findAll(filters);
      setConsultants(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (error) {
      console.error('Failed to fetch consultants:', error);
      setLoadFailed(true);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchQuery || undefined, page: 1 }));
  };

  const handleFilterChange = (key: keyof ConsultantFilters, value: string | number | boolean | undefined) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }));
  };

  const handleSortChange = (value: string) => {
    const [sortBy, sortOrder] = value.split('-') as [ConsultantFilters['sortBy'], ConsultantFilters['sortOrder']];
    setFilters((prev) => ({ ...prev, sortBy, sortOrder, page: 1 }));
  };

  const goToPage = (next: number) => setFilters((prev) => ({ ...prev, page: next }));

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="mx-auto flex max-w-6xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="mb-8">
            <h1 className="text-3xl font-bold">{t('Find your consultant')}</h1>
            <p className="text-muted-foreground mt-2">
              {t('Everyone here was reviewed before being listed.')}
            </p>
          </div>

          <div className="flex flex-col lg:flex-row gap-8">
            <aside className="lg:w-64 flex-shrink-0">
              <Card>
                <CardContent className="p-4 pt-0">
                  <form onSubmit={handleSearch} className="mb-6">
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        aria-label={t('Search consultants')}
                        placeholder={t('Search consultants...')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                  </form>

                  <Separator className="mb-4" />

                  <div className="space-y-6">
                    {fields.length > 1 && (
                      <div>
                        <Label htmlFor="filter-domain" className="font-medium mb-2 block">{t('Field')}</Label>
                        <Select
                          value={filters.domain ?? 'ALL'}
                          onValueChange={(value) => handleFilterChange('domain', value === 'ALL' ? undefined : value)}
                        >
                          <SelectTrigger id="filter-domain">
                            <SelectValue placeholder={t('All fields')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="ALL">{t('All fields')}</SelectItem>
                            {fields.map(({ id, name }) => (
                              <SelectItem key={id} value={id}>
                                {name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    <div>
                      <Label htmlFor="filter-rating" className="font-medium mb-2 block">{t('Minimum Rating')}</Label>
                      <Select
                        value={filters.minRating?.toString() || 'any'}
                        onValueChange={(value) => handleFilterChange('minRating', value === 'any' ? undefined : parseFloat(value))}
                      >
                        <SelectTrigger id="filter-rating">
                          <SelectValue placeholder={t('Any rating')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">{t('Any rating')}</SelectItem>
                          <SelectItem value="4.5">4.5+</SelectItem>
                          <SelectItem value="4">4.0+</SelectItem>
                          <SelectItem value="3.5">3.5+</SelectItem>
                          <SelectItem value="3">3.0+</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {currencies.length > 1 && (
                      <div>
                        <Label htmlFor="filter-currency" className="font-medium mb-2 block">{t('Prices in')}</Label>
                        <Select
                          value={filters.currency ?? 'any'}
                          onValueChange={(value) => setFilters((prev) => ({ ...prev, currency: value === 'any' ? undefined : value, maxPrice: undefined, page: 1 }))}
                        >
                          <SelectTrigger id="filter-currency">
                            <SelectValue placeholder={t('All currencies')} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="any">{t('All currencies')}</SelectItem>
                            {currencies.map(({ code }) => (
                              <SelectItem key={code} value={code}>
                                {currencyName(code)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const maxPrice = Number(new FormData(e.currentTarget).get('maxPrice')) || undefined;
                        // An amount only means something in one currency.
                        setFilters((prev) => ({ ...prev, maxPrice, currency: maxPrice ? (prev.currency ?? ownCurrency) : prev.currency, page: 1 }));
                      }}
                    >
                      <Label htmlFor="filter-price" className="font-medium mb-2 block">
                        {(filters.currency ?? ownCurrency) ? t('Max price per session, in {currency}', { currency: filters.currency ?? ownCurrency }) : t('Max price per session')}
                      </Label>
                      <div className="flex gap-2">
                        <Input key={`${filters.currency} ${filters.maxPrice}`} id="filter-price" name="maxPrice" type="number" min={0} step="any" placeholder={t('Any price')} defaultValue={filters.maxPrice ?? ''} />
                        <Button type="submit" variant="outline">
                          {t.rich('Apply<1> maximum price</1>', [<span className="sr-only" />])}
                        </Button>
                      </div>
                    </form>

                    <div>
                      <Label htmlFor="filter-availability" className="font-medium mb-2 block">{t('Availability')}</Label>
                      <Select
                        value={filters.available?.toString() || 'any'}
                        onValueChange={(value) => handleFilterChange('available', value === 'true' ? true : value === 'false' ? false : undefined)}
                      >
                        <SelectTrigger id="filter-availability">
                          <SelectValue placeholder={t('All')} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">{t('All')}</SelectItem>
                          <SelectItem value="true">{t('Taking bookings')}</SelectItem>
                          <SelectItem value="false">{t('Not taking bookings')}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label htmlFor="filter-sort" className="font-medium mb-2 block">{t('Sort By')}</Label>
                      <Select
                        value={`${filters.sortBy}-${filters.sortOrder}`}
                        onValueChange={handleSortChange}
                      >
                        <SelectTrigger id="filter-sort">
                          <SelectValue placeholder={t('Sort by')} />
                        </SelectTrigger>
                        <SelectContent>
                          {SORT_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {t(option.label)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </aside>

            <div className="flex-1">
              {isLoading ? (
                <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {[...Array(6)].map((_, i) => (
                    <Card key={i} className="animate-pulse">
                      <CardContent className="p-4">
                        <div className="h-32 bg-muted rounded-lg mb-4" />
                        <div className="h-4 bg-muted rounded w-3/4 mb-2" />
                        <div className="h-3 bg-muted rounded w-1/2 mb-4" />
                        <div className="h-8 bg-muted rounded w-24" />
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : loadFailed ? (
                <Card className="py-12 text-center">
                  <CardContent>
                    <h3 className="text-lg font-semibold mb-2">{t('Could not load consultants')}</h3>
                    <Button variant="outline" onClick={fetchConsultants}>
                      {t('Try again')}
                    </Button>
                  </CardContent>
                </Card>
              ) : consultants.length === 0 ? (
                <Card className="py-12 text-center">
                  <CardContent>
                    <Search className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">{t('No consultants found')}</h3>
                    <p className="text-muted-foreground mb-4">
                      {t('Try adjusting your filters or search terms')}
                    </p>
                    <Button variant="outline" onClick={() => {
                      setSearchQuery('');
                      setFilters({ page: 1, limit: 12, sortBy: 'ratingAvg', sortOrder: 'desc' });
                    }}>
                      {t('Clear Filters')}
                    </Button>
                  </CardContent>
                </Card>
              ) : (
                <>
                  <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 mb-8">
                    {consultants.map((consultant) => (
                      <Link key={consultant.id} href={`/consultants/${consultant.id}`}>
                        <Card className="h-full transition-shadow hover:shadow-lg">
                          <CardContent className="p-4">
                            <div className="flex items-start gap-4">
                              <Avatar className="h-16 w-16 flex-shrink-0">
                                <AvatarImage src={consultant.avatarUrl || undefined} alt={consultant.displayName} />
                                <AvatarFallback className="text-xl">
                                  {consultant.displayName[0]}
                                </AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                                  <h3 className="font-semibold break-words">{consultant.displayName}</h3>
                                  <FieldBadge id={consultant.domain} />
                                </div>
                                <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
                                  {consultant.tagline || consultant.bio || t('No description available')}
                                </p>
                                <div className="flex flex-wrap gap-1 mb-3">
                                  {consultant.specialties.slice(0, 3).map((specialty) => (
                                    <Badge key={specialty} variant="secondary" className="text-xs">
                                      {t(specialty)}
                                    </Badge>
                                  ))}
                                  {consultant.specialties.length > 3 && (
                                    <Badge variant="outline" className="text-xs">
                                      {t('+{count} more', { count: consultant.specialties.length - 3 })}
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                                  <Rating average={consultant.ratingAvg} count={consultant.ratingCount} />
                                  <div className="flex items-center gap-1 text-muted-foreground">
                                    <MapPin className="h-3.5 w-3.5" />
                                    <span>{consultant.timezone}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                          <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t p-4">
                            <div className="flex items-baseline gap-1">
                              <span className="font-semibold text-lg">{formatMoney(consultant.consultationFee, consultant.currency)}</span>
                              <span className="text-muted-foreground">{t('/ {appointmentDurationMinutes} min', { appointmentDurationMinutes: consultant.appointmentDurationMinutes })}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              {consultant.verificationStatus === 'VERIFIED' && (
                                <Badge variant="success" className="text-xs">
                                  {t('Verified')}
                                </Badge>
                              )}
                              {consultant.verificationStatus === 'PENDING' && (
                                <Badge variant="warning" className="text-xs">
                                  {t('Pending')}
                                </Badge>
                              )}
                              {consultant.isAvailable && (
                                <Badge variant="success" className="text-xs">
                                  {t('Available')}
                                </Badge>
                              )}
                            </div>
                          </CardFooter>
                        </Card>
                      </Link>
                    ))}
                  </div>

                  {totalPages > 1 && (
                    <div className="flex items-center justify-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={t('Previous page')}
                        onClick={() => goToPage(page - 1)}
                        disabled={page === 1}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <span className="px-4 text-sm">
                        {t('Page {page} of {totalPages} ({total} consultants)', { page, totalPages, total })}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={t('Next page')}
                        onClick={() => goToPage(page + 1)}
                        disabled={page === totalPages}
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
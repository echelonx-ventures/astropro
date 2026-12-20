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
  Star,
  MapPin,
  DollarSign,
  Loader2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils/cn';

const DOMAINS = [
  { value: 'LEGAL', label: 'Legal' },
  { value: 'ASTROLOGY', label: 'Astrology' },
  { value: 'MEDICAL', label: 'Medical' },
  { value: 'EDUCATION', label: 'Education' },
] as const;

const SORT_OPTIONS = [
  { value: 'ratingAvg', label: 'Highest Rated' },
  { value: 'pricePerMinute', label: 'Price: Low to High' },
  { value: '-pricePerMinute', label: 'Price: High to Low' },
  { value: 'reviewCount', label: 'Most Reviewed' },
  { value: 'createdAt', label: 'Newest' },
] as const;

export default function ConsultantsDirectory() {
  const [consultants, setConsultants] = useState<Consultant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(12);
  const [totalPages, setTotalPages] = useState(0);
  const [filters, setFilters] = useState<ConsultantFilters>({
    page: 1,
    limit: 12,
    sortBy: 'ratingAvg',
    sortOrder: 'desc',
  });
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    fetchConsultants();
  }, [filters]);

  const fetchConsultants = async () => {
    try {
      setIsLoading(true);
      const data = await consultantsApi.findAll(filters);
      setConsultants(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (error) {
      console.error('Failed to fetch consultants:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters((prev) => ({ ...prev, search: searchQuery || undefined, page: 1 }));
    setPage(1);
  };

  const handleFilterChange = (key: keyof ConsultantFilters, value: string | number | boolean | undefined) => {
    setFilters((prev) => ({ ...prev, [key]: value, page: 1 }));
    setPage(1);
  };

  const handleSortChange = (sortBy: string) => {
    const currentSort = filters.sortBy;
    let sortOrder: 'asc' | 'desc' = 'desc';

    if (currentSort === sortBy.replace('-', '') && filters.sortOrder === 'desc') {
      sortOrder = 'asc';
    }

    setFilters((prev) => ({
      ...prev,
      sortBy: sortBy.replace('-', '') as ConsultantFilters['sortBy'],
      sortOrder,
      page: 1
    }));
    setPage(1);
  };

  const domainColors: Record<string, string> = {
    LEGAL: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-100',
    ASTROLOGY: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-100',
    MEDICAL: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-100',
    EDUCATION: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100',
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-semibold">
            Consultancy Platform
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/consultants" className="font-medium">
              Consultants
            </Link>
            <Link href="/login" className="hover:underline">
              Sign in
            </Link>
            <Link
              href="/register"
              className="rounded-md bg-primary px-3 py-1.5 text-primary-foreground"
            >
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-1 px-4 py-8 w-full">
        <div className="w-full">
          <div className="mb-8">
            <h1 className="text-3xl font-bold">Find Your Expert Consultant</h1>
            <p className="text-muted-foreground mt-2">
              Browse verified consultants across legal, astrology, medical, and education domains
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
                        placeholder="Search consultants..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-10"
                      />
                    </div>
                  </form>

                  <Separator className="mb-4" />

                  <div className="space-y-6">
                    <div>
                      <Label className="font-medium mb-2 block">Domain</Label>
                      <Select
                        value={filters.domain as string}
                        onValueChange={(value) => handleFilterChange('domain', value || undefined)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="All domains" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ALL">All domains</SelectItem>
                          {DOMAINS.map((domain) => (
                            <SelectItem key={domain.value} value={domain.value}>
                              {domain.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label className="font-medium mb-2 block">Minimum Rating</Label>
                      <Select
                        value={filters.minRating?.toString() || 'any'}
                        onValueChange={(value) => handleFilterChange('minRating', value === 'any' ? undefined : parseFloat(value))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Any rating" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">Any rating</SelectItem>
                          <SelectItem value="4.5">4.5+</SelectItem>
                          <SelectItem value="4.0">4.0+</SelectItem>
                          <SelectItem value="3.5">3.5+</SelectItem>
                          <SelectItem value="3.0">3.0+</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label className="font-medium mb-2 block">Max Price/Min</Label>
                      <Select
                        value={filters.maxPrice?.toString() || 'any'}
                        onValueChange={(value) => handleFilterChange('maxPrice', value === 'any' ? undefined : parseFloat(value))}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Any price" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">Any price</SelectItem>
                          <SelectItem value="50">$50/min</SelectItem>
                          <SelectItem value="100">$100/min</SelectItem>
                          <SelectItem value="200">$200/min</SelectItem>
                          <SelectItem value="500">$500/min</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label className="font-medium mb-2 block">Availability</Label>
                      <Select
                        value={filters.available?.toString() || 'any'}
                        onValueChange={(value) => handleFilterChange('available', value === 'true' ? true : value === 'false' ? false : undefined)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="All" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">All</SelectItem>
                          <SelectItem value="true">Available now</SelectItem>
                          <SelectItem value="false">Not available</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div>
                      <Label className="font-medium mb-2 block">Sort By</Label>
                      <Select
                        value={filters.sortBy + (filters.sortOrder === 'asc' ? '-asc' : '')}
                        onValueChange={handleSortChange}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Sort by" />
                        </SelectTrigger>
                        <SelectContent>
                          {SORT_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                          <SelectItem value="pricePerMinute-asc">Price: Low to High</SelectItem>
                          <SelectItem value="pricePerMinute">Price: High to Low</SelectItem>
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
              ) : consultants.length === 0 ? (
                <Card className="py-12 text-center">
                  <CardContent>
                    <Search className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-semibold mb-2">No consultants found</h3>
                    <p className="text-muted-foreground mb-4">
                      Try adjusting your filters or search terms
                    </p>
                    <Button variant="outline" onClick={() => setFilters({ page: 1, limit: 12, sortBy: 'ratingAvg', sortOrder: 'desc' })}>
                      Clear Filters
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
                                <div className="flex items-center justify-between gap-2 mb-1">
                                  <h3 className="font-semibold truncate">{consultant.displayName}</h3>
                                  <Badge variant="outline" className={cn(domainColors[consultant.domain], 'whitespace-nowrap')}>
                                    {consultant.domain}
                                  </Badge>
                                </div>
                                <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
                                  {consultant.bio || 'No description available'}
                                </p>
                                <div className="flex flex-wrap gap-1 mb-3">
                                  {consultant.specialties.slice(0, 3).map((specialty) => (
                                    <Badge key={specialty} variant="secondary" className="text-xs">
                                      {specialty}
                                    </Badge>
                                  ))}
                                  {consultant.specialties.length > 3 && (
                                    <Badge variant="outline" className="text-xs">
                                      +{consultant.specialties.length - 3} more
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex items-center gap-4 text-sm">
                                  <div className="flex items-center gap-1">
                                    <Star className="h-4 w-4 text-yellow-500 fill-current" />
                                    <span className="font-medium">{consultant.ratingAvg.toFixed(1)}</span>
                                    <span className="text-muted-foreground">({consultant.reviewCount})</span>
                                  </div>
                                  <div className="flex items-center gap-1 text-muted-foreground">
                                    <MapPin className="h-3.5 w-3.5" />
                                    <span>{consultant.timezone}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </CardContent>
                          <CardFooter className="flex items-center justify-between p-4 pt-0 border-t">
                            <div className="flex items-baseline gap-1">
                              <DollarSign className="h-4 w-4 text-muted-foreground" />
                              <span className="font-semibold text-lg">{consultant.pricePerMinute}</span>
                              <span className="text-muted-foreground">/{consultant.currency}/min</span>
                            </div>
                            <div className="flex items-center gap-2">
                              {consultant.verificationStatus === 'VERIFIED' && (
                                <Badge variant="success" className="text-xs">
                                  Verified
                                </Badge>
                              )}
                              {consultant.verificationStatus === 'PENDING' && (
                                <Badge variant="warning" className="text-xs">
                                  Pending
                                </Badge>
                              )}
                              {consultant.isAvailable && (
                                <Badge variant="success" className="text-xs">
                                  Available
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
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page === 1}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <span className="px-4 text-sm">
                        Page {page} of {totalPages} ({total} consultants)
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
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

      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} Consultancy Platform
      </footer>
    </div>
  );
}
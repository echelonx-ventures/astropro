'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { DataTable, DataView, EmptyState, PageHeader, Pager, StatCard } from '@/components/data-view';
import { StatusBadge } from '@/components/status-badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { consultantsApi } from '@/lib/api';
import type { Balance, BankDetails } from '@/lib/api/types';
import { useAction } from '@/lib/hooks/use-action';
import { priceStep } from '@/lib/currencies';
import { useSiteSettings } from '@/lib/hooks/use-site-settings';
import { formatDate, formatMoney } from '@/lib/utils/format';

export default function EarningsPage() {
  const [payoutFrom, setPayoutFrom] = useState<Balance | null>(null);
  const dashboard = useQuery({ queryKey: ['consultant', 'dashboard'], queryFn: consultantsApi.getDashboard });

  return (
    <div className="space-y-6">
      <PageHeader title="Earnings" description="Your share after the platform fee. It is yours once the consultation is over." />

      <DataView query={dashboard}>
        {({ earnings }) =>
          earnings.balances.length === 0 ? (
            <Card>
              <EmptyState title="Nothing earned yet">Paid appointments show up here.</EmptyState>
            </Card>
          ) : (
            <>
              {earnings.balances.map((balance) => (
                <section key={balance.currency} aria-label={`Balance in ${balance.currency}`} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold">{balance.currency}</h2>
                    <Button disabled={balance.available <= 0} onClick={() => setPayoutFrom(balance)}>
                      Request payout
                    </Button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard
                      label="Available"
                      value={formatMoney(balance.available, balance.currency)}
                      hint={
                        balance.available < 0
                          ? 'A refund came after you were paid. It comes off your next earnings.'
                          : 'Ready to be paid out'
                      }
                    />
                    <StatCard
                      label="Upcoming"
                      value={formatMoney(balance.upcoming, balance.currency)}
                      hint="Paid, but the consultation is still to come"
                    />
                    <StatCard label="Payouts in progress" value={formatMoney(balance.inPayout, balance.currency)} />
                    <StatCard
                      label="Paid out"
                      value={formatMoney(balance.paidOut, balance.currency)}
                      hint={`Earned in total: ${formatMoney(balance.earned, balance.currency)}`}
                    />
                  </div>
                </section>
              ))}
            </>
          )
        }
      </DataView>

      <Payouts />
      <Transactions />

      <Dialog open={payoutFrom !== null} onOpenChange={(open) => !open && setPayoutFrom(null)}>
        {payoutFrom && <PayoutForm balance={payoutFrom} onDone={() => setPayoutFrom(null)} />}
      </Dialog>
    </div>
  );
}

const BANK_FIELDS: Array<{ name: keyof BankDetails; label: string; pattern?: string; maxLength: number }> = [
  { name: 'accountName', label: 'Account holder', maxLength: 120 },
  { name: 'bankName', label: 'Bank', maxLength: 120 },
  { name: 'accountNumber', label: 'Account number or IBAN', pattern: '[A-Za-z0-9 \\-]{4,42}', maxLength: 42 },
  { name: 'bankCode', label: 'IFSC, SWIFT, routing or sort code', pattern: '[A-Za-z0-9 \\-]{4,20}', maxLength: 20 },
];

function PayoutForm({ balance, onDone }: { balance: Balance; onDone: () => void }) {
  const step = priceStep(balance.currency);
  const minimum = useSiteSettings()?.currencies.find(({ code }) => code === balance.currency)?.payoutMinimum ?? step;
  const [amount, setAmount] = useState(String(balance.available));
  const [bank, setBank] = useState<BankDetails>({ accountName: '', accountNumber: '', bankName: '', bankCode: '' });
  const request = useAction(consultantsApi.requestPayout, { success: 'Payout requested', onSuccess: onDone });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    request.mutate({ amount: Number(amount), currency: balance.currency, bankDetails: bank });
  };

  return (
    <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Request a payout</DialogTitle>
        <DialogDescription>
          {formatMoney(balance.available, balance.currency)} is available{minimum > step && `, and the smallest payout is ${formatMoney(minimum, balance.currency)}`}. We transfer it to your bank account after a check.
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="payout-amount">Amount in {balance.currency}</Label>
          <Input
            id="payout-amount"
            type="number"
            min={minimum}
            max={balance.available}
            step={step}
            required
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </div>
        {BANK_FIELDS.map(({ name, label, pattern, maxLength }) => (
          <div key={name} className="space-y-2">
            <Label htmlFor={name}>{label}</Label>
            <Input
              id={name}
              required
              autoComplete="off"
              pattern={pattern}
              maxLength={maxLength}
              value={bank[name]}
              onChange={(event) => setBank({ ...bank, [name]: event.target.value })}
            />
          </div>
        ))}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Back
          </Button>
          <Button type="submit" disabled={request.isPending}>
            {request.isPending ? 'Sending…' : 'Request payout'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function Payouts() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['consultant', 'payouts', page],
    queryFn: () => consultantsApi.getPayouts({ page }),
    placeholderData: keepPreviousData,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payouts</CardTitle>
      </CardHeader>
      <DataView query={query}>
        {({ items, totalPages }) =>
          items.length === 0 ? (
            <EmptyState title="No payouts yet" />
          ) : (
            <>
              <DataTable head={['Requested', 'Amount', 'To', 'Status']}>
                {items.map((payout) => (
                  <tr key={payout.id}>
                    <td className="whitespace-nowrap">{formatDate(payout.createdAt)}</td>
                    <td>{formatMoney(payout.amount, payout.currency)}</td>
                    <td>
                      {payout.bankDetails.bankName} {payout.bankDetails.accountNumber}
                    </td>
                    <td>
                      <StatusBadge status={payout.status} />
                      {payout.failureReason && <p className="mt-1 text-muted-foreground">{payout.failureReason}</p>}
                    </td>
                  </tr>
                ))}
              </DataTable>
              <Pager page={page} totalPages={totalPages} onChange={setPage} />
            </>
          )
        }
      </DataView>
    </Card>
  );
}

function Transactions() {
  const [page, setPage] = useState(1);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const query = useQuery({
    queryKey: ['consultant', 'earnings', { page, fromDate, toDate }],
    queryFn: () => consultantsApi.getEarnings({ page, fromDate, toDate }),
    placeholderData: keepPreviousData,
  });
  return (
    <Card>
      <CardHeader className="flex-col gap-3 space-y-0 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle>Payments</CardTitle>
        <div className="flex gap-2">
          <Input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              setPage(1);
            }}
          />
          <Input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </CardHeader>
      <DataView query={query}>
        {({ items, totalPages }) =>
          items.length === 0 ? (
            <EmptyState title="No payments here" />
          ) : (
            <>
              <DataTable head={['Paid', 'Customer', 'Appointment', 'Customer paid', 'Platform fee', 'Your share', 'Status']}>
                {items.map((earning) => (
                  <tr key={earning.id}>
                    <td className="whitespace-nowrap">{earning.paidAt ? formatDate(earning.paidAt) : '–'}</td>
                    <td>
                      {earning.appointment.user.firstName} {earning.appointment.user.lastName}
                    </td>
                    <td>
                      <Link
                        href={`/consultant/appointments/${earning.appointment.id}`}
                        className="text-primary hover:underline"
                      >
                        {earning.appointment.bookingReference}
                      </Link>
                    </td>
                    <td>{formatMoney(earning.amount, earning.currency)}</td>
                    <td>{formatMoney(earning.platformFee, earning.currency)}</td>
                    <td className="font-medium">{formatMoney(earning.consultantEarning, earning.currency)}</td>
                    <td>
                      <StatusBadge status={earning.status} />
                    </td>
                  </tr>
                ))}
              </DataTable>
              <Pager page={page} totalPages={totalPages} onChange={setPage} />
            </>
          )
        }
      </DataView>
    </Card>
  );
}

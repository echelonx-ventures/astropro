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
import { mark } from '@/lib/i18n/translate';
import { useT } from '@/lib/i18n/use-t';

export default function EarningsPage() {
  const t = useT();
  const [payoutFrom, setPayoutFrom] = useState<Balance | null>(null);
  const dashboard = useQuery({ queryKey: ['consultant', 'dashboard'], queryFn: consultantsApi.getDashboard });

  return (
    <div className="space-y-6">
      <PageHeader title={t('Earnings')} description={t('Your share after the platform fee. It is yours once the consultation is over.')} />

      <DataView query={dashboard}>
        {({ earnings }) =>
          earnings.balances.length === 0 ? (
            <Card>
              <EmptyState title={t('Nothing earned yet')}>{t('Paid appointments show up here.')}</EmptyState>
            </Card>
          ) : (
            <>
              {earnings.balances.map((balance) => (
                <section key={balance.currency} aria-label={t('Balance in {currency}', { currency: balance.currency })} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold">{balance.currency}</h2>
                    <Button disabled={balance.available <= 0} onClick={() => setPayoutFrom(balance)}>
                      {t('Request payout')}
                    </Button>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <StatCard
                      label={t('Available')}
                      value={formatMoney(balance.available, balance.currency)}
                      hint={
                        balance.available < 0
                          ? t('A refund came after you were paid. It comes off your next earnings.')
                          : t('Ready to be paid out')
                      }
                    />
                    <StatCard
                      label={t('Upcoming')}
                      value={formatMoney(balance.upcoming, balance.currency)}
                      hint={t('Paid, but the consultation is still to come')}
                    />
                    <StatCard label={t('Payouts in progress')} value={formatMoney(balance.inPayout, balance.currency)} />
                    <StatCard
                      label={t('Paid out')}
                      value={formatMoney(balance.paidOut, balance.currency)}
                      hint={t('Earned in total: {earned}', { earned: formatMoney(balance.earned, balance.currency) })}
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
  { name: 'accountName', label: mark('Account holder'), maxLength: 120 },
  { name: 'bankName', label: mark('Bank'), maxLength: 120 },
  { name: 'accountNumber', label: mark('Account number or IBAN'), pattern: '[A-Za-z0-9 \\-]{4,42}', maxLength: 42 },
  { name: 'bankCode', label: mark('IFSC, SWIFT, routing or sort code'), pattern: '[A-Za-z0-9 \\-]{4,20}', maxLength: 20 },
];

function PayoutForm({ balance, onDone }: { balance: Balance; onDone: () => void }) {
  const t = useT();
  const step = priceStep(balance.currency);
  const minimum = useSiteSettings()?.currencies.find(({ code }) => code === balance.currency)?.payoutMinimum ?? step;
  const [amount, setAmount] = useState(String(balance.available));
  const [bank, setBank] = useState<BankDetails>({ accountName: '', accountNumber: '', bankName: '', bankCode: '' });
  const request = useAction(consultantsApi.requestPayout, { success: t('Payout requested'), onSuccess: onDone });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    request.mutate({ amount: Number(amount), currency: balance.currency, bankDetails: bank });
  };

  return (
    <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t('Request a payout')}</DialogTitle>
        <DialogDescription>
          {t('{available} is available.', { available: formatMoney(balance.available, balance.currency) })}{' '}
          {minimum > step && `${t('The smallest payout is {minimum}.', { minimum: formatMoney(minimum, balance.currency) })} `}
          {t('We transfer it to your bank account after a check.')}
        </DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="payout-amount">{t('Amount in {currency}', { currency: balance.currency })}</Label>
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
            <Label htmlFor={name}>{t(label)}</Label>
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
            {t('Back')}
          </Button>
          <Button type="submit" disabled={request.isPending}>
            {request.isPending ? t('Sending…') : t('Request payout')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

function Payouts() {
  const t = useT();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['consultant', 'payouts', page],
    queryFn: () => consultantsApi.getPayouts({ page }),
    placeholderData: keepPreviousData,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Payouts')}</CardTitle>
      </CardHeader>
      <DataView query={query}>
        {({ items, totalPages }) =>
          items.length === 0 ? (
            <EmptyState title={t('No payouts yet')} />
          ) : (
            <>
              <DataTable head={[t('Requested'), t('Amount'), t('To'), t('Status')]}>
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
  const t = useT();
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
        <CardTitle>{t('Payments')}</CardTitle>
        <div className="flex gap-2">
          <Input
            type="date"
            aria-label={t('From date')}
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              setPage(1);
            }}
          />
          <Input
            type="date"
            aria-label={t('To date')}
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
            <EmptyState title={t('No payments here')} />
          ) : (
            <>
              <DataTable head={[t('Paid'), t('Customer'), t('Appointment'), t('Customer paid'), t('Platform fee'), t('Your share'), t('Status')]}>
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

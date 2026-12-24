import type { Metadata } from 'next';
import Link from 'next/link';
import { EmailLink, LegalPage } from '@/components/layout/legal-page';
import { getT } from '@/lib/server/language';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t('Cancellation and Refund Policy'),
    description: t('When you can change or cancel an appointment, and when you get your money back.'),
  };
}

export default function RefundsPage() {
  return (
    <LegalPage page="refunds" title="Cancellation and Refund Policy">
      <h2>In short</h2>
      <table>
        <thead>
          <tr>
            <th>What happens</th>
            <th>What you get back</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>You cancel before the deadline shown when you book (normally 24 hours before the start)</td>
            <td>Everything you paid</td>
          </tr>
          <tr>
            <td>You cancel after that deadline</td>
            <td>Nothing</td>
          </tr>
          <tr>
            <td>You move the appointment after that deadline, and cancel it later</td>
            <td>Nothing, whatever the new date</td>
          </tr>
          <tr>
            <td>The consultant cancels</td>
            <td>Everything you paid</td>
          </tr>
          <tr>
            <td>The consultant does not show up, or a fault on our side stops the appointment</td>
            <td>Everything you paid, or a new time if you prefer. Tell us within 7 days.</td>
          </tr>
          <tr>
            <td>You do not show up</td>
            <td>Nothing</td>
          </tr>
          <tr>
            <td>You were charged twice, or your payment arrived after the appointment was cancelled</td>
            <td>The payment that was not needed, automatically</td>
          </tr>
        </tbody>
      </table>

      <h2>Changing the time</h2>
      <p>
        You can move an appointment to another free time of the same consultant, at no cost, until it starts. Open the
        appointment and choose Reschedule. If the refund deadline has already passed, moving it does not bring the
        refund back.
      </p>

      <h2>How to cancel</h2>
      <p>
        Open <Link href="/appointments">your appointments</Link>, choose the appointment and then Cancel. The page tells
        you straight away whether a refund is on its way. An appointment that has already started can’t be cancelled
        there; write to us instead.
      </p>

      <h2>How refunds are paid</h2>
      <ul>
        <li>Refunds go back to the card or account you paid with, in the currency you paid.</li>
        <li>
          We send them straight away. Your bank or payment company usually needs 5 to 10 working days to show the money.
        </li>
        <li>
          If a refund fails, we try again automatically. If you have not received it after 10 working days, write to{' '}
          <EmailLink /> with your booking reference.
        </li>
        <li>We refund our commission too. Exchange rate differences and fees of your own bank are not ours to return.</li>
      </ul>

      <h2>If you are unhappy with a consultation</h2>
      <p>
        Write to us within 7 days with your booking reference and what went wrong. We listen to both sides, and may
        refund part or all of the price. We do not refund only because advice was not what you hoped for.
      </p>

      <h2>Your legal rights</h2>
      <p>
        Some countries give consumers more, such as a time in which you can withdraw from an online purchase. This policy
        does not take away any right you have under the law.
      </p>
    </LegalPage>
  );
}

import type { Metadata } from 'next';
import Link from 'next/link';
import { EmailLink, getCompany, LegalPage } from '@/components/layout/legal-page';
import { getT } from '@/lib/server/language';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t('Privacy Policy'),
    description: t('What personal data the platform keeps, who sees it, how long it stays and what you can do about it.'),
  };
}

export default async function PrivacyPage() {
  const { site, legalName, hasAstrology } = await getCompany();
  return (
    <LegalPage page="privacy" title="Privacy Policy">
      <p>
        {legalName} (“we”) runs {site} and is responsible for your personal data. This page says what we keep,
        why, who sees it, and how to get it or have it erased.
      </p>

      <h2>In short</h2>
      <ul>
        <li>We don’t sell your data, show ads or use advertising trackers.</li>
        <li>Your documents are visible to you and the people you share them with.</li>
        <li>What you type into the AI chat is sent to an outside AI company to get an answer.</li>
        <li>
          You can download your data and close your account yourself, in <Link href="/settings">Settings</Link>.
        </li>
      </ul>

      <h2>What we keep, and why</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Why we need it</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Name, email, phone (if given), language, country, time zone, password (scrambled, so we can’t read it)</td>
            <td>To give you an account and contact you about it</td>
          </tr>
          <tr>
            <td>Appointments and the notes you add to them</td>
            <td>To arrange your consultation</td>
          </tr>
          <tr>
            <td>Payments: amount, status and references. Never your full card number.</td>
            <td>To take payments, make refunds and keep the accounts the law requires</td>
          </tr>
          <tr>
            <td>Messages and documents</td>
            <td>To pass them on to the people you choose</td>
          </tr>
          <tr>
            <td>AI chats</td>
            <td>To answer you, and to show you earlier chats</td>
          </tr>
          <tr>
            <td>What you write to us, such as with the contact form</td>
            <td>To answer you. It reaches us by email and is not stored on the platform.</td>
          </tr>
          <tr>
            <td>Reviews</td>
            <td>To help others choose a consultant. They are public.</td>
          </tr>
          <tr>
            <td>Sign-ins: IP address, browser and time; a record of important actions</td>
            <td>To keep accounts safe and find misuse</td>
          </tr>
          <tr>
            <td>Consultants only: identity documents, licence details, profile and payouts</td>
            <td>To check who they are, list them and pay them</td>
          </tr>
        </tbody>
      </table>
      <p>
        We use this data to provide the service you signed up for, to meet legal duties, and for our legitimate interest
        in keeping the platform safe. Where the law asks for your consent, we rely on that, and you can withdraw it at any
        time.
      </p>

      <h2 id="sensitive">Health and other sensitive information</h2>
      <p>
        What you tell a consultant can be very private. You decide what to share. By adding it to a
        booking, message, document or chat, you agree that we store it and pass it to the person you chose, for your
        consultation and nothing else. Share only what the consultation needs, and please don’t put health details in the
        AI chat.
      </p>

      {hasAstrology && (
        <>
          <h2 id="astrology">Astrology tools and your camera</h2>
          <p>
            Birth details you enter into the astrology tools are used to work out the result, and are not saved to your
            account. If you use a reading from a photo or your camera, the picture is sent to the AI company described below
            and we don’t keep it. The camera is used only after you allow it in your browser.
          </p>
        </>
      )}

      <h2>Who else sees it</h2>
      <ul>
        <li>
          <strong>The consultant you book</strong> sees your name, email, time zone, the appointment and its notes, your
          messages, and documents you share with them.
        </li>
        <li>
          <strong>Our staff</strong>, only where their work requires it, such as support, payments and checking
          consultants.
        </li>
        <li>
          <strong>Companies that work for us</strong>, each only for its part:
          <ul>
            <li>Payments: Stripe, Razorpay or PayPal, whichever you use</li>
            <li>Video meetings: Daily.co. We don’t record meetings.</li>
            <li>Email: SendGrid. Text messages: Twilio.</li>
            <li>AI chat and photo readings: OpenAI, or OpenRouter and the AI company it passes the request to</li>
            <li>Signing in with Google, if you choose it</li>
            <li>Error reports: Sentry</li>
            <li>Hosting, file storage and backups: our hosting and cloud storage providers</li>
          </ul>
        </li>
        <li>
          <strong>Authorities or courts</strong>, when the law requires it.
        </li>
      </ul>
      <p>
        Some of these companies are in other countries, such as the United States. Where the law requires it, we use
        contracts that protect your data there.
      </p>

      <h2 id="cookies">Cookies</h2>
      <p>
        We only use what the site needs to work: cookies that remember your language (one year), keep you signed in (up to 30 days) and protect the sign-in
        itself, and a setting in your browser that remembers light or dark mode. We use no advertising or analytics
        cookies. Payment and video companies may set their own when you pay or join a meeting.
      </p>

      <h2 id="retention">How long we keep it</h2>
      <p>We keep your data while you have an account. When you close it in Settings:</p>
      <ul>
        <li>
          Your name, contact details, documents, identity papers, messages you sent, AI chats, notifications, and the text
          of your reviews are erased straight away.
        </li>
        <li>
          Appointments, payments, invoices and payouts stay for as long as tax and accounting law requires, but no longer
          show your name or contact details. The star rating you gave also stays, without your name.
        </li>
        <li>Copies in our backups disappear when those backups expire, after about 30 days.</li>
        <li>Payment companies keep their own records, as the law requires of them.</li>
      </ul>

      <h2 id="rights">Your rights</h2>
      <ul>
        <li>
          <strong>See and take your data:</strong> download it in <Link href="/settings">Settings</Link>.
        </li>
        <li>
          <strong>Correct it:</strong> change your details in Settings, or ask us.
        </li>
        <li>
          <strong>Erase it:</strong> close your account in Settings. If we closed your account, write to us.
        </li>
        <li>
          <strong>Object, limit its use or withdraw consent:</strong> write to <EmailLink />. Without some data we can’t
          offer the service.
        </li>
        <li>
          <strong>Choose someone to act for you</strong> if you die or can’t act yourself, where the law gives this right.
        </li>
        <li>
          <strong>Complain</strong> to us, or to the data protection authority where you live.
        </li>
      </ul>
      <p>We answer within one month, and may first check that it is really you.</p>

      <h2>How we protect it</h2>
      <p>
        Connections are encrypted, stored documents are encrypted, passwords are scrambled, and staff access is limited by
        role. Documents you upload are checked for viruses on our own servers. You can add two-factor authentication. No
        system is perfectly safe: if a breach puts you at risk, we tell you and the authorities as the law requires.
      </p>

      <h2>Children</h2>
      <p>
        Accounts are for people of 18 and over. If you think a child has an account, write to us and we will remove it. A
        parent or guardian who books for a child agrees to the use of the child’s data for that appointment.
      </p>

      <h2>Changes</h2>
      <p>
        If we change this policy in a way that matters to you, we tell you by email or on the platform before it applies.
      </p>
    </LegalPage>
  );
}

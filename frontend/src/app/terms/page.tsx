import type { Metadata } from 'next';
import Link from 'next/link';
import { EmailLink, getCompany, LegalPage } from '@/components/layout/legal-page';
import { getT } from '@/lib/server/language';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t('Terms of Service'),
    description: t('The rules for using the platform, booking consultants and offering consultations.'),
  };
}

export default async function TermsPage() {
  const { site, legalName, law, topics, hasAstrology } = await getCompany();
  return (
    <LegalPage page="terms" title="Terms of Service">
      <p>
        {site} (“the platform”) is run by {legalName} (“we”, “us”). These terms are the agreement between you
        and us. By creating an account you accept them. If you do not agree, please do not use the platform.
      </p>

      <h2 id="emergencies">Not for emergencies</h2>
      <p>
        <strong>
          If you or someone else is in danger or needs urgent medical help, call your local emergency number now. Do not
          use the platform.
        </strong>
      </p>

      <h2>What the platform does</h2>
      <p>
        You can find independent consultants{topics && ` for ${topics} questions`}, book and pay for
        appointments, meet by video, exchange messages and share documents.
      </p>
      <p>
        <strong>We only bring you together.</strong> Consultants are independent. They are not our
        employees, and they alone are responsible for the advice they give. The consultation itself is an agreement
        between you and the consultant.
      </p>
      <p>
        Before a consultant is listed, we review the identity documents and licence details they send us. That is not a
        guarantee of quality, and not a promise that a licence is valid where you live. Please ask the consultant if
        this matters to you.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must be at least 18 years old. A parent or guardian may book on behalf of a child.</li>
        <li>Give correct details and keep them up to date.</li>
        <li>Keep your password secret. We recommend turning on two-factor authentication in Settings.</li>
        <li>
          Tell us at <EmailLink /> straight away if you think someone else uses your account.
        </li>
        <li>You can close your account at any time in Settings, once nothing is booked or owed.</li>
      </ul>

      <h2>Booking and paying</h2>
      <ul>
        <li>The price and length of an appointment are shown before you book.</li>
        <li>
          An appointment is confirmed only once it is paid. One that is not paid by the time shown on its page is cancelled.
        </li>
        <li>
          Payments are handled by the payment company you choose at checkout. Your bank may add its own fees or exchange
          rate.
        </li>
        <li>
          Changes, cancellations and refunds follow our <Link href="/refunds">cancellation and refund policy</Link>,
          which is part of these terms.
        </li>
      </ul>

      <h2 id="ai">{hasAstrology ? 'AI chat and astrology' : 'AI chat'}</h2>
      <p>
        The AI assistant is a computer program. Its answers can be wrong or incomplete. They are general information, not
        legal, medical or other professional advice. Do not rely on them for important decisions, and never delay getting
        medical care because of them.
      </p>
      {hasAstrology && (
        <p>
          Astrology readings, from a consultant or from the platform’s own tools, are for personal insight and
          entertainment. They do not predict the future, and are not a basis for medical, legal or financial decisions.
        </p>
      )}

      <h2>What is not allowed</h2>
      <ul>
        <li>Breaking the law, or harassing, threatening or deceiving anyone.</li>
        <li>Recording a consultation without the consent of everyone in it.</li>
        <li>Uploading harmful software, or files you have no right to share.</li>
        <li>Fake accounts, fake reviews, or posting someone else’s personal information.</li>
        <li>Arranging payment outside the platform for a consultant you found here.</li>
        <li>Trying to get around security, or collecting data from the platform automatically.</li>
      </ul>

      <h2>What you post</h2>
      <p>
        Your messages, documents and reviews remain yours. You allow us to store them and show them to the people you
        share them with, only as needed to run the platform. Reviews are public. Write them honestly, and only about
        appointments you had. We may remove content that breaks these terms.
      </p>

      <h2 id="consultants">If you are a consultant</h2>
      <ul>
        <li>
          You confirm that your details and documents are genuine, and that you hold every licence, registration and
          insurance your work requires where you and your customers are.
        </li>
        <li>You are responsible for your advice, for professional secrecy and for your own taxes.</li>
        <li>Use what customers share only for their consultation, and protect it.</li>
        <li>
          We keep a commission on each paid appointment. Your Earnings page shows it for every payment, and what is left
          for you.
        </li>
        <li>
          You can request a payout once your available balance reaches the minimum payout amount. Ask us for the current
          minimum. A refund made after you were paid is taken off your next earnings.
        </li>
        <li>Keep the appointments you accept. If you cancel, the customer gets a full refund.</li>
      </ul>

      <h2>Suspending or closing accounts</h2>
      <p>
        We may suspend or close an account that breaks these terms, puts others at risk, or if the law requires it. We
        tell you why unless the law forbids it, and you can object by writing to us. Paid appointments that can no longer
        take place because of this are refunded, unless the customer’s own serious breach was the reason.
      </p>

      <h2>Our responsibility to you</h2>
      <p>
        We work to keep the platform available and secure, but cannot promise that it never fails. As far as the law
        allows, we are not responsible for the advice of consultants, for losses we could not reasonably foresee, or for
        events outside our control. Our total responsibility to you is limited to what you paid through the platform in
        the 12 months before the problem.
      </p>
      <p>
        Nothing in these terms limits responsibility that the law does not allow us to limit, such as for fraud or for
        death or injury caused by negligence, or any right you have as a consumer.
      </p>

      <h2>Changes to these terms</h2>
      <p>
        We may change these terms. If a change matters to you, we tell you by email or on the platform before it applies.
        If you do not agree, you can close your account. Appointments you already booked keep the terms they were booked
        under.
      </p>

      <h2>Law and disputes</h2>
      <p>
        These terms follow the law of {law}, and its courts decide disputes. If you are a consumer, you also keep
        the protection of the law where you live, and may go to court there. Please write to us first: most problems can
        be solved that way.
      </p>
    </LegalPage>
  );
}

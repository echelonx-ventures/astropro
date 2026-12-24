import { mark } from './translate';

/** What humanize() makes of the codes that visitors see: statuses, documents, ways to pay and parts of a date. */
export const CODE_NAMES = [
  mark('Pending'),
  mark('Requested'),
  mark('Rescheduled'),
  mark('Processing'),
  mark('Confirmed'),
  mark('Completed'),
  mark('Succeeded'),
  mark('Verified'),
  mark('Approved'),
  mark('Active'),
  mark('Cancelled'),
  mark('No show'),
  mark('Rejected'),
  mark('Failed'),
  mark('Refunded'),
  mark('Partially refunded'),
  mark('Stripe'),
  mark('Razorpay'),
  mark('Paypal'),
  mark('Year'), mark('Month'), mark('Day'), mark('Hour'), mark('Minute'),
  mark('Passport'),
  mark('National id'),
  mark('Driving license'),
  mark('Professional license'),
];

/** What is wrong with somebody's hours (lib/weekly-hours.ts): shown with t.message(). */
export const HOURS_PROBLEMS = [mark('{name}: fill in both times'), mark('{name}: the end must be after the start'), mark('{name}: the hours overlap')];

import type { Checkout } from '@/lib/api/types';

/* eslint-disable @typescript-eslint/no-explicit-any */

let loading: Promise<void> | null = null;

/** Loaded only when someone pays with Razorpay, not on every page. */
function loadScript(): Promise<void> {
  if ((window as any).Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null; // let the next click try again
      script.remove();
      reject(new Error('Razorpay could not be loaded. Please check your connection and try again.'));
    };
    document.head.appendChild(script);
  });
  return loading;
}

/** Opens Razorpay's window. Resolves true when it reports a payment, false when closed. */
export async function openRazorpay(
  options: NonNullable<Checkout['razorpay']>,
  details: { site?: string; description: string; email?: string },
): Promise<boolean> {
  await loadScript();
  return new Promise((resolve) => {
    const razorpay = new (window as any).Razorpay({
      key: options.keyId,
      order_id: options.orderId,
      amount: options.amount,
      currency: options.currency,
      name: details.site,
      description: details.description,
      prefill: { email: details.email },
      // After a failed attempt the customer can retry inside the same window.
      handler: () => resolve(true),
      modal: { ondismiss: () => resolve(false) },
    });
    razorpay.open();
  });
}

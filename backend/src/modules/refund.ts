import { cairoMidnight, dayMs } from '../core.js';

export const cancellationPolicies = ['FLEXIBLE','MODERATE','STRICT'] as const;
export const thresholds = {
  FLEXIBLE:{full:3, partial:1},
  MODERATE:{full:14, partial:7},
  STRICT:{full:30, partial:14}
} as const;

// Fictional development policies. The quote remains fixed for the lifetime of the booking.
export function sandboxRefund(policy: string, deposit: number, checkIn: Date, now: number, customer: boolean) {
  if (!customer) return deposit;
  const window = thresholds[policy as keyof typeof thresholds];
  if (!window) throw new Error('Unknown cancellation policy');
  const timeLeft = cairoMidnight(checkIn.toISOString().slice(0,10)) - now;
  return timeLeft >= window.full*dayMs ? deposit : timeLeft >= window.partial*dayMs ? Math.floor((deposit+1)/2) : 0;
}

# Booking engine

Dates are half-open Cairo civil-date intervals. The API stores the agreed nightly rate, total, deposit and commission when the customer requests a stay. A UUID request key deduplicates repeat submissions for that customer. The server rejects use of the same key with different details.

Pending requests may overlap. When the owner approves one, the transaction locks the associated property, expires old requests and checks reservations and blackout dates. The database exclusion constraint rejects overlapping active reservations independently. Pending approvals expire after the default 24 hours and payment holds after the default 12 hours. Administrators can change both defaults. Both deadlines are capped at Cairo midnight on the check-in date. BullMQ runs expiration every 30 seconds. Booking writes also expire stale holds before applying their transaction.

An unpaid customer request can be cancelled. A paid stay moves from confirmed through check-in, check-out and completion after authenticated guest confirmation on the booked date, followed by owner checkout and completion. The API accepts a review after completion. Before check-in, sandbox cancellations can post a refund and create one recorded cancellation event. Live arrival verification and managed dispute resolution remain pending.

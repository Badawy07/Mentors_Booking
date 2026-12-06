# Payments

The local sandbox applies a 20% deposit and 5% platform commission, stored as integer piastres with the full quoted total. Each sandbox capture and booking confirmation commit together. The ledger has equal and opposite entries for simulated funds received, commission and owner payable. A booking has at most one capture, and retries return the previously captured booking. The balance due at check-in is the quoted total less the deposit.

The owner workspace and admin finance view derive sandbox proceeds and eligibility from stored booking and payment records. There is no card collection or money movement. The API rejects sandbox mode under production settings. Live hosted checkout, webhook signature validation, payment settlement reconciliation, live refund automation and actual payout integration are outstanding.

A confirmed sandbox stay can be cancelled before check-in with a recorded reason. The recorded development policy calculates a full, half or zero deposit refund for customer cancellations. An owner or administrator cancellation returns the full sandbox deposit. Capture and refund are separate records. Refund entries reverse the corresponding share of the cash, commission, and owner-payable entries.

After the authenticated guest confirms check-in, an administrator can record one sandbox payout for the deposited amount less platform commission. The property lock serializes settlement with booking changes and a unique payment key prevents duplicates. The payout uses balanced cash and owner-payable ledger entries. The local record advances no real funds.

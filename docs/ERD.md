# Entity relationships

```mermaid
erDiagram
  DESTINATION ||--o{ COMPOUND : contains
  DESTINATION ||--o{ EXPERIENCE : offers
  COMPOUND ||--o{ PROPERTY : contains
  USER ||--o{ PROPERTY : owns
  USER ||--o{ SESSION : authenticates
  USER ||--o{ BOOKING : requests
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ SUPPORT_TICKET : opens
  USER ||--o{ BOOKING_EVENT : performs
  USER ||--o{ FAVORITE : saves
  PROPERTY ||--o{ FAVORITE : referenced
  PROPERTY ||--o{ BLACKOUT : blocks
  PROPERTY ||--o{ BOOKING : reserves
  PROPERTY ||--o{ REVIEW : receives
  BOOKING ||--o| PAYMENT : captures
  BOOKING ||--o{ BOOKING_EVENT : records
  BOOKING ||--o| REVIEW : authorizes
  PAYMENT ||--o{ LEDGER : posts
  PAYMENT ||--o| REFUND : reverses
```

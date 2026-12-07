# Five-minute Loom demonstration

Use only synthetic accounts. Rehearse and verify the browser, tests and access before recording. Hide passwords, email PINs, bearer tokens, `.env` and backup passphrases. If a check is not successful, say it is pending rather than showing an invented result.

| Time | Show | Suggested narration |
|---|---|---|
| 0:00–0:35 | GitHub README and architecture | "My project is FinCore, a simulated wallet and payment platform. The React dashboard calls an Express API, PostgreSQL stores the double-entry ledger, and FastAPI performs Decimal calculations and risk scoring. Everything uses synthetic funds." |
| 0:35–1:20 | Customer dashboard, synthetic wallet, beneficiary | "Customers register and sign in using simulated MFA. Wallet balances are calculated from posted entries minus active holds, rather than a manually editable balance." |
| 1:20–2:10 | Two synthetic wallets, confirmation, transfer history | "A transfer requires confirmation and an idempotency key. The API locks wallets in a stable order and posts the matching debit and credit within one database transaction." |
| 2:10–3:00 | Payment, finance role, dispute/reconciliation | "The payment simulator reserves funds and verifies signed outcomes. A failed settlement releases the hold. A refund creates an inverse transaction without rewriting the original. Reconciliation compares an independent provider statement." |
| 3:00–3:45 | Calculator, risk view and statement response | "Python uses Decimal for financial calculations. Risk is rule-based decision support, not proof of fraud. The bounded statement export preserves integer paise; notifications are local previews only." |
| 3:45–4:30 | Actual tests, incident timeline and recovery result | "The isolated tests exercise concurrency, duplicate webhooks and reversals. Here is the actual test result and the recovery drill output." If pending: "This verification is still pending; I have included the procedure." |
| 4:30–5:00 | Tailscale status, HTTPS app, CI result | "The demo runs in Docker behind a loopback gateway and private Tailscale HTTPS. Only authorized network devices can access it. The laptop must remain online. Here are the latest CI results and documented limitations." |

Keep the recording under five minutes; do not wait for Docker builds during the recording. Use previously captured genuine run outputs. Upload the actual recording and paste its share URL into the LMS.

<!-- Written by Euron Code after each task. It is rewritten automatically: put your own rules in
     another file in .euron/rules/. -->

# Learned in this project

- Tests: `cd "/Users/bipin/Desktop/Folders Container/astropro/backend" && npx jest src/modules/notifications 2>&1 | sed 's/\x1b\[…` works here (passed 6x, last 2026-12-07). Use it to verify changes.
- Tests: `cd "/Users/bipin/Desktop/Folders Container/astropro/backend" && npm run test:e2e 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | tai…` works here (passed 5x, last 2026-12-07). Use it to verify changes.
- Lint / type check: `cd "/Users/bipin/Desktop/Folders Container/astropro/backend" && npx tsc --noEmit 2>&1 | head -3; echo "TSC=$?"` works here (passed 4x, last 2026-12-19). Use it to verify changes.
- Lint / type check: `cd "/Users/bipin/Desktop/Folders Container/astropro/backend" && npx tsc --noEmit 2>&1 | head -10` works here (passed 3x, last 2026-12-07). Use it to verify changes.
- Build: `cd "/Users/bipin/Desktop/Folders Container/astropro/frontend" && npx next build 2>&1 | tail -3` works here (passed 5x, last 2026-12-07). Use it to verify changes.
- Build: `cd "/Users/bipin/Desktop/Folders Container/astropro/frontend" && npm run build 2>&1 | sed 's/\x1b\[[0-9;]*m//g' | grep …` works here (passed 4x, last 2026-12-19). Use it to verify changes.

## Security (Euron Code's quick scan, .euron/security/assessment.md)
- This code base has had: hard-coded password or secret (SEC004). Move the value to an environment variable or secret manager; never commit real credentials. Do not add more; fix the existing ones when you touch those files.
- This code base has had: html inserted without escaping (xss) (SEC050). Render text, or sanitise the HTML (DOMPurify / bleach) before inserting it. Do not add more; fix the existing ones when you touch those files.

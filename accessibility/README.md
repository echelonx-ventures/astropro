# AstroPro Accessibility Audit Suite

**WCAG 2.1 Level AA Compliance Testing** using Playwright + axe-core

## 📋 Overview

This suite provides comprehensive automated accessibility testing for the AstroPro platform, ensuring compliance with WCAG 2.1 AA standards across all user-facing pages.

### Standards Covered

| Standard | Level | Status |
|----------|-------|--------|
| WCAG 2.1 | A | ✅ Tested |
| WCAG 2.1 | AA | ✅ Tested |
| WCAG 2.1 | AAA | ⚠️ Advisory only |
| Section 508 | - | ✅ Covered by WCAG 2.1 AA |
| EN 301 549 | - | ✅ Covered by WCAG 2.1 AA |

## 🚀 Quick Start

### Prerequisites

```bash
# Install dependencies
cd accessibility
npm install

# Install Playwright browsers
npx playwright install chromium
```

### Run Tests

```bash
# Run all accessibility tests
npm test

# Run with headed browser (see what's happening)
npm run test:headed

# Debug mode (step through)
npm run test:debug

# CI mode (optimized output)
npm run test:ci
```

### Test Configuration

Tests run against multiple configurations:

| Viewport | User States |
|----------|-------------|
| Mobile (375x667) | Anonymous, Authenticated, Consultant, Admin |
| Tablet (768x1024) | Anonymous, Authenticated, Consultant, Admin |
| Desktop (1280x720) | Anonymous, Authenticated, Consultant, Admin |
| Desktop Large (1920x1080) | Anonymous, Authenticated, Consultant, Admin |

**Total test combinations**: 14 pages × 4 viewports × 4 user states = **224 test cases**

## 📊 Test Coverage

### Pages Tested

| Page | Path | Critical Flows |
|------|------|----------------|
| Homepage | `/` | Hero, navigation, CTA buttons |
| Login | `/login` | Form fields, error states, OAuth buttons |
| Registration | `/register` | Multi-step form, validation, password requirements |
| Consultant Directory | `/consultants` | Search, filters, pagination, cards |
| Consultant Profile | `/consultants/[id]` | Details, booking CTA, reviews |
| Consultant Dashboard | `/consultant/dashboard` | Navigation, stats, actions |
| Consultant Onboarding | `/consultant/onboarding` | Wizard steps, file uploads, validation |
| Appointments List | `/appointments` | Table, filters, actions |
| Appointment Detail | `/appointments/[id]` | Details, meeting link, cancel/reschedule |
| Payments | `/payments` | History, methods, receipts |
| User Settings | `/settings` | Profile, security, notifications, connected accounts |
| Admin Dashboard | `/admin` | Stats, navigation, quick actions |
| Admin KYC Viewer | `/admin/kyc` | Table, filters, document viewer, approve/reject |

### Rules Enforced (WCAG 2.1 AA)

#### Perceivable
- ✅ **1.1.1** Non-text Content (image-alt, input-image-alt)
- ✅ **1.3.1** Info and Relationships (heading-order, landmark-one-main, region, table-header)
- ✅ **1.4.3** Contrast (Minimum) (color-contrast)
- ✅ **1.4.4** Resize Text (text-spacing)
- ✅ **1.4.10** Reflow (tested via viewports)
- ✅ **1.4.11** Non-text Contrast (color-contrast)
- ✅ **1.4.12** Text Spacing (text-spacing)

#### Operable
- ✅ **2.1.1** Keyboard (keyboard)
- ✅ **2.1.2** No Keyboard Trap (keyboard)
- ✅ **2.4.3** Focus Order (focus-order-semantics)
- ✅ **2.4.6** Headings and Labels (heading-order, label)
- ✅ **2.4.7** Focus Visible (focus-visible)
- ✅ **2.5.3** Label in Name (label, button-name, link-name)

#### Understandable
- ✅ **3.1.1** Language of Page (html-has-lang)
- ✅ **3.2.1** On Focus (focus-visible)
- ✅ **3.3.2** Labels or Instructions (label, form-field-multiple-labels)

#### Robust
- ✅ **4.1.2** Name, Role, Value (aria-allowed-attr, aria-required-attr, aria-valid-attr-value)
- ✅ **4.1.3** Status Messages (tested via live regions)

## ⚙️ Configuration

### Thresholds (`audit.config.js`)

```javascript
thresholds: {
  critical: 0,    // Must fix - blocks release
  serious: 0,     // Must fix - blocks release
  moderate: 5,    // Warning - review required
  minor: 10,      // Info - track over time
  total: 15,      // Maximum total violations
  
  // Specific rule limits
  'color-contrast': { max: 0 },
  'keyboard': { max: 0 },
  'focus-visible': { max: 0 },
  'label': { max: 0 },
  'image-alt': { max: 0 },
  'heading-order': { max: 2 },
}
```

### Customizing Test URLs

Edit `audit.config.js` to add/remove pages:

```javascript
urls: [
  { path: '/', name: 'Homepage' },
  { path: '/custom-page', name: 'Custom Page' },
  { path: '/dynamic/[id]', name: 'Dynamic Page', params: { id: '123' } },
],
```

### Adding User States

```javascript
userStates: [
  { name: 'anonymous', cookies: [] },
  { name: 'authenticated', cookies: ['auth_token'] },
  { name: 'premium', cookies: ['auth_token', 'premium_role'] },
],
```

## 📈 Reports

### Output Formats

| Format | Location | Purpose |
|--------|----------|---------|
| HTML | `accessibility/reports/a11y-report-*-consolidated.html` | Human-readable dashboard |
| JSON | `accessibility/reports/a11y-report-*.json` | Machine-readable, CI parsing |
| JUnit XML | `accessibility/reports/a11y-report-*-junit.xml` | CI/CD integration |

### HTML Report Features

- ✅ Overall pass/fail status
- ✅ Violations by impact level (critical, serious, moderate, minor)
- ✅ Per-page breakdown with affected elements
- ✅ Direct links to axe-core rule documentation
- ✅ Threshold failure summary
- ✅ Responsive design for mobile viewing

### Sample Report Structure

```
accessibility/reports/
├── a11y-report-2026-01-15T10-30-00-consolidated.html
├── a11y-report-2026-01-15T10-30-00-junit.xml
├── a11y-report-2026-01-15T10-30-00-Homepage-mobile-anonymous.json
├── a11y-report-2026-01-15T10-30-00-Login-desktop-authenticated.json
└── ...
```

## 🔄 CI/CD Integration

### GitHub Actions

```yaml
# .github/workflows/accessibility.yml
name: Accessibility Audit

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]
  schedule:
    - cron: '0 3 * * 1'  # Weekly Monday 3 AM

jobs:
  accessibility:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: accessibility/package-lock.json
      
      - name: Install Dependencies
        run: cd accessibility && npm ci
      
      - name: Install Playwright
        run: cd accessibility && npx playwright install --with-deps chromium
      
      - name: Run Accessibility Tests
        run: cd accessibility && npm run test:ci
        env:
          BASE_URL: ${{ secrets.STAGING_URL }}
      
      - name: Upload HTML Report
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: accessibility-report
          path: accessibility/reports/*.html
      
      - name: Upload JUnit Results
        uses: actions/upload-artifact@v4
        if: always()
        with:
          name: accessibility-junit
          path: accessibility/reports/*-junit.xml
      
      - name: Comment PR with Results
        if: github.event_name == 'pull_request'
        uses: actions/github-script@v7
        with:
          script: |
            const fs = require('fs');
            const report = fs.readFileSync('accessibility/reports/a11y-report-*-consolidated.html', 'utf8');
            // Post summary to PR
```

### Failing the Build

The test suite uses soft assertions to collect all violations, then fails if thresholds are exceeded. To make it a hard failure in CI:

```javascript
// In test file, after all tests:
test('Fail if thresholds exceeded', async ({}, testInfo) => {
  // Check consolidated results
  const reportFiles = fs.readdirSync(reportDir).filter(f => f.endsWith('-consolidated.html'));
  // Parse and fail if needed
  if (!overallPassed) {
    throw new Error('Accessibility thresholds exceeded');
  }
});
```

## 🛠️ Troubleshooting

### Common Issues

| Issue | Solution |
|-------|----------|
| `Timeout` errors | Increase `browser.timeout` in config |
| `Authentication` failures | Set up test user accounts and cookies in `userStates` |
| `Dynamic content` not tested | Add `await page.waitForSelector()` before scan |
| `iframe` content not scanned | axe-core doesn't scan cross-origin iframes by design |
| `False positives` | Add rule to `disabledRules` in config with justification |

### Debugging Specific Pages

```bash
# Run single page test with debug
npx playwright test a11y-audit.test.js -g "Login Page" --debug

# Run with headed browser
npx playwright test a11y-audit.test.js -g "Consultant Dashboard" --headed

# Generate trace for debugging
npx playwright test a11y-audit.test.js -g "Login Page" --trace on
```

## 📚 Best Practices

### For Developers

1. **Semantic HTML**: Use proper heading hierarchy (h1→h2→h3)
2. **Labels**: Every input must have an associated `<label>`
3. **Focus**: Never remove focus outline without visible alternative
4. **Contrast**: Test color combinations against 4.5:1 ratio (3:1 for large text)
5. **ARIA**: Prefer native HTML over ARIA when possible
6. **Alt Text**: Meaningful descriptions for informative images, empty for decorative

### For Designers

1. **Color**: Don't rely on color alone to convey information
2. **Focus States**: Design visible focus indicators for all interactive elements
3. **Text Spacing**: Ensure content works with increased spacing (text-spacing rule)
4. **Touch Targets**: Minimum 44x44px for mobile touch targets

### For QA

1. **Keyboard Testing**: Tab through every page weekly
2. **Screen Reader**: Test with NVDA (Windows) or VoiceOver (Mac)
3. **Zoom**: Test at 200% and 400% zoom levels
4. **High Contrast**: Test with OS high contrast mode enabled

## 📖 Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [axe-core Rules](https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md)
- [Playwright Accessibility](https://playwright.dev/docs/accessibility-testing)
- [WebAIM Checklist](https://webaim.org/standards/wcag/checklist)
- [Color Contrast Analyzer](https://www.tpgi.com/color-contrast-checker/)

## 📝 Adding New Tests

1. Add page to `audit.config.js` → `urls` array
2. If dynamic, add `params` object
3. Run `npm test` to verify
4. Adjust thresholds if needed (document why)
5. Update this README

---

*Last Updated: 2026-12-08*
*Version: 1.0*
*WCAG Version: 2.1 Level AA*
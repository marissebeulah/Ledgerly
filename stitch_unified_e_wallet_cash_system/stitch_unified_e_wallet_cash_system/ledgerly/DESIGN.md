---
name: Ledgerly
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#45464d'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#76777d'
  outline-variant: '#c6c6cd'
  surface-tint: '#565e74'
  primary: '#000000'
  on-primary: '#ffffff'
  primary-container: '#131b2e'
  on-primary-container: '#7c839b'
  inverse-primary: '#bec6e0'
  secondary: '#006a61'
  on-secondary: '#ffffff'
  secondary-container: '#86f2e4'
  on-secondary-container: '#006f66'
  tertiary: '#000000'
  on-tertiary: '#ffffff'
  tertiary-container: '#2f1500'
  on-tertiary-container: '#c76c00'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dae2fd'
  primary-fixed-dim: '#bec6e0'
  on-primary-fixed: '#131b2e'
  on-primary-fixed-variant: '#3f465c'
  secondary-fixed: '#89f5e7'
  secondary-fixed-dim: '#6bd8cb'
  on-secondary-fixed: '#00201d'
  on-secondary-fixed-variant: '#005049'
  tertiary-fixed: '#ffdcc3'
  tertiary-fixed-dim: '#ffb77d'
  on-tertiary-fixed: '#2f1500'
  on-tertiary-fixed-variant: '#6e3900'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  display-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.025em
  display-lg-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 28px
    fontWeight: '600'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '500'
    lineHeight: 20px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  margin: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

This design system is built for a unified E-Wallet Cash-In and Cash-Out platform supporting GCash, Maya, GrabPay, ShopeePay, and local bank rails. The target audience consists of everyday consumers, small business owners, and operations teams who require speed, clarity, and absolute confidence when moving money across disparate payment networks.

The UI must evoke **calm authority, institutional trust, and effortless precision**. Financial interfaces succeed when they eliminate ambiguity: users should immediately understand their balances, fees, settlement times, and transaction statuses without visual clutter.

The aesthetic blends **Corporate / Modern** structure with **Minimalism**:
- **Crisp, light-first surfaces** with generous whitespace to reduce cognitive load during multi-step cash-in and cash-out flows.
- **Subtle 1px structural borders** rather than heavy drop shadows, creating a clean, ledger-like hierarchy.
- **High-contrast typography** paired with tabular numerals so financial figures align vertically and scan instantaneously.
- **Purposeful semantic color** reserved strictly for actionable states, verified rails, and transaction outcomes.

## Colors

The palette is anchored in a clean light mode designed for prolonged readability and high-trust financial clarity.

- **Primary (`#0F172A` Deep Navy):** Used for primary actions, active navigation states, and high-emphasis headings. It conveys institutional stability without the harshness of pure black.
- **Secondary (`#0D9488` Vibrant Teal/Emerald):** Reserved for positive cash-in flows, verified e-wallet connections, and primary confirmation states.
- **Tertiary (`#D97706` Amber):** Used for pending settlements, processing states, and cautionary notices (such as rail maintenance or fee thresholds).
- **Neutral (`#64748B` Slate):** Governs secondary text, metadata, subtle 1px borders (`#E2E8F0`), and muted surface containers (`#F8FAFC` over `#FFFFFF` base).

### Semantic Status Colors
- **Completed / Verified:** Emerald (`#0D9488` text/icon on `#F0FDFA` surface).
- **Pending / Processing:** Amber (`#D97706` text/icon on `#FFFBEB` surface).
- **Failed / Declined:** Rose (`#E11D48` text/icon on `#FFF1F2` surface).

## Typography

The typography pairs **Plus Jakarta Sans** for headings and hero balances with **Inter** for dense transactional UI, form labels, and ledger tables.

- **Tabular Numerals (`font-variant-numeric: tabular-nums`):** Mandatory for all currency amounts, account balances, fee breakdowns, reference IDs, and timestamps. This ensures digits align vertically in transaction tables and prevents layout jitter when values update.
- **Hierarchy:** `display-lg` is reserved for primary wallet balances and confirmation totals. `headline-md` and `headline-sm` structure modal headers, rail selection groups, and summary cards. `label-sm` (uppercase, tracked) is used sparingly for table column headers and status badges.

## Layout & Spacing

The layout uses a **12-column fluid grid** anchored by generous whitespace to keep multi-rail cash-in and cash-out workflows calm and scannable.

- **Desktop (`>= 1024px`):** 12-column fluid grid with `1.5rem` (24px) gutters and `2rem` (32px) outer margins, capped at a `1280px` max-width container. Primary transaction flows (e.g., Cash-In / Cash-Out) sit in a centered 6-to-8 column focus area or a 7/5 split with a sticky fee-and-summary panel.
- **Tablet (`768px - 1023px`):** 8-column fluid grid with `1.5rem` gutters and `1.5rem` margins. Side-by-side summary panels stack below the primary form.
- **Mobile (`< 768px`):** 4-column fluid grid with `1rem` (16px) gutters and `1rem` outer margins. Action buttons pin to the bottom safe area for thumb reachability.

All internal component padding and vertical rhythm strictly follow the `space-*` scale (`4px`, `8px`, `16px`, `24px`, `32px`).

## Elevation & Depth

This design system relies on **low-contrast outlines** and **tonal surface separation** rather than heavy drop shadows.

- **Base & Surface Tiers:** The application canvas uses a subtle cool slate (`#F8FAFC`), while primary interactive cards, ledger tables, and input containers sit on pure white (`#FFFFFF`) framed by crisp `1px` borders (`#E2E8F0`).
- **Interactive States:** Hovering over selectable payment rails (GCash, Maya, GrabPay, ShopeePay, Bank) shifts the border to `#CBD5E1` or `#0F172A` with a subtle `#F1F5F9` background tint.
- **Floating Elements:** Only transient overlays—such as dropdown menus, rail-selection popovers, and confirmation modals—use a light, diffused ambient shadow (`0 10px 25px -5px rgba(15, 23, 42, 0.08)`) paired with a `1px` border to separate them cleanly from the underlying ledger.

## Shapes

A **Rounded (`2`)** shape language (`0.5rem` / `8px` base radius) balances geometric precision with approachability.

- **Standard Controls (`0.5rem` / `8px`):** Applied to buttons, text inputs, amount fields, and dropdowns.
- **Cards & Containers (`1rem` / `16px`):** Applied to wallet balance cards, payment rail tiles, and transaction summary panels.
- **Modals & Drawers (`1.5rem` / `24px`):** Applied to confirmation dialogs and receipt sheets.
- **Status Pills & Badges:** Use full pill rounding (`9999px`) to distinguish transaction statuses (`Completed`, `Pending`, `Failed`) from rectangular action buttons.

## Components

- **Buttons:**
  - *Primary:* Solid `#0F172A` background with `#FFFFFF` text, `8px` radius, and `44px` minimum height. Used for primary submission ("Confirm Cash-In", "Send Funds").
  - *Secondary / Positive:* Solid `#0D9488` background with `#FFFFFF` text for high-trust positive confirmations, or `#FFFFFF` with `1px solid #E2E8F0` and `#0F172A` text for secondary actions ("Download Receipt", "Cancel").
- **Payment Rail Selector Cards:**
  - Crisp `#FFFFFF` tiles with `1px solid #E2E8F0` borders, displaying the rail logo (GCash, Maya, GrabPay, ShopeePay, or Bank), settlement speed, and fee badge. Selected state uses a `2px solid #0F172A` border (or `#0D9488` for verified cash-in) with a subtle `#F8FAFC` fill.
- **Input Fields & Amount Entry:**
  - `1px solid #CBD5E1` border, `8px` radius, `#FFFFFF` background. Currency amount inputs feature a fixed left-aligned currency prefix (`PHP`) and large `Plus Jakarta Sans` tabular numerals. Focus state applies a `2px` `#0F172A` ring.
- **Transaction Status Chips:**
  - Compact pill-shaped badges (`9999px` radius) with `label-sm` typography and a `6px` leading status dot: Emerald (`#0D9488` on `#F0FDFA`) for Completed, Amber (`#D97706` on `#FFFBEB`) for Pending, and Rose (`#E11D48` on `#FFF1F2`) for Failed.
- **Ledger Lists & Tables:**
  - Clean horizontal `1px solid #E2E8F0` dividers between rows, generous vertical padding (`space-md`), left-aligned rail/counterparty details, and right-aligned tabular currency amounts.
- **Checkboxes & Radio Buttons:**
  - `1px solid #CBD5E1` borders with `4px` radius for checkboxes and full circle for radios. Checked states fill with `#0F172A` and crisp white indicators.
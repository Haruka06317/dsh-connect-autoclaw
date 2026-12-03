# DESIGN

Mode: **Operate**. A settings surface inside a tool. Precision and restraint, not expression.

## Direction

Quiet and precise, like a well-made system settings pane. Hierarchy comes from weight and
spacing, not from colour or boxes inside boxes. The page should feel like it belongs to the
host application rather than to a plugin.

The incumbent look — a bordered card with a tab strip — is kept, because it is the shape the
host's own model settings already use. What changes is the *inside*: dense tables and nested
`details` disclosures give way to flat, scannable lists.

## Layout rules

- One card, one border, one radius. No nested cards, no boxes inside the card.
- Four tabs: **Account / Credits / Models / Preferences**. Each is flat — a list, not a tree.
- No `details`/`summary` disclosures anywhere in the page. Everything a tab shows is visible
  at once.
- Section separation is a hairline rule (`--dsw-alias-border-l2`) plus vertical space. Not a
  filled container.
- Body text left-aligned, one reading column. Controls align on a single right edge per row.
- Save/Discard sit in a footer that only exists when the draft is dirty or saveable.

## Type scale

| Role | Size / weight | Token |
|---|---|---|
| Card title | 15px / 600 | `--dsw-alias-label-primary` |
| Card description | 13px / 400 | `--dsw-alias-label-tertiary` |
| Tab label | 13px / 400, 600 when active | `--dsw-alias-label-tertiary` → `-primary` |
| Row label | 13px / 400 | `--dsw-alias-label-primary` |
| Row hint | 12px / 400 | `--dsw-alias-label-tertiary` |
| Numeric value | 13px / 500, tabular | `--dsw-alias-label-primary` |
| Hero balance | 24px / 600, tabular | `--dsw-alias-label-primary` |

## Colour

Theme tokens only. No hex, no `rgb()`, no `hsl()`. Semantic state colours come from
`--dsw-alias-state-*`. The single accent is `--dsw-alias-button-primary-fill`, used for the
active tab underline and the primary button — nowhere else.

## Interaction

- Tabs are a real tablist: arrow keys move, `aria-selected` tracks, panels stay mounted.
- Login is inline within the Account tab, as two mutually exclusive methods (SMS code, WeChat).
  It is a form that appears on demand, not a modal and not a separate page.
- Destructive or spending actions are confirmed. Nothing spends on render.
- Every async action shows an in-progress state and disables its trigger.

## Bans

- No emoji, no icon soup, no gradient, no drop shadow except the dialog's elevation token.
- No card-in-card, no nested borders, no zebra striping.
- No `details`/`summary` in this page.
- No hard-coded colour, no invented brand colour.
- No marketing voice in labels. Say what the control does.

## Verification

Rendered structure is asserted by `tests/client-render.test.mjs` (real component execution).
Visual result must be checked in the running app; that check is recorded honestly in
`docs/VERIFICATION.md` rather than claimed.

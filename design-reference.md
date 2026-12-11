# Zoho Books design reference for the Group 13 prototype

Extracted on 1 November 2026 from the live Zoho Books web app (computed styles read in the browser) and from our walkthrough recording of the Zoho Books Android app (colours sampled from the frames). The prototype should look like a feature Zoho itself could ship, so it reuses these tokens and patterns rather than our deck's editorial style.

## 1. Type

| Use | Font | Size / weight | Colour |
|---|---|---|---|
| Everything | Inter, then "Source Sans Pro", Helvetica, Arial, sans-serif | | |
| Body, labels, buttons, menu items | Inter | 13px / 400, line-height 1.6 (20.8px) | #21263C |
| Card titles | Inter | 16px / 500 | #222536 |
| Page greeting, key amounts | Inter | 18px / 500 | #222536 |
| Tabs (Dashboard, Getting Started) | Inter | 15px / 400 | #222536 |
| Phone amount entry | Inter | very large, light, blue "INR" prefix | #0880FB on #EBF3FE |

On the phone, scale body text to about 15 to 16px so it stays readable; keep the same weights.

## 2. Colour

### Web app (measured)
| Token | Hex | Where it appears |
|---|---|---|
| Primary blue | #408DFB | Primary buttons (Save and Send, Save & Continue), active left-nav item, "+" quick-create |
| Top bar | #21263C | 48px global header, text #F0F0F0 |
| Sidebar | #F7F7FE | 220px left navigation |
| Text, strong | #222536 / #21263C | Titles, amounts, menu text |
| Text, nav | #181C2E | Inactive nav items |
| Card surface | #FFFFFF | Dashboard cards |
| Card border | #E9EAF5 | 1px |
| Secondary button | #F5F5F5 fill, #DDDDDD border, black text | Save as Draft, Cancel |
| Required label | #D6141D | Field labels for mandatory fields (Customer Name*, Invoice#*) |
| Chart: incoming | green; outgoing | red; receivables current | blue; overdue | orange | Dashboard widgets |

### Android app (sampled)
| Token | Hex | Where it appears |
|---|---|---|
| Screen background | #FDFDFD | All screens |
| Primary blue (phone) | #0880FB, darker #2773EB | Full-width Save and Next buttons, active step, "INR" |
| Receivables tile | #ECF5FE | Home: Total Receivables |
| Overdue tile | #FAE8E6 | Home: Overdue invoices and bills |
| Amount panel | #EBF3FE | Record Expense: amount area |
| Quick Create icon tile | #F1F0F5 | Home: New Customer, Invoice, Bill, Expense |
| Banner gradient | #ECF5FE to #FCF0F0 | "Add Widget to your Home Screen" |
| Light header | #F2F5FE | Banking Overview top area |
| Upload box | #F5F8FF with dashed blue border | "Upload your receipts" |
| Error text | red, small, with a warning icon | Under invalid fields |

## 3. Shape, spacing and depth

| Token | Value |
|---|---|
| Card radius | 12px |
| Card shadow | 0 2px 10px rgba(23, 26, 36, 0.04) |
| Button radius | about 5px (4.875px) on web; about 8px on the phone's full-width buttons |
| Nav pill radius | 6px, 30px tall |
| Button height | 33px on web; about 48px on the phone |
| Input radius | 6 to 7px; height 34px on web |
| Horizontal padding in buttons | about 10px on web, full width with 16px side margins on the phone |
| Split button | primary plus a caret segment, flat join (Save and Send ▾) |

## 4. Components and patterns to reuse

- **Global header (web) / app bar (phone):** hamburger, organisation name, then icons. Phone app bar is white with dark text, tabs underneath (Dashboard, Announcements, Help) with a blue underline on the active tab.
- **Quick Create row:** four round-cornered pale tiles with line icons and two-line labels (New Customer, New Invoice, New Bill, New Expense).
- **Summary tiles:** pale blue for receivables, pale pink for overdue, big amount, small grey caption, a chevron.
- **Forms:** label above field on the phone, red label for required fields, dropdown fields with a chevron, a full-width blue Save button pinned at the bottom.
- **Pickers:** bottom sheets with a title, a close "x", a search box and grouped lists with small uppercase group headings (CASH, EQUITY, COST OF GOODS SOLD).
- **Amount entry:** a large centred amount on a pale blue panel, with "INR" in blue.
- **Upload:** a dashed pale-blue box with a cloud icon, "UPLOAD YOUR RECEIPTS" in caps and "Maximum file size allowed is 10MB".
- **Toast:** a dark pill near the bottom ("The expense has been recorded").
- **Empty states:** a soft illustration, one line of text and one blue button.
- **Steppers:** numbered circles (blue when active) joined by a dotted line (PART A, PART B).
- **Status colours:** green for paid or received, orange for due or pending, red for overdue or error, grey for draft.

## 5. Voice in the UI

Short, sentence-case labels; uppercase only for small section headings and upload prompts. Currency as ₹ with Indian grouping (₹1,80,000). Dates as 25/10/2026 on the phone.

## 6. How the prototype uses this

- Build the phone prototype at 390 x 844 inside a device frame, using the Android tokens above, with Inter.
- New features must look native: the Site Expense capture reuses the amount panel, upload box and bottom-sheet pickers; the contract money view reuses summary tiles (blue for received, orange for held, red for overdue release); the accountant review queue reuses the web app's card, nav pill and primary button styles.
- What we deliberately change, because our evidence asks for it: no tax fields on the capture screen (the accountant classifies), a site picker instead of "Paid Through", and a visible "Export all my data" in settings.
- Brand marks: the official Zoho Books logo (black and white versions, taken from zoho.com/books on 2 November 2026 and embedded in the file) appears in the guide header, the owner's home and first-run headers, the menu and the accountant's top bar. Every appearance carries a "Concept" tag, and the banner stating that this is a Group 13 concept, not a Zoho product and not affiliated with Zoho, stays on every screen. The logo remains Zoho's trademark.

## 7. Accessibility adjustments

We checked text contrast against WCAG 2.1 AA (4.5:1 for normal text), the level our non-functional requirement NFR-14 sets. Status colours, muted text and text links fell short, so the prototype uses slightly darker text tokens that pass on their tinted backgrounds. The look is unchanged.

| Use | Measured from Zoho | Used in the prototype | Contrast now |
|---|---|---|---|
| Muted text and captions | #6B7085 | #64697D | 4.8 to 5.4 |
| Green status (Approved, UPI ✓) | #2E9D5B | #247B48 | 4.6 on its tint |
| Amber status (With CA, Soon) | #C9730A | #A05B08 | 4.7 on its tint |
| Red status (Overdue, Act now) | #D6141D | #D1141C | 4.6 on its tint |
| Blue text, links and info chips | #2773EB | #1567E8 | 4.6 to 5.1 |

One limitation remains. White text on Zoho's own button blues measures 3.8:1 on the phone (#0880FB) and 3.3:1 on the web (#408DFB), below 4.5:1. We kept the brand blues so the prototype stays faithful to Zoho Books, and we flag this as a recommendation to Zoho rather than change their brand colour ourselves.

Other accessibility points in the prototype: every clickable control is a real button and reachable by keyboard, confirmations are announced to screen readers through a live region, inputs have labels, focus is always visible, status is never shown by colour alone, and the phone frame sizes itself to the window so the main actions stay on screen on smaller laptops.

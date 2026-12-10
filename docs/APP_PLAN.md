# Lab app — build plan (for approval)

Turn the lab storage map into a full lab inventory app. It works like SugarShelf (the Matan Lab organizing
app) and looks like the lab website (mfp-lab.com), with the 3D map as one of its sections. It stays a website on GitHub Pages, and the data
moves from the Google Sheet to **Firebase** (Google, free Spark plan).

## What you decided
| Topic | Decision |
|---|---|
| Data | Firebase free plan: Firestore database + Google sign-in. No billing account, so no file uploads. |
| Viewing | Anyone with the link sees the map and the lab items, without signing in. |
| Editing | Google sign-in, and only people on the **members list**. You are admin; admins manage the list. |
| Private items | Any reagent or product can be **Private**: only its owner sees it anywhere (lists, search, dashboard, map). Products start private, reagents start as lab items. |
| Notebook, experiments | Removed. Each item gets **Used some** (lowers the amount, shows in the change feed). |
| Sugar chemistry | Removed: sugar units, anomers, protecting/leaving groups, donor/acceptor roles, sugar templates. |
| Categories | Built in: amino acids, hydroxy acids, fatty acids, metal ions, phosphates/amidophosphates, dicarboxylic acids, fatty alcohols. Filled in automatically from a drawn structure; can always be picked by hand; you can add your own. |
| Chemistry tools | Kept: structure drawing (Ketcher), structure search (RDKit), 3D view, Fill from PubChem. Loaded only when opened. |
| Files | Links to Google Drive files (spectra, safety sheets) + small photos (shrunk, stored in the database). |
| Desktop-only parts | Dropped (installers, window memory, log file). Backups become Export (Excel + full download) and Import. |
| Real data | Imported only after the app is perfect. |

## Design: from the lab website (mfp-lab.com), not SugarShelf's look
SugarShelf gives the **layout** (sidebar, page headers with a ? help button, cards, Ctrl+K search, phone menu).
The **look** comes from the Chemical Evolution Lab website:
- **Logo**: the lab's stacked-triangle mark, redrawn as a sharp SVG, next to "Chemical Evolution Lab" /
  "המעבדה לאבולוציה כימית" in teal, with "Storage" under it. Also the tab icon.
- **Colors** (taken from the site): teal `#1F7B87` (main color: logo text, buttons, links, selection on the map),
  crimson `#DA1E48` (headings' accent, active menu item, alerts), maroon `#801424`, orange `#F37029` and the
  logo's amber (highlights, warnings like low stock). Mostly white background, like the site.
- **Background motif**: the site's faint hollow triangles (pink / orange outlines) in the page corners and on the
  welcome screen, instead of the paper grid. The site's orange-to-crimson band with triangles as a divider under
  the dashboard header.
- **Fonts**: the site uses commercial Hebrew fonts (Almoni, Asimon) that can't be reused. Closest free ones with
  Hebrew: **Rubik** for headings and the logo text, **Heebo** for text.
- **3D map**: units keep their grey schematic look; selection and hover turn teal, search hits crimson.
- Dark theme kept, with the same colors adjusted for dark.

## The app
Works on phones (sidebar becomes a menu).

**Sidebar**
- *Inventory*: Home · Reagents · Products · Map
- *Find & organize*: Structure search · Reorder list · Activity · Projects & tags
- *Bottom*: Settings · Help · Sign in / your name

**Home dashboard** (SugarShelf's layout plus lab cards)
- Greeting, date, counts ("212 reagents, 48 products in 14 cabinets").
- Quick actions: Add a reagent · Add a product · Find on the map · Add to reorder list.
- Getting-started checklist (hideable).
- **Recent changes**: who did what, when, to which item (added, moved, used 5 g, edited, deleted).
- **New this week**.
- **Low stock**: items under the minimum set on that item.
- **Getting old**: opened more than N months ago (N in Settings) or past the expiry date.
- **No location yet**.
- **Reorder list** (short view).
- **My items** (signed in): your private items.
- **Lab activity**: changes per member over the last 30 days.

**Reagents / Products**: list (table or cards, filters: category, location, owner, private/lab, low stock,
tags, project), form (name, synonyms, code, CAS + Fill from PubChem, structure, category, supplier,
catalog no., lot, purity, hazard class, container size, amount + unit, minimum amount, received / opened /
expiry dates, location picked on the map, private switch, tags, project, notes, Drive links, photo), detail page
(facts, structure + 3D, Show on map, Used some, Add to reorder list, history of that item), Excel export.

**Map**: today's 3D map. A shelf's panel lists its items (lab items + your private ones); click an item to open it.
Edit mode, undo/redo, copy/paste, rooms and walls stay as they are.

**Structure search**: contains / similar / exact, category chips, highlights.

**Reorder list**: anyone signed in adds "we need X" (optionally linked to an item), marks ordered / arrived.

**Activity**: the full change history, filter by person, item, kind of change, date.

**Settings**: Members (admins), Categories (built-ins + your own, with a "test it" box), "getting old" months,
Export (Excel + full download) / Import, Getting started, About.

**Help**: help center with articles, guided tours, a welcome screen on first sign-in.

## Data (Firestore), designed for the free limits
Free plan: 1 GB, 50,000 reads/day, 20,000 writes/day. Opening the app must cost ~100 reads, not thousands,
so data is bundled:
- `rooms/{roomId}`: a room with its pieces, units and shelves/drawers (3 documents today).
- `shelves/{unitId}`: all **lab** items stored in one cabinet (~75 documents).
- `private/{userId}`: all of one person's private items (1 document each), readable only by that person.
- `photos/{photoId}`: small photos, loaded only when shown.
- `activity/{id}`: one document per change; the dashboard reads the latest ~30.
- `reorder/{id}`, `members/{email}`, `config/settings`, `config/categories`.

Changes go through Firestore transactions (two people editing the same cabinet can't overwrite each other;
"Used some" counts every use). The app keeps a local copy, so a reload reads only what changed.
**Security rules** (enforced by Google, not the app): public read of rooms / shelves / activity / reorder;
writes only for signed-in members; `private/{userId}` only for that user; members list only for admins.

## Your part (about 10 minutes, lab Gmail, at step 9)
Create a Firebase project (no Analytics), add a Web app and send me its config (not secret: it is meant to be
in the website), turn on Google sign-in, add `yishiezerzer-dot.github.io` as an authorized domain, create the
Firestore database, paste the security rules I give you. A click-by-click guide comes with it.

## New packages (approving this plan approves these installs)
`firebase`, `react-router`, `sonner` (toasts), `cmdk` (Ctrl+K), `minisearch` (search), `date-fns`,
`write-excel-file` + `read-excel-file` (export/import), `ketcher-core` / `ketcher-react` / `ketcher-standalone`
(drawing, pinned to 3.21.0 like SugarShelf), `@rdkit/rdkit` + `comlink` + `events` (structure search),
`openchemlib` + `miew` (3D view), `@tanstack/react-virtual` (long lists), `@fontsource` Rubik + Heebo (both
include Hebrew). Optional, asked separately: `firebase-tools` + Java to test the security rules
offline in the Firestore emulator.

## Build order (each step has a check)
1. **App shell and look.** Sidebar, theme, router; map moved to the Map page. *Check:* screenshots on desktop and
   phone; the map works as today inside the app.
2. **Data layer.** New types, Firestore adapter + an in-browser stand-in (for development and tests), bundling,
   transactions, activity log. *Check:* tests for bundling, Used some, conflicts, private items, activity entries.
3. **Sign-in and members.** Google sign-in, members list, admin role, security rules file. *Check:* tests of the
   permission logic; signed-out users can only read.
4. **Reagents and products.** Lists, form, detail, PubChem, Used some, private switch, reorder, Excel export.
   *Check:* Playwright: add, edit, use, mark private, export.
5. **Chemistry.** Drawing, structure search, 3D view, the 7 categories with automatic detection.
   *Check:* tests that glycine → amino acid, lactic acid → hydroxy acid, palmitic acid → fatty acid, succinic acid
   → dicarboxylic acid, hexadecanol → fatty alcohol, a phosphate / amidophosphate and a metal salt are detected.
6. **Map integration.** Shelf panel lists items, location picker on the map, Show on map.
   *Check:* pick a location for an item, then Show on map flies to that shelf.
7. **Dashboard.** All cards above. *Check:* each card with demo data, empty states.
8. **Search, activity, settings, help.** Ctrl+K, Activity page, Members, Categories, Export / Import, help
   articles, tours, welcome. *Check:* Playwright pass over every page, desktop and phone.
9. **Connect Firebase** (your 10 minutes). Load the layout + example items. *Check, live:* signed out can't write,
   a non-member can't write, someone else's private item is invisible, a change shows in a second browser.
10. **Polish and publish.** Design pass, phone pass, push only when you say so. The Google Sheet stays as an archive.
11. **Later:** import the lab's real data, delete the example items.

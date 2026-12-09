# Lab Storage Map

A 3D map of the lab's storage: rooms, cabinets, fridges, freezers, shelves and drawers. Search for an
item and the camera flies to the exact shelf. Lab members can add and remove items, change amounts
and rearrange the layout in **Edit mode**, using the lab passcode.

- **Site:** GitHub Pages, deployed by `.github/workflows/deploy.yml` on every push to `main`.
- **Data:** a Google Sheet in the lab Gmail, reached through a small Apps Script web app
  (`apps-script/Code.gs`). Setup: [`apps-script/SETUP.md`](apps-script/SETUP.md).
- Until `SHEET_API_URL` is set in `src/config.ts`, the site runs on **demo data** kept in your
  browser only (demo passcode: `lab`).

## Develop

```bash
npm install
npm run dev      # http://localhost:5173/lab-storage-map/
npm test         # search, edit rules, store, and Code.gs-vs-app contract tests
npm run build
```

## Layout coordinates
Metres. Origin at the main entrance; **x** runs down the main lab, **z** across it (left wall at
small z). A room's `x, z` is its corner. A unit's `x, z` is its centre relative to its room; at
`rotation` 0 its front faces +z.

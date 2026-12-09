# Connecting the map to a Google Sheet (about 5 minutes)

Do this once, signed in to the **lab Gmail** account. The Sheet becomes the single place where all
rooms, cabinets, shelves and items are stored. The website reads it and writes to it.

## 1. Create the Sheet
1. Go to <https://sheets.new> (signed in as the lab Gmail).
2. Name it, for example **Lab Storage Map – data**.

## 2. Add the script
1. In the Sheet: **Extensions → Apps Script**.
2. Delete everything in `Code.gs` and paste the full contents of [`Code.gs`](./Code.gs) from this folder.
3. Click **Save** (disk icon).

## 3. Set the lab passcode
1. In the Apps Script editor: **Project Settings** (gear icon, left).
2. Under **Script Properties** → **Add script property**:
   - Property: `PASSCODE`
   - Value: the passcode lab members will type to make changes
3. **Save script properties**.

To change the passcode later, edit this value. No redeploy is needed.

## 4. Deploy as a web app
1. Top right: **Deploy → New deployment**.
2. Click the gear next to "Select type" and choose **Web app**.
3. Set:
   - Description: `Lab Storage Map`
   - **Execute as: Me** (the lab Gmail)
   - **Who has access: Anyone**
4. Click **Deploy**, then **Authorize access** and choose the lab Gmail.
5. Google will say **"Google hasn't verified this app"**. That is expected for your own script.
   Click **Advanced → Go to (project name) (unsafe)** → **Allow**.
6. Copy the **Web app URL**. It ends in `/exec`.

## 5. Connect the website
Put the URL into `src/config.ts` (`SHEET_API_URL = '…/exec'`) and push. Or send it to whoever
maintains the site.

Then open the site. It will offer **Load starter layout**; click it once to fill the Sheet.

## Good to know
- **Reading is public.** Anyone with the site link can see the inventory. Writing needs the passcode.
- The `log` tab records every change: time, name typed in the app, what changed.
- Sheets keeps its own version history (**File → Version history**) if something needs undoing.
- You can edit cells directly in the Sheet too. Keep the `id` and `version` columns intact. The site
  picks up the change within 30 seconds.
- **After changing `Code.gs`** you must redeploy: **Deploy → Manage deployments → ✏️ → Version: New
  version → Deploy**. The URL stays the same.

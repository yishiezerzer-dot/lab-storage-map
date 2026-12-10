# Connecting the app to Firebase (about 10 minutes)

Do this once, signed in to the **lab Gmail** account at <https://console.firebase.google.com>.
Everything here is on the free **Spark** plan: no card is needed. If Firebase offers to upgrade, say no.

## 1. Create the project
1. **Create a project** (or **Add project**).
2. Name it, for example **lab-storage**. Accept the terms and continue.
3. Turn **off** Gemini in Firebase and **off** Google Analytics (neither is needed). **Create project**.

## 2. Add the website and copy its config
1. Click the **⚙️ gear** next to **Project Overview** → **Project settings** → **General** tab → **Your apps** →
   **Add app** → **Web** (`</>`). Not "Hosting" or "App Hosting": the site lives on GitHub Pages.
2. App nickname: **Lab storage website**. Leave "Also set up Firebase Hosting" **unticked**. **Register app**.
3. You'll see code with `const firebaseConfig = { apiKey: …, authDomain: …, projectId: …, … }`.
   **Copy the whole `{ … }` block and send it to Claude.** It isn't secret: it's meant to be in the website,
   and the security rules (step 5) protect the data.
4. **Continue to console**. (The config stays on Project settings → General → Your apps → SDK setup and configuration → Config.)

## 3. Turn on Google sign-in
1. Left menu: **Security → Authentication** (or **Build → Authentication**). Click **Get started**.
2. **Sign-in method** tab → **Google** → switch **Enable** on → choose the lab Gmail as the support email → **Save**.
3. **Settings** tab → **Authorized domains** → **Add domain**, and add these two, one at a time:
   - `yishiezerzer-dot.github.io` (the live site)
   - `localhost` (so the app can be tested on this computer before it goes online)

## 4. Create the database
1. Left menu: **Databases & Storage → Firestore** (or **Build → Firestore Database**). **Create database**.
2. Edition: **Standard**. Database ID: leave it as **(default)**.
3. Location: **me-west1 (Tel Aviv)**, or any Europe location if that one isn't listed. This can't be changed later.
4. Start in **production mode**. **Create**.

## 5. Paste the security rules
1. In Firestore, open the **Rules** tab.
2. Delete everything there and paste the full contents of [`firestore.rules`](../firestore.rules) from this project.
3. **Publish**.

## 6. Make yourself the first admin
After this, admins add everyone else from the app (Settings → Members).
1. In Firestore, open the **Data** tab → **Start collection**.
2. Collection ID: `members` → **Next**.
3. Document ID: **your Google email address, all in lower case**.
4. Add these fields (all of type **string**), then **Save**:

   | Field     | Value                          |
   |-----------|--------------------------------|
   | `email`   | the same email, lower case     |
   | `name`    | your name                      |
   | `role`    | `admin`                        |
   | `addedBy` | `console`                      |
   | `addedAt` | leave empty                    |

That's all. Tell Claude when it's done (and send the config from step 2).

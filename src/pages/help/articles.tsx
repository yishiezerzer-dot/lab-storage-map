// The help articles. Short, task-shaped, in the words the app's buttons use.
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Kbd } from '@/components/ui/kbd'

export interface Article {
  slug: string
  title: string
  summary: string
  /** Extra words people might search for. */
  keywords: string
  /** A tour that shows this in the app. */
  tour?: string
  body: ReactNode
}

const A = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="font-medium text-brand-teal underline-offset-2 hover:underline">
    {children}
  </Link>
)

export const ARTICLES: Article[] = [
  {
    slug: 'getting-started',
    title: 'Getting started',
    summary: 'Looking around, signing in, and who can change things.',
    keywords: 'sign in login google account members permission welcome',
    tour: 'first-look',
    body: (
      <>
        <p>Anyone with the link can look at the map, the lists and every item’s page. Nothing needs installing: it works in the browser on a computer, tablet or phone.</p>
        <h2>Making changes</h2>
        <p>
          To add, change or use items, sign in with your Google account (bottom of the menu). Changes are open to people on the lab’s members list: if you are
          signed in but can’t change anything, ask a lab admin to add your email in <A to="/settings">Settings</A>.
        </p>
        <h2>Where to start</h2>
        <ul>
          <li>
            <A to="/">Home</A> shows what needs attention: low stock, old bottles, the reorder list and recent changes.
          </li>
          <li>
            Press <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> on any page to find an item by name, CAS number, code or synonym.
          </li>
          <li>
            The <A to="/map">Map</A> shows where everything is kept.
          </li>
        </ul>
      </>
    ),
  },
  {
    slug: 'finding',
    title: 'Finding things',
    summary: 'Quick find, the lists and their filters, and the map search.',
    keywords: 'search find filter ctrl k cas code synonym list project tag',
    body: (
      <>
        <h2>Quick find</h2>
        <p>
          <Kbd>Ctrl</Kbd> <Kbd>K</Kbd> (<Kbd>⌘</Kbd> <Kbd>K</Kbd> on a Mac), or “Quick find…” in the menu, searches names, other names (synonyms), CAS numbers,
          codes and categories. Capitals and accents don’t matter, and Hebrew names work too. It also finds cabinets on the map and pages of the app.
        </p>
        <h2>The lists</h2>
        <p>
          <A to="/reagents">Reagents</A> and <A to="/products">Products</A> can be filtered by category, place (including “no location yet”), project, tag,
          owner and low stock. The filters stay in the address, so a filtered list can be bookmarked or sent to someone.
        </p>
        <p>
          <A to="/projects">Projects & tags</A> lists every project and tag with how many items have it.
        </p>
        <h2>By structure</h2>
        <p>
          See <A to="/help/structures">Drawing and searching structures</A>.
        </p>
      </>
    ),
  },
  {
    slug: 'adding-items',
    title: 'Adding reagents and products',
    summary: 'The form, filling in from PubChem or a structure, and choosing the place.',
    keywords: 'new add create item reagent product pubchem cas form photo location shelf',
    tour: 'add-and-use',
    body: (
      <>
        <p>
          <strong>Reagents</strong> are things the lab buys; <strong>products</strong> are things made in the lab. Both are added from <em>New…</em> at the top of
          the menu.
        </p>
        <h2>Filling it in quickly</h2>
        <ul>
          <li>Type the name or CAS number and press “Fill from PubChem” to fill in the formula, CAS, other names and structure.</li>
          <li>Or draw or paste the structure: the category is chosen from it (you can change it).</li>
          <li>Only the name is required. Everything else can be added later.</li>
        </ul>
        <h2>Where it is kept</h2>
        <p>
          Choose the room, cabinet and shelf from the lists, or press <em>Pick on the map</em> and click the shelf. From a cabinet on the map, “Add to…” opens the
          form with that shelf already chosen.
        </p>
        <h2>A photo</h2>
        <p>Add a photo of the bottle or label to make it easy to spot. It is made small before it is saved.</p>
        <h2>Private items</h2>
        <p>Tick “Private” for something only you should see, such as a sample in progress. Only you can see it, its photo and its history.</p>
      </>
    ),
  },
  {
    slug: 'using',
    title: 'Using up and reordering',
    summary: 'Taking an amount off, low stock, old bottles and the reorder list.',
    keywords: 'use consume amount quantity low stock minimum reorder order received old expired opened',
    body: (
      <>
        <h2>Using some</h2>
        <p>On an item’s page, “Used some” takes an amount off. Two people using the same bottle at once both count; nothing is lost.</p>
        <h2>Low stock and old bottles</h2>
        <p>
          Give an item a minimum amount, and it shows on <A to="/">Home</A> under <em>Low stock</em> when it drops below. A bottle shows under{' '}
          <em>Getting old</em> when it has expired, or was opened longer ago than the lab’s setting (12 months unless an admin changed it).
        </p>
        <h2>Reordering</h2>
        <p>
          Ask for more from an item’s page or on the <A to="/reorder">Reorder list</A>. Whoever places the order marks it <em>ordered</em>, then{' '}
          <em>arrived</em>.
        </p>
      </>
    ),
  },
  {
    slug: 'structures',
    title: 'Drawing and searching structures',
    summary: 'The drawing editor, ChemDraw, the 3D view and structure search.',
    keywords: 'structure draw ketcher chemdraw smiles mol cdxml 3d similar substructure exact category smarts',
    body: (
      <>
        <h2>Drawing</h2>
        <p>
          “Draw” opens the editor. <Kbd>Ctrl</Kbd> <Kbd>Enter</Kbd> uses the drawing. You can also paste SMILES or a MOL file, or import a .mol, .sdf or .cdxml
          file from ChemDraw. To take a structure back to ChemDraw, use “Copy for ChemDraw” in the editor.
        </p>
        <h2>Searching</h2>
        <p>
          <A to="/search">Structure search</A> finds items that <em>contain</em> the structure, are <em>similar</em> to it (with a threshold you set), or are an{' '}
          <em>exact</em> match. Matching parts are highlighted.
        </p>
        <h2>Categories</h2>
        <p>
          Categories are chosen from the structure. Admins can add the lab’s own categories in <A to="/settings">Settings</A>, each with a SMARTS pattern, and
          test them on a structure there.
        </p>
        <h2>3D</h2>
        <p>On an item’s page, “3D view” shows the molecule in 3D; drag to turn it.</p>
      </>
    ),
  },
  {
    slug: 'map',
    title: 'The map',
    summary: 'Moving around, finding a shelf, and changing the layout.',
    keywords: 'map 3d room cabinet shelf drawer fridge freezer layout edit move rotate',
    body: (
      <>
        <p>
          The <A to="/map">Map</A> shows the lab in 3D. Drag to turn, scroll or pinch to zoom, and click a cabinet to see what is on each shelf. Search at the top
          to fly to an item.
        </p>
        <h2>Changing the layout</h2>
        <p>
          Members can switch on <em>Edit layout</em>: drag a cabinet to move it, rotate it, change its size, add shelves or drawers, and add rooms and walls.{' '}
          <Kbd>Ctrl</Kbd> <Kbd>Z</Kbd> undoes; the map’s toolbar lists the other keyboard shortcuts.
        </p>
      </>
    ),
  },
  {
    slug: 'export-import',
    title: 'Export and import',
    summary: 'Excel, a full backup, and bringing in a list.',
    keywords: 'excel xlsx spreadsheet export import backup json download restore',
    body: (
      <>
        <h2>Export</h2>
        <p>
          The Reagents and Products lists each have an Excel export of what is showing. In <A to="/settings">Settings</A> you can export everything to Excel, or
          make a full download (a backup) of the rooms, cabinets, items, reorder list and settings.
        </p>
        <h2>Import</h2>
        <p>
          Settings → Import reads an Excel file with one item per row and at least a <em>Name</em> column; the columns of the app’s own export work best. A row
          with an ID from an export changes that item; the others are added. You see how many items will be added and changed, and any problems, before
          anything is saved.
        </p>
        <p>A backup can be restored only into an empty database, by an admin.</p>
      </>
    ),
  },
  {
    slug: 'members-settings',
    title: 'Members and settings',
    summary: 'For admins: the members list, categories and the “getting old” months.',
    keywords: 'admin members add remove role settings categories months old',
    body: (
      <>
        <p>
          Admins manage the members list in <A to="/settings">Settings</A>: add someone’s Google email to let them make changes, or make them an admin too.
          Removing someone takes away their changes at once (what they already did stays).
        </p>
        <p>Admins also set when an opened bottle counts as getting old, and add the lab’s own categories.</p>
        <p>
          Every change is recorded with who made it and when: see <A to="/activity">Activity</A>.
        </p>
      </>
    ),
  },
]

/**
 * Stand-in for Ketcher's macromolecule (peptide / DNA) editor, wired in through
 * an alias in vite.config.ts. The app turns that editor off
 * (`disableMacromoleculesEditor`), but Ketcher still mounts it in the background;
 * the real one crashes when the drawing window is opened a second time
 * ("Editor is not initialized yet"), and it is large. Rendering nothing is
 * enough: with the editor turned off, Ketcher does not wait for it.
 */
export default function KetcherMacromoleculesStub() {
  return null
}

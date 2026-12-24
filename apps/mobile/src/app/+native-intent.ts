/**
 * A link that arrives while the app is open. The plain one («qurangrammar://») only brings the app
 * to the front, like its icon: the study screen would open a second time, on top of a word or a
 * lesson. The links to a page work as usual.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  const plain = /^[\w.+-]+:\/*$/.test(path);
  return plain && !initial ? null : path;
}

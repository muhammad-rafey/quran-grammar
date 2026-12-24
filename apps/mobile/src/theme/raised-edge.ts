/**
 * The raised bottom edge of a button or card, pushed down by a press. The height the edge gives up
 * goes to the top, so nothing around it moves: when a press changed the height, everything below
 * jumped, and the page itself could move, which iOS takes for a scroll and so ignored quick taps
 * ("Check answer" in the quiz did nothing). A minimum height therefore has to be given here.
 */
export function raisedEdge(
  pressed: boolean,
  depth: number,
  { minHeight = 0, rest = 1 }: { minHeight?: number; rest?: number } = {},
) {
  const pushed = pressed ? depth - rest : 0;
  return {
    minHeight: Math.max(0, minHeight - pushed),
    borderBottomWidth: depth - pushed,
    marginTop: pushed,
  };
}

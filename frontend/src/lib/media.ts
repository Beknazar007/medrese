/** Phones held sideways (and other very short windows): too little height for the tab bar plus
 *  a pinned action bar, so pinned bars drop back into the page flow and the tab bar gets slimmer. */
export const SHORT_SCREEN = "@media (max-height: 500px)";

/** Smallest phones (iPhone SE, older Android): rows of four or five fields no longer fit side by side. */
export const NARROW_SCREEN = "@media (max-width: 360px)";

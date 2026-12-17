/**
 * Product boundaries. GRID helps people get better at the conversations that build a network; it is
 * not a second LinkedIn. These surfaces were built earlier and are switched off because they turn
 * GRID into a visibility and discovery network (see evals/AUDIT.md). The code stays so the team can
 * compare; flipping a flag is a product decision, not a style one.
 */
export const PRODUCT = {
  /** Browsing and requesting strangers: LinkedIn's job. */
  discover: false,
  /** A public profile other members see. */
  publicProfile: false,
  /** Skills tiers that promise "recommended to N× more people" or automatic outreach. */
  profileReach: false,
} as const;

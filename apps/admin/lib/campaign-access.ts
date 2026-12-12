/**
 * TTW-325: which campaign-decision and moderation controls the signed-in admin is offered. The API
 * refuses the calls anyway (`campaigns.review`, `moderation.manage`): this only hides what would be
 * refused. While the permissions are loading or failed to load (`loaded` false) nothing is granted.
 * The campaign list and detail stay readable by every admin, so no campaign screen is hidden.
 */
export interface CampaignAccess {
  /** Activate, reject, resume and change the status of a campaign; organiser applications. */
  canReview: boolean;
  /** Designs, uploaded images and moderation appeals: the screens, their queries and decisions. */
  canModerate: boolean;
}

export function campaignAccess(held: ReadonlySet<string>, loaded: boolean): CampaignAccess {
  return {
    canReview: loaded && held.has('campaigns.review'),
    canModerate: loaded && held.has('moderation.manage'),
  };
}
